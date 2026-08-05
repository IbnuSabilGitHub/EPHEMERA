/**
 * Night Mode — T19 (Phase 3)
 *
 * Activates when the "night_mode" unlock is present (earned from the
 * `explore_quadrant` milestone).  Toggled with the N key.
 *
 * On activation:
 *   1. A brief fade overlay covers the transition while the sky LUT rebakes.
 *   2. The sky is re-solved with night parameters (sun at -15°, moon active).
 *   3. `isActive` flips to true so terrain / other systems read the right state.
 *
 * On deactivation the same fade hides the reverse rebake.
 */

import { hasUnlock } from "../core/progress.js";

// Fade parameters
const FADE_IN_DURATION  = 0.35; // seconds to black
const FADE_HOLD_DURATION = 0.10; // hold while rebake runs
const FADE_OUT_DURATION  = 0.55; // seconds back to clear

/** @typedef {"idle"|"fading_in"|"hold"|"fading_out"} FadePhase */

export class NightMode {
    /** @param {import("../render/sky.js").Sky} sky */
    constructor(sky) {
        this.sky = sky;

        /** Whether Night Mode is currently active. */
        this.isActive = false;

        /** 0 = fully transparent, 1 = fully opaque (black overlay). */
        this.fadeAlpha = 0;

        /** @type {FadePhase} */
        this._phase = "idle";
        this._phaseTimer = 0;

        // The overlay DOM element created once and reused.
        this._overlay = this._createOverlay();
    }

    _createOverlay() {
        const el = document.createElement("div");
        el.style.cssText = [
            "position:fixed",
            "inset:0",
            "background:#000",
            "opacity:0",
            "pointer-events:none",
            "transition:none",
            "z-index:900",   // below UI overlay (z-index 1000+) but above canvas
        ].join(";");
        document.body.appendChild(el);
        return el;
    }

    /**
     * Call from the render loop every frame.
     * @param {number} dt seconds
     */
    update(dt) {
        if (this._phase === "idle") return;

        this._phaseTimer += dt;

        if (this._phase === "fading_in") {
            const t = Math.min(1, this._phaseTimer / FADE_IN_DURATION);
            this.fadeAlpha = t;
            this._overlay.style.opacity = String(t);

            if (t >= 1) {
                // Kick the async rebake and move to hold phase.
                this._phase = "hold";
                this._phaseTimer = 0;
                this._runRebake();
            }
        } else if (this._phase === "hold") {
            // Just wait; _runRebake() will advance to fading_out when done.
            // Cap hold so a very fast rebake doesn't feel instant.
            if (this._phaseTimer > FADE_HOLD_DURATION + 2.0) {
                // Safety exit if rebake stalled somehow.
                this._beginFadeOut();
            }
        } else if (this._phase === "fading_out") {
            const t = Math.min(1, this._phaseTimer / FADE_OUT_DURATION);
            this.fadeAlpha = 1 - t;
            this._overlay.style.opacity = String(1 - t);

            if (t >= 1) {
                this.fadeAlpha = 0;
                this._overlay.style.opacity = "0";
                this._phase = "idle";
            }
        }
    }

    /**
     * Toggle night mode on / off.  Silently ignored if the unlock isn't present.
     */
    toggle() {
        if (!hasUnlock("night_mode")) return;
        if (this._phase !== "idle") return; // don't interrupt an in-progress transition

        // Start fade-in; the actual flip of `isActive` happens in _runRebake.
        this._phase = "fading_in";
        this._phaseTimer = 0;
    }

    async _runRebake() {
        // Flip the state now (behind the black overlay).
        this.isActive = !this.isActive;

        if (this.isActive) {
            // Night parameters: sun well below horizon, add moonlight.
            this.sky.setNightMode(true);
        } else {
            this.sky.setNightMode(false);
        }

        // Full atmospheric re-solve (async — 3 iterations of bake + SH).
        await this.sky.solve();

        this._beginFadeOut();
    }

    _beginFadeOut() {
        this._phase = "fading_out";
        this._phaseTimer = 0;
    }

    dispose() {
        this._overlay.remove();
    }
}
