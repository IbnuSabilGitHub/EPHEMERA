import { getGameState, setGameState, GAME_STATES, isPlaying, getPreviousState } from "./gameState.js";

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

surf: false, // RMB held
sprint: false, // shift
boost: false, // shift or boost held during surf
jumpPressed: false, // Space key impulse
hudPressed: false, // H key impulse
skinPressed: false, // K key impulse
outfitPressed: false, // L key impulse
snowSurfPressed: false,  // RMB impulse

/** @type {number} 0 = none, else 1..5 — set on keydown, cleared each frame */
spellPressed: 0,
/** @type {boolean} spell 2 (Ribbon) is a held cast */
spellHeld2: false,

locked: false,
};

const keys = Object.create(null);

const LOOK_SCALE = 0.0022;

/** @type {(() => void)|null} */
let onToggleOverlay = null;

let altUnlocking = false;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onToggleOverlay?: () => void }} [hooks]
 * @param {AudioContext} [audioCtx]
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
    });
}

const SPELL_KEYS = {
    Digit1: 1,
    Digit2: 2,
    Digit3: 3,
    Digit4: 4,
    Digit5: 5,
    Digit6: 6,
};

/** Resolve held keys into movement axes. Called once per frame before update. */
export function pollInput() {
    if (!isPlaying()) {
        input.moveX = 0;
        input.moveZ = 0;
        input.moving = false;
        input.sprint = false;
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
}

/** Clear per-frame accumulators. Called at the very end of the frame. */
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

export function isDown(code) {
    return !!keys[code];
}
