// -----------------------------------------------------------------------------
// The composite: shafts, bloom, exposure, the display transform, grain.
//
// Everything that has to happen in one place happens here, because each of these
// is defined relative to the one before it. Shafts are radiance and go in before
// exposure; bloom is thresholded in *exposed* units so its knee means something
// fixed; contrast is applied in linear so it pushes into the tone curve's
// shoulder rather than clipping after it; grain goes on after the encode so it
// reads evenly across the range instead of vanishing in the shadows.
//
// Snow renders die at the tonemapper. The scene is a huge, bright, low-contrast
// surface, so any curve that saturates early turns the whole field into a flat
// white sheet with no form — the single most common failure in snow rendering.
//
// AgX is the default here rather than ACES for exactly that reason: it desaturates
// toward white as it approaches the shoulder instead of hue-shifting, and its
// shoulder is long enough that a sunlit drift at 6x middle grey still has legible
// gradation instead of clipping to 1.0. ACES is offered for comparison and does
// visibly worse on this content — it pushes bright snow toward a warm cast and
// crushes the last stop.
// -----------------------------------------------------------------------------

varying vUV: vec2f;

var textureSampler: texture_2d<f32>;
var textureSamplerSampler: sampler;
/// Quarter-resolution bright pass — the tight glow around a glint or the sun.
var bloomNear: texture_2d<f32>;
var bloomNearSampler: sampler;
/// Sixteenth-resolution, blurred — the broad halo that reads as atmosphere.
var bloomFar: texture_2d<f32>;
var bloomFarSampler: sampler;
var shaftsTex: texture_2d<f32>;
var shaftsTexSampler: sampler;

uniform exposure: f32;
uniform contrast: f32;
uniform mode: f32;       // 0 = AgX, 1 = ACES, 2 = none
uniform grainAmount: f32;
uniform time: f32;
uniform vignette: f32;
/// 0 = standing still, 1 = flat out on a surf run. Drives the speed streaks.
uniform speedStreak: f32;
uniform bloomAmount: f32;
uniform shaftAmount: f32;
uniform aspect: f32;
uniform chromaAmount: f32;
/// sw: (center.x, center.y, radius, intensity)
uniform shockwave0: vec4f;
uniform shockwave1: vec4f;
uniform frostAmount: f32;

// ------------------------------------------------------------------ AgX

const AGX_IN = mat3x3f(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
);

const AGX_OUT = mat3x3f(
     1.19687900512017,  -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417,   -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
);

/// Sixth-order fit of the AgX contrast curve.
fn agxContrast(x: vec3f) -> vec3f {
    let x2 = x * x;
    let x4 = x2 * x2;
    return 15.5 * x4 * x2
         - 40.14 * x4 * x
         + 31.96 * x4
         - 6.868 * x2 * x
         + 0.4298 * x2
         + 0.1191 * x
         - 0.00232;
}

fn agx(color: vec3f) -> vec3f {
    const MIN_EV: f32 = -12.47393;
    const MAX_EV: f32 = 4.026069;

    var v = AGX_IN * max(color, vec3f(0.0));
    v = clamp(log2(max(v, vec3f(1e-10))), vec3f(MIN_EV), vec3f(MAX_EV));
    v = (v - MIN_EV) / (MAX_EV - MIN_EV);
    return agxContrast(v);
}

/// Gentle saturation recovery. AgX deliberately desaturates highlights; without
/// a little of it back, the cool shadow / warm light split the whole look rests
/// on gets flattened out along with the clipping it was there to prevent.
fn agxLook(color: vec3f, sat: f32) -> vec3f {
    let lw = vec3f(0.2126, 0.7152, 0.0722);
    let l = dot(color, lw);
    return max(vec3f(0.0), l + (color - l) * sat);
}

// ------------------------------------------------------------------ ACES

fn acesFitted(x: vec3f) -> vec3f {
    let a = 2.51;
    let b = 0.03;
    let c = 2.43;
    let d = 0.59;
    let e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

// -----------------------------------------------------------------------------

fn linearToSrgb(c: vec3f) -> vec3f {
    let lo = c * 12.92;
    let hi = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
    return select(hi, lo, c <= vec3f(0.0031308));
}

// ------------------------------------------------------------ speed streaks
//
// Two effects, both gated on the same value and both confined to the periphery,
// because that is where speed is actually read: the centre of the frame is what
// the player is looking at and blurring it just makes the demo feel broken.
//
//   radial smear    six taps drawn toward the focus. This is the one that does
//                   the work — it is the only thing in the chain that makes the
//                   *scene* look fast rather than decorating it.
//   spindrift       sparse radial strands of blown snow tearing past the lens,
//                   phase-advanced with time so they stream outward.
//
// Both are applied before the tonemapper so its shoulder rolls the strands off
// rather than letting them clip, and both cost nothing at all when the player is
// not moving — `speedStreak` is zero and the whole block is skipped.

fn streakStrands(d: vec2f, r: f32, t: f32) -> f32 {
    let ang = atan2(d.y, d.x);
    let a = ang * 96.0;
    let cell = floor(a);
    let rnd = fract(sin(cell * 12.9898 + 4.1) * 43758.5453);
    // Only a fraction of the angular cells carry a strand; a strand in every one
    // reads as a zoom-blur artefact rather than as blowing snow.
    if (rnd > 0.34) { return 0.0; }

    let across = abs(fract(a) - 0.5) * 2.0;
    // The radial frequency is the number that decides whether this reads as
    // blowing snow or as scratches on the lens. At one cycle across the frame a
    // strand is a straight line from the centre to the corner; at fourteen it is
    // a two-centimetre dash, which is what a grain of spindrift crossing the
    // frame in a fifteenth of a second actually looks like.
    let phase = fract(r * (11.0 + rnd * 24.0) - t * (7.0 + rnd * 22.0));
    let seg = smoothstep(0.55, 0.86, phase) * (1.0 - smoothstep(0.86, 1.0, phase));
    return pow(1.0 - across, 20.0) * seg;
}

// ----------------------------------------------------------- shockwave & optics

/// Evaluates annular shockwave displacement and chromatic crest intensity.
/// sw: (center.x, center.y, radius, intensity)
/// Returns vec3f(disp.x, disp.y, chroma)
fn evalShockwave(uv: vec2f, sw: vec4f, aspect: f32) -> vec3f {
    if (sw.w <= 0.001) {
        return vec3f(0.0);
    }
    let d = uv - sw.xy;
    let dAspect = vec2f(d.x * aspect, d.y);
    let dist = length(dAspect);

    let waveWidth = 0.16; // Screen-space annular ring width
    let diff = dist - sw.z;

    if (abs(diff) < waveWidth) {
        let normDiff = diff / waveWidth; // -1 to 1
        // Smooth Hann envelope: 1.0 at crest (diff=0), 0.0 at edges (diff=±waveWidth)
        let env = 0.5 + 0.5 * cos(normDiff * 3.14159265);
        // Sine wave for refraction (push outward then pull back)
        let wave = sin(normDiff * 3.14159265) * env;
        let dir = select(vec2f(0.0, 1.0), normalize(dAspect), dist > 1e-4);

        let disp = dir * (wave * sw.w * 0.022);
        let chroma = env * sw.w * 0.012;
        return vec3f(disp.x / aspect, disp.y, chroma);
    }
    return vec3f(0.0);
}

// ----------------------------------------------------------- frost vignette

fn frostHash22(p: vec2f) -> vec2f {
    var p3 = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}

/// 2D Voronoi returning vec2f(dist1, dist2).
/// (dist2 - dist1) produces sharp crystalline facets and dendrite cell ridges.
fn frostVoronoi(p: vec2f) -> vec2f {
    let i = floor(p);
    let f = fract(p);
    var d1 = 1.0;
    var d2 = 1.0;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let g = vec2f(f32(x), f32(y));
            let o = frostHash22(i + g);
            let r = g + o - f;
            let d = dot(r, r);
            if (d < d1) {
                d2 = d1;
                d1 = d;
            } else if (d < d2) {
                d2 = d;
            }
        }
    }
    return vec2f(sqrt(d1), sqrt(d2));
}

/// Evaluates procedural ice crystal frost at screen borders.
/// Returns vec4f(frostColor.rgb, opacity.a).
fn evalFrostVignette(uv: vec2f, amount: f32, speedStreak: f32, aspect: f32) -> vec4f {
    let dynamicFrost = amount * (1.0 + speedStreak * 0.75);
    if (dynamicFrost <= 0.001) {
        return vec4f(0.0);
    }

    // Distance from screen center, weighted toward the four corners
    let dCenter = abs(uv - vec2f(0.5, 0.5)) * 2.0;
    let cornerDist = length(max(dCenter - vec2f(0.35, 0.35), vec2f(0.0)));
    let edgeDist = max(dCenter.x, dCenter.y);
    let distMetric = mix(edgeDist, cornerDist * 1.35, 0.65);

    // Fast early-out if far from edges
    if (distMetric < 0.40) {
        return vec4f(0.0);
    }

    // Two octaves of crystal Voronoi for branching dendrites
    let pAspect = vec2f(uv.x * aspect, uv.y);
    let v1 = frostVoronoi(pAspect * 11.0);
    let v2 = frostVoronoi(pAspect * 24.0);

    // Edge difference gives sharp crystal facets and cracks
    let edge1 = v1.y - v1.x;
    let edge2 = v2.y - v2.x;
    let crystalVeins = edge1 * 0.65 + edge2 * 0.35;
    let dendrite = smoothstep(0.03, 0.28, crystalVeins);

    // Frost coverage creeping inward with dynamicFrost
    let reach = 1.32 - dynamicFrost * 0.65;
    let coverage = smoothstep(reach, reach + 0.36, distMetric + (1.0 - dendrite) * 0.22);
    if (coverage <= 0.001) {
        return vec4f(0.0);
    }

    // Glinting ice highlight
    let sparkle = pow(dendrite, 3.5) * 0.45;
    let frostCol = vec3f(0.86, 0.94, 1.06) * (1.10 + sparkle);
    let alpha = clamp(coverage * (0.35 + 0.65 * dendrite) * min(dynamicFrost * 1.4, 0.88), 0.0, 0.88);

    return vec4f(frostCol, alpha);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    // ── 1. Shockwave Refraction ──
    var shockResult = evalShockwave(input.vUV, uniforms.shockwave0, uniforms.aspect);
    if (uniforms.shockwave1.w > 0.001) {
        shockResult += evalShockwave(input.vUV, uniforms.shockwave1, uniforms.aspect);
    }
    let warpedUV = input.vUV + shockResult.xy;

    // ── 2. Chromatic Aberration (Radial Lens + Shockwave Prismatic Fringe) ──
    let dLens = warpedUV - vec2f(0.5, 0.5);
    let rLens = length(dLens);

    // Subtle quadratic edge dispersion + speed stretch during surf/boost
    let lensChroma = uniforms.chromaAmount * (rLens * rLens * 0.005 + uniforms.speedStreak * 0.004);
    let lensDir = select(vec2f(0.0), normalize(dLens), rLens > 1e-4);

    // Prismatic dispersion concentrated on the shockwave's refractive wavefront
    let shockDir = select(vec2f(0.0), normalize(shockResult.xy), length(shockResult.xy) > 1e-5);
    let shockChroma = shockDir * shockResult.z;

    let totalChroma = lensDir * lensChroma + shockChroma;

    var c: vec3f;
    if (length(totalChroma) > 0.0001) {
        let uvR = clamp(warpedUV + totalChroma, vec2f(0.001), vec2f(0.999));
        let uvG = clamp(warpedUV, vec2f(0.001), vec2f(0.999));
        let uvB = clamp(warpedUV - totalChroma, vec2f(0.001), vec2f(0.999));

        let r = textureSampleLevel(textureSampler, textureSamplerSampler, uvR, 0.0).r;
        let g = textureSampleLevel(textureSampler, textureSamplerSampler, uvG, 0.0).g;
        let b = textureSampleLevel(textureSampler, textureSamplerSampler, uvB, 0.0).b;
        c = vec3f(r, g, b);
    } else {
        c = textureSampleLevel(textureSampler, textureSamplerSampler, warpedUV, 0.0).rgb;
    }

    // Radial smear, on the scene radiance before exposure.
    let dFocus = warpedUV - vec2f(0.5, 0.5);
    let radius = length(dFocus) * 2.0;
    let streak = uniforms.speedStreak * smoothstep(0.34, 1.05, radius);
    if (streak > 0.002) {
        var acc = c;
        for (var i = 1; i <= 6; i++) {
            let t = f32(i) / 6.0 * streak * 0.026;
            // textureSampleLevel, not textureSample: this loop sits under a
            // non-uniform branch, where implicit derivatives are undefined.
            acc += textureSampleLevel(
                textureSampler, textureSamplerSampler, warpedUV - dFocus * t, 0.0
            ).rgb;
        }
        c = mix(c, acc / 7.0, 0.88);
    }

    // Light shafts, in scene radiance so the tone curve rolls them off with
    // everything else. Added rather than blended: a shaft is light arriving at
    // the lens along a path, not a surface that replaces what is behind it.
    if (uniforms.shaftAmount > 0.0001) {
        c += textureSampleLevel(shaftsTex, shaftsTexSampler, warpedUV, 0.0).rgb
           * uniforms.shaftAmount;
    }

    c *= uniforms.exposure;

    // Bloom. Both levels are already in exposed units — the prefilter applied the
    // same exposure before thresholding, which is what lets the knee sit at a
    // fixed 1.0 instead of chasing the exposure slider.
    if (uniforms.bloomAmount > 0.0001) {
        let near = textureSampleLevel(bloomNear, bloomNearSampler, warpedUV, 0.0).rgb;
        let far = textureSampleLevel(bloomFar, bloomFarSampler, warpedUV, 0.0).rgb;
        // Weighted toward the wide level: a tight halo on a snow field reads as a
        // rendering artefact, a broad one reads as glare in the air.
        c += (near * 0.35 + far * 0.65) * uniforms.bloomAmount;
    }

    // Blown snow, added in exposed linear so its brightness is stated relative
    // to middle grey rather than to whatever the scene happens to be sitting at.
    if (streak > 0.002) {
        let s = streakStrands(dFocus, radius, uniforms.time);
        c += vec3f(0.88, 0.94, 1.06) * s * streak * 0.16;
    }

    // ── Frost / Ice Crystal Vignette ──
    if (uniforms.frostAmount > 0.0001) {
        let frost = evalFrostVignette(warpedUV, uniforms.frostAmount, uniforms.speedStreak, uniforms.aspect);
        if (frost.a > 0.001) {
            c = mix(c, frost.rgb, frost.a);
        }
    }

    // Contrast about middle grey, applied in linear before the curve so it
    // pushes into the tonemapper's shoulder rather than clipping after it.
    if (abs(uniforms.contrast - 1.0) > 0.001) {
        c = 0.18 * pow(max(c / 0.18, vec3f(1e-5)), vec3f(uniforms.contrast));
    }

    // Every branch below returns *display-linear*, ready for one sRGB encode.
    var mapped: vec3f;
    if (uniforms.mode < 0.5) {
        // AgX's contrast polynomial already emits display-encoded values, so it
        // needs its EOTF (the 2.2 power) applied before the shared sRGB encode
        // at the bottom. Skipping that double-encodes the image: everything
        // lifts toward mid grey and the whole frame goes flat and milky —
        // which on snow is indistinguishable from "the shader is wrong".
        var v = agx(c);
        v = agxLook(v, 1.14);
        mapped = pow(max(AGX_OUT * v, vec3f(0.0)), vec3f(2.2));
    } else if (uniforms.mode < 1.5) {
        // The Narkowicz fit is already display-linear.
        mapped = acesFitted(c);
    } else {
        mapped = clamp(c, vec3f(0.0), vec3f(1.0));
    }

    // Vignette, very slight — enough to keep the eye centred on a scene with no
    // UI to anchor it.
    if (uniforms.vignette > 0.001) {
        let d = length(warpedUV - vec2f(0.5)) * 1.414;
        mapped *= mix(1.0, smoothstep(1.05, 0.35, d), uniforms.vignette);
    }

    var outCol = linearToSrgb(mapped);

    // Grain, added after the encode so it reads evenly across the range instead
    // of vanishing in the shadows.
    if (uniforms.grainAmount > 0.0001) {
        let n = fract(sin(dot(input.vUV * vec2f(1920.0, 1080.0)
                + vec2f(uniforms.time * 91.7, uniforms.time * 43.3),
                vec2f(12.9898, 78.233))) * 43758.5453);
        outCol += (n - 0.5) * uniforms.grainAmount;
    }

    fragmentOutputs.color = vec4f(outCol, 1.0);
}

