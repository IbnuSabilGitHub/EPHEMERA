// -----------------------------------------------------------------------------
// Floating Golden Swords (Sacred Blades Array) — Vertex Shader (WebGPU / WGSL)
//
// Rigidly blend-skinned to character chest/spine bone (B_CHEST = 2) via charTex.
// Features multi-frequency levitation hover, dynamic inertia lag, and aerodynamic
// banking tilt during character movement and carving turns.
// -----------------------------------------------------------------------------

#include<snowCharSkin>

attribute position: vec3f;   // bind-pose vertex position
attribute normal: vec3f;     // bind-pose normal
attribute uv: vec2f;         // (u: perimeter around blade 0..1, v: length 0..1)
attribute aux: vec4f;        // (x: facet type/spineDist, y: height01, z: seed, w: bladeIdx 0..5)
attribute boneIdx: vec4f;
attribute boneWt: vec4f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform time: f32;
uniform swordLag: vec3f;     // smooth inertia lag offset in chest space
uniform swordTilt: vec3f;    // (pitch, roll, yaw) dynamic tilt in radians
uniform swordAero: vec4f;    // (x: spanScale, y: sweepBack, z: elevation, w: flutterIntensity)

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec4f;
varying vViewDist: f32;

// Rest centers of the 6 swords in bind space (behind chest bone at 0, 1.26, 0)
const BLADE_CENTERS: array<vec3f, 6> = array<vec3f, 6>(
    vec3f(-0.44, 1.30, -0.29), // 0: Outer Left
    vec3f(-0.28, 1.38, -0.32), // 1: Mid Left
    vec3f(-0.11, 1.45, -0.34), // 2: Inner Left
    vec3f( 0.11, 1.45, -0.34), // 3: Inner Right
    vec3f( 0.28, 1.38, -0.32), // 4: Mid Right
    vec3f( 0.44, 1.30, -0.29)  // 5: Outer Right
);

fn rotateX(v: vec3f, angle: f32) -> vec3f {
    let c = cos(angle);
    let s = sin(angle);
    return vec3f(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
}

fn rotateY(v: vec3f, angle: f32) -> vec3f {
    let c = cos(angle);
    let s = sin(angle);
    return vec3f(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

fn rotateZ(v: vec3f, angle: f32) -> vec3f {
    let c = cos(angle);
    let s = sin(angle);
    return vec3f(c * v.x - s * v.y, s * v.x + c * v.y, v.z);
}

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var p = vertexInputs.position;
    var n = vertexInputs.normal;

    let bladeIdx = i32(clamp(vertexInputs.aux.w, 0.0, 5.0));
    let fIdx = f32(bladeIdx);
    let t = uniforms.time;

    // ── 1. Harmonic Idle Hover Dynamics ──────────────────────────────────────
    // Breathing vertical bobbing (out of phase between inner & outer blades)
    let bobY = sin(t * 1.9 + fIdx * 1.05) * 0.022 + sin(t * 3.6 + fIdx * 0.72) * 0.005;
    // Lateral rhythmic drift
    let driftX = cos(t * 1.4 + fIdx * 0.85) * 0.010;
    // Subtle depth sway
    let swayZ = sin(t * 1.2 + fIdx * 1.30) * 0.008;

    let hoverOffset = vec3f(driftX, bobY, swayZ);

    // ── 2. Rotational Flutter & Aerodynamic Banking Tilt ──────────────────────
    let flutterPitch = sin(t * 2.1 + fIdx * 1.25) * 0.035 + uniforms.swordTilt.x;
    let flutterRoll  = cos(t * 1.7 + fIdx * 0.95) * 0.040 + uniforms.swordTilt.y;
    let flutterYaw   = sin(t * 1.3 + fIdx * 1.40) * 0.025 + uniforms.swordTilt.z;

    // ── 3. Dynamic Aerodynamic Wing Morphing (Surfing & High-Speed Flight) ───
    var center = BLADE_CENTERS[bladeIdx];
    center.x *= uniforms.swordAero.x;
    let outerFactor = abs(fIdx - 2.5) / 2.5; // 0 for inner, 1 for outer
    center.z -= uniforms.swordAero.y * (0.6 + 0.4 * outerFactor);
    let aeroFlutter = sin(t * 36.0 + fIdx * 2.3) * 0.0035 * uniforms.swordAero.w;
    center.y += uniforms.swordAero.z + aeroFlutter;

    var relP = p - BLADE_CENTERS[bladeIdx];

    // Apply pitch -> yaw -> roll rotation
    relP = rotateX(relP, flutterPitch);
    relP = rotateY(relP, flutterYaw);
    relP = rotateZ(relP, flutterRoll);

    n = rotateX(n, flutterPitch);
    n = rotateY(n, flutterYaw);
    n = rotateZ(n, flutterRoll);

    // Reconstruct displaced bind position with lag & hover
    p = center + relP + hoverOffset + uniforms.swordLag;

    // ── 3. Skinning to Chest Bone via charTex ─────────────────────────────────
    let world = skinPoint(charTex, vertexInputs.boneIdx, vertexInputs.boneWt, p);
    let worldN = skinNormal(charTex, vertexInputs.boneIdx, vertexInputs.boneWt, n);

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = worldN;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = vertexInputs.aux;
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
