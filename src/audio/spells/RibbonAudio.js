/**
 * @module RibbonAudio — Spell 6 audio: water stream, throw whoosh, and splash impact.
 */
import { AudioUtils } from "../audioUtils.js";

export class RibbonAudio {
    constructor(ctx, masterVolume) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
        this.loop = null;
    }

    start(now, x, y, z) {
        // MEKANIK RECALL: Jika air sedang terbang, tarik kembali!
        if (this.loop) {
            if (this.loop.state === 'thrown') {
                // Suara "Snap Back" (air ditarik kembali membelah udara)
                const recallOsc = this.ctx.createOscillator();
                recallOsc.type = "sine";
                recallOsc.frequency.setValueAtTime(200, now);
                recallOsc.frequency.exponentialRampToValueAtTime(800, now + 0.2);
                
                const recallGain = this.ctx.createGain();
                recallGain.gain.setValueAtTime(0, now);
                recallGain.gain.linearRampToValueAtTime(0.5, now + 0.05);
                recallGain.gain.linearRampToValueAtTime(0.01, now + 0.3);
                
                let panner = this.loop.panner;
                if (panner) {
                    recallOsc.connect(recallGain).connect(panner);
                } else {
                    recallOsc.connect(recallGain).connect(this.masterVolume);
                }
                
                recallOsc.start(now);
                recallOsc.stop(now + 0.3);
            }
            // Hentikan suara lama
            this._killLoop(now, 0.1);
        }

        // --- STATE: HOLD / CONTROL (DINAMIS & ANTI-BOSAN) ---
        const noise = this.ctx.createBufferSource();
        noise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 5.0); 
        noise.loop = true;

        const baseFilter = this.ctx.createBiquadFilter();
        baseFilter.type = "lowpass";
        baseFilter.frequency.value = 800 + Math.random() * 200;

        const bubbleFilter = this.ctx.createBiquadFilter();
        bubbleFilter.type = "bandpass";
        bubbleFilter.Q.value = 4.0 + Math.random(); 
        bubbleFilter.frequency.value = 1200 + Math.random() * 300; 

        const lfoChurn = this.ctx.createOscillator();
        lfoChurn.type = "triangle"; 
        lfoChurn.frequency.value = 7.0 + Math.random() * 3.0; 
        const churnGain = this.ctx.createGain();
        churnGain.gain.value = 800; 
        lfoChurn.connect(churnGain).connect(bubbleFilter.frequency);

        const lfoDrift = this.ctx.createOscillator();
        lfoDrift.type = "sine";
        lfoDrift.frequency.value = 0.2; 
        const driftGain = this.ctx.createGain();
        driftGain.gain.value = 300;
        lfoDrift.connect(driftGain).connect(baseFilter.frequency);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.7, now + 0.2); 

        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        noise.connect(baseFilter).connect(gain);
        noise.connect(bubbleFilter).connect(gain);
        gain.connect(panner);
        
        noise.start(now);
        lfoChurn.start(now);
        lfoDrift.start(now);

        this.loop = { 
            state: 'held', 
            noise, 
            filter: baseFilter, 
            bubbleFilter: bubbleFilter,
            gain, 
            lfos: [lfoChurn, lfoDrift],
            panner
        };
    }

    throw(x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        if (this.loop && this.loop.state === 'held') {
            this.loop.state = 'thrown';

            this.loop.filter.frequency.cancelScheduledValues(now);
            this.loop.filter.frequency.setValueAtTime(this.loop.filter.frequency.value, now);
            this.loop.filter.frequency.linearRampToValueAtTime(900, now + 0.1); 
            
            this.loop.filter.frequency.exponentialRampToValueAtTime(150, now + 1.5);

            this.loop.gain.gain.cancelScheduledValues(now);
            this.loop.gain.gain.setValueAtTime(this.loop.gain.gain.value, now);
            this.loop.gain.gain.exponentialRampToValueAtTime(0.02, now + 1.5);
            
            const whoosh = this.ctx.createOscillator();
            whoosh.type = "triangle";
            whoosh.frequency.setValueAtTime(300, now);
            whoosh.frequency.exponentialRampToValueAtTime(40, now + 0.4);
            
            const wGain = this.ctx.createGain();
            wGain.gain.setValueAtTime(0.5, now);
            wGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
            
            whoosh.connect(wGain).connect(this.loop.panner);
            whoosh.start(now);
            whoosh.stop(now + 0.4);
        }
    }

    hit(x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        
        this._killLoop(now, 0);

        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const massNoise = this.ctx.createBufferSource();
        massNoise.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.4);
        
        const massFilter = this.ctx.createBiquadFilter();
        massFilter.type = "lowpass";
        massFilter.frequency.setValueAtTime(1200, now);
        massFilter.frequency.exponentialRampToValueAtTime(150, now + 0.3); 

        const massGain = this.ctx.createGain();
        massGain.gain.setValueAtTime(0.8, now);
        massGain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);

        massNoise.connect(massFilter).connect(massGain).connect(panner);
        massNoise.start(now);

        const droplets = this.ctx.createBufferSource();
        droplets.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.5);

        const dropletFilter = this.ctx.createBiquadFilter();
        dropletFilter.type = "bandpass";
        dropletFilter.Q.value = 2.0;
        dropletFilter.frequency.setValueAtTime(1500, now);
        dropletFilter.frequency.exponentialRampToValueAtTime(5000, now + 0.2);

        const dropletGain = this.ctx.createGain();
        dropletGain.gain.setValueAtTime(1.0, now);
        dropletGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

        droplets.connect(dropletFilter).connect(dropletGain).connect(panner);
        droplets.start(now);

        const plopOsc = this.ctx.createOscillator();
        plopOsc.type = "sine";
        plopOsc.frequency.setValueAtTime(600, now);
        plopOsc.frequency.exponentialRampToValueAtTime(200, now + 0.15); 
        
        const plopGain = this.ctx.createGain();
        plopGain.gain.setValueAtTime(0.5, now);
        plopGain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);

        plopOsc.connect(plopGain).connect(panner);
        plopOsc.start(now);
        plopOsc.stop(now + 0.15);
    }

    dissipate(x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        
        if (this.loop) {
            this.loop.filter.frequency.linearRampToValueAtTime(100, now + 0.4);
            this.loop.gain.gain.cancelScheduledValues(now);
            this.loop.gain.gain.linearRampToValueAtTime(0.01, now + 0.4);
            
            this.loop.noise.stop(now + 0.4);
            this.loop.lfos.forEach(lfo => lfo.stop(now + 0.4));
            this.loop = null;
        }

        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const hiss = this.ctx.createBufferSource();
        hiss.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.6);
        
        const hissFilter = this.ctx.createBiquadFilter();
        hissFilter.type = "highpass";
        hissFilter.frequency.setValueAtTime(2000, now);
        hissFilter.frequency.linearRampToValueAtTime(6000, now + 0.5); 

        const hissGain = this.ctx.createGain();
        hissGain.gain.setValueAtTime(0, now);
        hissGain.gain.linearRampToValueAtTime(0.4, now + 0.1);
        hissGain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);

        hiss.connect(hissFilter).connect(hissGain).connect(panner);
        hiss.start(now);
    }

    _killLoop(now, delay = 0) {
        if (this.loop) {
            const stopTime = now + delay;
            this.loop.gain.gain.cancelScheduledValues(now);
            this.loop.gain.gain.linearRampToValueAtTime(0.01, stopTime); 
            this.loop.noise.stop(stopTime);
            this.loop.lfos.forEach(o => o.stop(stopTime));
            this.loop = null;
        }
    }

    updatePosition(x, y, z, speed = 0, ammo = 3) {
        if (this.loop && this.loop.panner) {
            this.loop.panner.positionX.setTargetAtTime(x, this.ctx.currentTime, 0.05);
            this.loop.panner.positionY.setTargetAtTime(y, this.ctx.currentTime, 0.05);
            this.loop.panner.positionZ.setTargetAtTime(z, this.ctx.currentTime, 0.05);
        }
    }
}
