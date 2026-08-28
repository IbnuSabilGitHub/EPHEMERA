// Arcane Solar-Plasma Plume & Chiral Filaments — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// AAA Arcane Plasma model:
//   1. Helical Chiral Vortex Twist: Twin counter-rotating energy strands wrapping the core
//   2. 3-Octave Kelvin-Helmholtz shear instability at the plasma-ambient boundary
//   3. Tip-Whip flutter scaling with supersonic flow velocity

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;
uniform world: mat4x4f;
uniform uLength: f32;
uniform uRadius: f32;
uniform uTime: f32;
uniform uIntensity: f32;
uniform uFlutter: f32;
uniform uTurboK: f32;   // 0..1 raw throttle, drives tip-whip amplitude

varying vUV: vec2f;
varying vWorldPos: vec3f;
varying vNormal: vec3f;
varying vProgress: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let v = vertexInputs.uv.y; // 0.0 at nozzle, 1.0 at exhaust tail
    let u = vertexInputs.uv.x;

    // Scale cone radius and length with throttle
    var localPos = vertexInputs.position;

    // Stretch length dynamically with turbo intensity
    localPos.y = localPos.y * uniforms.uLength;

    // ── Helical Chiral Vortex Spiraling ──────────────────────────────────────
    // The arcane plasma twists as it exits the stasis focus rings
    let helixSpeed = 12.0 + uniforms.uTurboK * 24.0;
    let helixAngle = (v * 4.0 * 3.14159) - (uniforms.uTime * helixSpeed);
    let cosH = cos(helixAngle);
    let sinH = sin(helixAngle);
    let rx = localPos.x * cosH - localPos.z * sinH;
    let rz = localPos.x * sinH + localPos.z * cosH;
    let helixBlend = smoothstep(0.0, 0.4, v) * 0.45;
    localPos.x = mix(localPos.x, rx, helixBlend);
    localPos.z = mix(localPos.z, rz, helixBlend);

    // Tapering: nozzle throat is focused, pinches into nodal Mach zone, then flares
    let taper = mix(1.0, 0.38 + 0.62 * sin(v * 3.14159), v);
    localPos.x = localPos.x * uniforms.uRadius * taper;
    localPos.z = localPos.z * uniforms.uRadius * taper;

    // ── Multi-Octave Kelvin-Helmholtz Turbulence ──────────────────────────────
    let shearEnvelope = abs(sin(u * 3.14159)); // KH strongest at flow boundary

    let oct1 = sin(uniforms.uTime * 38.0  + v * 13.0 + u * 6.28318) * 0.55;
    let oct2 = sin(uniforms.uTime * 71.0  + v * 27.0 + u * 3.14159) * 0.28;
    let oct3 = sin(uniforms.uTime * 127.0 + v * 52.0 + u * 9.42478) * 0.17;
    let fbm   = (oct1 + oct2 + oct3) * uniforms.uFlutter;

    // Tip whip: the far end of the plume has zero axial momentum and flails wildly
    let tipFactor  = pow(v, 1.35) * (0.7 + uniforms.uTurboK * 0.6);

    // Orthogonal axis flutter: X and Z driven by different phases
    let xDisplace = fbm * 0.10 * tipFactor * shearEnvelope;
    let zDisplace = cos(uniforms.uTime * 61.0 + v * 19.0 + u * 4.71239)
                  * uniforms.uFlutter * 0.08 * tipFactor;

    if (v > 0.05) {
        localPos.x += xDisplace;
        localPos.z += zDisplace;
    }

    let worldPos4 = uniforms.world * vec4f(localPos, 1.0);
    let worldPos  = worldPos4.xyz;

    vertexOutputs.position  = uniforms.viewProjection * vec4f(worldPos, 1.0);
    vertexOutputs.vUV       = vertexInputs.uv;
    vertexOutputs.vWorldPos = worldPos;
    vertexOutputs.vNormal   = normalize((uniforms.world * vec4f(vertexInputs.normal, 0.0)).xyz);
    vertexOutputs.vProgress = v;
}
