/**
 * Spell 6 — Ice Spikes (Glacial Crest)
 *
 * Casts a progressive traveling wave of sharp, tilted ice spikes that erupt
 * from the ground. Deforms the snow to create a trench and leaves a slippery
 * ice glaze runway for surfing.
 */

import { clamp01, smooth01 } from "./bending.js";

const TOTAL_SPIKES = 12;
const SPIKE_SPACING = 1.5; // Meters between spikes
const PROPAGATION_SPEED = 15.0; // Meters per second
const MAX_DISTANCE = TOTAL_SPIKES * SPIKE_SPACING; // 18 meters total
const DURATION = MAX_DISTANCE / PROPAGATION_SPEED; // 1.2 seconds propagation duration

export class IceSpikes {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.t = 0;
        this.spikesPlanted = 0;

        // Origin and direction of the wave
        this.ox = 0;
        this.oy = 0;
        this.oz = 0;
        this.dx = 0;
        this.dz = 1;
        this.facing = 0;

        // Current wave-front tracking (for audio)
        this.x = 0;
        this.y = 0;
        this.z = 0;

        // Hit-stop trigger flag (true on the frame the final spike erupts)
        this.justHit = false;
    }

    /**
     * Trigger the spell.
     * @param {number} ax aim X
     * @param {number} az aim Z
     */
    trigger(ax, az) {
        const ch = this.ctx.controller;

        this.t = 0;
        this.spikesPlanted = 0;
        this.justHit = false;

        const fl = Math.hypot(ax, az) || 1;
        this.dx = ax / fl;
        this.dz = az / fl;
        this.facing = Math.atan2(this.dx, this.dz);

        // Start slightly in front of character feet so they aren't inside the first spike
        this.ox = ch.position.x + this.dx * 1.2;
        this.oz = ch.position.z + this.dz * 1.2;
        this.oy = this.ctx.terrain.heightAt(this.ox, this.oz);

        this.x = this.ox;
        this.y = this.oy;
        this.z = this.oz;

        this.active = true;
    }

    /** @param {number} dt */
    update(dt) {
        if (!this.active) return;

        this.t += dt;

        const currentDistance = this.t * PROPAGATION_SPEED;

        // Plant spikes along the wave front as it travels
        while (this.spikesPlanted < TOTAL_SPIKES) {
            const targetDist = this.spikesPlanted * SPIKE_SPACING;
            if (currentDistance >= targetDist) {
                this._plantSpike(this.spikesPlanted, targetDist);
                this.spikesPlanted++;
            } else {
                break;
            }
        }

        // Deactivate once the propagation time is complete
        if (this.t >= DURATION) {
            this.active = false;
        }
    }

    _plantSpike(index, dist) {
        const ctx = this.ctx;
        
        // Spike position along the path
        const sx = this.ox + this.dx * dist;
        const sz = this.oz + this.dz * dist;
        const sy = ctx.terrain.heightAt(sx, sz) - 0.05; // Slightly below ground to anchor it

        // Update current position for audio listener / panner tracking
        this.x = sx;
        this.y = sy;
        this.z = sz;

        // Progressive scaling (index runs 0 to 11)
        const progress01 = index / (TOTAL_SPIKES - 1);
        
        // Spikes start small and get progressively massive
        const baseScale = 0.5 + progress01 * 0.9; // 0.5 to 1.4
        const height = (1.1 + progress01 * 2.7 + (Math.random() - 0.5) * 0.25) * baseScale; // ~0.5m to ~3.8m
        const radius = (0.08 + progress01 * 0.20 + (Math.random() - 0.5) * 0.02) * baseScale; // ~0.04m to ~0.35m

        // Directional lean forward (tilt along propagation direction)
        const tilt = 0.12 + progress01 * 0.38 + (Math.random() - 0.5) * 0.06;
        const ax = this.dx * tilt + (Math.random() - 0.5) * 0.05;
        const az = this.dz * tilt + (Math.random() - 0.5) * 0.05;

        // Spikes growth time and lifetime before sublimation
        const growSeconds = 0.35 + progress01 * 0.25; // larger spikes grow slower
        const life = 30.0 + Math.random() * 6.0;

        // 1. Plant the crystal spike geometry
        ctx.crystals.plant(
            sx, sy, sz,
            ax, 1.0, az,
            height, radius,
            growSeconds, life
        );

        // 2. Deform the terrain: carve a groove in the snow and coat it with slippery glaze (ice)
        // brush parameters: (x, z, radius, depth, berm, compression, ice, yaw, elongation, edge)
        const carveRadius = radius * 3.5;
        ctx.deform.brush(
            sx, sz, carveRadius,
            0.08 + progress01 * 0.06, // Depth increases with size
            0.12 + progress01 * 0.08, // Berm height increases with size
            0.8, // High compression
            0.95, // Ice glaze maximum (very slippery runway!)
            this.facing, // Yaw matching wave direction
            1.8, // Elongated along path
            0.45 // Edge roughness
        );

        // 3. Emit snow/ice spray particles around the base of the erupting spike
        if (ctx.spray) {
            const particleCount = Math.floor(12 + progress01 * 18);
            for (let k = 0; k < particleCount; k++) {
                const angle = Math.random() * Math.PI * 2;
                const r = radius * (0.8 + Math.random() * 0.5);
                const px = sx + Math.cos(angle) * r;
                const pz = sz + Math.sin(angle) * r;
                const py = sy + 0.1;

                // Eruption velocity (blasting outwards and upwards)
                const speed = 1.0 + progress01 * 2.5 + Math.random() * 1.5;
                const vx = Math.cos(angle) * speed * 0.5 + this.dx * speed * 0.3 + (Math.random() - 0.5) * 0.5;
                const vy = 2.0 + progress01 * 3.0 + Math.random() * 2.0;
                const vz = Math.sin(angle) * speed * 0.5 + this.dz * speed * 0.3 + (Math.random() - 0.5) * 0.5;

                const isCrystal = Math.random() < 0.6;
                ctx.spray.emit(
                    px, py, pz,
                    vx, vy, vz,
                    isCrystal ? 0.015 + Math.random() * 0.02 : 0.045 + Math.random() * 0.05, // size
                    0.5 + Math.random() * 0.4, // life
                    isCrystal ? 1 : 0, // texture (1 = crystal, 0 = snow)
                    isCrystal ? 0.8 : 2.0 // opacity/density
                );
            }
        }

        // 4. Add blue glowing spell light at the base of the spike (lights up snow beautifully!)
        const lightRadius = 3.5 + progress01 * 5.0; // wider glow for larger spikes
        const lightIntensity = 2.0 + progress01 * 2.5; // brighter for larger spikes
        ctx.lights.add(sx, sy + 0.2, sz, lightRadius, 0.45, 0.85, 1.0, lightIntensity);

        // 5. Add camera shake (trauma) proportional to spike size
        const shakeTrauma = 0.08 + progress01 * 0.16; // 0.08 to 0.24 trauma
        ctx.rig.addTrauma(shakeTrauma);

        // 6. Play the spatialized spike eruption sound
        if (ctx.spells.audio) {
            ctx.spells.audio.playSpikeErupt(sx, sy, sz, baseScale);
        }

        // 7. Trigger freeze frame on the final/largest spike impact
        if (index === TOTAL_SPIKES - 1) {
            this.justHit = true;
        }
    }

    cancel() {
        this.active = false;
    }
}
