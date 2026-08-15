// Aurora Silk Star Motes — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Soft radial sparkle particle with additive glow.

varying vUV: vec2f;
varying vColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let d = distance(input.vUV, vec2f(0.5, 0.5));
    if (d > 0.5) { discard; }

    let radial = pow(max(1.0 - d * 2.0, 0.0), 1.8);
    let alpha = radial * input.vColor.a;

    fragmentOutputs.color = vec4f(input.vColor.rgb * alpha, alpha);
}
