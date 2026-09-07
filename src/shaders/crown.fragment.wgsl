// -----------------------------------------------------------------------------
// Glacial Ice Crown — Fragment Shader (WebGPU / WGSL)
//
// AAA Anime Elf Frost Crystal Crown matching reference illustrations:
//   - Intertwined brier vines: lustrous pearl-white / crystalline silver body
//   - Vine crevices & occlusions: rich translucent deep sapphire / cobalt indigo
//   - Sharp thorns & swept-back horns: smooth gradient to radiant electric sapphire / cyan
//   - Thorn tips: luminous breathing anime mana/frost glow
//   - Flat geometric facets with micro-striations for crisp diamond specular glints
//   - Internal dispersion & sky refraction lookup
//   - Subsurface backscatter, cascaded shadows, and Nishita atmospheric fog
// -----------------------------------------------------------------------------

#include<snowNoise>
#include<snowShading>
#include<snowSpellLights>
#include<snowAtmosphere>

varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec4f; // (x: 0=vine / 1=thorn, y: height01/tip01, z: seed, w: vineId)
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
const ICE_ABSORB: vec3f = vec3f(3.2, 0.55, 0.08);
const INV_PI: f32 = 0.31830988618;

// Reference Color Palette (Anime Elf Frost Crown):
const PEARL_FROST: vec3f = vec3f(0.92, 0.96, 1.00);      // Lustrous pearl-white frost vine body
const CREVICE_SAPPHIRE: vec3f = vec3f(0.06, 0.20, 0.55); // Deep cobalt in intertwining crevices
const MID_SAPPHIRE: vec3f = vec3f(0.12, 0.50, 0.98);     // Vibrant azure along thorn body
const TIP_CYAN: vec3f = vec3f(0.22, 0.78, 1.45);         // Radiant electric sapphire / cyan needle tips

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let world = input.vWorld;
    let V = normalize(uniforms.cameraPos - world);
    let L = uniforms.sunDir;
    let isThorn = (input.vAux.x > 0.5);
    let tip01 = clamp(input.vAux.y, 0.0, 1.0);
    let seed = input.vAux.z;

    // ── 1. Facet Normal & Procedural Crystal Striations ───────────────────────
    let dx = dpdx(world);
    let dy = dpdy(world);
    var flatN = normalize(cross(dx, dy));
    if (dot(flatN, V) < 0.0) { flatN = -flatN; }

    // Subtle micro-cleavage planes and striations along crystal growth
    let striation = sin(world.y * 360.0 + noise2(world.xz * 65.0) * 4.0) * 0.04;
    let microBump = (noise2(world.xz * 110.0 + world.y * 55.0) - 0.5) * 0.07;

    var N = normalize(mix(input.vNormal, flatN, 0.72) + vec3f(microBump, striation * 0.4, microBump));
    if (dot(N, V) < 0.0) { N = -N; }
    let geoN = flatN;

    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    let NdotL = dot(N, L);
    let noiseRot = ign(input.position.xy) * 6.28318530718;
    let shadow = sunShadow(world, geoN, input.vViewDist, noiseRot);
    let sun = uniforms.sunRadiance;

    // ── 2. Palette Blending (Pearl Frost Vine Body vs Sapphire Thorns) ─────────
    // Inward occlusion / crevice detection between the intertwining brier vines
    let headCenter = vec3f(0.0, world.y, 0.055);
    let radialOut = normalize(world - headCenter);
    let inward = clamp(-dot(flatN, radialOut), 0.0, 1.0);
    let geomCrevice = clamp(1.0 - abs(flatN.y), 0.0, 1.0) * inward;
    let creviceAmount = clamp(inward * 0.70 + geomCrevice * 0.40, 0.0, 1.0);

    // Vine body: pearl frost with deep sapphire crevices
    let vineColor = mix(PEARL_FROST, CREVICE_SAPPHIRE, creviceAmount * 0.85);

    // Thorns: smooth gradient from pearl root -> mid sapphire -> glowing cyan tip
    let thornBase = mix(PEARL_FROST, MID_SAPPHIRE, smoothstep(0.06, 0.55, tip01));
    let thornColor = mix(thornBase, TIP_CYAN, smoothstep(0.50, 1.0, tip01));

    let baseColor = select(vineColor, thornColor, isThorn);

    // ── 3. Refraction with Chromatic Dispersion from Sky LUT ───────────────────
    let path = clamp((0.20 + 0.35 * (1.0 - tip01)) * (0.85 + 1.2 * (1.0 - NdotV)), 0.03, 0.85);
    let transmit = exp(-ICE_ABSORB * path);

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

    var color = mix(behind * transmit * 1.30, baseColor, select(0.74, 0.82, isThorn));

    // ── 4. Internal Backscattering & Sun Transmission ────────────────────────
    let through = backScatter(N, L, V, 0.45, 2.4, 1.0);
    color += sun * INV_PI * baseColor * through * uniforms.sssStrength * 2.2 * mix(0.35, 1.0, shadow);

    // Ambient sky irradiance through the crystal volume
    color += shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity * INV_PI * baseColor * 1.35;

    // ── 5. Diamond Facet Specular & Fresnel Reflection Glaze ──────────────────
    // Satin sheen on pearl vines (roughness ~0.18), diamond-sharp on sapphire tips (roughness ~0.035)
    let rough = select(0.18, mix(0.14, 0.035, smoothstep(0.25, 1.0, tip01)), isThorn);
    let F = fresnelSchlick(NdotV, vec3f(0.055));
    let skyRefl = textureSampleLevel(skyLUT, skyLUTSampler, dirToLatLong(mirror), rough * 4.0).rgb;
    color = mix(color, skyRefl * vec3f(0.92, 0.97, 1.02), F * 0.95);

    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let D = distributionGGX(clamp(dot(N, H), 0.0, 1.0), rough);
        let Vis = visSmithGGXCorrelated(NdotV, NdotL, rough);
        let Fs = fresnelSchlick(clamp(dot(V, H), 0.0, 1.0), vec3f(0.055));
        color += sun * D * Vis * Fs * NdotL * shadow * 1.8;
    }

    // ── 6. Anime Elf Luminescent Mana Glow (Thorn Tips & Vine Crevices) ────────
    let t = uniforms.time;
    let pulse = 0.92 + 0.14 * sin(t * 2.4 + seed * 2.0);

    // Radiant luminescence concentrated at sharp thorn tips
    let tipGlow = select(0.0, pow(tip01, 2.6) * 1.85, isThorn);
    // Subtle inner vein glow in vine crevices
    let vineGlow = select(creviceAmount * 0.16, 0.0, isThorn);

    let emissiveColor = mix(vec3f(0.08, 0.48, 1.25), vec3f(0.25, 0.85, 1.65), tip01);
    let totalLuminescence = (tipGlow + vineGlow) * pulse * uniforms.crownGlow;
    color += emissiveColor * totalLuminescence * 0.65;

    // Edge rim Fresnel halo for ethereal magical anime presence
    let rimHalo = pow(1.0 - NdotV, 3.4) * 0.32 * uniforms.crownGlow;
    color += vec3f(0.18, 0.72, 1.38) * rimHalo;

    // ── 7. Dynamic Point Lights (SpellLights Interaction) ──────────────────────
    if (uniforms.spellLightCount > 0.5) {
        color += spellLightingSurface(
            world, N, V, baseColor, vec3f(0.055), rough, 0.4,
            uniforms.spellLightPos, uniforms.spellLightCol, uniforms.spellLightCount
        );
    }

    // ── 8. Atmospheric Aerial Perspective & Fog ───────────────────────────────
    color = applyAerial(
        color, uniforms.cameraPos, world, -V, L,
        skyLUT, skyLUTSampler, sun,
        uniforms.fogDensity, uniforms.fogHeightFalloff, uniforms.fogStart,
        uniforms.aerialStrength
    );

    // ── 9. Solid Opacity Floor ────────────────────────────────────────────────
    let alpha = clamp(0.90 + 0.09 * (1.0 - NdotV), 0.88, 0.99);
    fragmentOutputs.color = vec4f(color, alpha);
}
