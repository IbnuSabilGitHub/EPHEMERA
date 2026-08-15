// Aurora Silk Star Motes — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// Billboarded sparkling dust motes drifting inside the curtain volume.

attribute position: vec3f;     // Quad corners: (-0.5..0.5, -0.5..0.5, 0.0)
attribute iPos: vec3f;         // Instance center position
attribute iColor: vec4f;       // Instance RGB + Twinkle Alpha
attribute iSize: f32;          // Instance size

uniform viewProjection: mat4x4f;
uniform cameraRight: vec3f;
uniform cameraUp: vec3f;

varying vUV: vec2f;
varying vColor: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let corner = vertexInputs.position.xy;
    let worldPos = vertexInputs.iPos + (uniforms.cameraRight * corner.x + uniforms.cameraUp * corner.y) * vertexInputs.iSize;

    vertexOutputs.vUV = corner + 0.5;
    vertexOutputs.vColor = vertexInputs.iColor;
    vertexOutputs.position = uniforms.viewProjection * vec4f(worldPos, 1.0);
}
