// -----------------------------------------------------------------------------
// Floating Golden Swords (Sacred Blades Array) — Fragment Shader (WebGPU / WGSL)
//
// AAA Xianxia / Fantasy Sacred Golden Blades matching reference artwork:
//   - Faceted geometric chamfers with razor-sharp specular gleams
//   - Noble Gold PBR metallic formulation with real complex reflectance
//   - Sky LUT environment reflection mapping with roughness mips
//   - Micro-brushed anisotropic metal striations along the blade shaft
//   - Pulsating holy core luminescence along central spine and needle tips
//   - Ethereal golden Fresnel rim aura halo
//   - Cascaded shadow receiving, dynamic SpellLights, and Nishita atmospheric fog
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec4f; // (x: spineDist, y: height01, z: seed, w: bladeIdx)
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
uniform swordsGlow: f32;
uniform time: f32;

uniform spellLightPos: array<vec4f, 4>;
uniform spellLightCol: array<vec4f, 4>;
uniform spellLightCount: f32;

#include<snowShadowLookup>

const INV_PI: f32 = 0.31830988618;

// Noble 24K Sacred Gold Palette
const GOLD_ALBEDO: vec3f    = vec3f(1.00, 0.82, 0.34); // Pure lustrous gold base
const GOLD_F0: vec3f        = vec3f(1.02, 0.86, 0.44); // Real gold complex metallic specular
const BRONZE_CREVICE: vec3f = vec3f(0.36, 0.22, 0.08); // Warm deep bronze in shaded/recessed facets
const HIGHLIGHT_GOLD: vec3f = vec3f(1.30, 1.20, 0.90); // Gilded specular gleam on ridges and edges
const MANA_GOLD: vec3f      = vec3f(1.20, 0.92, 0.38); // Pulsating celestial holy energy core

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let height01 = clamp(input.vAux.y, 0.0, 1.0);
    let seed = input.vAux.z;
    let bladeIdx = input.vAux.w;

    // ── 1. Facet Normal & Procedural Brushed Striations ───────────────────────
    // True geometric face normal: produces crisp, non-flat distinct facet lighting!
    let dx = dpdx(world);
    let dy = dpdy(world);
    var flatN = normalize(cross(dx, dy));
    if (dot(flatN, V) < 0.0) { flatN = -flatN; }

    // Micro-brushed metal striations running along the blade length (world Y)
    let microBrushed = sin(world.y * 380.0 + noise2(world.xz * 60.0) * 3.5) * 0.025;
    let microBump = (noise2(world.xz * 90.0 + world.y * 45.0) - 0.5) * 0.035;

    // 78% flat facet normal + 22% smooth normal gives sharp razor bevels without hard aliasing
    var N = normalize(mix(input.vNormal, flatN, 0.78) + vec3f(microBump, microBrushed * 0.4, microBump));
    if (dot(N, V) < 0.0) { N = -N; }
    let geoN = flatN;

    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let NdotL = clamp(dot(N, L), 0.0, 1.0);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);
    let sun = uniforms.sunRadiance;

    // ── 2. Bevel Facet & Crevice Contrast ─────────────────────────────────────
    // Distinguish central spine vs edge facets based on surface normal orientation
    let spineDist = clamp(input.vAux.x, 0.0, 1.0);
    let facetSlope = clamp(abs(flatN.x), 0.0, 1.0);

    // Deep bronze tone on inward/grazing bevel facets, brilliant gold on facing facets
    let facetOcclusion = smoothstep(0.70, 0.98, facetSlope) * 0.35 + (1.0 - NdotV) * 0.20;
    let baseColor = mix(GOLD_ALBEDO, BRONZE_CREVICE, facetOcclusion * 0.85);

    // ── 3. Roughness & Specular Response ──────────────────────────────────────
    // Razor bevel edges and spine ridge are polished mirror-sharp (roughness ~0.06),
    // main flats have fine satin finish (~0.13)
    let isEdgeOrSpine = (1.0 - smoothstep(0.0, 0.15, spineDist)) + smoothstep(0.85, 1.0, spineDist);
    let rough = mix(0.14, 0.05, clamp(isEdgeOrSpine, 0.0, 1.0));

    // ── 4. Direct Sun Specular & Diffuse ──────────────────────────────────────
    var direct = vec3f(0.0);
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let VdotH = clamp(dot(V, H), 0.0, 1.0);

        let D = distributionGGX(NdotH, rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        let Fs = fresnelSchlick(VdotH, GOLD_F0);

        // Metallic direct reflection (gold tints specular)
        direct = sun * D * Vis * Fs * NdotL * shadow * 2.2;
        // Subtle direct diffuse on gold micro-roughness
        direct += sun * INV_PI * baseColor * NdotL * (1.0 - GOLD_F0.g) * shadow * 0.4;
    }

    // ── 5. Sky Environment Reflection (Polished Gilded Mirror) ────────────────
    let mirror = reflect(-V, N);
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(mirror), rough * 4.5).rgb;
    let Fr = fresnelSchlickRough(NdotV, GOLD_F0, rough);
    // Metallic reflection: sky reflection is multiplied by gold specular color
    let ambientRefl = skyRefl * Fr * uniforms.ambientIntensity * 1.55;

    // Ambient spherical harmonics (diffuse gold fill in shadows)
    let ambientSH = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI * baseColor * 0.65;

    var color = direct + ambientRefl + ambientSH;

    // ── 6. Pulsating Sacred Energy Core & Spine Luminescence ──────────────────
    let t = uniforms.time;
    let pulse = 0.90 + 0.16 * sin(t * 2.5 + seed * 2.0 + bladeIdx * 0.8);

    // Glowing holy spine vein
    let spineVein = pow(1.0 - spineDist, 3.8) * pulse * uniforms.swordsGlow;
    // Radiant needle tips (bottom tip & top finial)
    let tipIntensity = pow(height01, 2.8) * 0.95 + pow(1.0 - height01, 3.2) * 0.80;
    let tipGlow = tipIntensity * pulse * uniforms.swordsGlow;

    let totalMana = (spineVein * 1.4 + tipGlow * 1.1);
    color += MANA_GOLD * totalMana * 0.75;

    // Ethereal rim Fresnel halo (divine aura outline)
    let rimHalo = pow(1.0 - NdotV, 3.4) * 0.45 * uniforms.swordsGlow;
    color += HIGHLIGHT_GOLD * rimHalo;

    // ── 7. Dynamic Point Lights (SpellLights Interaction) ──────────────────────
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, baseColor, GOLD_F0, rough, 0.95,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // ── 8. Atmospheric Aerial Perspective & Distance Fog ──────────────────────
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ── 9. Solid Opacity ──────────────────────────────────────────────────────
    fragmentOutputs.color = vec4f(color, 1.0);
}
