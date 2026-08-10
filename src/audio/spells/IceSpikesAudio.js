import { AudioUtils } from "../AudioUtils.js";

export class IceSpikesAudio {
    constructor(ctx, masterVolume) {
        this.ctx = ctx;
        this.masterVolume = masterVolume;
        this.activeSources = [];
    }

    /**
     * Triggered when the spell is cast.
     * Plays a deep earthquake rumble and shockwave whoosh.
     */
    start(now, x, y, z) {
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // 1. Subterranean Rumble
        const rumbleOsc = this.ctx.createOscillator();
        rumbleOsc.type = "triangle";
        rumbleOsc.frequency.setValueAtTime(45, now);
        rumbleOsc.frequency.linearRampToValueAtTime(25, now + 1.2);

        const rumbleGain = this.ctx.createGain();
        rumbleGain.gain.setValueAtTime(0, now);
        rumbleGain.gain.linearRampToValueAtTime(0.7, now + 0.05);
        rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

        // Lowpass filter to keep it bassy
        const rumbleFilter = this.ctx.createBiquadFilter();
        rumbleFilter.type = "lowpass";
        rumbleFilter.frequency.value = 100;

        rumbleOsc.connect(rumbleFilter).connect(rumbleGain).connect(panner);
        rumbleOsc.start(now);
        rumbleOsc.stop(now + 1.2);

        // 2. Shockwave Whoosh (moving air)
        const whooshSource = this.ctx.createBufferSource();
        whooshSource.buffer = AudioUtils.createNoiseBuffer(this.ctx, 1.2);

        const whooshFilter = this.ctx.createBiquadFilter();
        whooshFilter.type = "bandpass";
        whooshFilter.Q.value = 2.0;
        whooshFilter.frequency.setValueAtTime(200, now);
        whooshFilter.frequency.exponentialRampToValueAtTime(800, now + 0.8);

        const whooshGain = this.ctx.createGain();
        whooshGain.gain.setValueAtTime(0, now);
        whooshGain.gain.linearRampToValueAtTime(0.35, now + 0.1);
        whooshGain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

        whooshSource.connect(whooshFilter).connect(whooshGain).connect(panner);
        whooshSource.start(now);
        whooshSource.stop(now + 1.2);

        // Keep track of resources to allow interruption/cleanup if needed
        this.activeSources.push(rumbleOsc, whooshSource);
    }

    /**
     * Synthesizes a localized spatial crunch + crystal ping when a single spike erupts.
     * Called dynamically by the IceSpikes spell class on the CPU frame.
     */
    playSpikeErupt(now, x, y, z, scale) {
        const panner = AudioUtils.createPanner(this.ctx);
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const intensity = Math.max(0.1, Math.min(1.0, scale));

        // 1. Crystal Ping (high frequency glass-like ring)
        const pingOsc = this.ctx.createOscillator();
        pingOsc.type = "sine";
        // Frequency increases slightly for smaller/thinner spikes, lower for larger ones
        const baseFreq = 1600 + (1 - intensity) * 1200 + Math.random() * 200;
        pingOsc.frequency.setValueAtTime(baseFreq, now);
        pingOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.5, now + 0.25);

        const pingGain = this.ctx.createGain();
        pingGain.gain.setValueAtTime(0, now);
        pingGain.gain.linearRampToValueAtTime(0.12 * intensity, now + 0.005);
        pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + intensity * 0.15);

        pingOsc.connect(pingGain).connect(panner);
        pingOsc.start(now);
        pingOsc.stop(now + 0.4);

        // 2. Ice Crack (high-pass filtered white noise burst)
        const crackSource = this.ctx.createBufferSource();
        crackSource.buffer = AudioUtils.createNoiseBuffer(this.ctx, 0.25);

        const crackFilter = this.ctx.createBiquadFilter();
        crackFilter.type = "highpass";
        crackFilter.frequency.value = 3500;

        const crackGain = this.ctx.createGain();
        crackGain.gain.setValueAtTime(0, now);
        crackGain.gain.linearRampToValueAtTime(0.4 * intensity, now + 0.008);
        crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        crackSource.connect(crackFilter).connect(crackGain).connect(panner);
        crackSource.start(now);
        crackSource.stop(now + 0.2);

        // 3. Eruption Thud (low-mid impact)
        const thudOsc = this.ctx.createOscillator();
        thudOsc.type = "triangle";
        thudOsc.frequency.setValueAtTime(140, now);
        thudOsc.frequency.exponentialRampToValueAtTime(45, now + 0.18);

        const thudGain = this.ctx.createGain();
        thudGain.gain.setValueAtTime(0, now);
        thudGain.gain.linearRampToValueAtTime(0.55 * intensity, now + 0.01);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        const lowpass = this.ctx.createBiquadFilter();
        lowpass.type = "lowpass";
        lowpass.frequency.value = 180;

        thudOsc.connect(lowpass).connect(thudGain).connect(panner);
        thudOsc.start(now);
        thudOsc.stop(now + 0.3);
    }

    stop(now, x, y, z) {
        // Stop any active Cast rumble/whoosh immediately
        this.activeSources.forEach(src => {
            try {
                src.stop(now);
            } catch (e) {
                // Already stopped
            }
        });
        this.activeSources = [];
    }
}
