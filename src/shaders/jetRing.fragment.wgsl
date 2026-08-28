// Arcane Supersonic Shockwave Rings — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// AAA Sacred Geometry & Iridescent Dispersion:
//   - 12-point harmonic starburst interference
//   - Chromatic Fabry-Pérot dispersion across R/G/B wavelength bands
//   - Incandescent HDR burst at shock boundary

varying vUV: vec2f;
varying vAlpha: f32;

uniform uColor: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    // Center is (0.5, 0.5). d: 0 at center, 1 at outer perimeter
    let coord = input.vUV - vec2f(0.5, 0.5);
    let d     = length(coord) * 2.0;

    if (d > 1.05 || d < 0.35) {
        discard;
    }

    // ── Chromatic Dispersion Wavelength Bands ────────────────────────────────
    let ringR = smoothstep(0.54, 0.74, d) * (1.0 - smoothstep(0.78, 0.98, d));
    let ringG = smoothstep(0.58, 0.78, d) * (1.0 - smoothstep(0.82, 1.01, d));
    let ringB = smoothstep(0.62, 0.82, d) * (1.0 - smoothstep(0.86, 1.04, d));

    // ── Sacred Geometry Harmonics (12-point mandala interference) ────────────
    let ang    = atan2(coord.y, coord.x);
    let star12 = pow(abs(cos(ang * 6.0)), 6.0) * 0.40;
    let ripples = sin(ang * 12.0 + d * 42.0) * 0.22;
    let fringe = 0.75 + star12 + ripples;

    // ── HDR Color Composition ─────────────────────────────────────────────────
    let brightness = 2.8 + ringG * 3.5;
    let col = vec3f(
        uniforms.uColor.r * ringR * (1.0 + star12 * 1.5),
        uniforms.uColor.g * ringG,
        uniforms.uColor.b * ringB * (1.0 + ripples * 0.8)
    ) * brightness * fringe;

    let alpha = clamp(ringG * input.vAlpha * (0.8 + star12), 0.0, 1.0);

    if (alpha < 0.005) {
        discard;
    }

    fragmentOutputs.color = vec4f(col, alpha);
}
