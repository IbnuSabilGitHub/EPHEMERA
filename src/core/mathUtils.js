/**
 * @module mathUtils — Shared framerate-independent math utilities.
 *
 * These functions are used across subsystems (camera, character, spells)
 * and were previously duplicated in camera.js and bending.js.
 * Centralised here so there is exactly one definition and one import path.
 *
 * All functions are pure and allocation-free.
 */

// ═══════════════ EXPONENTIAL DAMPING ═══════════════

/**
 * Framerate-independent exponential approach (exponential decay toward target).
 *
 * `expDamp(cur, target, rate, dt)` smoothly moves `cur` toward `target`.
 * The key property is time-step independence: calling it 60 times at dt=1/60
 * gives the same result as calling it once at dt=1.
 *
 * Unlike `lerp(cur, target, factor)`, this does not depend on framerate.
 *
 * @param   {number} cur     Current value
 * @param   {number} target  Target value to approach
 * @param   {number} rate    Approach speed (higher = faster, units: 1/seconds)
 * @param   {number} dt      Delta time in seconds
 * @returns {number}         New value, closer to target
 */
export function expDamp(cur, target, rate, dt) {
    return target + (cur - target) * Math.exp(-rate * dt);
}
