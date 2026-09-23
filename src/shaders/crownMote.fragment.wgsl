// Glacial Ice Crown Particle Motes — Fragment Shader (WebGPU / WGSL)
// Sparkling 4-point ice diamond star & soft cyan stardust bloom.

varying vUV: vec2f;
varying vColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV - vec2f(0.5, 0.5);
    let d = length(uv);
    if (d > 0.5) { discard; }

    // 1. Incandescent central nucleus
    let coreGlow = exp(-d * d * 28.0);

    // 2. Soft celestial gaussian aura
    let auraGlow = exp(-d * 5.5) * 0.45;

    // 3. Primary 4-point Diamond Star Flares
    let flareX = exp(-abs(uv.y) * 11.0) * exp(-abs(uv.x) * 2.0);
    let flareY = exp(-abs(uv.x) * 11.0) * exp(-abs(uv.y) * 2.0);
    let mainStar = (flareX + flareY) * 0.85;

    // 4. Secondary 4-point Diagonal Cross Flares
    let rotU = uv.x * 0.7071 - uv.y * 0.7071;
    let rotV = uv.x * 0.7071 + uv.y * 0.7071;
    let diagX = exp(-abs(rotV) * 15.0) * exp(-abs(rotU) * 3.2);
    let diagY = exp(-abs(rotU) * 15.0) * exp(-abs(rotV) * 3.2);
    let diagStar = (diagX + diagY) * 0.45;

    let sparkle = max(coreGlow, max(mainStar, diagStar)) + auraGlow;

    let alpha = clamp(sparkle * input.vColor.a, 0.0, 1.0);
    if (alpha < 0.005) { discard; }

    // Core brilliant white, outer corona vibrant electric ice blue
    let glowColor = mix(input.vColor.rgb * 1.6, vec3f(3.0, 3.2, 3.4), pow(coreGlow, 1.4));
    let finalRgb = glowColor * 2.2;

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}

