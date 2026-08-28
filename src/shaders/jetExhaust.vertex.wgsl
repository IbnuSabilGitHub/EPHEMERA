// Dynamic World-Space Curved Flame Ribbon — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// The ribbon vertices are positioned directly in World Coordinates by the dynamic
// trail solver on the CPU, creating a fluid, curving path behind the player as they carve.

attribute position: vec3f;
attribute normal: vec3f;
attribute uv: vec2f;

uniform viewProjection: mat4x4f;
uniform world: mat4x4f;
uniform uTime: f32;
uniform uIntensity: f32;
uniform uTurboK: f32;

varying vUV: vec2f;
varying vWorldPos: vec3f;
varying vNormal: vec3f;
varying vProgress: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let v = vertexInputs.uv.y; // 0.0 at nozzle emitter, 1.0 at trail tail
    let u = vertexInputs.uv.x;
    let t = uniforms.uTime;
    let turbo = uniforms.uTurboK;

    // The vertex positions are in world space. Add micro-frequency flame flutter in world space:
    var worldPos = vertexInputs.position;
    
    // High-frequency thermal wisp jitter
    let jitterPhase = t * (35.0 + turbo * 30.0) + v * 16.0 + u * 6.28318;
    let flutterAmp = (0.015 + turbo * 0.035) * smoothstep(0.05, 0.5, v);
    worldPos += vertexInputs.normal * (sin(jitterPhase) * flutterAmp);

    vertexOutputs.vWorldPos = worldPos;
    vertexOutputs.vNormal = vertexInputs.normal;
    vertexOutputs.vUV = vertexInputs.uv;
    vertexOutputs.vProgress = v;
    vertexOutputs.position = uniforms.viewProjection * vec4f(worldPos, 1.0);
}
