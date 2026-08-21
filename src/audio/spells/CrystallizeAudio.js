/**
 * @module CrystallizeAudio — Spell 4 audio: ice formation creak and freeze sound.
 */
import { AudioUtils } from "../audioUtils.js";

export class CrystallizeAudio {
    constructor(ctx, masterVolume) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
    }

    start(now, x, y, z) {
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // --- GLASS CRACK & SHATTER ---
        
        // 1. Initial Crack
        const crack = this.ctx.createBufferSource();
        crack.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.3);
        
        const crackFilter = this.ctx.createBiquadFilter();
        crackFilter.type = "bandpass";
        crackFilter.frequency.value = 1800; // Frekuensi retakan (snap)
        crackFilter.Q.value = 1.5;
        
        const crackGain = this.ctx.createGain();
        crackGain.gain.setValueAtTime(0, now);
        crackGain.gain.linearRampToValueAtTime(1.0, now + 0.01); 
        crackGain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);

        crack.connect(crackFilter).connect(crackGain).connect(panner);
        crack.start(now);
        crack.stop(now + 0.2);

        // 2. High-pass burst
        const smash = this.ctx.createBufferSource();
        smash.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.5);

        const smashFilter = this.ctx.createBiquadFilter();
        smashFilter.type = "highpass";
        smashFilter.frequency.value = 4000; 

        const smashGain = this.ctx.createGain();
        smashGain.gain.setValueAtTime(0, now);
        smashGain.gain.linearRampToValueAtTime(0.8, now + 0.02);
        smashGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

        smash.connect(smashFilter).connect(smashGain).connect(panner);
        smash.start(now);
        smash.stop(now + 0.4);

        // 3. 30 Shards
        const SHARDS = 30;
        for (let i = 0; i < SHARDS; i++) {
            const type = Math.random() > 0.5 ? "sine" : "triangle";
            const freq = 2500 + Math.random() * 5500; 
            
            const delay = Math.pow(Math.random(), 2) * 0.9; 
            const startT = now + delay;
            
            const shardOsc = this.ctx.createOscillator();
            shardOsc.type = type;
            shardOsc.frequency.value = freq;
            
            const shardGain = this.ctx.createGain();
            shardGain.gain.setValueAtTime(0, startT);
            shardGain.gain.linearRampToValueAtTime(0.06 + Math.random() * 0.04, startT + 0.005);
            shardGain.gain.exponentialRampToValueAtTime(0.001, startT + 0.1 + Math.random() * 0.15);

            shardOsc.connect(shardGain).connect(panner);
            shardOsc.start(startT);
            shardOsc.stop(startT + 0.3);
        }

        // 4. Low Thud
        const thud = this.ctx.createOscillator();
        thud.type = "sine";
        thud.frequency.setValueAtTime(100, now);
        thud.frequency.exponentialRampToValueAtTime(30, now + 0.3);

        const thudGain = this.ctx.createGain();
        thudGain.gain.setValueAtTime(0, now);
        thudGain.gain.linearRampToValueAtTime(0.6, now + 0.02);
        thudGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

        thud.connect(thudGain).connect(panner);
        thud.start(now);
        thud.stop(now + 0.4);
    }

    stop(now, x, y, z) {
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // Melt/fade crystals
        for (let i = 0; i < 5; i++) {
            const tinkle = this.ctx.createOscillator();
            tinkle.type = "sine";
            tinkle.frequency.value = 3500 + Math.random() * 2000; 
            
            const gain = this.ctx.createGain();
            const start = now + Math.random() * 0.4;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.02, start + 0.02); 
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);

            tinkle.connect(gain).connect(panner);
            tinkle.start(start);
            tinkle.stop(start + 0.4);
        }
    }
}
