/**
 * @module _spellTemplate — Boilerplate reference for implementing new action spells.
 *
 * COPY THIS FILE when creating a new spell.
 *
 * Rules:
 *   1. Zero memory allocations in `update(dt)` or per-frame calls.
 *   2. Use module-scope scratch variables for vector/position math.
 *   3. Write snow deformation via `this.ctx.deform.brush(...)`.
 *   4. Emit spray/dust/sparks via `this.ctx.spray`.
 *   5. Register dynamic point lighting via `this.ctx.lights.addLight(...)`.
 *   6. Set `this.justHit = true` if the spell makes a heavy impact (triggers hit-stop).
 */

import { clamp01, smooth01 } from "./bending.js";

// ═══════════════ MODULE-SCOPE CONSTANTS & TUNING ═══════════════
const SPELL_DURATION = 1.5; // seconds
const SPELL_COOLDOWN = 3.0; // seconds
const DEFORM_RADIUS = 2.0;  // metres
const DEFORM_DEPTH = -0.3;  // negative = dig trench, positive = berm mound

// ═══════════════ MODULE-SCOPE SCRATCH (ZERO ALLOCATION) ═══════════════
const _scratchVec = new Float32Array(3);

export class SpellTemplate {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.t = 0;

        // Origin and aim direction
        this.ox = 0;
        this.oy = 0;
        this.oz = 0;
        this.dx = 0;
        this.dz = 1;

        // Current tip/focus position (for audioBridge panner)
        this.x = 0;
        this.y = 0;
        this.z = 0;

        // Juice / Hit-stop trigger (checked by main.js per frame)
        this.justHit = false;
    }

    /**
     * Trigger / Cast the spell.
     * @param {number} ax Aim direction X (-1..1)
     * @param {number} az Aim direction Z (-1..1)
     */
    trigger(ax, az) {
        const ch = this.ctx.controller;

        this.t = 0;
        this.justHit = false;

        const len = Math.hypot(ax, az) || 1;
        this.dx = ax / len;
        this.dz = az / len;

        // Cast origin near character feet
        this.ox = ch.position.x;
        this.oz = ch.position.z;
        this.oy = this.ctx.terrain.heightAt(this.ox, this.oz);

        this.x = this.ox;
        this.y = this.oy;
        this.z = this.oz;

        this.active = true;

        // Initial launch sound / VFX
        this.ctx.spray.emitLandingDust(ch.position, 0.5, ch.iceFactor);
    }

    /**
     * Update spell per frame.
     * @param {number} dt Frame delta time in seconds
     */
    update(dt) {
        if (!this.active) return;

        this.t += dt;

        // 1. Advance position / progression
        const progress = clamp01(this.t / SPELL_DURATION);
        const dist = progress * 15.0; // travels 15 metres forward

        this.x = this.ox + this.dx * dist;
        this.z = this.oz + this.dz * dist;
        this.y = this.ctx.terrain.heightAt(this.x, this.z);

        // 2. Snow deformation brush (writes into GPU toroidal deformation buffer)
        this.ctx.deform.brush(
            this.x,
            this.z,
            DEFORM_RADIUS,
            DEFORM_DEPTH,
            0.6 // berm deposition multiplier
        );

        // 3. Spray / Sparks emission
        this.ctx.spray.emitIceSparks(
            this.x, this.y, this.z,
            0, 1.5, 0, // upward velocity
            4,         // particle count
            0.8        // lifetime scale
        );

        // 4. Dynamic Lighting (registered into 4-slot light pool)
        this.ctx.lights.addLight(
            this.x,
            this.y + 0.6,
            this.z,
            0.2, 0.7, 1.0, // RGB (cool ice blue)
            3.5            // Radius in metres
        );

        // 5. Impact detection & Hit-stop
        if (progress > 0.95 && !this.justHit) {
            this.justHit = true; // Signals main.js to trigger a micro freeze-frame
        }

        // 6. Deactivate on completion
        if (this.t >= SPELL_DURATION) {
            this.active = false;
        }
    }

    /** Optional warm-up call during loading phase */
    async warmUp() {
        // Prepare any custom buffers or warmup calls here
    }
}
