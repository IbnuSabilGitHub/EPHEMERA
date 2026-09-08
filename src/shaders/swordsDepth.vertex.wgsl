// Shadow-pass vertex shader for the floating golden swords.

#include<snowCharSkin>

attribute position: vec3f;
attribute aux: vec4f;
attribute boneIdx: vec4f;
attribute boneWt: vec4f;

uniform lightViewProjection: mat4x4f;
uniform time: f32;
uniform swordLag: vec3f;
uniform swordTilt: vec3f;
uniform swordAero: vec4f;

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

const BLADE_CENTERS: array<vec3f, 6> = array<vec3f, 6>(
    vec3f(-0.38, 1.28, -0.28),
    vec3f(-0.24, 1.36, -0.31),
    vec3f(-0.10, 1.42, -0.33),
    vec3f( 0.10, 1.42, -0.33),
    vec3f( 0.24, 1.36, -0.31),
    vec3f( 0.38, 1.28, -0.28)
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

    let bladeIdx = i32(clamp(vertexInputs.aux.w, 0.0, 5.0));
    let fIdx = f32(bladeIdx);
    let t = uniforms.time;

    let bobY = sin(t * 1.9 + fIdx * 1.05) * 0.022 + sin(t * 3.6 + fIdx * 0.72) * 0.005;
    let driftX = cos(t * 1.4 + fIdx * 0.85) * 0.010;
    let swayZ = sin(t * 1.2 + fIdx * 1.30) * 0.008;
    let hoverOffset = vec3f(driftX, bobY, swayZ);

    let flutterPitch = sin(t * 2.1 + fIdx * 1.25) * 0.035 + uniforms.swordTilt.x;
    let flutterRoll  = cos(t * 1.7 + fIdx * 0.95) * 0.040 + uniforms.swordTilt.y;
    let flutterYaw   = sin(t * 1.3 + fIdx * 1.40) * 0.025 + uniforms.swordTilt.z;

    var center = BLADE_CENTERS[bladeIdx];
    center.x *= uniforms.swordAero.x;
    let outerFactor = abs(fIdx - 2.5) / 2.5;
    center.z -= uniforms.swordAero.y * (0.6 + 0.4 * outerFactor);
    let aeroFlutter = sin(t * 36.0 + fIdx * 2.3) * 0.0035 * uniforms.swordAero.w;
    center.y += uniforms.swordAero.z + aeroFlutter;

    var relP = p - BLADE_CENTERS[bladeIdx];

    relP = rotateX(relP, flutterPitch);
    relP = rotateY(relP, flutterYaw);
    relP = rotateZ(relP, flutterRoll);

    p = center + relP + hoverOffset + uniforms.swordLag;

    let world = skinPoint(charTex, vertexInputs.boneIdx, vertexInputs.boneWt, p);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
