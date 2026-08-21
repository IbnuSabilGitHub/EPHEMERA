// Aurora Silk Hem Glow — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// 2-row strip positioned right on the snow surface, displaced laterally across the path.

attribute position: vec3f;
attribute aSide: vec3f;
attribute aAcross: f32;
attribute aDist: f32;

uniform viewProjection: mat4x4f;
uniform uHeight: f32;

varying vAcross: f32;
varying vDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let P = vertexInputs.position + vertexInputs.aSide * (vertexInputs.aAcross * (uniforms.uHeight * 0.22 + 0.05));

    vertexOutputs.vAcross = vertexInputs.aAcross;
    vertexOutputs.vDist = vertexInputs.aDist;
    vertexOutputs.position = uniforms.viewProjection * vec4f(P, 1.0);
}
