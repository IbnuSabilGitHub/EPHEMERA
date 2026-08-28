// Jet Booster Shockwave Rings — Vertex Shader (Babylon.js WebGPU / WGSL)

attribute position: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;
uniform world: mat4x4f;
uniform uScale: f32;
uniform uAlpha: f32;

varying vUV: vec2f;
varying vAlpha: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let localPos = vertexInputs.position * uniforms.uScale;
    let worldPos = (uniforms.world * vec4f(localPos, 1.0)).xyz;

    vertexOutputs.position = uniforms.viewProjection * vec4f(worldPos, 1.0);
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAlpha = uniforms.uAlpha;
}
