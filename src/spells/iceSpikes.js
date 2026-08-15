/**
 * Spell 6 — Ice Spikes (Glacial Crest)
 *
 * Casts a progressive traveling wave of dense, fanned-out, needle-sharp ice spikes
 * that erupt from the ground in clusters. Deforms the snow to create a trench
 * and leaves a slippery ice glaze runway for surfing.
 */

import { clamp01, smooth01 } from "./bending.js";

const TOTAL_STEPS = 12;
const SPIKE_SPACING = 1.6; // Meters between steps (total ~19.2m)
const PROPAGATION_SPEED = 45.0; // Extremely fast eruption (nearly instant)
const MAX_DISTANCE = TOTAL_STEPS * SPIKE_SPACING;
const DURATION = MAX_DISTANCE / PROPAGATION_SPEED;

export class IceSpikes {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.t = 0;
        this.spikesPlanted = 0; // Tracks completed steps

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

        // Start slightly in front of character feet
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
        while (this.spikesPlanted < TOTAL_STEPS) {
            const targetDist = this.spikesPlanted * SPIKE_SPACING;
            if (currentDistance >= targetDist) {
                this._plantSpikeCluster(this.spikesPlanted, targetDist);
                this.spikesPlanted++;
            } else {
                break;
            }
        }

        // Deactivate once the propagation time is complete
        if (this.t >= DURATION) {
            this.active = false;
            return;
        }

        // --- Active frame-by-frame spell lights ---
        // 1. Moving front light: follows the propagation of the spike wave front
        const maxDist = (TOTAL_STEPS - 1) * SPIKE_SPACING;
        const lx = this.ox + this.dx * currentDistance;
        const lz = this.oz + this.dz * currentDistance;
        const ly = ctx.terrain.heightAt(lx, lz) + 0.35;
        const ratio = currentDistance / maxDist;

        const env = Math.sin(Math.min(this.t / DURATION, 1.0) * Math.PI);
        const radius = 6.0 + ratio * 8.0;
        const intensity = (4.0 + ratio * 8.0) * env;

        ctx.lights.add(
            lx, ly, lz,
            radius,
            0.15, 0.65, 1.0, // Cyan/blue glow matching the spikes
            intensity
        );

        // 2. Lingering origin light: stays at the base where the first massive spikes erupted
        const baseFade = Math.max(0, 1.0 - this.t / DURATION);
        if (baseFade > 0.05) {
            ctx.lights.add(
                this.ox, this.oy + 0.3, this.oz,
                8.0,
                0.10, 0.40, 1.0, // Darker blue base glow
                6.0 * baseFade
            );
        }
    }

    _plantSpikeCluster(index, dist) {
        const ctx = this.ctx;
        
        // Center position of this step
        const sx = this.ox + this.dx * dist;
        const sz = this.oz + this.dz * dist;
        const sy = ctx.terrain.heightAt(sx, sz) - 0.05;

        // Update current position for audio listener / panner tracking
        this.x = sx;
        this.y = sy;
        this.z = sz;

        const progress01 = index / (TOTAL_STEPS - 1);
        const progressSq = progress01 * progress01;
        // Sharper exponential curve for the sudden massive growth at the end
        const progressFactor = Math.pow(progress01, 2.2); 

        // Base scales for this step (swell exponentially towards the end to match reference)
        const stepHeight = 1.2 + progressFactor * 7.5; // Reduced from 15.0 to 7.5 (max ~8.7m)
        const stepRadius = 0.12 + progressFactor * 0.65; // Base gets thicker, up to ~0.77m

        // Perpendicular vector for fanning sideways (right vector)
        const rx = -this.dz;
        const rz = this.dx;

        // Erupt grow time is set to minimum (0.05) to appear instantly on screen
        const growSeconds = 0.05; 
        
        // Very short life so the crystal sublimates/fades out almost instantly after fully erupting
        const life = 0.5 + progress01 * 0.4 + Math.random() * 0.3;

        // 1 Main massive spike, and 2-3 smaller supporting shards
        const SPIKES_PER_CLUSTER = 4;

        for (let k = 0; k < SPIKES_PER_CLUSTER; k++) {
            const isMainSpike = (k === 0);
            
            let sideOffset = 0;
            let fwdOffset = 0;
            let sizeVariation = 1.0;
            
            if (isMainSpike) {
                // Main spike is centered, huge, leans forward
                sizeVariation = 0.95 + Math.random() * 0.1;
                // Add a tiny bit of random jitter to position so it's not perfectly linear
                sideOffset = (Math.random() - 0.5) * 0.2;
                fwdOffset = (Math.random() - 0.5) * 0.2;
            } else {
                // Smaller side shards
                const clusterSpread = 0.5 + progressFactor * 2.8;
                const localAng = (Math.random() - 0.5) * Math.PI; // Random angle around main spike
                const rDist = (0.3 + Math.random() * 0.7) * clusterSpread;
                
                sideOffset = Math.sin(localAng) * rDist;
                // Side spikes fall slightly behind the main spike's tip to create a wedge/arrowhead shape
                fwdOffset = Math.cos(localAng) * rDist - (1.0 * progressFactor); 
                
                // Side spikes are 25% to 55% the size of the main spike
                sizeVariation = 0.25 + Math.random() * 0.3; 
            }

            // Height-to-radius ratio should be very high to maintain needle-sharp look
            const height = stepHeight * sizeVariation;
            const radius = stepRadius * sizeVariation * (isMainSpike ? 0.9 : 0.7); 

            // 3. Orientation & Tilt (Leaning forward heavily like the reference)
            // They lean forward aggressively, up to ~60 degrees at the end (1.5+ ratio)
            const baseTilt = 0.3 + progressFactor * 1.6;
            const forwardTilt = baseTilt * (isMainSpike ? 1.0 : (0.5 + Math.random() * 0.5));
            
            let sideTilt = 0;
            if (!isMainSpike) {
                // Fan out based on side offset
                const sideTiltRatio = sideOffset / (0.5 + progressFactor * 2.8);
                sideTilt = sideTiltRatio * (0.4 + progressFactor * 0.6);
            }

            const px = sx + rx * sideOffset + this.dx * fwdOffset;
            const pz = sz + rz * sideOffset + this.dz * fwdOffset;
            
            // Bury the crystal deeper based on its height and how much it leans forward.
            // This prevents the flat bottom geometry from floating above the snow when tilted.
            const tiltMagnitude = Math.sqrt(forwardTilt * forwardTilt + sideTilt * sideTilt);
            const buryDepth = 0.1 + (height * tiltMagnitude * 0.18);
            const py = ctx.terrain.heightAt(px, pz) - buryDepth;

            let ax = this.dx * forwardTilt + rx * sideTilt;
            let az = this.dz * forwardTilt + rz * sideTilt;

            // Random jitter to break rigidity
            ax += (Math.random() - 0.5) * (isMainSpike ? 0.05 : 0.15);
            az += (Math.random() - 0.5) * (isMainSpike ? 0.05 : 0.15);

            // Plant the crystal
            ctx.crystals.plant(
                px, py, pz,
                ax, 1.0, az,
                height, radius,
                growSeconds, life
            );
        }

        // --- Deform the terrain ---
        const carveRadius = stepRadius * 4.5;
        ctx.deform.brush(
            sx, sz, carveRadius,
            0.08 + progressSq * 0.18, // Depth increases heavily
            0.15 + progressSq * 0.30, // Berm increases
            0.85, // Compression
            0.98, // Highly icy glaze
            this.facing,
            2.2, // Elongated along direction of wave
            0.5
        );

        // --- Emit snow/ice spray particles & Smoke ---
        if (ctx.spray) {
            const particleCount = Math.floor(30 + progress01 * 50);
            for (let k = 0; k < particleCount; k++) {
                const angle = Math.random() * Math.PI * 2;
                const r = stepRadius * 2.5 * (0.5 + Math.random() * 0.5);
                const px = sx + Math.cos(angle) * r;
                const pz = sz + Math.sin(angle) * r;
                const py = sy + 0.1;

                const rand = Math.random();
                
                if (rand < 0.35) {
                    // 1. Hard Glowing Crystal (Shoots fast, forward)
                    const speed = 4.0 + progress01 * 8.0 + Math.random() * 4.0;
                    const vx = Math.cos(angle) * speed * 0.25 + this.dx * speed * 0.75 + (Math.random() - 0.5) * 0.5;
                    const vy = 5.0 + progress01 * 8.0 + Math.random() * 4.0;
                    const vz = Math.sin(angle) * speed * 0.25 + this.dz * speed * 0.75 + (Math.random() - 0.5) * 0.5;
                    
                    ctx.spray.emit(px, py, pz, vx, vy, vz, 
                        0.03 + Math.random() * 0.05, // size
                        0.4 + Math.random() * 0.5,   // short life
                        1, // type 1 = crystal
                        2.5 // friction
                    );
                } else if (rand < 0.65) {
                    // 2. Thrown Snow (Like Bloom, arcs out heavily)
                    const out = 2.0 + Math.random() * 4.0 + (progress01 * 3.0);
                    const up = 4.0 + Math.random() * 6.0 + (progress01 * 4.0);
                    ctx.spray.emit(px, py, pz, 
                        Math.cos(angle) * out + this.dx * out * 0.5, 
                        up, 
                        Math.sin(angle) * out + this.dz * out * 0.5, 
                        0.08 + Math.random() * 0.15, // larger soft snow clods
                        0.8 + Math.random() * 1.0, 
                        0, // type 0 = soft snow
                        1.0 // ballistic friction
                    );
                } else {
                    // 3. Smoke / Frost Dust (Hangs in the air, high drag, very large)
                    const up = 1.0 + Math.random() * 3.0;
                    ctx.spray.emit(
                        px + (Math.random()-0.5)*1.5, 
                        py + 0.5 + Math.random() * (stepHeight * 0.6), 
                        pz + (Math.random()-0.5)*1.5,
                        (Math.random() - 0.5) * 1.5, // low drift velocity
                        up,
                        (Math.random() - 0.5) * 1.5,
                        0.2 + Math.random() * 0.35, // Huge size for smoke effect
                        1.5 + Math.random() * 1.5, // hangs around longer
                        0, // type 0 = soft smoke
                        4.8 // HIGH friction to make it hang in the air like dust/smoke
                    );
                }
            }
        }

        // (Light is now managed continuously on every frame inside the update loop)

        // --- Camera shake ---
        const shakeTrauma = 0.15 + progressSq * 0.45; // Massive shake for massive spikes
        ctx.rig.addTrauma(shakeTrauma);

        // --- Play spatial sound ---
        if (ctx.spells.audio) {
            ctx.spells.audio.playSpikeErupt(sx, sy, sz, stepHeight / 4.0);
        }

        // --- Freeze frame on last step ---
        if (index === TOTAL_STEPS - 1) {
            this.justHit = true;
        }
    }

    cancel() {
        this.active = false;
    }
}
