// Single Stream World-Space Dynamic Flame Ribbon — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Refined, subtle, and non-glaring Astral Blue Fire Trail:
//   1. Clean luminous white core without excessive blinding glare
//   2. Fluidic multi-octave blue flame wisps & tendrils
//   3. Subtle cyan to deep cobalt-blue gradient
//   4. Fast, smooth, organic dissipation along the curve

varying vUV: vec2f;
varying vWorldPos: vec3f;
varying vNormal: vec3f;
varying vProgress: f32;

uniform uTime: f32;
uniform uIntensity: f32;
uniform uTurboK: f32;
uniform uCoreColor: vec3f;
uniform uFlameColor: vec3f;
uniform uEdgeColor: vec3f;
uniform cameraPos: vec3f;

// ── 2D Hash Function ──────────────────────────────────────────────────────────
fn hash21(p: vec2f) -> f32 {
    let q = fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453123);
    return q;
}

// ── Smooth Bilinear Value Noise ───────────────────────────────────────────────
fn noise2D(p: vec2f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash21(i + vec2f(0.0, 0.0)), hash21(i + vec2f(1.0, 0.0)), u.x),
        mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x),
        u.y
    );
}

// ── 3-Octave Fractional Brownian Motion ───────────────────────────────────────
fn fbm(p: vec2f) -> f32 {
    var val = 0.0;
    var amp = 0.5;
    var q = p;
    let shift = vec2f(100.0, 100.0);
    for (var i = 0; i < 3; i++) {
        val += amp * noise2D(q);
        q = q * 2.1 + shift;
        amp *= 0.5;
    }
    return val;
}

// ── Domain-Warped Flame Wisps ─────────────────────────────────────────────────
fn flameNoise(uv: vec2f, t: f32, speed: f32) -> f32 {
    let flowUV = vec2f(uv.x * 2.2, uv.y * 3.2 - t * speed);

    let w1 = vec2f(
        fbm(flowUV),
        fbm(flowUV + vec2f(4.3, 1.7))
    );

    let w2 = vec2f(
        fbm(flowUV + 2.5 * w1 + vec2f(t * 1.2, -t * 2.4)),
        fbm(flowUV + 2.5 * w1 + vec2f(-t * 0.9, -t * 2.0))
    );

    return fbm(flowUV * 2.0 + 3.0 * w2);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let v = input.vProgress; // 0.0 = nozzle root, 1.0 = trail tip
    let u = input.vUV.x;     // 0.0 .. 1.0 across ribbon width (0.5 = center spine)
    let t = uniforms.uTime;
    let turbo = uniforms.uTurboK;

    // View Angle and Volumetric Fresnel Density
    let viewDir = normalize(uniforms.cameraPos - input.vWorldPos);
    let N       = normalize(input.vNormal);
    let NdotV   = abs(dot(N, viewDir));
    let fresnel = pow(1.0 - NdotV, 1.5);

    // Cross-ribbon center distance (0 at center line, 1 at edges)
    let centerDist = abs(u - 0.5) * 2.0;

    // Flow speed of the trailing plasma
    let streamSpeed = 12.0 + turbo * 20.0;

    // ══════════════════════════════════════════════════════════════════════
    // 1. Fluidic Flame Tendrils
    // ══════════════════════════════════════════════════════════════════
    let flame = flameNoise(vec2f(u * 2.0, v * 1.6), t, streamSpeed);

    // Subtle spine filament
    let spineStreak = sin(u * 6.28318 - v * 16.0 + t * 24.0) * 0.5 + 0.5;
    let spineRibbon = pow(spineStreak, 4.0) * (1.0 - v * 0.6);

    // ══════════════════════════════════════════════════════════════════
    // 2. Controlled Center Core (Clean & Non-Glaring)
    // ══════════════════════════════════════════════════════════════════
    let coreLine = smoothstep(0.70, 0.0, centerDist);
    let throatGlow = smoothstep(0.20, 0.0, v) * 0.8;

    // ══════════════════════════════════════════════════════════════════
    // 3. Balanced Color Composition (Pleasing, Elegant Electric Blue)
    // ══════════════════════════════════════════════════════════════════
    // Soft White Core
    let colWhite = vec3f(1.0, 1.0, 1.0) * (pow(coreLine, 2.8) * 1.35 + throatGlow * 1.2);

    // Radiant Cyan/Blue Flame Body
    let colFlame = uniforms.uFlameColor * (coreLine * 1.6 + flame * 1.8 + spineRibbon * 1.4);

    // Deep Cobalt/Violet Edge Tone
    let colEdge = uniforms.uEdgeColor * (fresnel * 1.3 + (1.0 - coreLine) * 1.0);

    let totalRgb = (colWhite + colFlame + colEdge) * uniforms.uIntensity * (0.95 + turbo * 0.45);

    // ══════════════════════════════════════════════════════════════════
    // 4. Swift & Organic Dissipation at Tail
    // ══════════════════════════════════════════════════════════════════
    let edgeErosion = smoothstep(0.10, 0.65, flame + (1.0 - centerDist) * 0.5);
    // Smooth quadratic fade out along trail
    let tailFade = pow(v, 1.6);
    
    let alpha = clamp(
        (coreLine * 0.85 + flame * 0.75 + throatGlow * 0.6 + fresnel * 0.35)
        * edgeErosion
        * (1.0 - tailFade)
        * uniforms.uIntensity,
        0.0,
        1.0
    );

    if (alpha < 0.005) {
        discard;
    }

    fragmentOutputs.color = vec4f(totalRgb, alpha);
}
