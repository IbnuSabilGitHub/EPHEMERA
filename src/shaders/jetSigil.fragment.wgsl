// Arcane Frost Sigil — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Recreates the authentic Frost Arcane Magic Circle:
//   - Central stylized 6-fold dendritic snowflake with incandescent white core and electric blue rim glow
//   - Inner concentric runic ring with authentic mystical cipher inscriptions
//   - 4 cardinal mini-diamond glyphs on the inner ring
//   - Outer concentric runic ring with dense ancient celestial inscriptions
//   - 4 large radiant crystal diamonds extending through the outer ring at 45-degree offsets
//   - Multi-tone HDR bloom and skin-reactive elemental tinting

varying vUV: vec2f;
varying vWorldPos: vec3f;

uniform uTime: f32;
uniform uIntensity: f32;
uniform uTurboK: f32;
uniform uAlpha: f32;
uniform uCoreColor: vec3f;
uniform uFlameColor: vec3f;
uniform uEdgeColor: vec3f;

// ── Distance to Line Segment ──────────────────────────────────────────────────
fn segDist(p: vec2f, a: vec2f, b: vec2f) -> f32 {
    let pa = p - a;
    let ba = b - a;
    let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
}

// ── Distance to Rotated Diamond (Rhombus) ─────────────────────────────────────
fn diamondSDF(p: vec2f, center: vec2f, angle: f32, w: f32, h: f32) -> f32 {
    let cp = p - center;
    let cosA = cos(-angle);
    let sinA = sin(-angle);
    let rotP = vec2f(cp.x * cosA - cp.y * sinA, cp.x * sinA + cp.y * cosA);
    let q = abs(rotP);
    return (q.x / w + q.y / h) - 1.0;
}

// ── 6-Fold Dendritic Snowflake SDF ───────────────────────────────────────────
fn snowflakeSDF(p: vec2f) -> f32 {
    let angle = 3.14159265 / 3.0; // 60 deg
    var a = atan2(p.y, p.x) + angle * 0.5;
    let sector = floor(a / angle);
    let aFold = a - sector * angle - angle * 0.5;
    let len = length(p);
    let q = vec2f(cos(aFold), abs(sin(aFold))) * len;

    // Central circular/hexagonal hub
    var d = length(p) - 0.065;

    // Main dendritic stem extending along the ray
    let stem = segDist(q, vec2f(0.0, 0.0), vec2f(0.33, 0.0)) - 0.028;
    d = min(d, stem);

    // Inner primary diagonal branch (60 deg from stem)
    let b1 = segDist(q, vec2f(0.13, 0.0), vec2f(0.19, 0.075)) - 0.022;
    d = min(d, b1);

    // Outer secondary diagonal branch
    let b2 = segDist(q, vec2f(0.23, 0.0), vec2f(0.295, 0.082)) - 0.020;
    d = min(d, b2);

    // Terminal fork tip prongs
    let fork = segDist(q, vec2f(0.32, 0.0), vec2f(0.355, 0.045)) - 0.016;
    d = min(d, fork);

    return d;
}

// ── Procedural Arcane Cipher / Rune Generator ────────────────────────────────
fn runeGlyph(uv: vec2f, cellId: f32) -> f32 {
    let p = uv * 2.0 - vec2f(1.0, 1.0); // -1..1 in character cell
    if (abs(p.x) > 0.85 || abs(p.y) > 0.85) {
        return 0.0;
    }

    // Pseudo-random seed per character cell
    let rnd1 = fract(sin(cellId * 127.1 + 311.7) * 43758.5453);
    let rnd2 = fract(sin(cellId * 269.5 + 183.3) * 43758.5453);
    let rnd3 = fract(sin(cellId * 419.2 + 371.9) * 43758.5453);

    // Vertical spine stroke
    let spineX = (rnd1 - 0.5) * 0.4;
    var d = abs(p.x - spineX) - 0.07;

    // Cross bars / ticks
    let bar1Y = (rnd2 - 0.5) * 0.7;
    let bar1 = max(abs(p.y - bar1Y) - 0.065, abs(p.x) - 0.7);
    d = min(d, bar1);

    // Diagonal glyph stroke
    let diagSign = select(-1.0, 1.0, rnd3 > 0.5);
    let diag = abs((p.x - spineX) + (p.y - bar1Y) * diagSign) * 0.707 - 0.065;
    if (rnd3 > 0.3) {
        d = min(d, diag);
    }

    return smoothstep(0.06, 0.0, d);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;
    let p = (uv - vec2f(0.5, 0.5)) * 2.0; // -1 .. 1
    let r = length(p);
    if (r > 1.15) {
        discard;
    }

    let a = atan2(p.y, p.x);
    let t = uniforms.uTime;
    let turbo = uniforms.uTurboK;
    let spinSpeed = 0.25 + turbo * 0.85;

    // ══════════════════════════════════════════════════════════════════════
    // 1. Central 6-Fold Snowflake Icon
    // ══════════════════════════════════════════════════════════════════════
    // Subtle breathing pulse in scale
    let pulseScale = 1.0 + sin(t * 3.0) * 0.03 + turbo * 0.08;
    let pSnowflake = p / pulseScale;
    let dSnow = snowflakeSDF(pSnowflake);

    // Solid glowing white-hot core
    let snowCore = smoothstep(0.012, -0.012, dSnow);
    // Vibrant electric blue rim outline
    let snowRim = exp(-abs(dSnow) * 38.0) * 1.8;
    // Outer atmospheric aura
    let snowAura = exp(-max(0.0, dSnow) * 12.0) * 0.65;

    // ══════════════════════════════════════════════════════════════════════
    // 2. Inner Runic Ring & 4 Cardinal Diamonds (r ~ 0.44 .. 0.58)
    // ══════════════════════════════════════════════════════════════════════
    let innerRingIn  = exp(-abs(r - 0.44) * 90.0) * 1.5;
    let innerRingOut = exp(-abs(r - 0.58) * 90.0) * 1.5;
    let innerRingLines = innerRingIn + innerRingOut;

    // Runes inside inner ring (counter-clockwise rotation)
    let innerRotA = fract((a - t * spinSpeed * 0.6) / 6.2831853);
    let innerCellCount = 28.0;
    let innerCellU = innerRotA * innerCellCount;
    let innerCellId = floor(innerCellU);
    let innerLocalU = fract(innerCellU);
    let innerLocalV = clamp((r - 0.44) / (0.58 - 0.44), 0.0, 1.0);
    let innerInBand = smoothstep(0.445, 0.46, r) * (1.0 - smoothstep(0.56, 0.575, r));
    let innerRunes = runeGlyph(vec2f(innerLocalU, innerLocalV), innerCellId) * innerInBand * 1.6;

    // 4 Cardinal Mini-Diamonds on inner ring (at 0, 90, 180, 270 deg)
    var innerDiamonds = 0.0;
    for (var i = 0; i < 4; i++) {
        let angI = f32(i) * (3.14159265 * 0.5);
        let center = vec2f(cos(angI), sin(angI)) * 0.51;
        let dDiam = diamondSDF(p, center, angI, 0.038, 0.065);
        let diamCore = smoothstep(0.008, -0.008, dDiam);
        let diamGlow = exp(-abs(dDiam) * 40.0) * 1.4;
        innerDiamonds = max(innerDiamonds, diamCore * 2.0 + diamGlow);
    }

    // ══════════════════════════════════════════════════════════════════════
    // 3. Outer Runic Ring & 4 Large Radiant Focus Crystals (r ~ 0.70 .. 0.90)
    // ══════════════════════════════════════════════════════════════════════
    let outerRingIn  = exp(-abs(r - 0.70) * 80.0) * 1.6;
    let outerRingOut = exp(-abs(r - 0.88) * 80.0) * 1.6;
    let outerRingLines = outerRingIn + outerRingOut;

    // Runes inside outer ring (clockwise rotation)
    let outerRotA = fract((a + t * spinSpeed * 0.4) / 6.2831853);
    let outerCellCount = 44.0;
    let outerCellU = outerRotA * outerCellCount;
    let outerCellId = floor(outerCellU) + 100.0;
    let outerLocalU = fract(outerCellU);
    let outerLocalV = clamp((r - 0.70) / (0.88 - 0.70), 0.0, 1.0);
    let outerInBand = smoothstep(0.705, 0.725, r) * (1.0 - smoothstep(0.855, 0.875, r));
    let outerRunes = runeGlyph(vec2f(outerLocalU, outerLocalV), outerCellId) * outerInBand * 1.7;

    // 4 Large Radiant Diamonds at 45-degree diagonal points (45, 135, 225, 315 deg)
    var outerDiamondsCore = 0.0;
    var outerDiamondsRim  = 0.0;
    for (var j = 0; j < 4; j++) {
        let angJ = f32(j) * (3.14159265 * 0.5) + (3.14159265 * 0.25);
        let centerJ = vec2f(cos(angJ), sin(angJ)) * 0.79;
        let dDiamL = diamondSDF(p, centerJ, angJ, 0.075, 0.155);
        let coreL = smoothstep(0.010, -0.010, dDiamL);
        let rimL  = exp(-abs(dDiamL) * 32.0) * 1.6;
        outerDiamondsCore = max(outerDiamondsCore, coreL);
        outerDiamondsRim  = max(outerDiamondsRim, rimL);
    }

    // ══════════════════════════════════════════════════════════════════════
    // 4. Multi-Layer Arcane Color Composition
    // ══════════════════════════════════════════════════════════════════════
    // White Core Elements: Snowflake interior, Diamond centers
    let whiteIntensity = (snowCore * 2.8 + outerDiamondsCore * 2.6 + innerDiamonds * 1.8) * (1.0 + turbo * 1.5);
    let whiteLight = vec3f(1.0, 1.0, 1.0) * whiteIntensity;

    // Vibrant Arcane Flame Color Elements: Snowflake outline, Runic texts, Rings, Diamond rims
    let flameShapes = snowRim * 1.6 + innerRunes * 1.8 + outerRunes * 1.9 + innerRingLines * 1.3 + outerRingLines * 1.4 + outerDiamondsRim * 1.8;
    let flameLight = uniforms.uFlameColor * (flameShapes * (1.8 + turbo * 1.8));

    // Deep Edge Aura / Ambient Haze
    let edgeAura = snowAura * 1.2 + (innerInBand * 0.4 + outerInBand * 0.45) * 1.2;
    let edgeLight = uniforms.uEdgeColor * (edgeAura * (1.4 + turbo * 1.2));

    let totalRgb = (whiteLight + flameLight + edgeLight) * uniforms.uIntensity;

    // Alpha channel computation
    let totalShape = snowCore + snowRim * 0.8 + innerRunes + outerRunes + innerRingLines * 0.8 + outerRingLines * 0.8 + outerDiamondsCore + outerDiamondsRim * 0.6 + snowAura * 0.5;
    let finalAlpha = clamp(totalShape * uniforms.uAlpha * (0.75 + turbo * 0.35), 0.0, 1.0);

    if (finalAlpha < 0.005) {
        discard;
    }

    fragmentOutputs.color = vec4f(totalRgb, finalAlpha);
}
