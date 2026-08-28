// Arcane Solar-Plasma Plume & Chiral Filaments — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// AAA Arcane Rendering Model:
//   A) Twin Helical Chiral Filaments: Braided ribbons of pure energy wrapping the plume core
//   B) 2D Mach Shock Diamonds with Sacred Harmonic Resonances
//   C) Prismatic Ionization Sheath (Chromatic spectral dispersion at the plasma boundary)
//   D) Solar Cinders & Micro-Crystalline Star Glints traveling with supersonic gas
//   E) Nozzle Caustic Throat Mandala
//   F) Fresnel Rim Glow with Volumetric Depth Scattering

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

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let v = input.vProgress; // 0.0 = nozzle throat, 1.0 = exhaust tail
    let u = input.vUV.x;
    let t = uniforms.uTime;
    let turbo = uniforms.uTurboK;

    // ── A) Fresnel Rim Glow & Volumetric Density ─────────────────────────────
    let viewDir = normalize(uniforms.cameraPos - input.vWorldPos);
    let N       = normalize(input.vNormal);
    let NdotV   = abs(dot(N, viewDir));
    let fresnel = pow(1.0 - NdotV, 2.4);   // Crisp edge definition

    let coreDensity = pow(NdotV, 0.65);
    let rimDensity  = pow(1.0 - NdotV, 1.6);

    // ── B) 3-Octave FBM Combustion Turbulence ────────────────────────────────
    let fbm1 = sin(t * 65.0  + v * 32.0 + u * 12.566) * 0.12;
    let fbm2 = sin(t * 113.0 + v * 61.0 + u * 21.991) * 0.07;
    let fbm3 = sin(t * 41.0  + v * 19.0 + u *  5.341) * 0.09;
    let turbulence = 1.0 + fbm1 + fbm2 + fbm3;

    // ── C) Twin Helical Chiral Energy Filaments ──────────────────────────────
    // Two counter-twisting ribbons of compressed arcane plasma wrapping the core
    let filamentSpeed = 16.0 + turbo * 32.0;
    let strand1 = sin(u * 6.28318 * 2.0 - v * 18.0 + t * filamentSpeed);
    let strand2 = sin(u * 6.28318 * 2.0 + v * 18.0 - t * filamentSpeed);
    let filaments = (pow(abs(strand1), 8.0) + pow(abs(strand2), 8.0))
                  * (1.0 - smoothstep(0.1, 0.95, v)) * (0.8 + turbo * 1.5);

    // ── D) 2D Mach Shock Diamonds with Harmonic Resonance ────────────────────
    let shockAxial   = sin(v * 28.0  - t * 52.0) * 0.5 + 0.5;
    let shockAzimu   = sin(u * 18.85 + v * 9.0 - t * 18.0) * 0.5 + 0.5;
    let shockDiamond = pow(shockAxial, 5.0) * pow(shockAzimu, 2.5)
                     * (1.0 - smoothstep(0.0, 0.88, v));

    // ── E) Solar Cinders & Star Glints ────────────────────────────────────────
    // High-frequency procedural sparkles moving swiftly downstream
    let sparkU = fract(u * 18.0 + v * 6.0 + sin(u * 30.0 + t * 40.0));
    let sparkV = fract(v * 12.0 - t * 45.0);
    let glint  = pow(clamp(1.0 - length(vec2f(sparkU - 0.5, sparkV - 0.5)) * 3.5, 0.0, 1.0), 5.0)
               * (0.5 + turbo * 2.5) * (1.0 - v);

    // ── F) Nozzle Caustic Throat Mandala ─────────────────────────────────────
    let throatFlare = pow(smoothstep(0.35, 0.0, v), 2.2) * (2.8 + turbo * 4.5);

    // ── G) Layer Composition & Prismatic Ionization ──────────────────────────
    let coreIntensity = pow(1.0 - v, 1.35) * (1.0 + shockDiamond * 3.5 + filaments * 1.8) * turbulence
                      * coreDensity;
    let outerFlame    = rimDensity * 0.95 * (1.0 - smoothstep(0.65, 1.0, v));
    let edgeScatter   = fresnel * 1.8 * outerFlame;

    // Prismatic chromatic separation on the outer ionization sheath
    let colCore  = uniforms.uCoreColor  * (coreIntensity * 2.6 + shockDiamond * 4.5 + throatFlare + glint * 4.0);
    let colFlame = uniforms.uFlameColor * (coreIntensity * 1.6 + outerFlame * 2.0 + filaments * 2.5);
    let colEdge  = uniforms.uEdgeColor  * (edgeScatter + fresnel * 1.1 + filaments * 0.8);

    let hdrFactor = 1.0 + turbo * 0.6;
    var finalRgb = (colCore + colFlame + colEdge) * uniforms.uIntensity * hdrFactor;

    // Soft tip fade — plume dissipates naturally into mountain air
    let tailFade = smoothstep(1.0, 0.68, v);
    let alpha = clamp(
        (coreIntensity * 0.95 + outerFlame * 0.85 + edgeScatter * 1.4 + shockDiamond * 0.8 + glint + throatFlare * 0.4)
        * (1.0 - tailFade)
        * uniforms.uIntensity,
        0.0,
        1.0
    );

    if (alpha < 0.005) {
        discard;
    }

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}
