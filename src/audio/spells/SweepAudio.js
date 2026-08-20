/**
 * @module SweepAudio — Procedural audio for Spell 1 (Sweep): ground-beam whoosh.
 */
import { AudioUtils } from "../audioUtils.js";

export class SweepAudio {
    constructor(ctx, masterVolume) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
        this.loop = null;
    }

    start(now, x, y, z) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 1.0);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(80 + Math.random() * 40, now);
        filter.frequency.exponentialRampToValueAtTime(1200 + Math.random() * 600, now + 0.35 + Math.random() * 0.15);
        filter.Q.value = 1.5 + Math.random();

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.7 + Math.random() * 0.2, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.8 + Math.random() * 0.2);

        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        noise.connect(filter).connect(gain).connect(panner);
        noise.start(now);
        
        this.loop = { panner };
    }

    stop(now, x, y, z) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(70 + Math.random() * 20, now);
        osc.frequency.exponentialRampToValueAtTime(15 + Math.random() * 10, now + 0.2);

        const gain = this.ctx.createGain();
        const duration = 0.15 + Math.random() * 0.1;
        gain.gain.setValueAtTime(0.6 + Math.random() * 0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

        let panner;
        if (this.loop && this.loop.panner) panner = this.loop.panner;
        
        if (panner) {
            osc.connect(gain).connect(panner);
        } else {
            osc.connect(gain).connect(this.masterVolume);
        }
        
        osc.start(now);
        osc.stop(now + duration);
        this.loop = null;
    }

    playWhoosh(x, y, z) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.6);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = 1.5;
        // Doppler sweep: starts high, swoops low
        filter.frequency.setValueAtTime(2500, now);
        filter.frequency.exponentialRampToValueAtTime(300, now + 0.4);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.8, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);

        noise.connect(filter).connect(gain).connect(panner);
        noise.start(now);
        noise.stop(now + 0.6);
    }
}
