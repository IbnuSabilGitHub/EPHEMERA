// -----------------------------------------------------------------------------
// Glacial Ice Crown — Vertex Shader (WebGPU / WGSL)
//
// Rigidly blend-skinned to character head/hood bone (B_HEAD / B_HOOD) via charTex.
// Features orbital floating levitation for satellite crystal shards.
// -----------------------------------------------------------------------------

#include<snowCharSkin>

attribute position: vec3f;   // bind-pose vertex position
attribute normal: vec3f;     // bind-pose normal
attribute uv: vec2f;         // (u: facet arc, v: height 0..1)
attribute aux: vec4f;        // (x: type [0=circlet, 1=spire, 2=gem, 3=shard], y: height01, z: seed, w: floatIdx)
attribute boneIdx: vec4f;
attribute boneWt: vec4f;

uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform time: f32;

var charTex: texture_2d<f32>;
var charTexSampler: sampler;

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec4f;
varying vViewDist: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    var p = vertexInputs.position;
    var n = vertexInputs.normal;

    // Harmonic levitation for floating satellite crystal shards
    if (vertexInputs.aux.x > 2.5) {
        let fid = vertexInputs.aux.w;
        let t = uniforms.time;
        let floatOffset = vec3f(
            sin(t * 1.8 + fid * 1.57) * 0.006,
            cos(t * 2.2 + fid * 1.57) * 0.009,
            cos(t * 1.5 + fid * 2.1) * 0.006
        );
        p += floatOffset;
    }

    let world = skinPoint(charTex, vertexInputs.boneIdx, vertexInputs.boneWt, p);
    let worldN = skinNormal(charTex, vertexInputs.boneIdx, vertexInputs.boneWt, n);

    vertexOutputs.vWorld = world;
    vertexOutputs.vNormal = worldN;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vAux = vertexInputs.aux;
    vertexOutputs.vViewDist = distance(world, uniforms.cameraPos);
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
