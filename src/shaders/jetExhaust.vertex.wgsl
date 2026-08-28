// Jet Booster Exhaust Plume & Shock Diamonds — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// AAA turbulence model: 3-octave Kelvin-Helmholtz shear instability.
// Real supersonic jet plumes exhibit:
//   1. Multi-frequency flutter (broad instability envelope)
//   2. Kelvin-Helmholtz vortex shedding at the shear boundary (hot core / cold ambient)
//   3. Wild tip whip — the far end of the plume has no axial support and flails freely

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

    // Tapering: nozzle is wider, pinches into Mach reflection zone, then re-expands
    let taper = mix(1.0, 0.40 + 0.60 * sin(v * 3.14159), v);
    localPos.x = localPos.x * uniforms.uRadius * taper;
    localPos.z = localPos.z * uniforms.uRadius * taper;

    // ── Multi-Octave Kelvin-Helmholtz Turbulence ──────────────────────────────
    //
    // Three octaves of flutter at prime-ratio speeds so they never constructively
    // reinforce at the same phase — avoids the "throbbing" artefact of a single
    // dominant frequency. The amplitude ratios follow a 1 / lacunarity^gain pattern
    // (0.55 : 0.28 : 0.17) so the sum stays inside ±1.
    //
    // Shear layer: real KH instability rolls up at the hot/cold boundary. We
    // approximate this by modulating amplitude with |sin(u*π)| — zero at the
    // seam (u=0/1), maximum at the equator of the cylinder (u=0.5).
    let shearEnvelope = abs(sin(u * 3.14159)); // KH strongest at flow boundary

    let oct1 = sin(uniforms.uTime * 38.0  + v * 13.0 + u * 6.28318) * 0.55;
    let oct2 = sin(uniforms.uTime * 71.0  + v * 27.0 + u * 3.14159) * 0.28;
    let oct3 = sin(uniforms.uTime * 127.0 + v * 52.0 + u * 9.42478) * 0.17;
    let fbm   = (oct1 + oct2 + oct3) * uniforms.uFlutter;

    // Tip whip: the far end of the plume has zero axial momentum and flails wildly.
    // Power curve on v steepens the effect toward the tip; turboK amplifies it
    // further so at max throttle the tip traces a chaotic path.
    let tipFactor  = pow(v, 1.35) * (0.7 + uniforms.uTurboK * 0.6);

    // Orthogonal axis flutter: X and Z driven by different phases so the
    // displacement traces an ellipse rather than a flat oscillation.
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
