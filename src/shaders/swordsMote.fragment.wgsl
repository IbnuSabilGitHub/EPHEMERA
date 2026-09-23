// Floating Golden Swords Particle Motes — Fragment Shader (WebGPU / WGSL)
// AAA Refined Golden Micro-Embers & Sacred Stardust Flecks.
// Small, delicate glowing circular dots with intense incandescent core and soft gaussian corona.
// Zero star flares, zero harsh billboard edges, pure luminous fluid elegance.

varying vUV: vec2f;
varying vColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV - vec2f(0.5, 0.5);
    let d = length(uv);
    if (d > 0.5) { discard; }

    // 1. Ultra-smooth edge roll-off (zero circular perimeter artifact)
    let edgeFade = smoothstep(0.5, 0.12, d);

    // 2. Concentrated pinpoint incandescent nucleus (the delicate "titik kecil")
    let core = exp(-d * d * 32.0);

    // 3. Soft, velvety golden diffusion halo
    let halo = exp(-d * 6.0) * 0.45;

    // Composite gentle luminous micro-dot profile
    let profile = (core * 0.85 + halo * 0.35) * edgeFade;

    let alpha = clamp(profile * input.vColor.a, 0.0, 1.0);
    if (alpha < 0.005) { discard; }

    // 4. AAA Noble 24K Celestial Gold Palette
    // - Core: incandescent molten ivory-gold (vec3f(3.2, 3.0, 2.3))
    // - Body: radiant warm noble gold (vec3f(2.4, 1.85, 0.65))
    // - Corona: warm honey amber (vec3f(1.6, 1.0, 0.25))
    let coreColor = vec3f(3.2, 3.0, 2.3);
    let bodyColor = input.vColor.rgb * 1.8;
    let glowColor = mix(bodyColor, coreColor, pow(core, 1.4));
    let finalRgb = glowColor * 2.2;

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}
