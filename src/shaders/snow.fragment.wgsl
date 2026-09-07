// -----------------------------------------------------------------------------
// The snow material.
//
// Normals arrive from four independent sources and have to be combined in the
// right order or the surface stops holding together:
//
//   macro     baked landform gradient        tens of metres â†’ ~1 m
//   fine      analytic sastrugi and ripples  ~2 m â†’ ~10 cm
//   detail    tiled generated grain map      ~10 cm â†’ ~5 mm
//   deform    the terrain state buffer       whatever the player carved
//
// Macro and fine and deform are all *heightfield gradients* in world space, so
// they add as slopes before ever becoming a normal. Only the detail map is a
// tangent-space normal, and it is folded in last with reoriented normal mapping.
// Adding normals instead of slopes is the classic way to lose the landform under
// the detail.
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowTerrain>
#include<snowDeform>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vHeightUV: vec2f;
varying vViewDist: f32;
varying vSpacing: f32;

// ------------------------------------------------------------------ textures
var heightTex: texture_2d<f32>;
var heightTexSampler: sampler;
var auxTex: texture_2d<f32>;
var auxTexSampler: sampler;
var detailTex: texture_2d<f32>;
var detailTexSampler: sampler;
var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;
var deformTex: texture_2d<f32>;
var deformTexSampler: sampler;

// ------------------------------------------------------------------ uniforms
uniform cameraPos: vec3f;
uniform sunDir: vec3f;
/// Direct solar irradiance at the ground, already atmospherically extinguished
/// and in the same units the sky LUT stores radiance in.
uniform sunRadiance: vec3f;

uniform shR: array<vec4f, 9>;

uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
/// Per cascade: (depth range in metres, ortho width in metres, unused, unused).
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;

uniform windAngle: f32;
uniform sastrugiAmp: f32;
uniform detailStrength: f32;
uniform glintIntensity: f32;
uniform glintGrazing: f32;
uniform sssStrength: f32;
uniform sssRadius: f32;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;

uniform worldOrigin: vec2f;
uniform worldSize: f32;

uniform deformCenter: vec2f;
uniform deformSize: f32;
uniform deformTexel: f32;
uniform deformDepthScale: f32;

uniform ambientIntensity: f32;
uniform debugMode: f32;
uniform screenSize: vec2f;
uniform u_time: f32;
uniform u_windDir: vec2f;
uniform u_windIntensity: f32;

// T20: Curl Noise untuk arah aliran (Wind Veins)
fn curlNoise(p: vec2f) -> vec2f { 
    let eps = 0.001;
    let n = vec2f(
        fbmd(p + vec2f(0.0, eps), 2, 2.13, 0.52).x - fbmd(p - vec2f(0.0, eps), 2, 2.13, 0.52).x,
        fbmd(p + vec2f(eps, 0.0), 2, 2.13, 0.52).x - fbmd(p - vec2f(eps, 0.0), 2, 2.13, 0.52).x
    );
    return vec2f(n.y, -n.x) / (2.0 * eps);
}

// Discrete cell bubble sampler: calculates crisp circular gas inclusions with glowing total-internal-reflection rims
// Returns vec2f(coreIntensity, rimGlint)
fn sampleBubbleCell(p: vec2f, scale: f32, threshold: f32, radiusBase: f32) -> vec2f {
    let gridPos = p * scale;
    let cell = floor(gridPos);
    let fractPos = fract(gridPos);
    let h2 = hash22(cell);
    if (h2.x < threshold) {
        return vec2f(0.0, 0.0);
    }
    // Sub-cell center offset with slight jitter
    let center = vec2f(0.2, 0.2) + h2 * 0.6;
    let dist = length(fractPos - center);
    let r = radiusBase * (0.55 + 0.80 * hash11(cell.x * 17.3 + cell.y * 31.7));
    if (dist > r) {
        return vec2f(0.0, 0.0);
    }
    let normDist = dist / r;
    // Total internal reflection creates a bright silvery border rim around the gas pocket
    let rim = smoothstep(0.40, 0.95, normDist);
    let core = 1.0 - smoothstep(0.0, 0.85, normDist);
    return vec2f(core * 0.55 + rim * 0.90, rim);
}

// Spell lights. See `lib/spellLights.wgsl`; zero-count on almost every frame.
uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

// The cascade projection and PCSS selection live in a shared include, because
// the character material has to run the byte-identical lookup â€” the Y-flip
// convention and the receiver-plane gradient are exactly the sort of thing that
// two copies would quietly disagree about.
#include<snowShadowLookup>

// -----------------------------------------------------------------------------

/// Diagnostic: how far the depth map and the receiver disagree, in metres.
///
/// Projects exactly as `sampleCascadeTex` does â€” same normal offset, same
/// cascade selection â€” but takes the single centre tap and returns
/// (stored - receiver) scaled to world metres. Near zero means the two passes
/// are describing the same surface and any remaining artefact is a bias or
/// filter question. Hundreds of metres means they are not, and no amount of
/// bias tuning is going to help.
fn shadowMapDelta(world: vec3f, geoN: vec3f, viewDist: f32) -> f32 {
    let sp = uniforms.cascadeSplits;
    var m = uniforms.cascadeMatrices[2];
    var params = uniforms.cascadeParams[2];
    var idx = 2;
    if (viewDist < sp.x) { m = uniforms.cascadeMatrices[0]; params = uniforms.cascadeParams[0]; idx = 0; }
    else if (viewDist < sp.y) { m = uniforms.cascadeMatrices[1]; params = uniforms.cascadeParams[1]; idx = 1; }

    let lf = -uniforms.sunDir;
    let lr = normalize(cross(vec3f(0.0, 1.0, 0.0), lf));
    let nl3 = vec3f(dot(geoN, lr), dot(geoN, cross(lf, lr)), dot(geoN, lf));
    let sinL = sqrt(clamp(1.0 - nl3.z * nl3.z, 0.0, 1.0));
    let biased = world + geoN * (params.y * uniforms.shadowTexel * 1.5 * max(sinL, 0.2));

    let clip = m * vec4f(biased, 1.0);
    let ndc = clip.xyz / clip.w;
    // 1e9 flags "this point is not inside the cascade at all".
    if (any(abs(ndc.xy) > vec2f(1.0)) || ndc.z < 0.0 || ndc.z > 1.0) { return 1e9; }

    let uv = vec2f(ndc.x * 0.5 + 0.5, 0.5 + ndc.y * 0.5);
    var d = 0.0;
    if (idx == 0) { d = textureSampleLevel(cascade0, cascade0Sampler, uv, 0.0).r; }
    else if (idx == 1) { d = textureSampleLevel(cascade1, cascade1Sampler, uv, 0.0).r; }
    else { d = textureSampleLevel(cascade2, cascade2Sampler, uv, 0.0).r; }

    return (d - ndc.z) * params.x;
}

/// Unpack a two-channel tangent-space normal.
fn unpackN(rg: vec2f) -> vec3f {
    let xy = rg * 2.0 - 1.0;
    return vec3f(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
}

/// Triplanar detail-normal fetch. Snow on a steep rock face has no sensible
/// planar projection, and stretching the grain up a 60-degree slope is instantly
/// legible as a smear.
///
/// Gradients are passed in rather than taken here: every call site sits behind a
/// footprint test, and WGSL forbids implicit-derivative sampling under
/// non-uniform control flow. Explicit gradients keep full mip filtering â€” which
/// this absolutely needs, since the whole point of the fade-in is anti-aliasing.
fn detailNormal(
    world: vec3f, N: vec3f, scale: f32, blendSteep: f32,
    ddxW: vec3f, ddyW: vec3f
) -> vec3f {
    var n = unpackN(textureSampleGrad(
        detailTex, detailTexSampler, world.xz * scale,
        ddxW.xz * scale, ddyW.xz * scale
    ).xy);

    if (blendSteep > 0.01) {
        let a = unpackN(textureSampleGrad(
            detailTex, detailTexSampler, world.xy * scale,
            ddxW.xy * scale, ddyW.xy * scale
        ).xy);
        let b = unpackN(textureSampleGrad(
            detailTex, detailTexSampler, world.zy * scale,
            ddxW.zy * scale, ddyW.zy * scale
        ).xy);
        let w = abs(N);
        let sum = w.x + w.y + w.z;
        n = normalize(mix(n, (a * w.z + b * w.x + n * w.y) / sum, blendSteep));
    }
    return n;
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let viewDist = input.vViewDist;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;

    // World-space size of this pixel â€” drives every filtering decision below.
    // Taken once here, in uniform control flow, and threaded down to the texture
    // fetches that sit behind footprint tests.
    let ddxW = dpdx(world);
    let ddyW = dpdy(world);
    let footprint = max(length(vec2f(length(ddxW.xz), length(ddyW.xz))), 1e-4);

    // The *narrow* axis of that footprint, which is a very different number.
    //
    // At grazing incidence a pixel's world footprint is a long thin sliver: one
    // axis blows up while the other stays small. `footprint` above averages the
    // two, so simply tilting the camera down towards the horizon inflates it by
    // an order of magnitude â€” and anything keyed off it fades out, even though
    // the surface is no further away and is still perfectly resolvable across the
    // sliver's short axis. For the natural detail layers that trade is fine and
    // deliberate. For carved snow it is not: it means the trail changes shape
    // when you move the camera and not the player, which reads as a bug because
    // it is one. This is the same reasoning anisotropic texture filtering runs on.
    let footprintMin = max(min(length(ddxW.xz), length(ddyW.xz)), 1e-4);

    // ---------------------------------------------------------------- slopes
    let aux = textureSampleLevel(auxTex, auxTexSampler, input.vHeightUV, 0.0);
    let hTexSample = textureSampleLevel(heightTex, heightTexSampler, input.vHeightUV, 0.0);
    let lakeIceMask = hTexSample.b; // 0..1 lake ice mask baked into heightTex
    var grad = aux.xy;
    let rockMask = aux.z;
    let exposure = aux.w;

    let fine = terrainFineFiltered(
        world.xz, uniforms.windAngle, exposure, uniforms.sastrugiAmp, footprint
    );
    grad += fine.yz;

    // ------------------------------------------------------------ deformation
    // Depression, displaced berm mass and compression, written by feet, the
    // surf wake and every spell. Read here so lighting responds to carved snow
    // exactly as it does to natural relief.
    var compression = 0.0;
    var iceAmount = 0.0;
    var deformDepth = 0.0;
    var deformBerm = 0.0;

    let dWeight = deformFalloff(world.xz, uniforms.deformCenter, uniforms.deformSize);
    if (dWeight > 0.001) {
        let dUV = deformUV(world.xz, uniforms.deformSize);
        let c = textureSampleLevel(deformTex, deformTexSampler, dUV, 0.0);

        // Gradient of (berm - depression), by central difference.
        //
        // The step *widens with the pixel* rather than being fixed at two texels
        // behind a distance fade. Two texels differenced at 30 m is a normal
        // sampled far below the pixel's own footprint, so it aliases. Fading it
        // out fixes the aliasing but stops the trail existing about fifteen
        // metres out, and a run should be visible from across the field.
        //
        // Widening the baseline is the better answer: it is the low-pass filter
        // the fade was standing in for. The difference stays bounded while the
        // divisor grows, so the gradient rolls off smoothly with distance instead
        // of being switched off, and the trail survives as a tonal line long
        // after it has stopped being a shape.
        //
        // Keyed to the narrow footprint axis, so the width tracks how far away the
        // snow is and not how obliquely it is being looked at.
        let step = max(uniforms.deformTexel * 2.0, footprintMin * 1.4);
        let eUV = step / uniforms.deformSize;

        let dxA = textureSampleLevel(deformTex, deformTexSampler, dUV + vec2f(eUV, 0.0), 0.0);
        let dxB = textureSampleLevel(deformTex, deformTexSampler, dUV - vec2f(eUV, 0.0), 0.0);
        let dzA = textureSampleLevel(deformTex, deformTexSampler, dUV + vec2f(0.0, eUV), 0.0);
        let dzB = textureSampleLevel(deformTex, deformTexSampler, dUV - vec2f(0.0, eUV), 0.0);
        let sx = (dxA.g - dxA.r) - (dxB.g - dxB.r);
        let sz = (dzA.g - dzA.r) - (dzB.g - dzB.r);

        // The four neighbours are already fetched, so blending them into the
        // state channels once the pixel is wider than a texel costs nothing and
        // stops a distant trail breaking into a dotted line.
        let wide = clamp(footprintMin / (uniforms.deformTexel * 4.0), 0.0, 1.0) * 0.8;
        let df = mix(c, (c + dxA + dxB + dzA + dzB) * 0.2, wide);

        let noIce = 1.0 - lakeIceMask;
        deformDepth = df.r * dWeight * noIce;
        deformBerm = df.g * dWeight * noIce;
        compression = clamp(df.b, 0.0, 1.0) * dWeight * noIce;
        iceAmount = clamp(df.a, 0.0, 1.0) * dWeight;

        let skateScratch = clamp(df.a, 0.0, 1.0) * dWeight;
        grad += vec2f(sx, sz) / (2.0 * step) * uniforms.deformDepthScale * dWeight * (noIce + skateScratch * 2.5);
    }


    var N = normalFromGradient(grad);

    // The surface the *depth pass* rendered: macro landform, the analytic fine
    // layer and carved snow, but nothing finer. The shading normal below picks up
    // three tiled grain scales on top of this, and biasing the shadow lookup
    // against that would describe a surface orders of magnitude higher in
    // frequency than the one in the depth map â€” the offset would point off in a
    // different direction on every pixel and reintroduce the noise it exists to
    // remove.
    let geoN = N;

    // ---------------------------------------------------------- detail normals
    // Three tiling scales, each faded by footprint so the finest only exists
    // when it is actually resolvable, and cross-faded so no scale ever pops in.
    let steep = smoothstep(0.55, 0.9, 1.0 - N.y);
    if (uniforms.detailStrength > 0.001) {
        var acc = vec3f(0.0, 0.0, 1.0);

        let f0 = 1.0 - smoothstep(0.004, 0.02, footprint);
        if (f0 > 0.001) {
            let d = detailNormal(world, N, 7.5, steep, ddxW, ddyW);
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f0));
        }
        let f1 = 1.0 - smoothstep(0.02, 0.12, footprint);
        if (f1 > 0.001) {
            let d = detailNormal(world, N, 1.7, steep, ddxW, ddyW);
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f1 * 0.85));
        }
        let f2 = 1.0 - smoothstep(0.1, 0.7, footprint);
        if (f2 > 0.001) {
            let d = detailNormal(world, N, 0.31, steep, ddxW, ddyW);
            acc = blendNormalRNM(acc, mix(vec3f(0.0, 0.0, 1.0), d, f2 * 0.6));
        }

        // Lift the tangent-space result onto the geometric normal.
        let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(N.y) > 0.99);
        let T = normalize(cross(up, N));
        let B = cross(N, T);
        let s = uniforms.detailStrength * mix(1.0, 0.45, compression) * (1.0 - lakeIceMask * 0.95);
        N = normalize(N + (T * acc.x + B * acc.y) * s);
    }

    // ── Lake Ice: Micro Surface Ripple & Organic Freeze Wavelets ────────────────
    // Natural lake ice does not freeze into a sterile, optically flat mirror; wind
    // currents, freezing tension, and thermal contraction create multi-scale ripples:
    // 1. Broad wind-stretched freeze swells (macro waves, λ ~ 18-30m aligned with wind)
    // 2. Medium thermal contraction ripples & tension ridges (λ ~ 3-6m)
    // 3. High-frequency micro-crystalline facet glaze (λ ~ 0.4-0.8m)
    if (lakeIceMask > 0.001) {
        // Wind-aligned coordinate space: stretch waves along the wind direction
        let cosW = cos(uniforms.windAngle);
        let sinW = sin(uniforms.windAngle);
        // Rotate world.xz to wind-aligned frame: (parallel, perpendicular)
        let windAlignedXZ = vec2f(
            world.x * cosW + world.z * sinW,
            -world.x * sinW + world.z * cosW
        );

        // 1. Macro wind-freeze swells: elongated along wind axis (stretched 2.2x in parallel)
        let macroUV = vec2f(windAlignedXZ.x * 0.035, windAlignedXZ.y * 0.080);
        let macroDerivRot = fbmd(macroUV, 2, 2.15, 0.48).yz;
        // Transform derivative back to world space
        let macroSlope = vec2f(
            macroDerivRot.x * cosW - macroDerivRot.y * sinW,
            macroDerivRot.x * sinW + macroDerivRot.y * cosW
        ) * 0.028;

        // 2. Medium thermal tension ripples: isotropic undulating freeze lines (streamlined 1-octave)
        let medUV = world.xz * 0.22;
        let medDeriv = noised(medUV).yz * 0.018;

        // 3. High-frequency crystalline surface grain: fine micro-glaze that sparkles at grazing angles (streamlined 1-octave)
        let microUV = world.xz * 1.65;
        let microDeriv = noised(microUV).yz * 0.007;

        // Modulate ripple amplitude: near shoreline is more disturbed by snow drifts,
        // deep center exhibits calmer, broader glassy swells
        let shoreRoughnessMod = mix(1.25, 0.75, smoothstep(0.15, 0.75, lakeIceMask));
        let totalSlope = (macroSlope + medDeriv + microDeriv) * shoreRoughnessMod;

        // Construct perturbed ripple normal
        let rippleN = normalize(vec3f(-totalSlope.x, 1.0, -totalSlope.y));

        // Blend onto the geometric surface normal:
        // Ice is predominantly sleek and reflective, but gently undulating
        let glassN = normalize(mix(geoN, rippleN, 0.48));
        N = normalize(mix(N, glassN, lakeIceMask * 0.96));
    }

    let cavity = textureSampleGrad(
        detailTex, detailTexSampler, world.xz * 1.7,
        ddxW.xz * 1.7, ddyW.xz * 1.7
    ).z;

    // ------------------------------------------------------------- material
    // Snow albedo sits in a narrow, high, slightly blue band. It is never 1.0:
    // pushing albedo to white is what produces the blown-out clipped highlights
    // that read as "untextured white blob" rather than as snow.
    var albedo = vec3f(0.855, 0.885, 0.945);
    var roughness = 0.62;
    var f0 = vec3f(0.028);
    var thickness = 1.0; // 1 = deep drift, 0 = thin crust

    // Compressed snow: denser, darker, tighter specular, scatters less.
    albedo = mix(albedo, vec3f(0.62, 0.665, 0.755), compression * 0.85);
    roughness = mix(roughness, 0.34, compression);
    thickness = mix(thickness, 0.35, compression);

    // Refrozen ice / Lake ice: clear, deep cyan-blue crystalline ice dominating the lake.
    let totalIceMask = clamp(max(iceAmount, lakeIceMask), 0.0, 1.0);
    if (totalIceMask > 0.001) {
        // --- [Surface Layer] Micro crystal veins directly on the surface glaze
        let crackUV = world.xz * 0.32;
        let crackNoise = abs(fbmd(crackUV, 3, 2.15, 0.52).x);
        let cracks = smoothstep(0.012, 0.05, crackNoise);

        // Base cyan-blue ice bed with crystal veins
        let deepIceColor   = vec3f(0.08, 0.22, 0.38);
        let crackIceColor  = vec3f(0.68, 0.84, 0.93);
        var iceBaseColor   = mix(deepIceColor, crackIceColor, (1.0 - cracks) * 0.75);

        // High Ice Dominance: lake is predominantly clear ice, snow stays near shoreline
        let iceBlend = smoothstep(0.015, 0.18, totalIceMask);
        albedo = mix(albedo, iceBaseColor, iceBlend * 0.96);
        roughness = mix(roughness, 0.022, totalIceMask);
        f0 = mix(f0, vec3f(0.072, 0.082, 0.092), totalIceMask);
        thickness = mix(thickness, 0.04, totalIceMask);

        // ── Frozen Lake Interior Parallax Features ───────────────────────────
        // Only evaluate subterranean lake features when on the actual lake (lakeIceMask > 0.001).
        // Refrozen spell ice outside the lake skips this entire block!
        if (lakeIceMask > 0.001) {
            // Light entering ice (n ≈ 1.309) bends according to Snell's law.
            // As view angles change, subterranean features shift along the refracted sightline.
            let etaIce: f32 = 0.7639; // 1.0 / 1.309 (refractive index of glacial ice)
            var refrRay = refract(-V, N, etaIce);
            if (length(refrRay) < 0.01) {
                refrRay = -vec3f(V.x * 0.5, 0.866, V.z * 0.5);
            }
            let refrStep = refrRay.xz / max(abs(refrRay.y), 0.18);

            // ── [Depth Layer 1] Sunken Rocky Shoreline & Caustic Translucency ──
            // Gated strictly to shallow shoreline margins (lakeIceMask 0.02 .. 0.75).
            // Deep central lake ice (lakeIceMask >= 0.75) skips this entire layer!
            let shallowShoreMask = smoothstep(0.02, 0.18, lakeIceMask) * (1.0 - smoothstep(0.38, 0.75, lakeIceMask));
            if (shallowShoreMask > 0.001) {
                let bedDepth = mix(0.10, 2.30, smoothstep(0.02, 0.70, lakeIceMask));
                let bedUV = world.xz + refrStep * bedDepth;

                // 1. Mountain bedrock mass extending into lake (from baked aux texture)
                let bedHeightUV = (bedUV - uniforms.worldOrigin) / uniforms.worldSize;
                let bedAux = textureSampleLevel(auxTex, auxTexSampler, bedHeightUV, 0.0);
                let mountainBedrock = bedAux.z;

                // 2. Fast procedural boulder / rock field (replaces heavy 9-iteration rockField loop)
                let bedRockNoise = noise2(bedUV * 0.18) * 0.5 + 0.5;
                let rockDominance = clamp(mountainBedrock * 1.3 + bedRockNoise * 0.45, 0.0, 1.0);

                // 3. Crisp rounded river pebbles and cobblestones scattered on bed
                let pebbleScale = 3.6;
                let pebbleCell = floor(bedUV * pebbleScale);
                let pebbleFract = fract(bedUV * pebbleScale) - 0.5;
                let pebbleDist = length(pebbleFract);
                let pebbleH = hash21(pebbleCell);
                let pebbleMask = smoothstep(0.46, 0.15, pebbleDist);

                // Wet stone color palette (granite, basalt, slate, quartzite)
                let stoneDarkSlate = vec3f(0.065, 0.095, 0.135);
                let stoneGranite   = vec3f(0.145, 0.190, 0.245);
                let stoneQuartz    = vec3f(0.240, 0.310, 0.380);
                var stoneCol = mix(stoneDarkSlate, stoneGranite, pebbleH);
                stoneCol = mix(stoneCol, stoneQuartz, smoothstep(0.82, 0.98, pebbleH));

                // 4. Fine sub-surface sand & glacial silt
                let siltNoise = noise2(bedUV * 2.4) * 0.5 + 0.5;
                let siltCol = mix(vec3f(0.042, 0.075, 0.115), vec3f(0.082, 0.125, 0.175), siltNoise);

                // 5. Composite lakebed albedo (wet bedrock + boulders + pebbles + sand)
                var bedAlbedo = mix(siltCol, stoneCol, pebbleMask * 0.85);
                let slabColor = mix(vec3f(0.11, 0.16, 0.22), vec3f(0.19, 0.25, 0.32), noise2(bedUV * 1.2) * 0.5 + 0.5);
                bedAlbedo = mix(bedAlbedo, slabColor, rockDominance);

                // 6. Shallow water caustics (sunlight refracted onto stones)
                let causticUV = bedUV * 1.5;
                let c1 = noise2(causticUV * 3.2);
                let c2 = noise2(causticUV * 4.5 + vec2f(2.4, -1.9));
                let causticSparkle = pow(clamp(c1 * c2 * 0.5 + 0.5, 0.0, 1.0), 3.5) * 2.2;
                let shallowCaustic = causticSparkle * smoothstep(0.55, 0.08, lakeIceMask) * max(dot(geoN, L), 0.0);
                bedAlbedo += vec3f(0.14, 0.24, 0.32) * shallowCaustic;

                // 7. Beer-Lambert two-way optical path absorption through ice/water
                let opticalPath = bedDepth * (1.0 + 1.0 / max(abs(refrRay.y), 0.18));
                let waterTransmission = exp(-opticalPath * vec3f(1.65, 0.55, 0.22));
                let visibleBed = bedAlbedo * waterTransmission;

                // Mix shallow shoreline bed into albedo
                albedo = mix(albedo, visibleBed, shallowShoreMask * 0.92);
            }

            // Sub-surface depth: deep water absorption at center
            let deepWaterColor = vec3f(0.035, 0.125, 0.240);
            let deepWaterMask = smoothstep(0.28, 0.80, lakeIceMask);
            albedo = mix(albedo, deepWaterColor, deepWaterMask * 0.75);

            // ── [Depth Layer 2] Deep Tectonic Freeze Cracks (Internal Faults, Depth ~0.70m)
            // Gated: only computed on solid central lake ice (lakeIceMask > 0.45)
            if (lakeIceMask > 0.45) {
                let crackDepth = 0.70 * lakeIceMask;
                let freezeUV = (world.xz + refrStep * crackDepth) * 0.018;
                let freezeCrackRaw = abs(fbmd(freezeUV, 2, 2.8, 0.45).x);
                let freezeCrack = (1.0 - smoothstep(0.0, 0.055, freezeCrackRaw)) * smoothstep(0.48, 0.85, lakeIceMask);

                let freezeCrackColor = vec3f(0.78, 0.91, 1.00);
                albedo  = mix(albedo, freezeCrackColor, freezeCrack * 0.70);
                roughness = mix(roughness, 0.55, freezeCrack * 0.65);
                f0 = mix(f0, vec3f(0.028), freezeCrack * 0.5);
            }

            // ── [Depth Layer 3] Discrete Cell Air Bubbles & Methane Chimney Stacks ───
            // Gated: only computed where ice is sufficiently deep (lakeIceMask > 0.28)
            if (lakeIceMask > 0.28) {
                let ventClusters = smoothstep(0.35, 0.72, noise2(world.xz * 0.042) * 0.5 + 0.5);

                // 1. Shallow micro-bubble crust
                let bPos1 = world.xz + refrStep * (0.12 * lakeIceMask);
                let bubble1 = sampleBubbleCell(bPos1, 14.5, 0.72, 0.24);

                // 2. Mid-stratum spherical bubbles
                let bPos2 = world.xz + refrStep * (0.36 * lakeIceMask);
                let bubble2 = sampleBubbleCell(bPos2, 7.5, 0.76, 0.28);

                // 3. Deep methane pancake reservoirs
                let bPos3 = world.xz + refrStep * (0.78 * lakeIceMask);
                let bubble3 = sampleBubbleCell(bPos3, 3.4, 0.82 - ventClusters * 0.15, 0.34);

                let bubbleMask = smoothstep(0.30, 0.85, lakeIceMask);
                let bubbleInterior = (bubble1.x * 0.45 + bubble2.x * 0.70 + bubble3.x * 0.85 * (0.4 + 0.6 * ventClusters)) * bubbleMask;
                let bubbleRimGlint  = (bubble1.y * 0.35 + bubble2.y * 0.65 + bubble3.y * 0.90) * bubbleMask;

                let bubbleCoreColor = vec3f(0.82, 0.92, 0.98);
                let bubbleRimColor  = vec3f(0.96, 0.98, 1.00);
                let compositeBubbleCol = mix(bubbleCoreColor, bubbleRimColor, bubbleRimGlint);
                albedo    = mix(albedo, compositeBubbleCol, clamp(bubbleInterior * 0.82, 0.0, 1.0));
                roughness = mix(roughness, 0.28, clamp(bubbleInterior * 0.65, 0.0, 1.0));
            }
        }

        // ── Aesthetic Wind-Swept Shoreline Snow Tongues ───────────────────────
        // Soft, organic plumes of wind-driven snow resting on top of the glassy cyan ice margin.
        if (lakeIceMask > 0.001) {
            let cosW = cos(uniforms.windAngle);
            let sinW = sin(uniforms.windAngle);
            let windAlignedShore = vec2f(
                world.x * cosW + world.z * sinW,
                -world.x * sinW + world.z * cosW
            );
            let tongueUV = vec2f(windAlignedShore.x * 0.08, windAlignedShore.y * 0.24);
            let tongueNoise = noise2(tongueUV) * 0.5 + 0.5;

            // Snow plumes feather gracefully across the margin (lakeIceMask 0.02 .. 0.55)
            let tongueThreshold = mix(0.22, 0.78, lakeIceMask);
            let snowTongue = smoothstep(tongueThreshold - 0.12, tongueThreshold + 0.12, tongueNoise) *
                             (1.0 - smoothstep(0.06, 0.58, lakeIceMask));

            let snowPowderColor = vec3f(0.865, 0.895, 0.950);
            albedo = mix(albedo, snowPowderColor, snowTongue * 0.85);
            roughness = mix(roughness, 0.58, snowTongue * 0.80);
        }

        // Faint micro-frost lines on central ice, stronger snow drift dusting near shore edges
        let frost      = noise2(world.xz * 18.0) * 0.5 + 0.5;
        let shoreDrift = (1.0 - smoothstep(0.15, 0.85, totalIceMask));
        let frostMask  = (smoothstep(0.78, 0.92, frost) * 0.25 + shoreDrift * 0.75) * totalIceMask;
        roughness = mix(roughness, 0.42, frostMask * 0.6);
        albedo    = mix(albedo, vec3f(0.88, 0.92, 0.96), frostMask * 0.5);

        // --- [5] Shoreline rim: bright glassy highlight at snow-ice transition edge
        // The rim is the thin strip of exposed compressed ice right at the border.
        var rimMask = smoothstep(0.35, 0.52, totalIceMask) * (1.0 - smoothstep(0.52, 0.70, totalIceMask));
        rimMask *= lakeIceMask; // only on actual lake, not refrozen snow tracks
        let rimColor = vec3f(0.82, 0.93, 1.00);
        albedo    = mix(albedo, rimColor,         rimMask * 0.55);
        roughness = mix(roughness, 0.012,         rimMask * 0.80); // extra glassy at rim
        f0        = mix(f0, vec3f(0.10, 0.11, 0.12), rimMask * 0.70);

        // --- [NEW] Crystalline Ice Fracture & Blade Cut Shading ---
        // Instead of a flat glaring chalky white streak, cracks have:
        // 1. Refractive inner depth moat: subtle dark edge around crack gives 3D penetration depth
        // 2. Subsurface scattering halo: translucent icy cerulean blue diffusing into lake
        // 3. High-frequency procedural crystal micro-facets for razor-sharp jagged edges
        // 4. Subtle bright cyan-white crystalline core (natural crystal highlights)
        if (iceAmount > 0.003) {
            // High-frequency crystal facet noise for razor-sharp dendritic edges
            let crystalNoise = noise2(world.xz * 34.0) * 0.5 + 0.5;
            let veinJitter = (noise2(world.xz * 14.0) - 0.5) * 0.05;
            let modulatedIce = clamp(iceAmount + veinJitter * smoothstep(0.01, 0.12, iceAmount), 0.0, 1.0);

            // 1. Refractive inner depth moat: dark absorption edge gives 3D volume into ice sheet
            let depthMoat = smoothstep(0.003, 0.030, modulatedIce) * (1.0 - smoothstep(0.030, 0.16, modulatedIce));
            let deepSeamColor = vec3f(0.04, 0.12, 0.22);
            albedo = mix(albedo, deepSeamColor, depthMoat * 0.65);

            // 2. Subsurface scattering halo (translucent icy cerulean blue)
            let haloMask = smoothstep(0.015, 0.10, modulatedIce);
            let haloColor = vec3f(0.32, 0.58, 0.78);
            albedo = mix(albedo, haloColor, haloMask * 0.70);

            // 3. Razor-sharp crystalline core (natural crystal facets, not flat chalky white)
            let coreIntensity = modulatedIce * (0.65 + 0.70 * crystalNoise);
            let coreMask = smoothstep(0.07, 0.26, coreIntensity);
            let coreColor = mix(vec3f(0.72, 0.86, 0.95), vec3f(0.85, 0.94, 0.99), crystalNoise);
            albedo = mix(albedo, coreColor, coreMask * 0.85);

            // Micro-roughness & specular: glassy halo, crystalline facet core
            let targetRoughness = mix(0.06, 0.36, coreMask);
            roughness = mix(roughness, targetRoughness, haloMask);
            f0 = mix(f0, vec3f(0.065, 0.075, 0.085), coreMask * 0.55);
        }
    }



    // Exposed rock. Snow keeps its grip on the flatter faces, so the mask is
    // gated by slope rather than applied flat.
    let rockExposed = rockMask * smoothstep(0.32, 0.66, 1.0 - N.y);
    if (rockExposed > 0.001) {
        let rn = noise2(world.xz * 2.3) * 0.5 + 0.5;
        let rockCol = mix(vec3f(0.055, 0.058, 0.068), vec3f(0.115, 0.112, 0.118), rn);
        albedo = mix(albedo, rockCol, rockExposed);
        roughness = mix(roughness, 0.85, rockExposed);
        thickness = mix(thickness, 0.0, rockExposed);
    }

    // --- carved-snow surface state -----------------------------------------
    // Freshly displaced mass is the opposite of trodden snow: it has just been
    // broken up and thrown, so it is loose, bright and rough. Without this the
    // berms shade identically to the trench and the whole trail flattens into
    // one grey smear.
    //
    // Both numbers here must not make carved snow *less blue*, which is the one
    // axis this material cannot afford to lose. Drain the cool cast out of a
    // heavily worked patch and it reads as bare ground even while its luminance
    // goes up â€” a warm-grey patch surrounded by blue-white snow is not snow.
    //
    //  1. The loose colour was a *whiter* white â€” B/R 1.078 against snow's 1.105
    //     â€” so brightening toward it desaturated. It is now brighter than snow in
    //     every channel and very slightly bluer, which is also the truer answer:
    //     freshly broken snow has more surface per unit volume and scatters more,
    //     and snow's scattering is what its blue comes from.
    //  2. Roughness at 0.78 cut the ambient sky specular, through both the
    //     roughness-dependent Fresnel and a blurrier mip. That term is one of the
    //     bluest things in the frame, and a berm loses it exactly where the eye
    //     is comparing it against snow that still has it. Loose snow is still
    //     rougher than packed â€” it should be â€” just not by enough to strip the
    //     sky out of it.
    if (deformBerm > 0.002) {
        let loose = clamp(deformBerm * 5.0, 0.0, 1.0);
        albedo = mix(albedo, vec3f(0.895, 0.920, 0.965), loose * 0.55);
        roughness = mix(roughness, 0.78, loose * 0.7);
        thickness = mix(thickness, 1.0, loose * 0.6);
        // Broken snow has crystal faces pointing everywhere, which is where the
        // chunky granular read at a trail edge actually comes from.
        let chunk = noise2(world.xz * 34.0) * 0.5 + 0.5;
        albedo *= 1.0 - loose * 0.10 * chunk;
    }

    // Micro-occlusion in the grain crevices, and stronger in carved edges. See
    // the note where this is applied, at the bottom: it scales the whole
    // radiance, not the ambient, and it carries a blue shift with it.
    //
    // Analytic only, deliberately. A snow field is the worst possible content
    // for a screen-space occlusion pass: an open, smooth, high-albedo surface
    // viewed at grazing angles, so the estimator has almost no real occluders to
    // find and what it returns is dominated by its own view-dependent bias â€” a
    // broad, soft darkening keyed to distance from the camera, which slides
    // across the ground when the camera moves and nothing else does.
    var ao = mix(1.0, cavity, 0.35 * (1.0 - smoothstep(0.02, 0.25, footprint)))
           * (1.0 - clamp(deformDepth * 1.9, 0.0, 1.0) * 0.38);

    // ------------------------------------------------------------- lighting
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);

    // Stable per-pixel rotation for the shadow filter. IGN over pixel coords is
    // exactly the noise TAA is built to resolve.
    let pix = input.position.xy;
    let noiseRot = ign(pix) * 6.28318530718;

    var shadow = 1.0;
    if (NdotL > -0.35) {
        shadow = sunShadow(world, geoN, viewDist, noiseRot);
    }

    let sunRadiance = uniforms.sunRadiance;
    const INV_PI: f32 = 0.31830988618;

    // --- direct diffuse, wrapped -------------------------------------------
    // Snow's mean free path is millimetres, so light wraps well past the
    // geometric terminator. This is why snow shadow edges are soft even where
    // the shadow map is pin sharp.
    let wrapAmount = mix(0.62, 0.15, max(compression, rockExposed));
    let diff = wrapDiffuse(NdotL, wrapAmount);
    var direct = albedo * INV_PI * sunRadiance * diff * shadow;

    // --- subsurface --------------------------------------------------------
    let sss = snowSubsurface(
        N, L, V, sunRadiance, thickness,
        uniforms.sssStrength * (1.0 - rockExposed), uniforms.sssRadius
    );
    // Only partly shadowed: scattered light arrives through the snow, so a
    // shadowed drift lip still glows. Killing this with the shadow term is what
    // makes shadowed snow go flat and grey.
    direct += sss * albedo * mix(0.42, 1.0, shadow);

    // --- direct specular ---------------------------------------------------
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);
        let D = distributionGGX(NdotH, roughness);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, roughness);
        let F = fresnelSchlick(VdotH, f0);
        direct += sunRadiance * D * Vis * F * NdotL * shadow;
    }

    // --- Lake ice: sun mirror reflection -----------------------------------
    // GGX at roughness 0.022 produces a lobe so narrow the sun only reflects
    // from near-perfect mirror angles. This second pass widens the lobe to
    // 0.04-0.08 with a boosted F0, creating the visible sun-streak seen on
    // real frozen lakes even when the camera is not at the perfect reflex angle.
    if (lakeIceMask > 0.05 && NdotL > 0.0) {
        let lakeMirrorRoughness = mix(0.08, 0.04, lakeIceMask);
        let lakeMirrorF0        = vec3f(0.15, 0.16, 0.18);
        let H_s   = normalize(V + L);
        let NdotH_s = clamp(dot(N, H_s), 0.0, 1.0);
        let VdotH_s = clamp(dot(V, H_s), 0.0, 1.0);
        let D_s   = distributionGGX(NdotH_s, lakeMirrorRoughness);
        let Vis_s = visSmithGGXCorrelated(NdotV, NdotL, lakeMirrorRoughness);
        let F_s   = fresnelSchlick(VdotH_s, lakeMirrorF0);
        direct += sunRadiance * D_s * Vis_s * F_s * NdotL * shadow * lakeIceMask * 1.4;
    }

    // --- cloud shadows (Caustic Snow Shader) --------------------------------
    // speed up time multiplier from 0.003 to 0.05 so motion is obvious
    let cloudUV = world.xz / 400.0 + uniforms.u_time * 0.05 * uniforms.u_windDir;
    // Normalize fbmd output (-1..1) to (0..1)
    let cloud1 = fbmd(cloudUV, 3, 2.0, 0.5).x * 0.5 + 0.5;
    let cloud2 = fbmd(cloudUV * 2.1 + vec2f(7.3, 7.3), 2, 2.0, 0.5).x * 0.5 + 0.5;
    // Map the combined noise to a shadow mask (0 = shadow, 1 = sun)
    let cloudMask = smoothstep(0.15, 0.5, cloud1 * cloud2);
    // Darken direct light drastically in shadowed areas (down to 20%)
    let cloudShadow = mix(0.2, 1.0, cloudMask);
    direct *= cloudShadow;

    // --- ambient -----------------------------------------------------------
    // Sky irradiance from SH. Strongly blue by construction, which is the other
    // half of the warm-light / cool-shadow split that sells snow.
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Snow bounces onto itself: a huge, bright, near-white surround. Without a
    // bounce term the troughs go far too dark for a material with 0.85 albedo.
    let bounceUp = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
                * uniforms.ambientIntensity * 0.28 * bounceUp * albedo;
    
    // Also dim ambient light slightly under clouds so shadowed snow doesn't glow too blue
    irradiance *= mix(0.6, 1.0, cloudMask);

    var ambient = albedo * INV_PI * irradiance;

    // Ambient specular from the sky, at a roughness-selected mip.
    let R = reflect(-V, N);
    let mip = sqrt(roughness) * 6.0;
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(R), mip).rgb;
    let Fr = fresnelSchlickRough(NdotV, f0, roughness);
    // Boost sky reflection on ice even more â€” glassy mirror picks up more sky
    ambient += skyRefl * Fr * uniforms.ambientIntensity * mix(1.0, 3.8, totalIceMask);

    var color = direct + ambient;

    // --- T20 Wind Veins ----------------------------------------------------
    if (uniforms.u_windIntensity > 0.001) {
        let flowUV = world.xz * 0.05 + uniforms.u_time * 0.02;
        let flow = curlNoise(flowUV);
        let windLine = abs(sin(dot(flow, world.xz * 0.1) * 6.28));
        let veinMask = smoothstep(0.95, 1.0, windLine) * 0.06;
        color += vec3f(0.9, 0.95, 1.0) * veinMask * uniforms.u_windIntensity;
    }

    // --- spell light -------------------------------------------------------
    // Same wrapped diffuse and the same transmission lobe the sun drives, so a
    // ribbon of lit water lying across a berm glows *through* the crest instead
    // of merely putting a bright patch on the near face. That through-scatter is
    // the whole reason the term is here rather than being a stock point light.
    //
    // The occlusion below scales this along with everything else: a spell casting
    // into an open field and a spell casting into the bottom of its own crater
    // are lighting very different amounts of visible snow.
    if (uniforms.spellLightCount > 0.5) {
        color += spellLighting(
            world, N, V, albedo, thickness,
            uniforms.sssStrength * (1.0 - rockExposed), uniforms.sssRadius,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );

        // Specular reflections of spell lights on glossy ice sheets
        let combinedIceSurface = clamp(max(iceAmount, lakeIceMask), 0.0, 1.0);
        if (combinedIceSurface > 0.003) {
            let iceSpec = spellLightingSurface(
                world, N, V, vec3f(0.0), f0, roughness, 0.05,
                uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
            );
            color += iceSpec * (1.0 - rockExposed) * combinedIceSurface;
        }
    }

    // --- glints ------------------------------------------------------------
    // Last, and added as radiance rather than modulated into the BRDF, because
    // a glint is a specular highlight from a crystal facet that the shading
    // normal does not represent.
    if (uniforms.glintIntensity > 0.001 && rockExposed < 0.5) {
        // T17: Prismatic Sparkle Field
        // 3 offset sampling for chromatic aberration on ice crystals
        let glintUV = world.xz;
        let glintUV_r = glintUV + vec2f(0.002, 0.0);
        let glintUV_b = glintUV - vec2f(0.002, 0.0);
        
        let glintR = snowGlints(glintUV_r, N, V, L, footprint, uniforms.glintIntensity, uniforms.glintGrazing);
        let glintG = snowGlints(glintUV,   N, V, L, footprint, uniforms.glintIntensity, uniforms.glintGrazing);
        let glintB = snowGlints(glintUV_b, N, V, L, footprint, uniforms.glintIntensity, uniforms.glintGrazing);

        let prismaticGlint = vec3f(glintR, glintG, glintB);
        // Gate: hanya aktif saat sunElevation rendah (sunDir.y kecil)
        let prismaticFactor = smoothstep(0.3, 0.1, uniforms.sunDir.y);
        
        let finalGlint = mix(vec3f(glintG), prismaticGlint, prismaticFactor);
        
        color += sunRadiance * finalGlint * shadow * (1.0 - iceAmount * 0.6) * 0.55;
    }

    // ---- occlusion, applied last and to everything -------------------------
    //
    // Two rules, the same two the surf wake's fragment shader carries. Both are
    // about hue rather than brightness.
    //
    //  1. It scales the *finished radiance*, not the ambient. The textbook says
    //     occlusion darkens ambient and leaves direct light alone, and in this
    //     scene that is actively wrong: the ambient is where all the blue lives â€”
    //     the sky is strongly blue-shifted by construction â€” and the sun is a
    //     13-degree beam at roughly 17:13:6. Attenuating one and not the other
    //     does not darken a surface, it re-weights a cool source against a warm
    //     one. A trench floor at 40% ambient and 100% sun is not a dark trench,
    //     it is a *brown* trench, and it lands there because AgX stops rolling
    //     saturation off half a stop below its shoulder.
    //
    //  2. Wherever it does darken, it goes blue in proportion. Light reaching
    //     into a hollow in snow has scattered through snow to get there, and snow
    //     absorbs red over any appreciable path â€” which is why a real snow cave
    //     is blue and not grey. The tint is the same `deepTint` the subsurface
    //     term uses, and tying it to the darkening rather than to `deformDepth`
    //     means the two can never drift apart.
    let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - ao) * 0.95);
    color *= ao * caveTint;

    // ------------------------------------------------------- aerial perspective
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sunRadiance,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ------------------------------------------------------------------ debug
    if (uniforms.debugMode > 0.5) {
        if (uniforms.debugMode < 1.5) {
            // Depression and berm are metres and berms are the shallower of the
            // two, so both are scaled to fill the range rather than shown raw â€”
            // otherwise the channel that matters most reads as black.
            color = vec3f(deformDepth * 2.5, deformBerm * 5.0, compression * 0.6);
        } else if (uniforms.debugMode < 2.5) {
            color = N * 0.5 + 0.5;
        } else if (uniforms.debugMode < 3.5) {
            color = vec3f(viewDist / 400.0);
        } else if (uniforms.debugMode > 4.5 && uniforms.debugMode < 5.5) {
            // Pixel footprint, log-scaled: green ~1 cm, yellow ~10 cm, red ~1 m.
            // Every detail fade in this shader is keyed off this value, so being
            // able to see it directly turns "why is there no detail here" from a
            // guess into a reading.
            let lf = log2(footprint);
            color = vec3f(
                clamp((lf + 3.3) / 3.3, 0.0, 1.0),
                clamp(1.0 - abs(lf + 4.6) / 2.0, 0.0, 1.0),
                clamp(-(lf + 5.0) / 2.0, 0.0, 1.0)
            );
        } else if (uniforms.debugMode > 5.5 && uniforms.debugMode < 6.5) {
            // Fine + detail normal only, with the macro landform removed, so
            // the high-frequency content can be judged on its own.
            let fineN = normalFromGradient(fine.yz);
            color = fineN * 0.5 + 0.5;
        } else if (uniforms.debugMode > 6.5 && uniforms.debugMode < 7.5) {
            // The sun visibility term on its own â€” cast shadow only, with no
            // N.L, no albedo, no ambient and no fog. This is the one view that
            // separates "this surface faces away from the sun" from "something
            // is occluding it", which are the two completely different causes of
            // a dark frame and are otherwise indistinguishable by eye.
            //
            // Red where the surface is back-lit (NdotL < 0), because there the
            // shadow term is not what is making it dark and reading the grey
            // value would be misleading.
            color = select(vec3f(shadow), vec3f(0.35, 0.06, 0.06), NdotL <= 0.0);
        } else if (uniforms.debugMode > 7.5 && uniforms.debugMode < 8.5) {
            // Lambert term alone, same framing as the shadow view above: this is
            // the *other* half of why a pixel is dark.
            color = vec3f(max(NdotL, 0.0));
        } else if (uniforms.debugMode > 9.5) {
            // Albedo alone, before a single lighting term touches it. The one
            // view that separates "this surface is lit badly" from "this surface
            // is the wrong colour", which are otherwise indistinguishable â€” and
            // on carved snow specifically, where four independent channels
            // (compression, ice, displaced mass, rock) all write here, it is the
            // only way to see which of them is talking.
            color = albedo;
        } else if (uniforms.debugMode > 8.5) {
            // Depth-map agreement, in metres.
            //   blue    = point falls outside every cascade box
            //   grey    = map and receiver agree within 0.5 m
            //   red     = map claims an occluder in front, brighter with distance
            //   green   = map sits behind the receiver (should be impossible on
            //             a closed heightfield, so it means the projection is off)
            let dz = shadowMapDelta(world, geoN, viewDist);
            if (dz > 1e8) {
                color = vec3f(0.0, 0.15, 0.6);
            } else {
                let mag = clamp(abs(dz) / 12.0, 0.0, 1.0);
                let agree = 1.0 - smoothstep(0.0, 0.5, abs(dz));
                color = vec3f(agree * 0.45)
                      + select(vec3f(0.0, mag, 0.0), vec3f(mag, 0.0, 0.0), dz < 0.0);
            }
        } else {
            let c = vec3f(f32(viewDist < uniforms.cascadeSplits.x),
                          f32(viewDist < uniforms.cascadeSplits.y),
                          f32(viewDist < uniforms.cascadeSplits.z));
            color = color * 0.6 + c * 0.25;
        }
    }

    fragmentOutputs.color = vec4f(color, 1.0);
}
