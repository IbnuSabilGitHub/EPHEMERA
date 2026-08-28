// Arcane Back Sigil & Stasis Focus Nodes — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Procedural sacred geometry:
//   - Concentric counter-rotating runic tracks
//   - 8-point celestial starburst mandala
//   - Aperture iris blades expanding with throttle
//   - Incandescent HDR core with bloom punch

varying vUV: vec2f;
varying vWorldPos: vec3f;

uniform uTime: f32;
uniform uIntensity: f32;
uniform uTurboK: f32;
uniform uAlpha: f32;
uniform uCoreColor: vec3f;
uniform uFlameColor: vec3f;
uniform uEdgeColor: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let uv = input.vUV;
    let p = (uv - vec2f(0.5, 0.5)) * 2.0; // -1 .. 1
    let r = length(p);
    if (r > 1.05) {
        discard;
    }

    let a = atan2(p.y, p.x);
    let t = uniforms.uTime;
    let turbo = uniforms.uTurboK;
    let spinSpeed = 0.8 + turbo * 2.4;

    // ── 1. Outer Runic Ring (r ~ 0.82 .. 0.96) ───────────────────────────
    let outerBand = smoothstep(0.80, 0.84, r) * (1.0 - smoothstep(0.92, 0.98, r));
    let outerRotA = a + t * spinSpeed * 0.5;
    // 12-point runic notches & glyph notches
    let outerGlyphs = sin(outerRotA * 12.0) * sin(outerRotA * 36.0 + r * 20.0);
    let outerRuneGlow = outerBand * (0.6 + 0.4 * smoothstep(0.2, 0.8, outerGlyphs));

    // ── 2. Middle Celestial Mandala (r ~ 0.50 .. 0.78) ────────────────────
    let midBand = smoothstep(0.48, 0.54, r) * (1.0 - smoothstep(0.74, 0.80, r));
    let midRotA = a - t * spinSpeed * 0.75;
    // 8-point star rays & interconnected arcs
    let starRays = pow(abs(cos(midRotA * 4.0)), 6.0) + pow(abs(sin(midRotA * 4.0)), 6.0);
    let midRings = sin(r * 62.83 - t * 6.0) * 0.5 + 0.5;
    let midMandala = midBand * (starRays * 0.8 + midRings * 0.4);

    // ── 3. Inner Stasis Aperture Iris (r ~ 0.18 .. 0.46) ─────────────────
    let irisOpen = 0.12 + turbo * 0.18;
    let irisBand = smoothstep(irisOpen, irisOpen + 0.06, r) * (1.0 - smoothstep(0.42, 0.48, r));
    let irisRotA = a + t * spinSpeed * 1.2;
    // Hexagonal / 6-blade aperture iris
    let blades = abs(cos(irisRotA * 3.0 + r * 15.0));
    let irisGlow = irisBand * (0.7 + 0.6 * pow(blades, 3.0));

    // ── 4. Core Solar Singularity Spark (r < 0.22) ────────────────────────
    let coreGlow = pow(1.0 - clamp(r / 0.26, 0.0, 1.0), 3.0) * (1.5 + turbo * 3.5);

    // ── 5. Color Composition & HDR Bloom ──────────────────────────────────
    let totalShape = outerRuneGlow * 1.6 + midMandala * 2.0 + irisGlow * 2.4 + coreGlow * 3.2;
    
    let col = uniforms.uCoreColor * (coreGlow * 2.8 + irisGlow * 1.2)
            + uniforms.uFlameColor * (midMandala * 2.2 + outerRuneGlow * 1.5)
            + uniforms.uEdgeColor * (outerBand * 1.8 + starRays * 0.8);

    let hdrBoost = 1.4 + turbo * 2.2;
    let finalRgb = col * totalShape * uniforms.uIntensity * hdrBoost;
    let finalAlpha = clamp(totalShape * uniforms.uAlpha * (0.6 + turbo * 0.4), 0.0, 1.0);

    if (finalAlpha < 0.005) {
        discard;
    }

    fragmentOutputs.color = vec4f(finalRgb, finalAlpha);
}
