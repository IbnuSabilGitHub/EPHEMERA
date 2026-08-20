/**
 * @module CrystalBloomAudio — Spell 3 audio: crystalline burst + reverb tail.
 */
import { AudioUtils } from "../audioUtils.js";

export class CrystalBloomAudio {
    constructor(ctx, masterVolume, reverbBuffer) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
        this.reverbBuffer = reverbBuffer;
        this.loop = null;
    }

    start(now, x, y, z) {
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const convolver = this.ctx.createConvolver();
        convolver.buffer = this.reverbBuffer;
        convolver.connect(panner);

        const dryGain = this.ctx.createGain();
        dryGain.connect(panner);

        const thudOsc = this.ctx.createOscillator();
        thudOsc.type = "sine";
        thudOsc.frequency.setValueAtTime(110 + Math.random() * 20, now);
        thudOsc.frequency.exponentialRampToValueAtTime(25 + Math.random() * 10, now + 0.4);
        
        const thudGain = this.ctx.createGain();
        thudGain.gain.setValueAtTime(0.9, now);
        thudGain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);

        thudOsc.connect(thudGain);
        thudGain.connect(convolver);
        thudGain.connect(dryGain);
        thudOsc.start(now);
        thudOsc.stop(now + 0.6);

        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.5);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 3500 + Math.random() * 1000;
        filter.Q.value = 4 + Math.random() * 2;

        const shimmerGain = this.ctx.createGain();
        shimmerGain.gain.setValueAtTime(0, now);
        shimmerGain.gain.linearRampToValueAtTime(0.4, now + 0.05);
        shimmerGain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);

        noise.connect(filter).connect(shimmerGain);
        shimmerGain.connect(convolver);
        shimmerGain.connect(dryGain);
        noise.start(now);

        this.loop = { convolver, thudOsc, noise, panner };
    }

    stop(now, x, y, z) {
        if (this.loop) {
            this.loop = null;
        }
    }
}
