/**
 * @module progress — Central progress persistence and localStorage layer.
 *
 * This file is the single point of entry to `localStorage` for the entire game.
 * If `localStorage` is disabled or unavailable (e.g. inside an iframe sandbox,
 * private browsing, or due to browser security settings), all functions gracefully
 * fallback to an in-memory store so the game continues to work without throwing errors.
 */

const STORAGE_KEY = "snowflow_progress";

const DEFAULT_WORLD = {
    id: "world_default",
    name: "Frostpeak Sanctuary",
    seed: 1337,
    createdAt: 1773040000000,
    lastPlayed: 1773040000000
};

const DEFAULT_PROFILE = {
    name: "Frost Wanderer",
    title: "Cryo Adept"
};

const DEFAULT_PROGRESS = {
    version: 1,
    profile: DEFAULT_PROFILE,
    worlds: [DEFAULT_WORLD],
    activeWorldId: "world_default",
    milestones: {
        completed: [],           // array of string IDs
        inProgress: {}           // { milestoneId: number (0.0–1.0) }
    },
    unlocks: [],               // array of string keys
    equippedSlots: [0, 1, 2],  // array of 3 spell indices (0..6) for keys 1..3
    settings: {
        volumeSFX: 0.8
    },
    hintsShown: false
};

/** @type {typeof DEFAULT_PROGRESS|null} */
let currentProgress = null;
let useLocalStorage = false;
/** @type {Array<(slots: number[]) => void>} */
const equippedSlotsListeners = [];

// Check if localStorage is available and writeable
try {
    if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
        const testKey = "__storage_test__";
        window.localStorage.setItem(testKey, testKey);
        window.localStorage.removeItem(testKey);
        useLocalStorage = true;
    }
} catch (e) {
    console.warn("localStorage is blocked or disabled. Using in-memory fallback.", e);
}

/**
 * Saves current progress state to localStorage if available.
 */
function saveProgress() {
    if (!currentProgress) return;
    if (useLocalStorage) {
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(currentProgress));
        } catch (e) {
            console.warn("Failed to save progress to localStorage:", e);
        }
    }
}

/**
 * Initializes the progress state.
 * If progress already exists in localStorage, it is loaded, validated, and merged.
 * Otherwise, it initializes the default progress structure.
 * @returns {typeof DEFAULT_PROGRESS} The current progress state.
 */
export function initProgress() {
    if (currentProgress !== null) {
        return currentProgress;
    }

    let loaded = null;
    if (useLocalStorage) {
        try {
            const data = window.localStorage.getItem(STORAGE_KEY);
            if (data) {
                loaded = JSON.parse(data);
            }
        } catch (e) {
            console.warn("Failed to load progress from localStorage:", e);
        }
    }

    // Initialize with default if no data loaded or version mismatched
    if (!loaded || typeof loaded !== "object" || loaded.version !== DEFAULT_PROGRESS.version) {
        currentProgress = JSON.parse(JSON.stringify(DEFAULT_PROGRESS));
        saveProgress();
    } else {
        // Safe deep merging to guarantee all keys exist with correct defaults
        currentProgress = {
            version: loaded.version || DEFAULT_PROGRESS.version,
            profile: {
                name: typeof loaded.profile?.name === "string" && loaded.profile.name.trim() !== ""
                    ? loaded.profile.name.trim()
                    : DEFAULT_PROFILE.name,
                title: typeof loaded.profile?.title === "string"
                    ? loaded.profile.title
                    : DEFAULT_PROFILE.title
            },
            worlds: Array.isArray(loaded.worlds) && loaded.worlds.length > 0
                ? loaded.worlds.map((w, idx) => ({
                    id: w.id || `world_${idx}`,
                    name: w.name || `Expedition Realm ${idx + 1}`,
                    seed: typeof w.seed === "number" ? w.seed : 1337,
                    createdAt: w.createdAt || Date.now(),
                    lastPlayed: w.lastPlayed || Date.now()
                }))
                : [JSON.parse(JSON.stringify(DEFAULT_WORLD))],
            activeWorldId: typeof loaded.activeWorldId === "string"
                ? loaded.activeWorldId
                : DEFAULT_WORLD.id,
            milestones: {
                completed: Array.isArray(loaded.milestones?.completed)
                    ? loaded.milestones.completed
                    : [],
                inProgress: (loaded.milestones?.inProgress && typeof loaded.milestones.inProgress === "object")
                    ? loaded.milestones.inProgress
                    : {}
            },
            unlocks: Array.isArray(loaded.unlocks) ? loaded.unlocks : [],
            equippedSlots: (() => {
                if (Array.isArray(loaded.equippedSlots)) {
                    const unique = [];
                    for (const n of loaded.equippedSlots) {
                        if (typeof n === 'number' && n >= 0 && n <= 5 && !unique.includes(n)) {
                            unique.push(n);
                        }
                    }
                    for (let c = 0; c <= 5 && unique.length < 3; c++) {
                        if (!unique.includes(c)) unique.push(c);
                    }
                    return unique.slice(0, 3);
                }
                return DEFAULT_PROGRESS.equippedSlots.slice();
            })(),
            settings: {
                volumeSFX: typeof (loaded.settings?.volumeSFX ?? loaded.settings?.volumeSfx) === "number"
                    ? (loaded.settings?.volumeSFX ?? loaded.settings?.volumeSfx)
                    : DEFAULT_PROGRESS.settings.volumeSFX
            },
            hintsShown: typeof loaded.hintsShown === "boolean"
                ? loaded.hintsShown
                : DEFAULT_PROGRESS.hintsShown
        };
        saveProgress();
    }

    return currentProgress;
}

/**
 * Gets the current progress state.
 * @returns {typeof DEFAULT_PROGRESS} The current progress state.
 */
export function getProgress() {
    if (currentProgress === null) {
        initProgress();
    }
    return currentProgress;
}

/**
 * Completes a milestone (idempotent).
 * Removes the milestone from the inProgress map and appends it to completed.
 * @param {string} id The milestone ID to complete.
 * @returns {boolean} True if the milestone was newly completed, false if already completed.
 */
export function completeMilestone(id) {
    if (currentProgress === null) {
        initProgress();
    }
    const completed = currentProgress.milestones.completed;
    if (!completed.includes(id)) {
        completed.push(id);
        if (currentProgress.milestones.inProgress[id] !== undefined) {
            delete currentProgress.milestones.inProgress[id];
        }
        saveProgress();
        return true;
    }
    return false;
}

/**
 * Updates the numeric progress of a milestone (clamped to 0.0 - 1.0).
 * If the milestone is already completed, the progress update is ignored.
 * @param {string} id The milestone ID to update.
 * @param {number} value The progress value (0.0 to 1.0).
 */
export function updateMilestoneProgress(id, value) {
    if (currentProgress === null) {
        initProgress();
    }
    if (currentProgress.milestones.completed.includes(id)) {
        return;
    }
    const clampedValue = Math.max(0.0, Math.min(1.0, value));
    currentProgress.milestones.inProgress[id] = clampedValue;
    saveProgress();
}

/**
 * Adds an unlock key (idempotent).
 * @param {string} key The unlock key to add.
 * @returns {boolean} True if the key was newly added, false if already unlocked.
 */
export function addUnlock(key) {
    if (currentProgress === null) {
        initProgress();
    }
    const unlocks = currentProgress.unlocks;
    if (!unlocks.includes(key)) {
        unlocks.push(key);
        saveProgress();
        return true;
    }
    return false;
}

/**
 * Checks if a key is unlocked.
 * @param {string} key The unlock key.
 * @returns {boolean} True if unlocked, false otherwise.
 */
export function hasUnlock(key) {
    if (currentProgress === null) {
        initProgress();
    }
    return currentProgress.unlocks.includes(key);
}

/**
 * Resets the entire progress state to defaults.
 * @returns {typeof DEFAULT_PROGRESS} The reset progress state.
 */
export function resetProgress() {
    currentProgress = JSON.parse(JSON.stringify(DEFAULT_PROGRESS));
    saveProgress();
    return currentProgress;
}

/**
 * Sets the hintsShown state and persists it.
 * @param {boolean} value
 */
export function setHintsShown(value) {
    if (currentProgress === null) {
        initProgress();
    }
    currentProgress.hintsShown = value;
    saveProgress();
}

/**
 * Saves audio settings.
 * @param {number} volumeSFX 
 */
export function saveAudioSettings(volumeSFX) {
    if (currentProgress === null) {
        initProgress();
    }
    currentProgress.settings.volumeSFX = volumeSFX;
    saveProgress();
}

/**
 * Gets the current 3 equipped spell indices (0..6).
 * @returns {number[]} Array of 3 spell indices
 */
export function getEquippedSlots() {
    if (currentProgress === null) {
        initProgress();
    }
    return currentProgress.equippedSlots || DEFAULT_PROGRESS.equippedSlots.slice();
}

/**
 * Assigns a spell index (0..6) to a specific slot (0, 1, or 2).
 * @param {number} slotIdx 0, 1, or 2
 * @param {number} spellIdx 0..6
 */
export function setEquippedSlot(slotIdx, spellIdx) {
    if (currentProgress === null) {
        initProgress();
    }
    if (slotIdx < 0 || slotIdx > 2 || spellIdx < 0 || spellIdx > 5) return;
    
    // If this spell is already in another slot, swap it to prevent duplicate skills across slots!
    const existingSlotIdx = currentProgress.equippedSlots.indexOf(spellIdx);
    if (existingSlotIdx !== -1 && existingSlotIdx !== slotIdx) {
        const prevSpell = currentProgress.equippedSlots[slotIdx];
        currentProgress.equippedSlots[existingSlotIdx] = prevSpell;
    }
    currentProgress.equippedSlots[slotIdx] = spellIdx;
    saveProgress();

    // Notify all listeners
    const slots = currentProgress.equippedSlots.slice();
    for (let i = 0; i < equippedSlotsListeners.length; i++) {
        try {
            equippedSlotsListeners[i](slots);
        } catch (err) {
            console.error("Error in equippedSlots listener:", err);
        }
    }
}

/**
 * Replace all equipped slots at once ensuring all 3 slots have unique spell indices.
 * @param {number[]} newSlots Array of 3 spell indices
 */
export function setEquippedSlots(newSlots) {
    if (currentProgress === null) {
        initProgress();
    }
    if (!Array.isArray(newSlots) || newSlots.length !== 3) return;
    
    const unique = [];
    for (const n of newSlots) {
        const val = Math.max(0, Math.min(5, Math.floor(n)));
        if (!unique.includes(val)) {
            unique.push(val);
        }
    }
    for (let c = 0; c <= 5 && unique.length < 3; c++) {
        if (!unique.includes(c)) unique.push(c);
    }
    currentProgress.equippedSlots = unique.slice(0, 3);
    saveProgress();

    const slots = currentProgress.equippedSlots.slice();
    for (let i = 0; i < equippedSlotsListeners.length; i++) {
        try {
            equippedSlotsListeners[i](slots);
        } catch (err) {
            console.error("Error in equippedSlots listener:", err);
        }
    }
}

/**
 * Subscribe to equipped slots change events.
 * @param {(slots: number[]) => void} callback
 * @returns {() => void} Unsubscribe function
 */
export function onEquippedSlotsChange(callback) {
    equippedSlotsListeners.push(callback);
    return () => {
        const idx = equippedSlotsListeners.indexOf(callback);
        if (idx !== -1) equippedSlotsListeners.splice(idx, 1);
    };
}

// ═══════════════ PROFILE & WORLD SLOTS API ═══════════════

/** @type {Array<(profile: { name: string, title: string }) => void>} */
const profileListeners = [];
/** @type {Array<(world: { id: string, name: string, seed: number }) => void>} */
const worldListeners = [];

/**
 * Get the current player profile.
 * @returns {{ name: string, title: string }}
 */
export function getProfile() {
    if (currentProgress === null) initProgress();
    return currentProgress.profile || DEFAULT_PROFILE;
}

/**
 * Set the player codename/title.
 * @param {string} name
 * @param {string} [title]
 */
export function setProfileName(name, title) {
    if (currentProgress === null) initProgress();
    if (typeof name === "string" && name.trim()) {
        currentProgress.profile.name = name.trim().slice(0, 24);
    }
    if (typeof title === "string" && title.trim()) {
        currentProgress.profile.title = title.trim().slice(0, 24);
    }
    saveProgress();
    const prof = { ...currentProgress.profile };
    for (let i = 0; i < profileListeners.length; i++) {
        try { profileListeners[i](prof); } catch (e) { console.error(e); }
    }
}

/**
 * Subscribe to profile change events.
 * @param {(profile: { name: string, title: string }) => void} callback
 * @returns {() => void}
 */
export function onProfileChange(callback) {
    profileListeners.push(callback);
    return () => {
        const idx = profileListeners.indexOf(callback);
        if (idx !== -1) profileListeners.splice(idx, 1);
    };
}

// ═══════════════ EXPEDITION REALM SLOTS API ═══════════════

/**
 * Get all saved world slots.
 * @returns {Array<{ id: string, name: string, seed: number, createdAt: number, lastPlayed: number }>}
 */
export function getWorldSlots() {
    if (currentProgress === null) initProgress();
    return currentProgress.worlds || [DEFAULT_WORLD];
}

/**
 * Get the currently active world slot.
 * @returns {{ id: string, name: string, seed: number, createdAt: number, lastPlayed: number }}
 */
export function getActiveWorld() {
    if (currentProgress === null) initProgress();
    const worlds = currentProgress.worlds;
    const active = worlds.find(w => w.id === currentProgress.activeWorldId);
    return active || worlds[0] || DEFAULT_WORLD;
}

/**
 * Set the active world slot and update its lastPlayed timestamp.
 * @param {string} worldId
 * @returns {boolean} True if successfully activated
 */
export function setActiveWorld(worldId) {
    if (currentProgress === null) initProgress();
    const target = currentProgress.worlds.find(w => w.id === worldId);
    if (!target) return false;

    currentProgress.activeWorldId = target.id;
    target.lastPlayed = Date.now();
    saveProgress();

    const activeCopy = { ...target };
    for (let i = 0; i < worldListeners.length; i++) {
        try { worldListeners[i](activeCopy); } catch (e) { console.error(e); }
    }
    return true;
}

/**
 * Create a new world slot and make it active.
 * @param {string} name World designation
 * @param {number} seed World seed
 * @returns {{ id: string, name: string, seed: number, createdAt: number, lastPlayed: number }}
 */
export function createWorldSlot(name, seed) {
    if (currentProgress === null) initProgress();
    const cleanName = (typeof name === "string" && name.trim()) ? name.trim().slice(0, 32) : `Realm_${Date.now() % 10000}`;
    const cleanSeed = typeof seed === "number" && !isNaN(seed) ? Math.floor(Math.abs(seed)) : Math.floor(Math.random() * 900000) + 100000;

    const newWorld = {
        id: `world_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        seed: cleanSeed,
        createdAt: Date.now(),
        lastPlayed: Date.now()
    };

    currentProgress.worlds.unshift(newWorld); // Prepend to front
    currentProgress.activeWorldId = newWorld.id;
    saveProgress();

    const activeCopy = { ...newWorld };
    for (let i = 0; i < worldListeners.length; i++) {
        try { worldListeners[i](activeCopy); } catch (e) { console.error(e); }
    }
    return newWorld;
}

/**
 * Delete a world slot. Will not delete if only 1 world remains.
 * @param {string} worldId
 * @returns {boolean}
 */
export function deleteWorldSlot(worldId) {
    if (currentProgress === null) initProgress();
    if (currentProgress.worlds.length <= 1) return false;

    const idx = currentProgress.worlds.findIndex(w => w.id === worldId);
    if (idx === -1) return false;

    currentProgress.worlds.splice(idx, 1);

    if (currentProgress.activeWorldId === worldId) {
        currentProgress.activeWorldId = currentProgress.worlds[0].id;
    }
    saveProgress();

    const active = getActiveWorld();
    for (let i = 0; i < worldListeners.length; i++) {
        try { worldListeners[i](active); } catch (e) { console.error(e); }
    }
    return true;
}

/**
 * Subscribe to active world change events.
 * @param {(world: { id: string, name: string, seed: number }) => void} callback
 * @returns {() => void}
 */
export function onWorldChange(callback) {
    worldListeners.push(callback);
    return () => {
        const idx = worldListeners.indexOf(callback);
        if (idx !== -1) worldListeners.splice(idx, 1);
    };
}


