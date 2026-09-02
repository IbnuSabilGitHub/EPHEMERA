// Arcane Back Sigil & Stasis Focus Nodes — Vertex Shader (Babylon.js WebGPU / WGSL)

attribute position: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;
uniform world: mat4x4f;

varying vUV: vec2f;
varying vWorldPos: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let worldPos = uniforms.world * vec4f(input.position, 1.0);
    vertexOutputs.vWorldPos = worldPos.xyz;
    vertexOutputs.vUV = input.uv;
    vertexOutputs.position = uniforms.viewProjection * worldPos;
}
