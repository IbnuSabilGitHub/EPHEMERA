#include<snowNoise>
#include<snowAtmosphere>
#include<snowShading>
#include<snowRidge>

varying vDir: vec3f;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;

uniform sunDir: vec3f;
uniform sunColor: vec3f;
uniform sunIntensity: f32;
uniform time: f32;
uniform windDir: vec2f;
uniform cloudAmount: f32;
uniform cameraPosition: vec3f;
/// Direct solar irradiance at the ground, on the same scale the LUT stores
/// radiance in — so the range is lit by the identical number the snow is.
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;
uniform ambientIntensity: f32;
/// Peak height of the far range, metres. Zero switches it off entirely.
uniform ridgeAmp: f32;

// The field's own aerial perspective, so the range can be hazed by the same
// atmosphere the snow in front of it is. See `shadeRidge`.
uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;

// T19 Night Mode
uniform u_isNight: f32;
uniform u_moonDir: vec3f;

// Aurora: multi-layer sine wave dengan noise perturbation
fn aurora(dir: vec3f, time: f32) -> vec3f {
    let uv = dir.xz / (dir.y + 0.5);  // project ke horizon plane
    
    // Layer 1: green band
    let band1 = sin(uv.x * 3.0 + time * 0.3) * 0.5 + 0.5;
    let noise1 = fbmd(uv * 4.0 + vec2f(time * 0.1), 3, 2.13, 0.52).x;
    let aurora1 = smoothstep(0.3, 0.8, band1 * noise1) * vec3f(0.1, 0.9, 0.3);
    
    // Layer 2: purple/pink, offset
    let band2 = sin(uv.x * 2.0 + time * 0.2 + 1.7) * 0.5 + 0.5;
    let aurora2 = smoothstep(0.4, 0.9, band2) * vec3f(0.6, 0.1, 0.8) * 0.5;
    
    return (aurora1 + aurora2);
}

// ---------------------------------------------------------------------------
// Stars: stable hash-based noise at high angular frequency.
// Returns a value in [0,1] that is 1 only at discrete star positions.
fn starHash(dir: vec3f) -> f32 {
    // Project direction to a 2D UV via lat-long
    let uv = dirToLatLong(dir);
    // Large-scale tiling grid for star placement
    let cell = floor(uv * 800.0);
    // Simple 2D hash
    var h = cell.x * 127.1 + cell.y * 311.7;
    h = fract(sin(h) * 43758.5453);
    // Only ~0.3 % of cells light up
    let brightness = max(0.0, h - 0.997) * 333.0;
    return brightness;
}
// ---------------------------------------------------------------------------

/// Shade a point on the far range.
///
/// Deliberately the *snow field's* material logic, not a separate one: the same
/// wrapped diffuse, the same SH ambient, the same near-white albedo that is
/// never 1.0. A distant mountain rendered with its own ad-hoc lighting is the
/// classic way a matte painting announces itself — it does not sit in the same
/// light as the ground in front of it.
fn shadeRidge(hit: RidgeHit, dir: vec3f) -> vec3f {
    let N = hit.normal;
    let L = uniforms.sunDir;

    // Snow almost everywhere, rock only on the faces too steep to hold it. This
    // is a polar range, not an alpine one: there is no snow line to speak of, and
    // the first version's 120-460 m ramp put rock across the whole visible band
    // and turned the horizon into a dark smear. Rock is here for the *break* it
    // gives a white massif, not as a ground cover.
    let steep = 1.0 - N.y;
    let snowMask = clamp(1.0 - smoothstep(0.46, 0.80, steep), 0.0, 1.0);

    let rock = vec3f(0.052, 0.055, 0.066);
    let snow = vec3f(0.855, 0.885, 0.945);
    let albedo = mix(rock, snow, snowMask);

    let shadow = ridgeShadow(hit.pos, hit.height, L, uniforms.ridgeAmp);

    const INV_PI: f32 = 0.31830988618;
    let diff = wrapDiffuse(dot(N, L), mix(0.15, 0.62, snowMask));
    var col = albedo * INV_PI * uniforms.sunRadiance * diff * shadow;

    // --- subsurface ---------------------------------------------------------
    // The term the first version left out, and the reason the range read as a
    // different material from the field it stands behind.
    //
    // Snow is translucent. The snow shader spends most of its budget saying so,
    // and a mountain of snow with the sun behind it *glows* — it does not go to a
    // dark silhouette. Without this the range came out as dark warm shapes
    // against bright warm haze, which is the one combination that reads as dirt,
    // and it was most visible in exactly the framing where a range should look
    // its best: looking into a low sun.
    //
    // Same `snowSubsurface` the ground runs, so the two cannot disagree about
    // what back-lit snow does.
    let V = -dir;
    col += snowSubsurface(N, L, V, uniforms.sunRadiance, 0.45, snowMask, 1.0)
         * albedo * mix(0.5, 1.0, shadow);

    // Sky fill. At this distance it is most of what is left after extinction,
    // and it is the reason distant snow reads blue rather than grey.
    col += albedo * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;

    // Bounce off the range's own snow, exactly as the field does off itself. A
    // white massif is lit from every direction by the rest of the massif, and
    // leaving it out is what makes shaded faces read as too dark by a stop.
    col += albedo * INV_PI * shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
         * uniforms.ambientIntensity * 0.30 * clamp(-N.y * 0.5 + 0.5, 0.0, 1.0)
         * snowMask;

    // ---- aerial perspective ------------------------------------------------
    //
    // The scene's own, not a second atmosphere of the range's own — and that
    // change is most of what makes the range sit *in* the landscape rather than
    // behind it.
    //
    // Deliberately *not* a second, physically-real atmosphere integrated over
    // the true kilometres. That gives the frame two different atmospheres and
    // the seam lands exactly where the eye is looking: the scene's haze is
    // roughly a hundred times thicker than real air, so an 800 m dune is hazed
    // as though it were eighty kilometres away while a 20 km massif gets a
    // genuine 20 km of it — and the range comes out sharper and more contrasty
    // than the ground in front of it, which reads as a matte painting hung
    // behind the set.
    //
    // What makes one atmosphere work at these distances is the height falloff
    // the field's fog already has: at 0.045 per metre the haze has a 22 m scale
    // height, so a summit at two kilometres sits almost entirely clear of it
    // while its own feet are buried. On the current settings a 2 km peak keeps
    // about two thirds of its contrast at 9 km and a fifth at 35 km, and
    // anything below ~300 m is gone by 8 km — peaks emerging from a sea of
    // haze, on the same curve the dunes 600 m away are already on.
    let hitPos = vec3f(hit.pos.x, hit.height, hit.pos.y);
    let t = aerialTransmittance(
        uniforms.cameraPosition, hitPos,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart
    );
    let ext = clamp(1.0 - pow(t, uniforms.aerialStrength), 0.0, 1.0);

    // The identical inscatter the ground converges to. This is the part that has
    // to match exactly: the clipmap's far edge and the range's feet are adjacent
    // pixels in the frame, and if they resolve to two different "fully hazed"
    // colours there is a visible line between them whatever else is right. At
    // full extinction it is the plain sky lookup, which is what this shader draws
    // where the march missed — so a fully hazed massif and the sky beside it are
    // literally the same value.
    let inscatter = aerialInscatterSky(
        skyLUT, skyLUTSampler, dir, L, uniforms.sunRadiance, ext
    );

    return mix(col, inscatter, ext);
}

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let dir = normalize(input.vDir);
    let uv = dirToLatLong(dir);

    var col = textureSampleLevel(skyLUT, skyLUTSampler, uv, 0.0).rgb;

    // ------------------------------------------------------- far-field range
    // Above the band the march's ceiling test rejects immediately, so the upper
    // bound is only there to skip the call.
    //
    // The lower bound reaches well *below* the horizon on purpose, and an earlier
    // version's did not. Fading the range out at a fixed elevation angle drew a
    // dead straight horizontal line under the whole massif — a ruler across the
    // frame, which is the one thing a landscape never has. A real range's feet are
    // hidden by the land in front of it, and here that happens for free: the
    // clipmap is drawn *after* the sky and covers everything below its own
    // silhouette, so letting the range paint down past the horizon lets the near
    // dunes occlude it exactly where they actually stand. A ray at -0.05 from eye
    // height meets the ground inside eighty metres, so there is nowhere it can
    // escape the terrain and show a base.
    if (uniforms.ridgeAmp > 1.0 && dir.y < 0.230 && dir.y > -0.050) {
        let hit = ridgeMarch(uniforms.cameraPosition, dir, uniforms.ridgeAmp);
        if (hit.hit) {
            col = shadeRidge(hit, dir);
        }
    }

    // ---------------------------------------------------------- solar disc
    // ~0.53 degrees across, with limb darkening. The glow around it is the
    // aureole: forward-scattered light in the first few degrees, which at this
    // sun elevation is a large part of why the horizon reads warm.
    let mu = dot(dir, uniforms.sunDir);
    let discCos = cos(0.0046);
    if (mu > discCos) {
        let r = sqrt(max(0.0, 1.0 - mu * mu)) / 0.0046;
        let limb = pow(max(0.0, 1.0 - r * r * 0.72), 0.42);
        col += uniforms.sunColor * uniforms.sunIntensity * 42.0 * limb;
    }
    let aureole = pow(max(0.0, mu), 1400.0) * 5.5 + pow(max(0.0, mu), 64.0) * 0.28;
    col += uniforms.sunColor * uniforms.sunIntensity * aureole * 0.5;

    // ------------------------------------------------------------- cirrus
    // Thin, high, wind-aligned. Restrained on purpose: the reference skies are
    // mostly clean gradient, and clouds here exist to stop the upper sky from
    // being a flat wash, not to become subject matter.
    if (uniforms.cloudAmount > 0.001 && dir.y > 0.0) {
        // Project onto a high plane so bands converge at the horizon.
        let planeY = 1.0 / max(0.06, dir.y);
        var cp = dir.xz * planeY * 0.5 + uniforms.windDir * uniforms.time * 0.004;

        // Stretch across the wind so the streaks run with it.
        let a = atan2(uniforms.windDir.x, uniforms.windDir.y);
        cp = rot2(a) * cp;
        cp.x *= 0.28;

        let n = fbmd(cp, 4, 2.13, 0.52).x;
        var cloud = smoothstep(0.06, 0.34, n);
        // Fade out at the horizon and at the zenith.
        cloud *= smoothstep(0.0, 0.22, dir.y) * (1.0 - smoothstep(0.55, 1.0, dir.y) * 0.45);
        cloud *= uniforms.cloudAmount;

        // Lit from below-ish by a low sun, so the underside catches warmth.
        let sunLit = pow(max(0.0, mu * 0.5 + 0.5), 3.0);
        let cloudCol = mix(vec3f(0.52, 0.60, 0.74), uniforms.sunColor * 1.35, sunLit * 0.75);
        col = mix(col, cloudCol * (0.55 + uniforms.sunIntensity * 0.06), cloud * 0.62);
    }

    // --------------------------------------------------------- T19 Night Sky
    // Gate everything on u_isNight so day and night paths share one shader.
    if (uniforms.u_isNight > 0.5) {
        // 1. Shift sky colour to deep indigo / near-black.
        //    The LUT is already very dark (sun at -15 degrees), but we add a
        //    tint toward a moonlit blue to avoid a flat-black void.
        let nightTint = vec3f(0.005, 0.012, 0.040);
        col = mix(col, nightTint, 0.55);

        // 2. Star field — visible only in the upper hemisphere.
        if (dir.y > 0.0) {
            let star = starHash(dir);
            // Twinkle: very subtle temporal oscillation per star.
            let twinkle = 0.85 + 0.15 * sin(uniforms.time * 3.0 + star * 17.3);
            let starBrightness = star * twinkle;
            // Stars are white-ish with a slight blue cast.
            col += vec3f(0.80, 0.88, 1.0) * starBrightness * 0.9;
        }

        // 3. Moonlight — a subtle cool disc + halo in the moon direction.
        let moonDir = normalize(uniforms.u_moonDir);
        let moonMu = dot(dir, moonDir);
        // Disc: ~1 degree radius (cos(0.017) ≈ 0.9999)
        let moonDiscCos = cos(0.017);
        if (moonMu > moonDiscCos) {
            let mr = sqrt(max(0.0, 1.0 - moonMu * moonMu)) / 0.017;
            let moonLimb = pow(max(0.0, 1.0 - mr * mr * 0.5), 0.6);
            col += vec3f(0.82, 0.90, 1.0) * moonLimb * 0.35;
        }
        // Soft halo around the moon.
        let moonHalo = pow(max(0.0, moonMu), 80.0) * 0.08;
        col += vec3f(0.70, 0.82, 1.0) * moonHalo;

        // 4. Aurora Borealis
        if (dir.y > 0.0) {
            col += aurora(dir, uniforms.time);
        }
    }

    fragmentOutputs.color = vec4f(col, 1.0);
}

