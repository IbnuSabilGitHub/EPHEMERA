// Floating Golden Swords Particle Motes — Vertex Shader (WebGPU / WGSL)
// Billboarded sparkling golden stardust & celestial sparks floating from blades.

attribute position: vec3f;     // Quad corners: (-0.5..0.5, -0.5..0.5, 0.0)
attribute uv: vec2f;           // (0..1, 0..1)
attribute iPos: vec3f;         // Instance world position
attribute iColor: vec4f;       // Instance RGB + Alpha/Twinkle
attribute iSize: f32;          // Instance particle size

uniform viewProjection: mat4x4f;
uniform cameraRight: vec3f;
uniform cameraUp: vec3f;

varying vUV: vec2f;
varying vColor: vec4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let corner = vertexInputs.position.xy;
    let worldPos = vertexInputs.iPos + (uniforms.cameraRight * corner.x + uniforms.cameraUp * corner.y) * vertexInputs.iSize;

    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vColor = vertexInputs.iColor;
    vertexOutputs.position = uniforms.viewProjection * vec4f(worldPos, 1.0);
}
