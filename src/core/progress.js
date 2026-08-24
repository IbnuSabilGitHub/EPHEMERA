/**
 * @module progress — Central progress persistence and localStorage layer.
 *
 * This file is the single point of entry to `localStorage` for the entire game.
 * If `localStorage` is disabled or unavailable (e.g. inside an iframe sandbox,
 * private browsing, or due to browser security settings), all functions gracefully
 * fallback to an in-memory store so the game continues to work without throwing errors.
 */

const STORAGE_KEY = "snowflow_progress";

const DEFAULT_PROGRESS = {
    version: 1,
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

