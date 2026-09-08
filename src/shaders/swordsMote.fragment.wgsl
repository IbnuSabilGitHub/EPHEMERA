// Floating Golden Swords Particle Motes — Fragment Shader (WebGPU / WGSL)
// Sparkling 4-point golden celestial diamond star & warm sacred stardust bloom.

varying vUV: vec2f;
varying vColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV - vec2f(0.5, 0.5);
    let d = length(uv);
    if (d > 0.5) { discard; }

    // Radial gaussian core
    let radial = exp(-d * d * 22.0);

    // 4-point diamond star sparkle flare
    let flareX = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 4.0);
    let flareY = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 4.0);

    // Diagonal cross sparkle
    let rotU = uv.x * 0.7071 - uv.y * 0.7071;
    let rotV = uv.x * 0.7071 + uv.y * 0.7071;
    let diagFlare = (exp(-abs(rotV) * 30.0) * exp(-abs(rotU) * 6.0) + exp(-abs(rotU) * 30.0) * exp(-abs(rotV) * 6.0)) * 0.30;

    let sparkle = max(radial * 0.75, (flareX + flareY) * 0.65 + diagFlare);

    let alpha = clamp(sparkle * input.vColor.a, 0.0, 1.0);
    if (alpha < 0.01) { discard; }

    // Core brilliant white gold, outer corona rich warm amber gold
    let glowColor = mix(input.vColor.rgb, vec3f(1.4, 1.3, 0.95), radial * 0.80);
    let finalRgb = glowColor * alpha * 1.5; // Controlled HDR for Bloom

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}
