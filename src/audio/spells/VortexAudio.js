/**
 * @module VortexAudio — Spell 5 audio: swirling wind column sound.
 */
import { AudioUtils } from "../audioUtils.js";

export class VortexAudio {
    constructor(ctx, masterVolume) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
        this.loop = null;
    }

    start(now, x, y, z) {
        const drone = this.ctx.createOscillator();
        drone.type = "triangle";
        const droneBase = 45 + Math.random() * 10;
        drone.frequency.setValueAtTime(droneBase, now);
        drone.frequency.exponentialRampToValueAtTime(droneBase + 80 + Math.random() * 40, now + 0.8 + Math.random() * 0.4);

        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 2.0); 
        noise.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = 6 + Math.random() * 4; 
        
        const lfo = this.ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = 1.5 + Math.random(); 

        const lfoGain = this.ctx.createGain();
        lfoGain.gain.value = 700 + Math.random() * 200; 
        lfo.connect(lfoGain).connect(filter.frequency);
        filter.frequency.value = 900 + Math.random() * 200;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.3, now + 0.5);

        drone.connect(gain);
        noise.connect(filter).connect(gain);
        gain.connect(this.masterVolume);
        
        drone.start(now);
        noise.start(now);
        lfo.start(now);

        this.loop = { oscs: [drone, noise, lfo], gain };
    }

    stop(now, x, y, z) {
        if (this.loop) {
            const loop = this.loop;
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
            loop.gain.gain.linearRampToValueAtTime(0.01, now + 1.0);
            
            const drone = loop.oscs[0];
            drone.frequency.cancelScheduledValues(now);
            drone.frequency.setValueAtTime(drone.frequency.value, now);
            drone.frequency.exponentialRampToValueAtTime(30, now + 0.8);

            loop.oscs.forEach(o => o.stop(now + 1.0));
            this.loop = null;
        }
    }
}
