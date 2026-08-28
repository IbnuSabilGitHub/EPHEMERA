// Jet Booster Exhaust Plume & Shock Diamonds — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// AAA rendering model:
//   A) 3-octave FBM combustion turbulence (vs. single-term sine)
//   B) True 2D Mach diamonds: axial × azimuthal standing wave crosshatch
//   C) Volumetric radial density gradient (hot dense core → thin turbulent rim)
//   D) Nozzle caustic hotspot — the 5000 K throat right at the exit plane
//   E) Fresnel rim glow with proper NdotV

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
    let v = input.vProgress; // 0.0 = nozzle, 1.0 = tip
    let u = input.vUV.x;
    let t = uniforms.uTime;

    // ── A) Fresnel Rim Glow ───────────────────────────────────────────────────
    let viewDir = normalize(uniforms.cameraPos - input.vWorldPos);
    let N       = normalize(input.vNormal);
    let NdotV   = abs(dot(N, viewDir));
    let fresnel = pow(1.0 - NdotV, 2.2);   // steeper than before for sharper rim

    // ── B) 3-Octave FBM Combustion Turbulence ────────────────────────────────
    //
    // Three prime-frequency oscillators at different temporal/spatial rates.
    // The sum is NOT normalized, so at constructive peaks you get bright
    // combustion flares — that is intentional; real combustion is non-uniform.
    let fbm1 = sin(t * 65.0  + v * 32.0 + u * 12.566) * 0.12;
    let fbm2 = sin(t * 113.0 + v * 61.0 + u * 21.991) * 0.07;
    let fbm3 = sin(t * 41.0  + v * 19.0 + u *  5.341) * 0.09;
    let turbulence = 1.0 + fbm1 + fbm2 + fbm3;   // 0.72 .. 1.28 range

    // ── C) 2D Mach Shock Diamonds ─────────────────────────────────────────────
    //
    // Real Mach diamonds are 2D lozenges formed by the intersection of:
    //   - Axial standing waves (compression along the flow axis)
    //   - Azimuthal standing waves (radial symmetry breaking)
    // Multiplying the two patterns gives diamond-shaped nodes, not plain rings.
    //
    // Speed: axial wave moves with the exhaust gas; azimuthal wave is nearly
    // stationary (it's a boundary effect). Different advection speeds →
    // the pattern "rolls" instead of purely translating.
    let shockAxial   = sin(v * 26.0  - t * 48.0) * 0.5 + 0.5;
    let shockAzimu   = sin(u * 18.85 + v * 9.0 - t * 18.0) * 0.5 + 0.5;
    let shockDiamond = pow(shockAxial, 5.0) * pow(shockAzimu, 2.5)
                     * (1.0 - smoothstep(0.0, 0.88, v));

    // ── D) Volumetric Radial Density ─────────────────────────────────────────
    //
    // The core of a jet exhaust is optically dense — photons scatter many times
    // before escaping, producing a bright glowing column. The outer shear layer
    // is thin and turbulent. We approximate volumetric scattering with a power
    // falloff on the Fresnel-derived 'edge' term and a separate hot-core term.
    //
    // NdotV ≈ 0 → grazing angle → we're looking through the thin rim.
    // NdotV ≈ 1 → face-on → looking through the dense core.
    let coreDensity  = pow(NdotV, 0.7);          // dense at center, falls off at edge
    let rimDensity   = pow(1.0 - NdotV, 1.5);   // thin at center, bright at edge

    // ── E) Nozzle Caustic Hotspot ─────────────────────────────────────────────
    //
    // The nozzle exit plane is the hottest zone (~5000 K plasma). A bright flare
    // there anchors the eye and sells the "superheated" read. It decays quickly
    // along v so it doesn't wash out the shock diamonds downstream.
    let throatFlare = pow(smoothstep(0.35, 0.0, v), 2.0) * 3.2 * uniforms.uTurboK;

    // ── F) Combine — three additive layers ───────────────────────────────────
    //
    // coreIntensity: driven by progress falloff (fades toward tip), amplified by
    //                shock diamonds and the FBM turbulence.
    // outerFlame:    driven by the Fresnel rim, alive at the edge where the hot
    //                gas interfaces with cold ambient air.
    // edgeScatter:   a faint chromatic fringe from Rayleigh-ish scattering at
    //                the outermost boundary.
    let coreIntensity = pow(1.0 - v, 1.4) * (1.0 + shockDiamond * 3.2) * turbulence
                      * coreDensity;
    let outerFlame    = rimDensity * 0.9 * (1.0 - smoothstep(0.60, 1.0, v));
    let edgeScatter   = fresnel * 1.6 * outerFlame;

    let colorCore  = uniforms.uCoreColor  * (coreIntensity * 2.5 + shockDiamond * 4.2 + throatFlare);
    let colorFlame = uniforms.uFlameColor * (coreIntensity * 1.6 + outerFlame * 1.8);
    let colorEdge  = uniforms.uEdgeColor  * (edgeScatter + fresnel * 0.8);

    var finalRgb = (colorCore + colorFlame + colorEdge) * uniforms.uIntensity;

    // Soft tip fade — the plume dissipates, not clips
    let tailFade = smoothstep(1.0, 0.70, v);
    let alpha = clamp(
        (coreIntensity * 0.80 + outerFlame * 0.65 + shockDiamond * 0.35)
        * tailFade * uniforms.uIntensity,
        0.0, 1.0
    );

    fragmentOutputs.color = vec4f(finalRgb, alpha);
}
