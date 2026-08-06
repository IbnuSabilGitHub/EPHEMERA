attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform world: mat4x4f;
uniform cameraPos: vec3f;

varying vWorld: vec3f;
varying vBase: vec3f;
varying vHeight01: f32;
varying vSeed: f32;
varying vGrowth: f32;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let wPos = uniforms.world * vec4f(vertexInputs.position, 1.0);
    vertexOutputs.vWorld = wPos.xyz;
    vertexOutputs.vBase = uniforms.world[3].xyz;
    vertexOutputs.vHeight01 = vertexInputs.position.y + 0.5;
    vertexOutputs.vSeed = 0.618;
    vertexOutputs.vGrowth = 1.0;
    vertexOutputs.vViewDist = distance(wPos.xyz, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * wPos;
}
