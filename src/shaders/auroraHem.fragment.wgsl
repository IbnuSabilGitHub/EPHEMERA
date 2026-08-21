// Aurora Silk Hem Glow — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Additive ground contact light pool with soft lateral falloff and shimmering.

varying vAcross: f32;
varying vDist: f32;

uniform uGrown: f32;
uniform uTotal: f32;
uniform uFlow: f32;
uniform uBright: f32;
uniform uHem: vec3f;
uniform uMid: vec3f;
uniform uLifeAlpha: f32;
uniform uTime: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let T = uniforms.uTime * uniforms.uFlow;
    let aDist = input.vDist;
    let aAcross = input.vAcross;

    let unfurl = smoothstep(0.0, 0.3, uniforms.uGrown - aDist);
    let endFade = smoothstep(0.0, 0.2, min(aDist, max(uniforms.uTotal - aDist, 0.0)));
    let falloff = pow(max(1.0 - abs(aAcross), 0.0), 1.5);
    let shimmer = cos(aDist * 6.3 + T * 1.1) * 0.2 + 0.8;

    let color = mix(uniforms.uHem, uniforms.uMid, 0.35);
    let rgb = color * falloff * shimmer * uniforms.uBright * 0.6;
    let opacity = unfurl * endFade * falloff * uniforms.uLifeAlpha;

    fragmentOutputs.color = vec4f(rgb * opacity, opacity);
}
