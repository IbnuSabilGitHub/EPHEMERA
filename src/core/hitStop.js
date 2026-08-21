/**
 * @module hitStop — Freeze-frame (hit-stop) timer for game-feel micro-pauses.
 *
 * Hit-stop is a game-feel technique where gameplay briefly freezes on heavy
 * impacts to communicate weight and power. This module was extracted from
 * main.js (previously inline in the render loop).
 *
 * Usage in the render loop:
 *   1. `hitStop.tick(realDt)` — decrement the timer every frame
 *   2. `hitStop.active` — true if freeze is in effect; feed into dt calculation
 *   3. `hitStop.trigger(seconds)` — set a new freeze duration
 *
 * Allocation per frame: none.
 *
 * Background:
 *   Hit-stop duration is intentionally very short (30–120 ms). Longer durations
 *   feel like a stutter; shorter ones are barely perceptible. The values here
 *   were tuned empirically:
 *     - Landing heavy (ice):  30 ms base + proportional overshoot
 *     - Ribbon splash:        50 ms flat
 *     - Glacial shard hit:    30 ms flat
 *     - Ice spike hit:        40 ms flat
 */

export class HitStopTimer {
    constructor() {
        /** @type {number} Remaining freeze time in seconds; 0 when not active. */
        this.timer = 0;
    }

    /**
     * True while a freeze frame is in effect.
     * Feed this into the dt gating: `const dt = hitStop.active ? 0 : realDt`.
     * @returns {boolean}
     */
    get active() {
        return this.timer > 0;
    }

    /**
     * Advance the timer by `realDt`. Must be called every frame with the
     * **un-gated** real delta time, even when the game is paused.
     *
     * @param {number} realDt  Un-gated wall-clock delta time, seconds
     */
    tick(realDt) {
        if (this.timer > 0) {
            this.timer -= realDt;
        }
    }

    /**
     * Start a freeze frame of `seconds` duration. If a freeze is already
     * active, takes the maximum so shorter triggers don't cut a longer one short.
     *
     * @param {number} seconds  Freeze duration in seconds (typically 0.03..0.12)
     */
    trigger(seconds) {
        this.timer = Math.max(this.timer, seconds);
    }
}
