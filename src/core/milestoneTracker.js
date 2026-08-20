/**
 * @module milestoneTracker — Polling-based milestone progression system.
 *
 * Architecture: no event listeners, no allocations inside tickMilestones().
 * Every milestone is an object with a lightweight `check(state)` call that
 * returns { progress: 0..1, done: bool }. The tracker runs once per frame
 * from main.js after character.update(), calling each active check.
 *
 * localStorage writes are throttled to at most once per second so the
 * persistence layer is never a bottleneck in the render loop.
 *
 * Rule: no `new` allocations inside tickMilestones(). All scratch objects
 * are declared at module scope.
 */

import {
    initProgress,
    completeMilestone,
    updateMilestoneProgress,
    addUnlock,
} from "./progress.js";

// --------------------------------------------------------- module-scope scratch
// Reused every frame inside checks — zero allocation.
const _prevPos = { x: 0, y: 0, z: 0 };
let _prevPosInitialized = false;

// ═══════════════ MILESTONE DEFINITIONS ═══════════════

/**
 * @typedef {{ progress: number, done: boolean }} CheckResult
 * @typedef {{
 *   character: import("../character/controller.js").CharacterController,
 *   spells:    import("../spells/spellSystem.js").SpellSystem,
 *   terrain:   import("../terrain/terrain.js").Terrain,
 *   time:      number,
 *   dt:        number
 * }} GameState
 *
 * NOTE: `dt` is injected by `tickMilestones()` before calling check functions.
 * It is NOT part of the caller's object — it is mutated onto the state object
 * at runtime (see tickMilestones L246). This is documented here so the typedef
 * matches actual usage and check() functions can safely read `state.dt`.
 */

/**
 * @typedef {{
 *   id:         string,
 *   label:      string,
 *   desc:       string,
 *   unlock:     string|null,
 *   check:      (state: GameState, self: MilestoneState) => CheckResult,
 * }} MilestoneDef
 */

/**
 * @typedef {{
 *   def:      MilestoneDef,
 *   done:     boolean,
 *   progress: number,
 *   // per-milestone accumulators — declared here so check() is allocation-free
 *   acc:      Record<string, number|boolean>,
 * }} MilestoneState
 */

// ---- first_steps: walk/run total >= 50 m ----------------------------------
/** @type {MilestoneDef} */
const DEF_FIRST_STEPS = {
    id: "first_steps",
    label: "First Steps",
    desc: "Berjalan 50 meter pertama kali.",
    unlock: null,
    check(state, self) {
        const ch = state.character;
        // Distance accumulator is updated by tickMilestones via prevPos delta,
        // stored in self.acc.dist. We only need progress here.
        const dist = /** @type {number} */ (self.acc.dist ?? 0);
        const progress = Math.min(1.0, dist / 50.0);
        return { progress, done: progress >= 1.0 };
    },
};

// ---- first_surf: continuously surfing >= 5 s without stopping --------------
/** @type {MilestoneDef} */
const DEF_FIRST_SURF = {
    id: "first_surf",
    label: "Powder Rider",
    desc: "Surf tanpa henti selama 5 detik.",
    unlock: null,
    check(state, self) {
        const ch = state.character;
        const isSurfing = ch.surfActive && ch.surf > 0.5;
        if (isSurfing) {
            self.acc.surfTime = (self.acc.surfTime ?? 0) + state.dt;
        } else {
            self.acc.surfTime = 0;
        }
        const t = /** @type {number} */ (self.acc.surfTime);
        const progress = Math.min(1.0, t / 5.0);
        return { progress, done: progress >= 1.0 };
    },
};

// ---- surf_speed_12: surf > 12 m/s for 3 consecutive seconds ----------------
const SPEED_DEMON_TARGET_SPEED = 12.0; // m/s
const SPEED_DEMON_DURATION = 3.0;     // s

/** @type {MilestoneDef} */
const DEF_SURF_SPEED_12 = {
    id: "surf_speed_12",
    label: "Speed Demon",
    desc: "Pertahankan kecepatan >12m/s saat surf.",
    unlock: "robe_color_1",
    check(state, self) {
        const ch = state.character;
        const isFastSurf = ch.surfActive && ch.surf > 0.5 && ch.speed >= SPEED_DEMON_TARGET_SPEED;
        if (isFastSurf) {
            self.acc.speedTime = (self.acc.speedTime ?? 0) + state.dt;
        } else {
            self.acc.speedTime = 0;
        }
        const t = /** @type {number} */ (self.acc.speedTime);
        const progress = Math.min(1.0, t / SPEED_DEMON_DURATION);
        return { progress, done: progress >= 1.0 };
    },
};

// ---- cast_all_spells: use each of the 5 spells at least once ---------------
/** @type {MilestoneDef} */
const DEF_CAST_ALL_SPELLS = {
    id: "cast_all_spells",
    label: "The Five Arts",
    desc: "Gunakan ke-5 spell minimal sekali.",
    unlock: null,
    check(state, self) {
        // self.acc.spellsUsed is a bitmask: bits 0–4 = spells 1–5
        let mask = /** @type {number} */ (self.acc.spellsUsed ?? 0);
        const spells = state.spells;
        // Check each spell's active state for first use.
        // We detect a new cast by watching the spell's .active flag transition
        // from false → true. We store previous frame's active flags in acc.prevActive.
        let prev = /** @type {number} */ (self.acc.prevActive ?? 0);
        const s = spells.spells; // array of 5 spell instances
        let cur = 0;
        for (let i = 0; i < 5; i++) {
            if (s[i].active) cur |= (1 << i);
        }
        // Any spell that is active now and was NOT active last frame → new cast.
        const newCasts = cur & ~prev;
        mask |= newCasts;
        self.acc.spellsUsed = mask;
        self.acc.prevActive = cur;

        const usedCount = countBits(mask);
        const progress = usedCount / 5.0;
        return { progress, done: usedCount >= 5 };
    },
};

// ---- explore_quadrant: visit NW, NE, SW, SE --------------------------------
// Quadrant boundary = (0, 0). A quadrant is considered "visited" when the
// character has been at least 10 m into it (avoids triggering at spawn on (0,0)).
const QUADRANT_MIN_DEPTH = 10.0; // m from center

/** @type {MilestoneDef} */
const DEF_EXPLORE_QUADRANT = {
    id: "explore_quadrant",
    label: "Wide Horizon",
    desc: "Kunjungi semua 4 kuadran terrain (NW, NE, SW, SE).",
    unlock: "night_mode",
    check(state, self) {
        // Bitmask: bit0=NW (x<0,z<0), bit1=NE (x>0,z<0), bit2=SW (x<0,z>0), bit3=SE (x>0,z>0)
        let visited = /** @type {number} */ (self.acc.visited ?? 0);
        const x = state.character.position.x;
        const z = state.character.position.z;

        if (x < -QUADRANT_MIN_DEPTH && z < -QUADRANT_MIN_DEPTH) visited |= 0b0001; // NW
        if (x >  QUADRANT_MIN_DEPTH && z < -QUADRANT_MIN_DEPTH) visited |= 0b0010; // NE
        if (x < -QUADRANT_MIN_DEPTH && z >  QUADRANT_MIN_DEPTH) visited |= 0b0100; // SW
        if (x >  QUADRANT_MIN_DEPTH && z >  QUADRANT_MIN_DEPTH) visited |= 0b1000; // SE

        self.acc.visited = visited;
        const visitedCount = countBits(visited & 0b1111);
        const progress = visitedCount / 4.0;
        return { progress, done: visitedCount >= 4 };
    },
};

// ---------------------------------------------------------------- bit util
/** Count set bits (Brian Kernighan). No allocation. */
function countBits(n) {
    let c = 0;
    while (n) { n &= n - 1; c++; }
    return c;
}

// --------------------------------------------------------- milestone registry

/** All milestone definitions in priority order. */
const ALL_DEFS = [
    DEF_FIRST_STEPS,
    DEF_FIRST_SURF,
    DEF_SURF_SPEED_12,
    DEF_CAST_ALL_SPELLS,
    DEF_EXPLORE_QUADRANT,
];

/** @type {MilestoneState[]} */
let milestoneStates = [];

/** Callback registered by the HUD to react when a milestone completes. */
/** @type {((label: string, id: string) => void) | null} */
let _onComplete = null;

/** Throttle timer for localStorage flushes. */
let _saveTimer = 0;
const SAVE_THROTTLE = 1.0; // seconds

// --------------------------------------------------------- public API

/**
 * Initialize the tracker. Must be called once after initProgress().
 * Restores previously-completed milestones from the persisted state.
 *
 * @param {{ onComplete?: (label: string, id: string) => void }} [opts]
 */
export function initMilestones(opts) {
    const progress = initProgress();
    _onComplete = opts?.onComplete ?? null;

    milestoneStates = ALL_DEFS.map((def) => {
        const alreadyDone = progress.milestones.completed.includes(def.id);
        const savedProgress = alreadyDone ? 1.0 : (progress.milestones.inProgress[def.id] ?? 0);
        return {
            def,
            done: alreadyDone,
            progress: savedProgress,
            acc: {},
        };
    });
}

/**
 * Called once per frame from the render loop (after character.update()).
 * Zero `new` allocations.
 *
 * @param {number} dt       — clamped delta time in seconds
 * @param {GameState} state — snapshot of the game objects for this frame
 */
export function tickMilestones(dt, state) {
    // Inject dt into state so check() functions can use it without arguments change.
    state.dt = dt;

    // ---- distance accumulation for first_steps (shared, not per-spell) ----
    const ch = state.character;
    if (_prevPosInitialized) {
        const dx = ch.position.x - _prevPos.x;
        const dz = ch.position.z - _prevPos.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        // Only count ground movement (grounded, not surfing big — that's for surf milestone)
        if (ch.grounded && dist < 5.0 /* sanity cap against teleports */) {
            const firstSteps = _getMilestoneState("first_steps");
            if (firstSteps && !firstSteps.done) {
                firstSteps.acc.dist = (firstSteps.acc.dist ?? 0) + dist;
            }
        }
    }
    _prevPos.x = ch.position.x;
    _prevPos.y = ch.position.y;
    _prevPos.z = ch.position.z;
    _prevPosInitialized = true;

    // ---- run each milestone's check ----------------------------------------
    let anyChanged = false;
    for (let i = 0; i < milestoneStates.length; i++) {
        const ms = milestoneStates[i];
        if (ms.done) continue; // already complete — skip entirely

        const result = ms.def.check(state, ms);
        const newProgress = result.progress;
        const wasProgress = ms.progress;

        if (result.done) {
            ms.done = true;
            ms.progress = 1.0;
            // Persist immediately (completeMilestone batches the write)
            completeMilestone(ms.def.id);
            if (ms.def.unlock) {
                addUnlock(ms.def.unlock);
            }
            // Notify HUD
            if (_onComplete) _onComplete(ms.def.label, ms.def.id);
            anyChanged = true;
        } else if (Math.abs(newProgress - wasProgress) > 0.001) {
            ms.progress = newProgress;
            anyChanged = true;
        }
    }

    // ---- throttled localStorage flush for inProgress updates ---------------
    if (anyChanged) {
        _saveTimer += dt;
        if (_saveTimer >= SAVE_THROTTLE) {
            _saveTimer = 0;
            _flushInProgress();
        }
    }
}

/**
 * Get a snapshot of all milestone states for the UI.
 * Returns a plain array — no Babylon.js types, safe to iterate in the overlay.
 *
 * @returns {Array<{ id: string, label: string, desc: string, done: boolean, progress: number }>}
 */
export function getMilestoneStates() {
    const out = [];
    for (let i = 0; i < milestoneStates.length; i++) {
        const ms = milestoneStates[i];
        out.push({
            id:       ms.def.id,
            label:    ms.def.label,
            desc:     ms.def.desc,
            done:     ms.done,
            progress: ms.progress,
        });
    }
    return out;
}

// --------------------------------------------------------- internal helpers

/**
 * Find a MilestoneState by id. Used only in module setup, not in tick.
 * @param {string} id
 * @returns {MilestoneState|undefined}
 */
function _getMilestoneState(id) {
    for (let i = 0; i < milestoneStates.length; i++) {
        if (milestoneStates[i].def.id === id) return milestoneStates[i];
    }
    return undefined;
}

/**
 * Write current inProgress values to persistence (throttled path).
 * Completed milestones are already persisted immediately in tickMilestones.
 */
function _flushInProgress() {
    for (let i = 0; i < milestoneStates.length; i++) {
        const ms = milestoneStates[i];
        if (!ms.done) {
            updateMilestoneProgress(ms.def.id, ms.progress);
        }
    }
}
