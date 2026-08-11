/**
 * Central Game State Management System for SNOWFLOW.
 *
 * Controls transition between loading, main menu, active gameplay, and pause menu.
 */

export const GAME_STATES = /** @type {const} */ ({
    BOOT: "BOOT",
    MAIN_MENU: "MAIN_MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
});

/** @typedef {keyof typeof GAME_STATES} GameState */

let currentState = GAME_STATES.BOOT;
let prevState = GAME_STATES.BOOT;
/** @type {Set<(state: GameState, prevState: GameState) => void>} */
const listeners = new Set();

export function getGameState() {
    return currentState;
}

export function getPreviousState() {
    return prevState;
}

export function isPlaying() {
    return currentState === GAME_STATES.PLAYING;
}

export function isPaused() {
    return currentState === GAME_STATES.PAUSED;
}

export function isMenu() {
    return currentState === GAME_STATES.MAIN_MENU || currentState === GAME_STATES.PAUSED;
}

/**
 * Set current game state and notify subscribers.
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

/**
 * Subscribe to game state changes.
 * @param {(state: GameState, prevState: GameState) => void} fn
 * @returns {() => void} Unsubscribe callback
 */
export function onStateChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
