/**
 * @module GlacialShardsAudio — Spell 2 audio: orbiting crystal hum + impact crack.
 */
import { AudioUtils } from "../audioUtils.js";

export class GlacialShardsAudio {
    constructor(ctx, masterVolume) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
    }

    start(now, x, y, z) {
        // High crystalline ice chime (Static high pitch, NO sweep to avoid 'wuuib')
        const osc = this.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = 2500;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.6, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        osc.connect(gain).connect(panner);
        osc.start(now);
        osc.stop(now + 0.35);

        // Subtly add a quick white noise puff to simulate ice forming rapidly
        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.25);
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = 5.0;
        filter.frequency.value = 3000; // Static frequency, NO sweep

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.4, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        noise.connect(filter).connect(noiseGain).connect(panner);
        noise.start(now);
        noise.stop(now + 0.25);

        // Tiny randomized ice crackles (glass snaps) on activation
        for (let i = 0; i < 5; i++) {
            const crack = this.ctx.createOscillator();
            crack.type = "square";
            crack.frequency.value = 3000 + Math.random() * 3000; // Static frequency
            
            const crackGain = this.ctx.createGain();
            const delay = Math.random() * 0.25;
            const startT = now + delay;
            crackGain.gain.setValueAtTime(0, startT);
            crackGain.gain.linearRampToValueAtTime(0.15, startT + 0.002);
            crackGain.gain.exponentialRampToValueAtTime(0.001, startT + 0.04);

            crack.connect(crackGain).connect(panner);
            crack.start(startT);
            crack.stop(startT + 0.05);
        }
    }

    stop(now, x, y, z) {
        // No loop to stop
    }

    playShardWhoosh(x, y, z) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // Piercing icy whistle (Static frequency, NO sweep)
        for (let i = 0; i < 2; i++) {
            const osc = this.ctx.createOscillator();
            osc.type = "sine";
            const baseFreq = 3500 + (i * 150); 
            osc.frequency.value = baseFreq;

            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0, now);
            gain.gain.linearRampToValueAtTime(0.3, now + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

            osc.connect(gain).connect(panner);
            osc.start(now);
            osc.stop(now + 0.25);
        }

        // Triangle chime "ping" on launch for sharpness
        const ping = this.ctx.createOscillator();
        ping.type = "triangle";
        ping.frequency.value = 4000;

        const pingGain = this.ctx.createGain();
        pingGain.gain.setValueAtTime(0.4, now);
        pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        
        ping.connect(pingGain).connect(panner);
        ping.start(now);
        ping.stop(now + 0.15);

        // Wind/air cutting noise
        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.25);
        const filter = this.ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.value = 4000;

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0, now);
        noiseGain.gain.linearRampToValueAtTime(0.6, now + 0.02);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        noise.connect(filter).connect(noiseGain).connect(panner);
        noise.start(now);
        noise.stop(now + 0.25);
    }

    playShardHit(x, y, z) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // 1. Initial sharp glass crash snap
        const snap = this.ctx.createBufferSource();
        snap.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.15);
        const snapFilter = this.ctx.createBiquadFilter();
        snapFilter.type = "bandpass";
        snapFilter.frequency.value = 2500; // mid-high crunch
        snapFilter.Q.value = 1.0;

        const snapGain = this.ctx.createGain();
        snapGain.gain.setValueAtTime(0, now);
        snapGain.gain.linearRampToValueAtTime(1.2, now + 0.002); 
        snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        snap.connect(snapFilter).connect(snapGain).connect(panner);
        snap.start(now);
        snap.stop(now + 0.15);

        // 2. High-pass burst
        const smash = this.ctx.createBufferSource();
        smash.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.3);
        const smashFilter = this.ctx.createBiquadFilter();
        smashFilter.type = "highpass";
        smashFilter.frequency.value = 4500;

        const smashGain = this.ctx.createGain();
        smashGain.gain.setValueAtTime(0, now);
        smashGain.gain.linearRampToValueAtTime(0.8, now + 0.02);
        smashGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        
        smash.connect(smashFilter).connect(smashGain).connect(panner);
        smash.start(now);
        smash.stop(now + 0.25);

        // 3. Staggered glass fragments
        const SHARDS = 25; 
        for (let i = 0; i < SHARDS; i++) {
            const osc = this.ctx.createOscillator();
            osc.type = Math.random() > 0.5 ? "sine" : "triangle";
            
            osc.frequency.value = 3500 + Math.random() * 5500;

            const gainNode = this.ctx.createGain();
            const delay = Math.pow(Math.random(), 2.0) * 0.4;
            const startTime = now + delay;
            const duration = 0.05 + Math.random() * 0.15;

            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.2 + Math.random() * 0.15, startTime + 0.002);
            gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

            osc.connect(gainNode).connect(panner);
            osc.start(startTime);
            osc.stop(startTime + duration + 0.05);
        }

        // 4. Low impact thump
        const thump = this.ctx.createBufferSource();
        thump.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.2); 
        const thumpFilter = this.ctx.createBiquadFilter();
        thumpFilter.type = "lowpass";
        thumpFilter.frequency.value = 150; 
        thumpFilter.Q.value = 1.0;

        const thumpGain = this.ctx.createGain();
        thumpGain.gain.setValueAtTime(0, now);
        thumpGain.gain.linearRampToValueAtTime(0.8, now + 0.01);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        thump.connect(thumpFilter).connect(thumpGain).connect(panner);
        thump.start(now);
        thump.stop(now + 0.2);
    }
}
