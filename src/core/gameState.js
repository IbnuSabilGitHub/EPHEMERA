/**
 * @module gameState — Central Game State Machine for SNOWFLOW.
 *
 * Controls transitions between four discrete states:
 *
 *   BOOT ──► MAIN_MENU ──► PLAYING ◄──► PAUSED
 *                 ▲            │           │
 *                 └────────────┴───────────┘
 *
 * State transitions (via setGameState):
 *   BOOT       → MAIN_MENU   : after loading completes (main.js L290)
 *   MAIN_MENU  → PLAYING     : user starts game (mainMenu.js)
 *   PLAYING    → PAUSED      : Escape key or pointer lock lost (input.js)
 *   PAUSED     → PLAYING     : resume from pause menu (pauseMenu.js)
 *   PAUSED     → MAIN_MENU   : "back to menu" from pause menu
 *
 * Subscribers are notified synchronously via `onStateChange()`.
 * The input system reads state via `isPlaying()` to gate character controls.
 *
 * Allocation per frame: none — all queries are simple comparisons.
 */

// ═══════════════ STATE ENUM ═══════════════

export const GAME_STATES = /** @type {const} */ ({
    BOOT: "BOOT",
    MAIN_MENU: "MAIN_MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
});

/** @typedef {keyof typeof GAME_STATES} GameState */

// ═══════════════ PRIVATE STATE ═══════════════

/** @type {GameState} */
let currentState = GAME_STATES.BOOT;
/** @type {GameState} */
let prevState = GAME_STATES.BOOT;
/** @type {Set<(state: GameState, prevState: GameState) => void>} */
const listeners = new Set();

// ═══════════════ GETTERS / PREDICATES ═══════════════

/**
 * @returns {GameState} The current game state.
 */
export function getGameState() {
    return currentState;
}

/**
 * Returns the state the game was in *before* the most recent transition.
 * Used by the pause menu to decide whether "Resume" goes back to PLAYING
 * or to MAIN_MENU.
 *
 * @returns {GameState}
 */
export function getPreviousState() {
    return prevState;
}

/**
 * True only during active gameplay (character accepts input, physics runs).
 * @returns {boolean}
 */
export function isPlaying() {
    return currentState === GAME_STATES.PLAYING;
}

/**
 * True when the pause overlay is visible.
 * @returns {boolean}
 */
export function isPaused() {
    return currentState === GAME_STATES.PAUSED;
}

/**
 * True when any menu overlay is showing (main menu OR pause menu).
 * Used by UI systems to decide whether to render menu chrome.
 * @returns {boolean}
 */
export function isMenu() {
    return currentState === GAME_STATES.MAIN_MENU || currentState === GAME_STATES.PAUSED;
}

// ═══════════════ STATE TRANSITIONS ═══════════════

/**
 * Transition to `newState` and notify all subscribers synchronously.
 *
 * No-op if `newState` equals the current state (idempotent).
 * Listener errors are caught and logged so a broken subscriber cannot
 * prevent the transition from completing.
 *
 * @param {GameState} newState
 */
export function setGameState(newState) {
    if (currentState === newState) return;
    const prev = currentState;
    prevState = currentState;
    currentState = newState;

    for (const fn of listeners) {
        try {
            fn(currentState, prev);
        } catch (err) {
            console.error("[GameState] Listener error:", err);
        }
    }
}

// ═══════════════ SUBSCRIPTIONS ═══════════════

/**
 * Subscribe to game state changes. The callback fires synchronously
 * inside `setGameState()` with `(newState, previousState)`.
 *
 * @param   {(state: GameState, prevState: GameState) => void} fn
 * @returns {() => void} Unsubscribe function — call to remove the listener.
 */
export function onStateChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

