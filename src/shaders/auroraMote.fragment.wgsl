// Aurora Silk Star Motes — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Math-based replica of Three.js canvas radial gradient:
// 0.0   -> rgba(255, 255, 255, 1.0)
// 0.3   -> rgba(220, 235, 255, 0.7)
// 1.0   -> rgba(160, 190, 255, 0.0)

varying vUV: vec2f;
varying vColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let d = distance(input.vUV, vec2f(0.5, 0.5));
    let t = d * 2.0; // 0.0 at center, 1.0 at edge
    if (t > 1.0) { discard; }

    var spriteColor: vec4f;
    if (t < 0.3) {
        let f = t / 0.3;
        let rgb = mix(vec3f(1.0, 1.0, 1.0), vec3f(220.0/255.0, 235.0/255.0, 1.0), f);
        let alpha = mix(1.0, 0.7, f);
        spriteColor = vec4f(rgb, alpha);
    } else {
        let f = (t - 0.3) / 0.7;
        let rgb = mix(vec3f(220.0/255.0, 235.0/255.0, 1.0), vec3f(160.0/255.0, 190.0/255.0, 1.0), f);
        let alpha = mix(0.7, 0.0, f);
        spriteColor = vec4f(rgb, alpha);
    }

    let finalRgb = input.vColor.rgb * spriteColor.rgb * spriteColor.a * input.vColor.a;
    let finalAlpha = spriteColor.a * input.vColor.a;

    fragmentOutputs.color = vec4f(finalRgb, finalAlpha);
}
