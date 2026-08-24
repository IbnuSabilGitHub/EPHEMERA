/**
 * @module input — Keyboard, mouse, and pointer-lock input system.
 *
 * Two classes of input state:
 *
 *   **Held state** — sampled every frame in `pollInput()`:
 *     moveX/moveZ  camera-relative WASD, normalised to a unit disc
 *     surf         RMB or LMB held
 *     sprint       Shift held
 *     boost        Shift or B held (surf booster)
 *     spellHeld2   LMB held (Ribbon spell continuous cast)
 *
 *   **Impulse state** — set on keydown, cleared at end of frame in `endFrame()`:
 *     jumpPressed, hudPressed, skinPressed, outfitPressed, snowSurfPressed
 *     spellPressed (1..6, consumed by SpellSystem)
 *
 * Keybinding Map:
 * ┌────────────┬──────────────────────────────┐
 * │ Key/Button │ Action                       │
 * ├────────────┼──────────────────────────────┤
 * │ WASD/Arrows│ Movement                     │
 * │ Space      │ Jump                         │
 * │ Shift      │ Sprint / Surf boost          │
 * │ B          │ Surf boost (alternate)       │
 * │ LMB        │ Surf start + Ribbon spell    │
 * │ RMB        │ Surf start                   │
 * │ 1-6        │ Cast spell #N                │
 * │ H          │ Toggle HUD visibility        │
 * │ K          │ Cycle character skin          │
 * │ L          │ Cycle character outfit        │
 * │ F1/`       │ Toggle debug overlay          │
 * │ Escape     │ Pause / Resume               │
 * │ Alt        │ Toggle pointer lock (no pause)│
 * │ Mouse Move │ Camera orbit (when locked)   │
 * │ Scroll     │ Camera zoom                  │
 * └────────────┴──────────────────────────────┘
 *
 * Pointer lock lifecycle:
 *   - Canvas click while PLAYING → request lock
 *   - Escape while PLAYING → release lock + pause
 *   - Alt while locked → release lock WITHOUT pausing
 *   - Pointer lock lost externally → auto-pause
 *
 * All input is gated by `isPlaying()` — menu/pause states ignore character input.
 * The only exceptions are F1/backtick (overlay) and Escape (state transitions).
 *
 * Allocation per frame: none.
 */

import { getGameState, setGameState, GAME_STATES, isPlaying, getPreviousState } from "./gameState.js";

// ═══════════════ INPUT STATE OBJECT ═══════════════

/**
 * Singleton input state, read directly by systems every frame.
 * Impulse fields (xxxPressed) are set to true on keydown and cleared in
 * `endFrame()` — consume them exactly once per frame.
 */
export const input = {
// Movement axes, camera-relative, already normalised to a unit disc.
moveX: 0,
moveZ: 0,
moving: false,

// Accumulated mouse delta since last `endFrame()`, in radians.
lookX: 0,
lookY: 0,

// Zoom, consumed by the camera rig.
zoomDelta: 0,

surf: false,             // LMB or RMB held — triggers surf mode
sprint: false,           // Shift held — run speed in walk mode
boost: false,            // Shift or B held — booster during surf
jumpPressed: false,      // Space key impulse (consumed once per frame)
hudPressed: false,       // H key impulse
skinPressed: false,      // K key impulse — cycle character skin
outfitPressed: false,    // L key impulse — cycle character outfit
snowSurfPressed: false,  // LMB/RMB impulse — initial surf engagement

/** @type {number} 0 = none, else 1..3 — slot index set on keydown, cleared each frame */
spellPressed: 0,
/** @type {boolean[]} Slot held state for keys 1..3 */
slotHeld: [false, false, false],
/** @type {boolean} LMB held — Ribbon spell continuous cast */
spellHeld2: false,

locked: false,           // True when pointer lock is active
};

// ═══════════════ INTERNAL STATE ═══════════════

/** Raw key-down state keyed by `KeyboardEvent.code`. */
const keys = Object.create(null);

/** Mouse sensitivity: radians per pixel of mouse movement. */
const LOOK_SCALE = 0.0022;

/** @type {(() => void)|null} */
let onToggleOverlay = null;

/**
 * Flag to distinguish "user pressed Alt to release cursor" from
 * "pointer lock was lost for another reason" (e.g. Escape or focus loss).
 * When true, the pointerlockchange handler does NOT auto-pause.
 */
let altUnlocking = false;

// ═══════════════ INITIALIZATION ═══════════════

/**
 * Bind all input event listeners to the canvas and document.
 *
 * Call once during boot. The `hooks` parameter wires optional callbacks:
 *   - `onToggleOverlay()` — invoked by F1/backtick, toggles the debug overlay
 *
 * @param {HTMLCanvasElement} canvas  The render canvas (pointer lock target)
 * @param {{ onToggleOverlay?: () => void }} [hooks]  Optional event hooks
 */
export function initInput(canvas, hooks) {
    onToggleOverlay = hooks?.onToggleOverlay ?? null;

    canvas.addEventListener("click", () => {
        if (!input.locked && isPlaying()) {
            canvas.requestPointerLock();
        }
    });

    document.addEventListener("pointerlockchange", () => {
        input.locked = document.pointerLockElement === canvas;
        if (!input.locked) {
            // Drop held state so the character doesn't run off while unfocused.
            for (const k in keys) keys[k] = false;
            input.surf = false;
            input.spellHeld2 = false;
            
            if (altUnlocking) {
                altUnlocking = false; // Reset flag and do not pause
            } else {
                if (getGameState() === GAME_STATES.PLAYING) {
                    setGameState(GAME_STATES.PAUSED);
                }
            }
        }
    });

    document.addEventListener("mousemove", (e) => {
        if (!input.locked || !isPlaying()) return;
        input.lookX += e.movementX * LOOK_SCALE;
        input.lookY += e.movementY * LOOK_SCALE;
    });

    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    document.addEventListener("mousedown", (e) => {
        if (!input.locked || !isPlaying()) return;
        if (e.button === 2 || e.button === 0) {
            input.surf = true;
            input.snowSurfPressed = true;
        }
        if (e.button === 0) {
            input.spellHeld2 = true;
        }
    });

    document.addEventListener("mouseup", (e) => {
        if (e.button === 2 || e.button === 0) input.surf = false;
        if (e.button === 0) input.spellHeld2 = false;
    });


    document.addEventListener(
        "wheel",
        (e) => {
            if (!input.locked || !isPlaying()) return;
            e.preventDefault();
            input.zoomDelta += e.deltaY * 0.0016;
        },
        { passive: false }
    );

    window.addEventListener("keydown", (e) => {
        if (e.code === "Escape") {
            e.preventDefault();
            const state = getGameState();
            if (state === GAME_STATES.PLAYING) {
                setGameState(GAME_STATES.PAUSED);
                if (document.exitPointerLock) document.exitPointerLock();
            } else if (state === GAME_STATES.PAUSED) {
                const prev = getPreviousState();
                if (prev === GAME_STATES.MAIN_MENU) {
                    setGameState(GAME_STATES.MAIN_MENU);
                } else {
                    setGameState(GAME_STATES.PLAYING);
                    canvas.requestPointerLock();
                }
            }
            return;
        }

        // Toggle pointer lock with Alt to show cursor without pausing
        if (e.code === "AltLeft" || e.code === "AltRight" || e.key === "Alt") {
            e.preventDefault();
            if (input.locked) {
                altUnlocking = true;
                if (document.exitPointerLock) document.exitPointerLock();
            } else {
                canvas.requestPointerLock();
            }
            return;
        }

        // Overlay toggle works whether or not the pointer is locked.
        if (e.code === "F1" || e.code === "Backquote") {
            e.preventDefault();
            onToggleOverlay?.();
            return;
        }

        if (!isPlaying()) return;
        if (e.repeat) return;
        keys[e.code] = true;

        if (e.code === "Space") {
            input.jumpPressed = true;
        }

        if (e.code === "KeyH") {
            input.hudPressed = true;
        }

        if (e.code === "KeyK") {
            input.skinPressed = true;
        }

        if (e.code === "KeyL") {
            input.outfitPressed = true;
        }

        const n = SPELL_KEYS[e.code];
        if (n) {
            input.spellPressed = n;
        }
    });

    window.addEventListener("keyup", (e) => {
        keys[e.code] = false;
    });

    window.addEventListener("blur", () => {
        for (const k in keys) keys[k] = false;
        input.surf = false;
        input.spellHeld2 = false;
        input.slotHeld[0] = false;
        input.slotHeld[1] = false;
        input.slotHeld[2] = false;
    });
}

// ═══════════════ SPELL SLOT KEY MAPPING ═══════════════

/**
 * Maps `KeyboardEvent.code` → spell slot index (1..3).
 *   1 = Slot 1, 2 = Slot 2, 3 = Slot 3
 */
const SPELL_KEYS = {
    Digit1: 1,
    Digit2: 2,
    Digit3: 3,
};

// ═══════════════ PER-FRAME POLLING ═══════════════

/**
 * Resolve held keys into movement axes and slot holds.
 *
 * Called once per frame in the render loop, before `character.update()`.
 * Movement is camera-relative and normalised to a unit disc so diagonal
 * movement isn't √2 faster. Does nothing when the game is not PLAYING.
 */
export function pollInput() {
    if (!isPlaying()) {
        input.moveX = 0;
        input.moveZ = 0;
        input.moving = false;
        input.sprint = false;
        input.slotHeld[0] = false;
        input.slotHeld[1] = false;
        input.slotHeld[2] = false;
        return;
    }
    let x = 0;
    let z = 0;
    if (keys.KeyW || keys.ArrowUp) z += 1;
    if (keys.KeyS || keys.ArrowDown) z -= 1;
    if (keys.KeyD || keys.ArrowRight) x += 1;
    if (keys.KeyA || keys.ArrowLeft) x -= 1;

    // Clamp to a unit disc so diagonals aren't faster.
    const len = Math.sqrt(x * x + z * z);
    if (len > 1) {
        x /= len;
        z /= len;
    }
    input.moveX = x;
    input.moveZ = z;
    input.moving = len > 0.001;
    input.sprint = !!(keys.ShiftLeft || keys.ShiftRight);
    input.boost = !!(keys.ShiftLeft || keys.ShiftRight || keys.KeyB);

    input.slotHeld[0] = !!keys.Digit1;
    input.slotHeld[1] = !!keys.Digit2;
    input.slotHeld[2] = !!keys.Digit3;
}

/**
 * Clear per-frame impulse accumulators.
 *
 * Called at the very end of the render loop (after `scene.render()` and
 * overlay update). Ensures every impulse is consumed exactly once.
 */
export function endFrame() {
    input.lookX = 0;
    input.lookY = 0;
    input.zoomDelta = 0;
    input.spellPressed = 0;
    input.jumpPressed = false;
    input.hudPressed = false;
    input.skinPressed = false;
    input.outfitPressed = false;
    input.snowSurfPressed = false;
}

/**
 * Check whether a specific key is currently held down.
 *
 * @param   {string} code  A `KeyboardEvent.code` value (e.g. "KeyW", "ShiftLeft")
 * @returns {boolean}      True if the key is currently pressed
 */
export function isDown(code) {
    return !!keys[code];
}
