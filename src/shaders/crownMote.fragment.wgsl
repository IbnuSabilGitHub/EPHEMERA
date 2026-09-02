// Glacial Ice Crown Particle Motes — Fragment Shader (WebGPU / WGSL)
// Sparkling 4-point ice diamond star & soft cyan stardust bloom.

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
    let flareX = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 4.0);
    let flareY = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 4.0);
    
    // Diagonal cross sparkle
    let rotU = uv.x * 0.7071 - uv.y * 0.7071;
    let rotV = uv.x * 0.7071 + uv.y * 0.7071;
    let diagFlare = (exp(-abs(rotV) * 32.0) * exp(-abs(rotU) * 6.0) + exp(-abs(rotU) * 32.0) * exp(-abs(rotV) * 6.0)) * 0.25;

    let sparkle = max(radial * 0.75, (flareX + flareY) * 0.60 + diagFlare);

    let alpha = clamp(sparkle * input.vColor.a, 0.0, 1.0);
    if (alpha < 0.01) { discard; }

    // Core brilliant white, outer corona vibrant electric ice blue
    let glowColor = mix(input.vColor.rgb, vec3f(1.0, 1.0, 1.0), radial * 0.75);
    let finalRgb = glowColor * alpha * 1.35; // Controlled HDR intensity for Bloom

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}
