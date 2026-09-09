/**
 * @module spellSystem — Spell dispatch, shared context, and casting pose.
 *
 * Owns the five spells, the water body they draw into, the ice they leave, and
 * the light pool every material reads. One `update()` per frame, in this order,
 * and the order is load-bearing:
 *
 *   1. clear the light pool
 *   2. dispatch input
 *   3. update every spell — they declare lights and write brushes here
 *   4. upload the water and the crystals
 *
 * The lights have to be cleared before the spells run and uploaded after, or a
 * spell that ended last frame keeps lighting the snow. The brushes have to be
 * written before `terrain.update()` runs the simulation pass, which is why this
 * is called from `main` alongside the character contact rather than after the
 * terrain.
 *
 * Allocation per frame: none.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";

import { input } from "../core/input.js";
import { S } from "../core/settings.js";
import { expDamp } from "../core/mathUtils.js";
import { SpellLights } from "./spellLights.js";
import { WaterBody } from "./waterBody.js";
import { CrystalField } from "./crystals.js";
import { Sweep } from "./sweep.js";
import { GlacialShards } from "./glacialShards.js";
import { Ribbon } from "./ribbon.js";
import { Bloom } from "./bloom.js";
import { Crystallize } from "./crystallize.js";
import { Vortex } from "./vortex.js";
import { IceSpikes } from "./iceSpikes.js";
import { aimPoint, clamp01 } from "./bending.js";
import { getEquippedSlots } from "../core/progress.js";

/**
 * @typedef {{
 *   controller: import("../character/controller.js").CharacterController,
 *   figure: import("../character/figure.js").Figure|null,
 *   rig: import("../core/camera.js").CameraRig,
 *   terrain: import("../terrain/terrain.js").Terrain,
 *   deform: import("../terrain/deformation.js").DeformationField,
 *   spray: import("../vfx/particles.js").SprayField,
 *   water: WaterBody,
 *   crystals: CrystalField,
 *   lights: SpellLights,
 *   time: number,
 *   sprayScale: number,
 *   handPosition: (which:number, out:Float32Array, off:number) => void,
 * }} SpellContext
 */

const _aim = new Float32Array(3);
const _hand = new Float32Array(3);

export class SpellSystem {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../character/controller.js").CharacterController} controller
     * @param {import("../character/figure.js").Figure|null} figure
     * @param {import("../core/camera.js").CameraRig} rig
     * @param {import("../vfx/particles.js").SprayField} spray
     */
    constructor(scene, sky, shadows, terrain, controller, figure, rig, spray) {
        this.lights = new SpellLights();
        this.water = new WaterBody(scene, sky, shadows, this.lights);
        this.crystals = new CrystalField(scene, sky, shadows, this.lights);

        /** @type {SpellContext} */
        this.ctx = {
            controller,
            figure: figure || null,
            rig,
            terrain,
            deform: terrain.deform,
            spray,
            water: this.water,
            crystals: this.crystals,
            lights: this.lights,
            time: 0,
            sprayScale: 1,
            handPosition: (which, out, off) => this._handPosition(which, out, off),
            spells: this,
        };

        this.sweep = new Sweep(this.ctx);
        this.glacialShards = new GlacialShards(this.ctx);
        this.bloom = new Bloom(this.ctx);
        this.crystallize = new Crystallize(this.ctx);
        this.vortex = new Vortex(this.ctx);
        this.ribbon = new Ribbon(this.ctx);
        this.iceSpikes = new IceSpikes(this.ctx);

        this.spells = [this.sweep, this.glacialShards, this.bloom, this.crystallize, this.vortex, this.ribbon, this.iceSpikes];

        /**
         * Materials outside the spell system that shade with the spell lights.
         *
         * They are pushed rather than pulled because the pool is only complete
         * once every spell has declared, and that is later in the frame than any
         * of these systems runs. Registering them here keeps "who is lit by a
         * spell" a single list in one file instead of a `lights.apply()` call
         * scattered across five unrelated `_pushUniforms`.
         *
         * @type {import("@babylonjs/core/Materials/shaderMaterial").ShaderMaterial[]}
         */
        this._consumers = [];

        /** Aim direction, refreshed each frame from the rig. */
        this.aim = new Vector3(0, 0, 1);
        /** 0..1 eased: how far into a casting stance the figure should be. */
        this.castBlend = 0;
        this._lastCast = -99;
        this._time = 0;
        /** Console override for the Ribbon hold. */
        this.debugRibbon = false;

        /** Cooldown durations in seconds for spells 0..5 */
        this.cooldownDurations = [3.0, 5.0, 7.0, 6.0, 8.0, 4.5];
        /** Remaining cooldown timers in seconds for spells 0..5 */
        this.cooldownTimers = new Float32Array(6);
        /** Suppress Ribbon activation until player releases RMB (e.g. after firing shard 3) */
        this._suppressRibbonUntilRelease = false;
    }

    /**
     * Declare a material that reads `snowSpellLights`.
     * @param {...import("@babylonjs/core/Materials/shaderMaterial").ShaderMaterial} mats
     */
    addConsumers(...mats) {
        for (let i = 0; i < mats.length; i++) {
            if (mats[i]) this._consumers.push(mats[i]);
        }
    }

    /**
     * Upload the current spell light pool into all registered consumer materials
     * (terrain snow, player character robe, cloth, particles, surf wake, water, crystals).
     */
    flushLights() {
        for (let i = 0; i < this._consumers.length; i++) {
            this.lights.apply(this._consumers[i]);
        }
    }

    /**
     * Where a hand is, in world space.
     *
     * Falls back to a point in front of the chest when the figure is hidden, so
     * a spell cast with the character switched off still comes from somewhere
     * sensible rather than from the origin.
     */
    _handPosition(which, out, off) {
        const fig = this.ctx.figure;
        if (fig && S.showCharacter !== false) {
            fig.handPosition(which, out, off);
            return;
        }
        const ch = this.ctx.controller;
        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const side = which === 0 ? -0.28 : 0.28;
        out[off] = ch.position.x + fx * 0.35 + Math.cos(ch.facing) * side;
        out[off + 1] = ch.position.y + 1.25;
        out[off + 2] = ch.position.z + fz * 0.35 - Math.sin(ch.facing) * side;
    }

    /**
     * @param {number} dt
     * @param {Vector3} cameraPos
     */
    update(dt, cameraPos) {
        const ctx = this.ctx;
        this._time += dt;
        ctx.time = this._time;
        ctx.sprayScale = S.spellSpray;
        this.lights.scale = S.spellLight;

        // Decrement spell cooldowns
        for (let i = 0; i < 6; i++) {
            if (this.cooldownTimers[i] > 0) {
                this.cooldownTimers[i] = Math.max(0, this.cooldownTimers[i] - dt);
            }
        }

        // Aim comes off the rig rather than the character: the player points
        // with the camera, and the figure turns to follow.
        this.aim.copyFrom(this.ctx.rig.forward);

        this.lights.begin();

        if (S.showSpells !== false) this._dispatch();
        else this._cancelAll();

        for (let i = 0; i < this.spells.length; i++) this.spells[i].update(dt);

        // The casting stance eases in while anything is up and out again after.
        // Nothing about it is a switch.
        const crystalliseCasting = this.crystallize.active && (this.crystallize.state === 2 || this.crystallize.state === 3);
        const casting =
            this.ribbon.active ||
            (this._time - this._lastCast < 0.55) ||
            crystalliseCasting
            ? 1 : 0;
        this.castBlend = expDamp(this.castBlend, casting, casting ? 7.0 : 3.2, dt);
        const ch = this.ctx.controller;
        ch.cast = this.castBlend;
        ch.castAimX = this.aim.x;
        ch.castAimY = this.aim.y;
        ch.castAimZ = this.aim.z;
        ch.ribbonHeld = this.ribbon.held;
        ch.glacialShardsActive = this.glacialShards.active;

        // Everything outside the spell system that answers a spell light, after
        // the last declaration and before anything renders.
        this.flushLights();

        // Booster + Crystallise Synergy: supersonic dash shatters nearby crystals into frost shrapnel & returns stamina!
        if (ch.turboIntensity > 0.15 && this.crystals) {
            this.crystals.shatterNearby(ch.position.x, ch.position.y, ch.position.z, 2.2, this.ctx.spray, ch, this.ctx.rig);
        }

        this.water.update(dt, cameraPos);
        this.crystals.update(dt, cameraPos);
    }

    _dispatch() {
        // Reset suppression once RMB is released
        if (this._suppressRibbonUntilRelease) {
            if (!input.spellHeld2) {
                this._suppressRibbonUntilRelease = false;
            }
        }

        // If Glacial Shards is active, block all other inputs (Sweep, Bloom, Crystallize, Vortex, Ribbon, IceSpikes)
        if (this.glacialShards.active) {
            this._suppressRibbonUntilRelease = true;
            return;
        }

        // If Crystallise is active and in armed (1) or aiming (2) state, isolate inputs
        if (this.crystallize.active && (this.crystallize.state === 1 || this.crystallize.state === 2)) {
            this._suppressRibbonUntilRelease = true;
            this.crystallize.handleInput();
            return;
        }

        // Ribbon is an attack held via RMB (or console debug)
        const suppressRibbon = this.glacialShards.active || this._suppressRibbonUntilRelease;
        const shouldHoldRibbon = !suppressRibbon && (input.spellHeld2 || this.debugRibbon);
        this.holdRibbon(shouldHoldRibbon);

        const slot = input.spellPressed;
        if (slot) this.castSlot(slot);
    }

    /**
     * Fire a spell assigned to a specific active slot (1, 2, or 3).
     * @param {number} slotNum 1..3
     * @returns {boolean} Whether the spell was successfully cast
     */
    castSlot(slotNum) {
        if (slotNum < 1 || slotNum > 3) return false;
        const slots = getEquippedSlots();
        const spellIdx = slots[slotNum - 1];
        if (typeof spellIdx === "number") {
            return this.castSpellByIndex(spellIdx);
        }
        return false;
    }

    /**
     * Cast any of the 6 available loadout spells directly by index (0..5).
     *   0 = Sweep, 1 = GlacialShards, 2 = Bloom,
     *   3 = Crystallize, 4 = Vortex, 5 = IceSpikes
     * @param {number} idx 0..5
     * @returns {boolean} Whether the spell was cast successfully
     */
    castSpellByIndex(idx) {
        if (idx < 0 || idx >= 6) return false;
        if (this.cooldownTimers[idx] > 0) return false; // Spell on cooldown!

        const ctx = this.ctx;
        const rig = ctx.rig;

        if (idx === 0) { // Sweep
            if (this.sweep.active) return false;
            const fl = Math.hypot(this.aim.x, this.aim.z) || 1;
            this.sweep.trigger(this.aim.x / fl, this.aim.z / fl);
            rig.addTrauma(0.12);
            this._lastCast = this._time;
            this.cooldownTimers[0] = this.cooldownDurations[0];
            return true;
        }

        if (idx === 1) { // Glacial Shards (armed state — cooldown starts when fired or expired)
            if (this.glacialShards.active) return false;
            this.glacialShards.trigger();
            this._lastCast = this._time;
            return true;
        }

        if (idx === 2) { // Bloom
            if (this.bloom.active) return false;
            const eye = rig.camera.position;
            aimPoint(
                _aim, ctx.terrain,
                eye.x, eye.y, eye.z,
                this.aim.x, this.aim.y, this.aim.z,
                22, 13
            );
            this.bloom.trigger(_aim[0], _aim[1], _aim[2]);
            this._lastCast = this._time;
            this.cooldownTimers[2] = this.cooldownDurations[2];
            return true;
        }

        if (idx === 3) { // Crystallize (armed state — cooldown starts when thrown or expired)
            if (this.crystallize.active) return false;
            this.crystallize.trigger();
            return true;
        }

        if (idx === 4) { // Vortex
            if (this.vortex.active) return false;
            this.vortex.trigger();
            rig.addTrauma(0.10);
            this._lastCast = this._time;
            this.cooldownTimers[4] = this.cooldownDurations[4];
            return true;
        }

        if (idx === 5) { // Ice Spikes
            if (this.iceSpikes.active) return false;
            const fl = Math.hypot(this.aim.x, this.aim.z) || 1;
            this.iceSpikes.trigger(this.aim.x / fl, this.aim.z / fl);
            this._lastCast = this._time;
            this.cooldownTimers[5] = this.cooldownDurations[5];
            return true;
        }

        return false;
    }

    /**
     * Start the cooldown for a specific spell index (0..5).
     * @param {number} idx
     */
    startCooldown(idx) {
        if (idx >= 0 && idx < 6) {
            this.cooldownTimers[idx] = this.cooldownDurations[idx];
        }
    }

    /**
     * Get remaining cooldown seconds for a spell index (0..5).
     * @param {number} idx
     * @returns {number}
     */
    getCooldown(idx) {
        if (idx < 0 || idx >= 6) return 0;
        return this.cooldownTimers[idx];
    }

    /**
     * Get cooldown normalized fraction (1.0 = full cooldown, 0.0 = ready).
     * @param {number} idx
     * @returns {number}
     */
    getCooldownFraction(idx) {
        if (idx < 0 || idx >= 6) return 0;
        const total = this.cooldownDurations[idx] || 1;
        return Math.min(1, Math.max(0, this.cooldownTimers[idx] / total));
    }

    /**
     * Get remaining cooldown seconds for a slot (1..3).
     * @param {number} slotNum 1..3
     * @returns {number}
     */
    getSlotCooldown(slotNum) {
        if (slotNum < 1 || slotNum > 3) return 0;
        const slots = getEquippedSlots();
        return this.getCooldown(slots[slotNum - 1]);
    }

    /**
     * Get cooldown fraction (1.0 = just cast, 0.0 = ready) for a slot (1..3).
     * @param {number} slotNum 1..3
     * @returns {number}
     */
    getSlotCooldownFraction(slotNum) {
        if (slotNum < 1 || slotNum > 3) return 0;
        const slots = getEquippedSlots();
        return this.getCooldownFraction(slots[slotNum - 1]);
    }

    /**
     * Backward-compatible casting method.
     * If key is 1..3, casts the corresponding slot.
     * @param {number} key 1..3
     */
    cast(key) {
        return this.castSlot(key);
    }

    /** @param {boolean} held */
    holdRibbon(held) {
        if (held) {
            if (!this.ribbon.held) {
                this.ribbon.trigger();
                this._lastCast = this._time;
            }
        } else if (this.ribbon.held) {
            this.ribbon.release();
        }
    }

    cancelAll() {
        for (let i = 0; i < this.spells.length; i++) this.spells[i].cancel();
        if (this.ribbon && this.ribbon.held) {
            this.ribbon.release();
        }
        if (this.crystals && typeof this.crystals.reset === "function") {
            this.crystals.reset();
        }
        if (this.water && typeof this.water.reset === "function") {
            this.water.reset();
        }
        if (this.lights && typeof this.lights.begin === "function") {
            this.lights.begin();
        }
    }

    _cancelAll() {
        this.cancelAll();
    }

    /** Live spell count, for the overlay. */
    get activeCount() {
        let n = 0;
        for (let i = 0; i < this.spells.length; i++) if (this.spells[i].active) n++;
        return n;
    }

    /**
     * Register the ice formations with the depth prepass.
     *
     * Only the crystals: the water body is translucent and refractive, so a
     * depth for it would tell every screen-space consumer that the snow behind it
     * is not there — which is exactly wrong for a medium you can see through.
     *
     * @param {import("../render/depthPass.js").DepthPass} depth
     */
    registerPrepass(depth) {
        this.crystals.registerPrepass(depth);
    }

    get triangles() {
        return this.water.triangles + this.crystals.triangles;
    }

    /**
     * Compile every spell pipeline behind the loading screen.
     *
     * The first cast of any spell must not hitch, and this is the only thing
     * standing between that and a multi-hundred-millisecond freeze the first
     * time somebody presses 3. Both water profiles and the ice material are
     * exercised with real geometry — a pipeline compiled against an empty draw
     * is a warm-up that quietly covers nothing.
     */
    async warmUp(x, y, z) {
        await this.water.warmUp(x, y, z);
        await this.crystals.warmUp(x, y, z);
    }

    /**
     * Clear the warm-up geometry. Called after `main`'s warm-up frames, not
     * inside `warmUp` — the whole point is that those frames draw it.
     */
    finishWarmUp() {
        this.water.finishWarmUp();
        this.crystals.finishWarmUp();
    }

    dispose() {
        this.water.dispose();
        this.crystals.dispose();
    }
}
