// Aurora Silk Curtain — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// Replicates the exact multi-octave wave displacement and hem-pinning from GeometryPainterThreeJS.
// All vertices are originally placed at the hem; height, billowing, and unfurl are computed here.

attribute position: vec3f;
attribute aUp: vec3f;
attribute aSide: vec3f;
attribute aDist: f32;
attribute aV: f32;
attribute aColJit: f32;

uniform viewProjection: mat4x4f;
uniform uGrown: f32;
uniform uTotal: f32;
uniform uHeight: f32;
uniform uWave: f32;
uniform uFlow: f32;
uniform uPhase: f32;
uniform uStature: f32;
uniform uTime: f32;

varying vDist: f32;
varying vV: f32;
varying vFoldPhase: f32;
varying vUnfurl: f32;
varying vWorld: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let T = uniforms.uTime * uniforms.uFlow;

    // 1. Unfurl: the curtain lifts out of the surface as the growth front sweeps past.
    let unfurl = smoothstep(0.0, 0.4, uniforms.uGrown - vertexInputs.aDist);

    // 2. Vertical lift with column jitter
    let lift = uniforms.uHeight * vertexInputs.aColJit * vertexInputs.aV * unfurl * uniforms.uStature;

    // 3. Billow: two traveling waves + a fine ripple; amplitude grows with height so the hem stays pinned.
    let breath = sin(T * 0.23 + uniforms.uPhase) * 0.2 + 0.8;
    let amp = uniforms.uWave * 0.17 * pow(vertexInputs.aV, 1.35) * unfurl * breath;
    
    // 4. Fold phase and compound multi-octave sway
    let foldPhase = vertexInputs.aDist * 6.3 + T * 1.1 + uniforms.uPhase;
    let sway = sin(foldPhase) + sin(vertexInputs.aDist * 11.7 - T * 0.7 + vertexInputs.aV * 1.8 + uniforms.uPhase) * 0.5;
    let ripple = sin(vertexInputs.aDist * 23.0 + T * 1.9 + vertexInputs.aV * 4.0 + uniforms.uPhase) * 0.02 * vertexInputs.aV;

    // 5. Final world position
    let P = vertexInputs.position
        + vertexInputs.aUp * (lift + ripple * 0.4)
        + vertexInputs.aSide * (amp * sway + ripple);

    vertexOutputs.vDist = vertexInputs.aDist;
    vertexOutputs.vV = vertexInputs.aV;
    vertexOutputs.vFoldPhase = foldPhase;
    vertexOutputs.vUnfurl = unfurl;
    vertexOutputs.vWorld = P;
    vertexOutputs.position = uniforms.viewProjection * vec4f(P, 1.0);
}
