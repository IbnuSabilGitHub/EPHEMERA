// Supersonic Ember Spark Flecks — Vertex Shader (Babylon.js WebGPU / WGSL)
//
// Velocity-stretched billboard quads for incandescent high-speed sparks.

attribute position: vec3f;
attribute uv: vec2f;
attribute emberData: vec4f;   // xyz: world pos, w: base radius
attribute emberVel: vec4f;    // xyz: world velocity, w: age01
attribute emberColor: vec4f;  // rgb: elemental tint, a: intensity

varying vUV: vec2f;
varying vAge01: f32;
varying vColor: vec4f;

uniform viewProjection: mat4x4f;
uniform camRight: vec3f;
uniform camUp: vec3f;
uniform cameraPos: vec3f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let p = input.emberData.xyz;
    let vel = input.emberVel.xyz;
    let age01 = input.emberVel.w;
    let size = input.emberData.w * (1.0 - age01 * 0.65);

    let vSpeed = length(vel);
    let vDir = vel / max(vSpeed, 0.001);

    // Cross product between camera view direction and velocity to build camera-facing streak
    let toCam = normalize(uniforms.cameraPos - p);
    var streakSide = cross(vDir, toCam);
    let streakSideLen = length(streakSide);
    if (streakSideLen < 0.001) {
        streakSide = uniforms.camRight;
    } else {
        streakSide = streakSide / streakSideLen;
    }

    // Velocity-aligned stretching: sparks streak backwards along motion
    let lateralOffset = streakSide * (input.position.x * size);
    let stretchFactor = 1.0 + clamp(vSpeed * 0.035, 0.0, 4.0);
    let motionOffset = vDir * (input.position.y * size * stretchFactor);

    let worldPos = p + lateralOffset + motionOffset;

    vertexOutputs.position = uniforms.viewProjection * vec4f(worldPos, 1.0);
    vertexOutputs.vUV = input.uv;
    vertexOutputs.vAge01 = age01;
    vertexOutputs.vColor = input.emberColor;
}
