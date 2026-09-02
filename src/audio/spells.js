/**
 * Audio signatures for the five spells.
 * Refactored to act as a central router delegating to individual spell audio classes.
 */

import { getProgress } from "../core/progress.js";
import { AudioUtils } from "./audioUtils.js";
import {
    SweepAudio,
    GlacialShardsAudio,
    CrystalBloomAudio,
    CrystallizeAudio,
    VortexAudio,
    RibbonAudio,
    IceSpikesAudio
} from "./spells/index.js";

export class SpellAudio {
    /**
     * @param {AudioContext} audioCtx
     * @param {AudioNode} [destination]
     */
    constructor(audioCtx, destination) {
        this.ctx = audioCtx;
        const dest = destination || this.ctx.destination;
        
        this.masterVolume = this.ctx.createGain();
        this.masterVolume.gain.value = (getProgress().settings?.volumeSFX ?? 0.8) * 1.3;
        this.masterVolume.connect(dest);

        // Created once and shared among spells that need reverb (e.g. Bloom)
        this.reverbBuffer = AudioUtils.createReverbBuffer(this.ctx, 2.5);

        this.sweep = new SweepAudio(this.ctx, this.masterVolume);
        this.glacialShards = new GlacialShardsAudio(this.ctx, this.masterVolume);
        this.bloom = new CrystalBloomAudio(this.ctx, this.masterVolume, this.reverbBuffer);
        this.crystallize = new CrystallizeAudio(this.ctx, this.masterVolume);
        this.vortex = new VortexAudio(this.ctx, this.masterVolume);
        this.ribbon = new RibbonAudio(this.ctx, this.masterVolume);
        this.iceSpikes = new IceSpikesAudio(this.ctx, this.masterVolume);

        this.spells = [
            this.sweep,           // 0
            this.glacialShards,   // 1
            this.bloom,           // 2
            this.crystallize,     // 3
            this.vortex,          // 4
            this.ribbon,          // 5
            this.iceSpikes        // 6
        ];
    }

    setVolume(v) {
        const safeV = Math.max(0, Math.min(1, v));
        this.masterVolume.gain.setTargetAtTime(safeV, this.ctx.currentTime, 0.1);
    }

    /**
     * Instantly stop any looping spell sounds (used on Pause).
     */
    silence() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        this.spells.forEach((spell) => {
            if (spell && typeof spell.stop === 'function') {
                try { spell.stop(now, 0, 0, 0); } catch {}
            }
        });
        if (this.ribbon && typeof this.ribbon.dissipate === 'function') {
            try { this.ribbon.dissipate(0, 0, 0); } catch {}
        }
    }
    
    _ensureCtx() {
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    updatePosition(index, x, y, z, speed = 0, ammo = 3) {
        if (!this.ctx) return;
        const spell = this.spells[index];
        // Delegate to specific spell if it has custom updatePosition,
        // otherwise update generic loop panner if it exists
        if (spell && typeof spell.updatePosition === 'function') {
            spell.updatePosition(x, y, z, speed, ammo);
        } else if (spell && spell.loop && spell.loop.panner) {
            spell.loop.panner.positionX.setTargetAtTime(x, this.ctx.currentTime, 0.05);
            spell.loop.panner.positionY.setTargetAtTime(y, this.ctx.currentTime, 0.05);
            spell.loop.panner.positionZ.setTargetAtTime(z, this.ctx.currentTime, 0.05);
        }
    }

    startSpell(index, x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
 
        // Clean up other running spells except ribbon
        if (index !== 5) {
            this.spells.forEach((spell, i) => {
                if (i !== 5 && i !== index && spell.loop) {
                    spell.stop(now, x, y, z);
                }
            });
        }
 
        if (this.spells[index]) {
            this.spells[index].start(now, x, y, z);
        }
    }
 
    stopSpell(index, x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
 
        if (index === 5) {
            this.ribbon.dissipate(x, y, z);
        } else if (this.spells[index]) {
            this.spells[index].stop(now, x, y, z);
        }
    }

    // -------------------------------------------------------------
    // Specific Public Audio Triggers (External API preserved)
    // -------------------------------------------------------------

    throwRibbon(x = 0, y = 0, z = 0) { 
        this.ribbon.throw(x, y, z); 
    }
    
    hitRibbon(x = 0, y = 0, z = 0) { 
        this.ribbon.hit(x, y, z); 
    }
    
    dissipateRibbon(x = 0, y = 0, z = 0) { 
        this.ribbon.dissipate(x, y, z); 
    }
    
    playWhoosh(x, y, z) { 
        this.sweep.playWhoosh(x, y, z); 
    }

    playShardWhoosh(x, y, z) { 
        this.glacialShards.playShardWhoosh(x, y, z); 
    }
    
    playShardHit(x, y, z) { 
        this.glacialShards.playShardHit(x, y, z); 
    }

    playSpikeErupt(x, y, z, scale) {
        this.iceSpikes.playSpikeErupt(this.ctx.currentTime, x, y, z, scale);
    }
}