// Glacial Ice Crown Particle Motes — Fragment Shader (WebGPU / WGSL)
// AAA Refined Glacial Micro-Stardust & Diamond Embers.
// Small, delicate glowing circular dots with intense diamond-white core and soft cyan-azure corona.
// Zero star flares, zero harsh billboard edges, pure crystalline fluid elegance.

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

    // 3. Soft, velvety celestial diffusion halo
    let halo = exp(-d * 6.0) * 0.45;

    // Composite gentle luminous micro-dot profile
    let profile = (core * 0.85 + halo * 0.35) * edgeFade;

    let alpha = clamp(profile * input.vColor.a, 0.0, 1.0);
    if (alpha < 0.005) { discard; }

    // 4. AAA Noble Glacial Diamond & Sapphire Palette
    // - Core: incandescent pure diamond white with subtle sapphire tint (vec3f(3.2, 3.4, 3.6))
    // - Body: radiant arctic ice cyan / azure (input.vColor.rgb * 1.8)
    // - Corona: deep celestial sapphire mist (vec3f(0.35, 0.85, 1.85))
    let coreColor = vec3f(3.2, 3.4, 3.6);
    let bodyColor = input.vColor.rgb * 1.8;
    let glowColor = mix(bodyColor, coreColor, pow(core, 1.4));
    let finalRgb = glowColor * 2.2;

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}
