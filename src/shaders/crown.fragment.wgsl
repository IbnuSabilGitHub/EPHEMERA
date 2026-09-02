// -----------------------------------------------------------------------------
// Glacial Ice Crown — Fragment Shader (WebGPU / WGSL)
//
// AAA raw quartz icicle tiara crystal rendering matching reference photo:
//   - Frosted crystal chevron base transitioning to vibrant sapphire/cyan spires
//   - Procedural vertical growth striations and micro-facet fracture planes
//   - Flat-facet geometric normal reconstruction for diamond-like crisp specular glints
//   - Internal dispersion & sky refraction lookup
//   - Subsurface backscatter & sun transmission
//   - Tasteful, elegant luminescence (soft breathing core + Fresnel rim halo)
//   - Cascaded shadow reception & Nishita atmospheric fog
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec4f; // (x: type [0=base, 1=spire, 2=tooth, 3=gem], y: height01, z: seed, w: colIdx)
varying vViewDist: f32;

var skyLUT: texture_2d<f32>;
var skyLUTSampler: sampler;
var cascade0: texture_2d<f32>;
var cascade0Sampler: sampler;
var cascade1: texture_2d<f32>;
var cascade1Sampler: sampler;
var cascade2: texture_2d<f32>;
var cascade2Sampler: sampler;

uniform cameraPos: vec3f;
uniform sunDir: vec3f;
uniform sunRadiance: vec3f;
uniform shR: array<vec4f, 9>;

uniform cascadeMatrices: array<mat4x4f, 3>;
uniform cascadeSplits: vec4f;
uniform cascadeParams: array<vec4f, 3>;
uniform shadowTexel: f32;
uniform shadowSoftness: f32;
uniform shadowBias: f32;

uniform fogDensity: f32;
uniform fogHeightFalloff: f32;
uniform fogStart: f32;
uniform aerialStrength: f32;
uniform ambientIntensity: f32;
uniform sssStrength: f32;
uniform crownGlow: f32;
uniform time: f32;

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

// Absorption per metre — high red/green absorption gives saturated glacial ice blue
const ICE_ABSORB: vec3f = vec3f(3.0, 0.60, 0.10);
const INV_PI: f32 = 0.31830988618;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let typeId = input.vAux.x;
    let height01 = input.vAux.y;
    let seed = input.vAux.z;

    // ── 1. Facet Normal & Procedural Quartz Striations ────────────────────────
    let dx = dpdx(world);
    let dy = dpdy(world);
    var flatN = normalize(cross(dx, dy));
    if (dot(flatN, V) < 0.0) { flatN = -flatN; }

    // Procedural quartz vertical growth striations and micro-cleavage planes
    let striation = sin(world.y * 380.0 + noise2(world.xz * 60.0) * 5.0) * 0.06;
    let microBump = (noise2(world.xz * 95.0 + world.y * 50.0) - 0.5) * 0.10;

    var N = normalize(flatN + vec3f(microBump, striation * 0.4, microBump));
    if (dot(N, V) < 0.0) { N = -N; }
    let geoN = flatN;

    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let NdotL = dot(N, L);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);
    let sun = uniforms.sunRadiance;

    // ── 2. Frosted Base Inclusions vs Clear Blue Crystal Body ─────────────────
    // In reference photo: dense white/frosted inclusions in lower chevron base
    let frostGrad = clamp(1.0 - height01 * 3.4, 0.0, 1.0);
    let frostGrain = noise2(world.xz * 45.0 + seed * 3.1) * 0.5 + 0.5;
    let isGem = (typeId > 2.5); // Embedded diamond gems are ultra-clear
    let frost = select(frostGrad * (0.65 + 0.35 * frostGrain), 0.0, isGem);

    // Optical path through the crystal prism
    let path = clamp((0.24 + 0.48 * (1.0 - height01)) * (0.85 + 1.8 * (1.0 - NdotV)), 0.04, 1.3);
    let transmit = exp(-ICE_ABSORB * path);

    // ── 3. Refraction with Chromatic Dispersion from Sky LUT ───────────────────
    let mirror = reflect(-V, N);
    let rr = refract(-V, N, 1.0 / 1.3050);
    let rg = refract(-V, N, 1.0 / 1.3090);
    let rb = refract(-V, N, 1.0 / 1.3170);
    let dr = select(mirror, rr, dot(rr, rr) > 0.5);
    let dg = select(mirror, rg, dot(rg, rg) > 0.5);
    let db = select(mirror, rb, dot(rb, rb) > 0.5);

    let behind = vec3f(
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dr), 0.8).r,
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(dg), 0.8).g,
        textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(db), 0.8).b
    );

    // ── 4. Dominant Ice Blue Pigment & Frost Mixing ────────────────────────────
    // Rich royal azure base transitioning to crystalline electric cyan at spire tips
    let deepAzure = vec3f(0.06, 0.38, 0.95);
    let electricCyan = vec3f(0.18, 0.84, 1.0);
    let frostWhite = vec3f(0.88, 0.93, 0.98);
    let gemCyan = vec3f(0.05, 0.45, 1.35);

    var crystalBlue = mix(deepAzure, electricCyan, height01 * 0.85 + 0.1);
    if (isGem) {
        crystalBlue = mix(gemCyan, electricCyan, 0.35);
    }
    let baseColor = mix(crystalBlue, frostWhite, frost * 0.80);

    var color = mix(behind * transmit * 1.25, baseColor, 0.70);

    // ── 5. Internal Backscattering (Backlit Sun Glow) ─────────────────────────
    let through = backScatter(N, L, V, 0.45, 2.4, 1.0);
    color += sun * INV_PI * baseColor * through * uniforms.sssStrength * 2.0 * mix(0.35, 1.0, shadow);

    // Ambient sky irradiance through the crystal volume
    color += shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI * baseColor * 1.3;

    // ── 6. Frosted Skin Diffuse Layer ─────────────────────────────────────────
    if (frost > 0.02) {
        var fc = frostWhite * INV_PI * sun * wrapDiffuse(NdotL, 0.60) * shadow;
        fc += frostWhite * INV_PI * shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
        fc += snowSubsurface(N, L, V, sun, 0.4, uniforms.sssStrength, 1.3) * frostWhite * mix(0.4, 1.0, shadow);
        color = mix(color, fc, frost * 0.75);
    }

    // ── 7. Sharp Diamond Specular & Fresnel Glaze ─────────────────────────────
    let rough = mix(select(0.045, 0.025, isGem), 0.38, frost);
    let F = fresnelSchlick(NdotV, vec3f(0.048));
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(mirror), rough * 5.0).rgb;
    color = mix(color, skyRefl * vec3f(0.88, 0.95, 1.0), F * 0.94);

    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        let Fs = fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(0.048));
        color += sun * D * Vis * Fs * NdotL * shadow * 1.6;
    }

    // ── 8. Tasteful Luminescent Glow (Soft Breathing Core + Rim Halo) ──────────
    // Subtle, elegant AAA luminescence (not blinding or overblown)
    let t = uniforms.time;
    let pulse = 0.90 + 0.15 * sin(t * 2.2 + seed * 2.0);
    let spireTipGlow = pow(height01, 2.2) * 0.85;
    let gemGlow = select(0.0, 0.45, isGem);
    let coreGlow = (0.16 + spireTipGlow + gemGlow) * pulse * uniforms.crownGlow;
    let emissiveColor = mix(vec3f(0.08, 0.50, 1.30), vec3f(0.24, 0.85, 1.60), height01);
    color += emissiveColor * coreGlow * 0.55;

    // Subtle edge rim Fresnel halo (adds ethereal icy presence without blowout)
    let rimHalo = pow(1.0 - NdotV, 3.2) * 0.35 * uniforms.crownGlow;
    color += vec3f(0.18, 0.72, 1.35) * rimHalo;

    // ── 9. Dynamic Point Lights (SpellLights Interaction) ──────────────────────
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, baseColor, vec3f(0.048), rough, 0.4,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // ── 10. Atmospheric Aerial Perspective & Fog ──────────────────────────────
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ── 11. Solid Opacity Floor (Ensures High Contrast Visual Presence) ───────
    let alpha = clamp(0.88 + 0.10 * (1.0 - NdotV) + frost * 0.10, 0.85, 0.99);
    fragmentOutputs.color = vec4f(color, alpha);
}
