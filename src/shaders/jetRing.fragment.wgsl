// Jet Booster Shockwave Rings — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// AAA upgrade: iridescent chromatic dispersion + Fabry-Pérot interference fringes.
//
// Real supersonic shockwave rings exhibit thin-film iridescence at the gas boundary —
// the shock front acts as a partial reflector and produces constructive/destructive
// interference at different wavelengths (different radii). This separates R/G/B
// into slightly offset annuli, giving the ring a prismatic quality.

varying vUV: vec2f;
varying vAlpha: f32;

uniform uColor: vec3f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    // Center is (0.5, 0.5). d: 0 at center, 1 at boundary.
    let coord = input.vUV - vec2f(0.5, 0.5);
    let d     = length(coord) * 2.0;

    // ── Chromatic Dispersion ──────────────────────────────────────────────────
    //
    // Each channel's ring peaks at a slightly different radius — R is the
    // outermost (longest wavelength, least refracted), B is innermost.
    // The 0.028 offset produces a visible prismatic split at normal ring sizes
    // without making the fringing look like a bug.
    let ringR = smoothstep(0.56, 0.76, d) * (1.0 - smoothstep(0.80, 0.98, d));
    let ringG = smoothstep(0.59, 0.80, d) * (1.0 - smoothstep(0.84, 1.01, d));
    let ringB = smoothstep(0.62, 0.84, d) * (1.0 - smoothstep(0.88, 1.04, d));

    // ── Fabry-Pérot Interference Fringes ─────────────────────────────────────
    //
    // Interference along the ring band itself — varies with azimuthal angle.
    // ang * frequency sets how many bright/dark arcs appear around the ring;
    // 14 gives diamond-node spacing that reads well at typical ring diameters.
    // d * 36 adds radial ripples so the band isn't a perfectly flat strip.
    let ang    = atan2(coord.y, coord.x);
    let fringe = sin(ang * 14.0 + d * 36.0) * 0.20 + 0.80;  // 0.60..1.00

    // ── HDR Color Composition ─────────────────────────────────────────────────
    //
    // Each channel is tinted by the skin palette color but shifted by the
    // dispersion offset. The brightness factor (2.4 + peak * 3.0) lets the ring
    // punch through bloom in HDR — the shockwave should look incandescent at
    // the moment of formation, not just a translucent hoop.
    let brightness = 2.4 + ringG * 3.0;
    let col = vec3f(
        uniforms.uColor.r * ringR,
        uniforms.uColor.g * ringG,
        uniforms.uColor.b * ringB
    ) * brightness * fringe;

    // Alpha: green channel is the reference — determines overall visibility.
    let alpha = ringG * input.vAlpha;

    fragmentOutputs.color = vec4f(col, alpha);
}
