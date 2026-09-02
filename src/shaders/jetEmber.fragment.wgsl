// Supersonic Ember Spark Flecks — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Incandescent plasma embers with Gaussian core and blackbody falloff.

varying vUV: vec2f;
varying vAge01: f32;
varying vColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV - vec2f(0.5, 0.5);
    let dist = length(uv * 2.0); // 0 at center, 1 at boundary

    if (dist > 1.0) {
        discard;
    }

    // Incandescent Gaussian spark core
    let coreGlow = exp(-dist * dist * 9.0);
    let edgeHalo = exp(-dist * 3.2) * 0.45;
    let spark = coreGlow * 2.8 + edgeHalo;

    // Blinding white-hot core fading to saturated elemental tone
    let whiteCore = vec3f(1.0, 1.0, 1.0) * pow(coreGlow, 2.5) * 3.5;
    let col = (whiteCore + input.vColor.rgb * spark * 1.8) * (1.0 - input.vAge01 * 0.85) * input.vColor.a;

    let alpha = clamp(spark * (1.0 - input.vAge01) * input.vColor.a, 0.0, 1.0);
    if (alpha < 0.005) {
        discard;
    }

    fragmentOutputs.color = vec4f(col, alpha);
}
