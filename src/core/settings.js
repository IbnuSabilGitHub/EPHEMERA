/**
 * @module settings — Central tuning + toggle store for all runtime parameters.
 *
 * Architecture:
 *   `S` is a **flat plain object** read directly by systems every frame — no
 *   getters, no proxies, no allocation. This is a deliberate performance
 *   choice: the render loop reads dozens of values per frame, and any
 *   indirection (Proxy, getter, Map.get) would be measurable.
 *
 *   `SCHEMA` is metadata the settings overlay builds its widgets from.
 *
 *   `onChange(key, fn)` lets systems react to edits that need immediate work
 *   (rebuilding a render target, re-freezing a material, resizing the engine)
 *   rather than just being sampled next frame.
 *
 * Write path (never called from the render loop):
 *   `set(key, value)` → updates `S[key]` → fires onChange listeners
 *   `applyPreset(name)` → batch-sets keys that differ from ultra
 *
 * Consumers: virtually every subsystem reads `S` directly.
 */

/** @type {Record<string, number|boolean|string>} */
export const S = {
    // ---------------------------------------------------------------- quality
    preset: "ultra",
    resolutionScale: 1.0,

    // ------------------------------------------------------------------- sun
    sunAzimuth: 118, // degrees, compass bearing of the sun
    // Low enough for long raking shadows, high enough that the beam still
    // carries real energy — below ~10 degrees the air mass eats so much of it
    // that the scene goes flat and sky-lit.
    sunElevation: 13.0,
    sunIntensity: 4.2,
    sunTempWarm: 1.0, // 0 = neutral white, 1 = full warm low-sun tint
    ambientIntensity: 1.0,
    ambientBlue: 1.0, // strength of the cool shadow shift

    // ------------------------------------------------------------- atmosphere
    fogDensity: 0.0072,
    fogHeightFalloff: 0.045,
    fogStart: 24,
    aerialStrength: 1.0,
    // Degrees. Drives sastrugi shear and dune orientation. Held 70-80 degrees
    // away from `sunAzimuth`: sastrugi ridges run along the wind, so when the
    // two align the sun rakes down every ridge, lights both flanks identically
    // and the fine structure reads as flat ground.
    windDirection: 42,
    windStrength: 1.0,
    /** Far-field mountain range on the skybox. */
    showMountains: true,
    /** Peak height of that range, metres. */
    mountainHeight: 2150,
    /** Strength of the volumetric shafts spilling past dune crests. */
    shaftStrength: 0.30,

    // ------------------------------------------------------------------- snow
    glintIntensity: 0.55,
    glintGrazing: 0.72, // how hard the grazing-angle gate bites
    sssStrength: 1.0,
    sssRadius: 1.0,
    detailNormalStrength: 1.0,
    macroHeightScale: 1.0,
    sastrugiStrength: 1.0,
    /** Procedural seed for world terrain, dunes, rocks, and distant mountains. */
    worldSeed: 1337,

    // ------------------------------------------------------------- lake & ice
    enableLake: true,
    lakeCenterX: 60.0,
    lakeCenterZ: 80.0,
    lakeRadius: 65.0,
    lakeShoreWidth: 15.0,
    lakeElevation: 0.5,
    /** Shoreline irregularity amplitude (0 = circular, 0.40 = deep coves). */
    lakeShapeAmp: 0.22,
    /** Number of primary lobes / bays around perimeter. */
    lakeShapeFreq: 3.0,
    /** Random seed / angular rotation offset for shoreline contour. */
    lakeSeed: 0.0,

    // ----------------------------------------------------------- deformation
    deformDepth: 1.0,
    deformBerm: 1.0,
    refillRate: 1.0,
    deformResolution: 2048,

    // ------------------------------------------------------------- snow-surf
    /** Unlimited booster energy mode (no drain, infinite thrust). */
    unlimitedBooster: false,
    /** Height of the breaking wall thrown by a carve. */
    wakeHeight: 0.65,
    /** Density of the plume shed off the wake's lip. */
    wakeSpray: 0.65,
    /** Screen-space speed streaks while surfing. */
    windStreaks: true,
    streakStrength: 1.0,

    // ----------------------------------------------------------- aurora-silk
    auroraAlwaysOn: false,
    auroraPalette: "Borealis", // "Borealis" | "Twilight" | "Ember" | "Spectrum"
    auroraHeight: 1.2,
    auroraWave: 0.65,
    auroraFlow: 1.2,
    auroraRays: 0.75,
    auroraBrightness: 1.6,
    auroraSparkles: 160,
    auroraLightSpill: 2.8,
    auroraTrailDuration: 8.0,

    // ---------------------------------------------------------------- spells
    /** Master toggle. Off cancels everything in flight and hides both meshes. */
    showSpells: true,
    /** Brightness of the dynamic lights the spells emit. */
    spellLight: 1.0,
    /** Density of the spray every spell throws. */
    spellSpray: 1.0,
    /**
     * Artistic scale on the water's absorption path — glacial melt at one end,
     * tap water at the other. The right value depends on the sun elevation, so
     * it is a slider rather than a constant.
     */
    waterDepthTint: 1.0,

    // ------------------------------------------------------------------ post
    taa: true,
    ssr: true,
    dof: true,
    bloom: true,
    grain: true,
    sharpen: true,
    tonemap: "agx", // "agx" | "aces" | "none"
    // Measured, not guessed: sunlit snow here sits around 12 in linear, and at
    // this exposure it lands near AgX normalised 0.79, where the curve's slope
    // is 0.09 per stop. Higher exposures push it into the shoulder, where the
    // slope collapses and every lit slope resolves to the same flat white.
    exposure: 0.105,
    contrast: 1.14,
    bloomStrength: 0.22,
    grainStrength: 0.022,
    sharpenStrength: 0.55,
    chromaticAberration: true,
    chromaStrength: 0.3,
    shockwave: true,
    shockwaveStrength: 0.35,
    frostVignette: true,
    frostStrength: 0.35,

    // --------------------------------------------------------------- systems
    showTerrain: true,
    showCharacter: true,
    showCrown: true,
    crownGlow: 1.0,
    crownParticles: true,
    showSwords: true,
    swordsGlow: 1.0,
    swordsParticles: true,
    showWake: true,
    showLightShafts: true,
    wireframe: false,
    freezeTime: false,

    // ----------------------------------------------------------------- debug
    debugView: "beauty", // beauty | deform | normals | depth | cascades | footprint | fineNormals
};

/**
 * Widget metadata. `t`: "f" float slider, "b" bool toggle, "e" enum.
 * @type {{group:string, items:Array<{k:string,l:string,t:string,min?:number,max?:number,step?:number,opts?:string[]}>}[]}
 */
export const SCHEMA = [
    {
        group: "Sun & Sky",
        items: [
            { k: "sunAzimuth", l: "Azimuth", t: "f", min: 0, max: 360, step: 1 },
            { k: "sunElevation", l: "Elevation", t: "f", min: 0.5, max: 45, step: 0.1 },
            { k: "sunIntensity", l: "Intensity", t: "f", min: 0, max: 10, step: 0.05 },
            { k: "sunTempWarm", l: "Warmth", t: "f", min: 0, max: 1, step: 0.01 },
            { k: "ambientIntensity", l: "Ambient", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "ambientBlue", l: "Ambient blue", t: "f", min: 0, max: 2, step: 0.01 },
        ],
    },
    {
        group: "Atmosphere",
        items: [
            { k: "fogDensity", l: "Fog density", t: "f", min: 0, max: 0.03, step: 0.0001 },
            { k: "fogHeightFalloff", l: "Height falloff", t: "f", min: 0, max: 0.3, step: 0.001 },
            { k: "aerialStrength", l: "Aerial persp.", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "windDirection", l: "Wind dir", t: "f", min: 0, max: 360, step: 1 },
            { k: "windStrength", l: "Wind strength", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "showMountains", l: "Far range", t: "b" },
            { k: "mountainHeight", l: "Range height", t: "f", min: 0, max: 2500, step: 10 },
            { k: "showLightShafts", l: "Light shafts", t: "b" },
            { k: "shaftStrength", l: "Shaft amt", t: "f", min: 0, max: 2, step: 0.01 },
        ],
    },
    {
        group: "Snow",
        items: [
            { k: "glintIntensity", l: "Glint", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "glintGrazing", l: "Glint gate", t: "f", min: 0, max: 1, step: 0.01 },
            { k: "sssStrength", l: "SSS strength", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "sssRadius", l: "SSS radius", t: "f", min: 0.1, max: 3, step: 0.01 },
            { k: "detailNormalStrength", l: "Detail normals", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "macroHeightScale", l: "Dune height", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "sastrugiStrength", l: "Sastrugi", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "worldSeed", l: "World seed", t: "f", min: 1, max: 999999, step: 1 },
        ],
    },
    {
        group: "Deformation",
        items: [
            { k: "deformDepth", l: "Depth", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "deformBerm", l: "Berm mass", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "refillRate", l: "Refill rate", t: "f", min: 0, max: 4, step: 0.01 },
        ],
    },
    {
        group: "Snow-surf",
        items: [
            { k: "unlimitedBooster", l: "Unlimited booster", t: "b" },
            { k: "wakeHeight", l: "Wake height", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "wakeSpray", l: "Plume density", t: "f", min: 0, max: 2.5, step: 0.01 },
            { k: "windStreaks", l: "Speed streaks", t: "b" },
            { k: "streakStrength", l: "Streak amt", t: "f", min: 0, max: 2, step: 0.01 },
            { k: "showWake", l: "Wake mesh", t: "b" },
        ],
    },
    {
        group: "Aurora Silk (Booster)",
        items: [
            { k: "auroraAlwaysOn", l: "Always on (Test)", t: "b" },
            { k: "auroraPalette", l: "Palette", t: "e", opts: ["Borealis", "Twilight", "Ember", "Spectrum"] },
            { k: "auroraHeight", l: "Curtain height", t: "f", min: 0.2, max: 3.0, step: 0.05 },
            { k: "auroraWave", l: "Billow wave", t: "f", min: 0.0, max: 1.5, step: 0.05 },
            { k: "auroraFlow", l: "Flow speed", t: "f", min: 0.0, max: 3.0, step: 0.05 },
            { k: "auroraRays", l: "Ray streaks", t: "f", min: 0.0, max: 1.0, step: 0.01 },
            { k: "auroraBrightness", l: "Brightness", t: "f", min: 0.2, max: 3.5, step: 0.05 },
            { k: "auroraSparkles", l: "Star motes", t: "f", min: 0, max: 240, step: 10 },
            { k: "auroraLightSpill", l: "Light spill", t: "f", min: 0.0, max: 8.0, step: 0.05 },
            { k: "auroraTrailDuration", l: "Trail duration", t: "f", min: 2.0, max: 20.0, step: 0.5 },
        ],
    },
    {
        group: "Spells",
        items: [
            { k: "showSpells", l: "Spells", t: "b" },
            { k: "spellLight", l: "Spell light", t: "f", min: 0, max: 3, step: 0.01 },
            { k: "spellSpray", l: "Spell spray", t: "f", min: 0, max: 2.5, step: 0.01 },
            { k: "waterDepthTint", l: "Water depth", t: "f", min: 0, max: 3, step: 0.01 },
        ],
    },
    {
        group: "Post",
        items: [
            { k: "taa", l: "TAA", t: "b" },
            { k: "ssr", l: "SSR (ice)", t: "b" },
            { k: "dof", l: "Depth of field", t: "b" },
            { k: "bloom", l: "Bloom", t: "b" },
            { k: "grain", l: "Film grain", t: "b" },
            { k: "sharpen", l: "Sharpen", t: "b" },
            { k: "tonemap", l: "Tonemap", t: "e", opts: ["agx", "aces", "none"] },
            { k: "exposure", l: "Exposure", t: "f", min: 0.01, max: 0.6, step: 0.005 },
            { k: "contrast", l: "Contrast", t: "f", min: 0.5, max: 2, step: 0.01 },
            { k: "bloomStrength", l: "Bloom amt", t: "f", min: 0, max: 1, step: 0.005 },
            { k: "grainStrength", l: "Grain amt", t: "f", min: 0, max: 0.1, step: 0.001 },
            { k: "sharpenStrength", l: "Sharpen amt", t: "f", min: 0, max: 1, step: 0.01 },
            { k: "chromaticAberration", l: "Chromatic Aberr.", t: "b" },
            { k: "chromaStrength", l: "Chroma strength", t: "f", min: 0, max: 2.5, step: 0.05 },
            { k: "shockwave", l: "Impact Shockwave", t: "b" },
            { k: "shockwaveStrength", l: "Shockwave power", t: "f", min: 0, max: 2.5, step: 0.05 },
            { k: "frostVignette", l: "Ice Vignette", t: "b" },
            { k: "frostStrength", l: "Frost amt", t: "f", min: 0, max: 1.5, step: 0.02 },
        ],
    },
    {
        group: "Systems",
        items: [
            { k: "showTerrain", l: "Terrain", t: "b" },
            { k: "showCharacter", l: "Character", t: "b" },
            { k: "showCrown", l: "Ice Crown", t: "b" },
            { k: "crownGlow", l: "Crown Glow", t: "f", min: 0, max: 2.5, step: 0.05 },
            { k: "crownParticles", l: "Crown Sparkles", t: "b" },
            { k: "showSwords", l: "Floating Swords", t: "b" },
            { k: "swordsGlow", l: "Swords Glow", t: "f", min: 0, max: 2.5, step: 0.05 },
            { k: "swordsParticles", l: "Swords Sparks", t: "b" },
            { k: "wireframe", l: "Wireframe", t: "b" },
            { k: "freezeTime", l: "Freeze time", t: "b" },
            { k: "resolutionScale", l: "Resolution", t: "f", min: 0.5, max: 1.5, step: 0.05 },
            {
                k: "debugView", l: "Debug view", t: "e",
                opts: ["beauty", "deform", "normals", "depth", "cascades", "footprint",
                       "fineNormals", "shadow", "ndotl", "shadowMap", "albedo"],
            },
        ],
    },
];

/** Quality presets. Only the keys that differ from `ultra` need listing. */
export const PRESETS = {
    ultra: {},
    high: { deformResolution: 2048, resolutionScale: 1.0, ssr: true, dof: true },
    balanced: {
        deformResolution: 1024, resolutionScale: 0.85,
        ssr: false, dof: false,
    },
};

/** @type {Map<string, Set<(v:any, k:string) => void>>} */
const listeners = new Map();

/**
 * Subscribe to a settings key. Returns an unsubscribe function.
 * @param {string|string[]} keys
 * @param {(v:any, k:string) => void} fn
 */
export function onChange(keys, fn) {
    const list = typeof keys === "string" ? [keys] : keys;
    for (let i = 0; i < list.length; i++) {
        let set = listeners.get(list[i]);
        if (!set) {
            set = new Set();
            listeners.set(list[i], set);
        }
        set.add(fn);
    }
    return () => {
        for (let i = 0; i < list.length; i++) listeners.get(list[i])?.delete(fn);
    };
}

/**
 * Write a settings value and notify subscribers. Never called from the render
 * loop — only from the overlay and preset application.
 * @param {string} k
 * @param {number|boolean|string} v
 */
export function set(k, v) {
    if (S[k] === v) return;
    S[k] = v;
    const set_ = listeners.get(k);
    if (set_) for (const fn of set_) fn(v, k);
    const any_ = listeners.get("*");
    if (any_) for (const fn of any_) fn(v, k);
}

/** @param {keyof typeof PRESETS} name */
export function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    S.preset = name;
    for (const k in p) set(k, p[k]);
}
