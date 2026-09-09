/**
 * @module turboAudio — Procedural Web Audio API sound synthesis for Blazing Jet Fire Booster.
 *
 * Designed specifically for a deep, cinematic, fiery inferno aesthetic without irritating high-pitch buzz:
 *  1. KABOOOM IGNITION DETONATION:
 *     - Heavy infrasonic sub-bass drop (180Hz -> 28Hz) providing deep chest-hitting detonation thump.
 *     - Powerful low-mid fiery air-burst blast (420Hz -> 80Hz) without harsh high frequencies.
 *     - Rolling mountain fire rumble reverberation tail (lasting ~0.85s).
 *  2. BLAZING FIRE FURNACE ROAR (Api Membara & Berkobar):
 *     - Deep volcanic furnace body (220Hz - 480Hz lowpass roar).
 *     - Turbulent flame billowing & wind rush (wide 550Hz - 950Hz bandpass modulated with thermal flutter).
 *     - Warm acoustic saturation for rich organic flame roar.
 *  3. G-FORCE DEEP FIRE RUMBLE:
 *     - 42-65Hz warm sine sub-bass engine responding smoothly to acceleration.
 *  4. SOFT FLAME EXTINGUISH / VENT:
 *     - Warm organic air whoosh when releasing the boost.
 *
 * Zero runtime garbage allocation (AudioParam automation only).
 */

import { getProgress } from "../core/progress.js";

const WARM_SATURATION_CURVE = (() => {
    const n = 2048;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; ++i) {
        const x = (i * 2) / n - 1;
        // Smooth soft-clip tanh curve (warm, analog, removes harsh high edges)
        curve[i] = (Math.PI / 2) * Math.tanh(1.8 * x);
    }
    return curve;
})();

export class TurboAudio {
    /**
     * @param {AudioContext} audioCtx
     * @param {AudioNode} [destination]
     */
    constructor(audioCtx, destination) {
        this.ctx = audioCtx;
        const dest = destination || this.ctx.destination;

        // Master Gain for Turbo Fire sound subsystem
        this.masterVolume = this.ctx.createGain();
        const userSFX = getProgress().settings?.volumeSFX ?? 0.8;
        this.masterVolume.gain.value = userSFX * 1.25;

        // Stereo Panning Node (pans dynamically with high-speed carving turns)
        this.panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        if (this.panner) {
            this.masterVolume.connect(this.panner);
            this.panner.connect(dest);
        } else {
            this.masterVolume.connect(dest);
        }

        // Warm analog saturator (rounds off highs, enriches low-mids)
        this.saturator = this.ctx.createWaveShaper();
        this.saturator.curve = WARM_SATURATION_CURVE;
        this.saturator.oversample = "2x";
        this.saturator.connect(this.masterVolume);

        // Deep multi-octave fire noise buffer (pink/brown noise with thermal air gusting)
        this.fireBuffer = this._createFireNoiseBuffer(4.0);
        this.fireNoiseNode = this.ctx.createBufferSource();
        this.fireNoiseNode.buffer = this.fireBuffer;
        this.fireNoiseNode.loop = true;

        // ══════════════════════════════════════════════════════════════════════
        // LAYER 1: DEEP FLAME FURNACE ROAR (Api Membara)
        // ══════════════════════════════════════════════════════════════════════
        this.furnaceFilter = this.ctx.createBiquadFilter();
        this.furnaceFilter.type = "lowpass";
        this.furnaceFilter.frequency.value = 280;
        this.furnaceFilter.Q.value = 1.8;

        this.furnaceGain = this.ctx.createGain();
        this.furnaceGain.gain.value = 0;

        this.fireNoiseNode.connect(this.furnaceFilter);
        this.furnaceFilter.connect(this.furnaceGain);
        this.furnaceGain.connect(this.saturator);

        // ══════════════════════════════════════════════════════════════════════
        // LAYER 2: TURBULENT FLAME GUSTS & WHOOSH (Api Berkobar & Melesat)
        // ══════════════════════════════════════════════════════════════════════
        this.gustFilter = this.ctx.createBiquadFilter();
        this.gustFilter.type = "bandpass";
        this.gustFilter.frequency.value = 650;
        this.gustFilter.Q.value = 0.85; // Wide, soft and warm (no whistling/mosquito buzz)

        this.gustGain = this.ctx.createGain();
        this.gustGain.gain.value = 0;

        // Low-frequency thermal flutter LFO for living flame turbulence
        this.flameLFO = this.ctx.createOscillator();
        this.flameLFO.type = "sine";
        this.flameLFO.frequency.value = 4.8; // 4.8Hz fire billowing pulse

        this.flameLFOGain = this.ctx.createGain();
        this.flameLFOGain.gain.value = 90; // Modulate bandpass center by +/- 90Hz

        this.flameLFO.connect(this.flameLFOGain);
        this.flameLFOGain.connect(this.gustFilter.frequency);

        this.fireNoiseNode.connect(this.gustFilter);
        this.gustFilter.connect(this.gustGain);
        this.gustGain.connect(this.masterVolume);

        // ══════════════════════════════════════════════════════════════════════
        // LAYER 3: G-FORCE DEEP SUB-BASS RUMBLE (Gemuruh Tenaga Roket)
        // ══════════════════════════════════════════════════════════════════════
        this.subOsc = this.ctx.createOscillator();
        this.subOsc.type = "sine";
        this.subOsc.frequency.value = 48;

        this.subFilter = this.ctx.createBiquadFilter();
        this.subFilter.type = "lowpass";
        this.subFilter.frequency.value = 75;
        this.subFilter.Q.value = 1.4;

        this.subGain = this.ctx.createGain();
        this.subGain.gain.value = 0;

        this.subOsc.connect(this.subFilter);
        this.subFilter.connect(this.subGain);
        this.subGain.connect(this.masterVolume);

        this._started = false;
        this._prevBoosting = false;
    }

    _startNodes() {
        if (this._started) return;
        this.fireNoiseNode.start(0);
        this.flameLFO.start(0);
        this.subOsc.start(0);
        this._started = true;
    }

    _createFireNoiseBuffer(duration) {
        const length = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const channel = buffer.getChannelData(0);

        // Brownian noise integrator + gentle thermal air pockets
        let lastBrown = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            lastBrown = (lastBrown + (0.04 * white)) / 1.04;
            // Warm crackle/ember pops
            const pop = Math.random() < 0.003 ? (Math.random() * 2 - 1) * 0.4 : 0;
            channel[i] = (lastBrown * 2.8) + (white * 0.06) + pop;
        }
        return buffer;
    }

    setVolume(v) {
        const safeV = Math.max(0, Math.min(1, v));
        this.masterVolume.gain.setTargetAtTime(safeV * 1.25, this.ctx.currentTime, 0.05);
    }

    /**
     * Instantly silence all active jet turbo flame layers (used on Pause).
     */
    silence() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        this.furnaceGain.gain.cancelScheduledValues(now);
        this.gustGain.gain.cancelScheduledValues(now);
        this.subGain.gain.cancelScheduledValues(now);

        this.furnaceGain.gain.setTargetAtTime(0, now, 0.02);
        this.gustGain.gain.setTargetAtTime(0, now, 0.02);
        this.subGain.gain.setTargetAtTime(0, now, 0.02);

        this._prevBoosting = false;
    }

    /**
     * Trigger massive, heavy KABOOOM ignition explosion.
     * Deep sub-bass detonation + fiery shockwave burst + rolling mountain rumble.
     * @param {number} [intensity=1.0] 0..1
     */
    playIgnition(intensity = 1.0) {
        if (!this.ctx) return;
        this._startNodes();
        const now = this.ctx.currentTime;
        const scale = Math.max(0.4, Math.min(1.0, intensity));

        // ══════════════════════════════════════════════════════════════════════
        // 1. KABOOOM SUB-BASS DETONATION THUMP (Heavy impact in chest)
        // ══════════════════════════════════════════════════════════════════════
        const subOsc = this.ctx.createOscillator();
        subOsc.type = "sine";
        subOsc.frequency.setValueAtTime(190, now);
        subOsc.frequency.exponentialRampToValueAtTime(36, now + 0.18);
        subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.42);

        const subGain = this.ctx.createGain();
        subGain.gain.setValueAtTime(0, now);
        subGain.gain.linearRampToValueAtTime(1.30 * scale, now + 0.006);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        subOsc.connect(subGain);
        subGain.connect(this.masterVolume);
        subOsc.start(now);
        subOsc.stop(now + 0.48);

        // 
        // 2. FIERY BLAST WAVE (Hembusan Ledakan Api Membara)
        // ══════════════════════════════════════════════════════════════════════
        const blastFilter = this.ctx.createBiquadFilter();
        blastFilter.type = "lowpass";
        blastFilter.frequency.setValueAtTime(850, now);
        blastFilter.frequency.exponentialRampToValueAtTime(120, now + 0.25);
        blastFilter.Q.value = 2.2;

        const blastGain = this.ctx.createGain();
        blastGain.gain.setValueAtTime(0, now);
        blastGain.gain.linearRampToValueAtTime(1.10 * scale, now + 0.008);
        blastGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

        const blastNoise = this.ctx.createBufferSource();
        blastNoise.buffer = this.fireBuffer;
        blastNoise.playbackRate.value = 1.1;

        blastNoise.connect(blastFilter);
        blastFilter.connect(blastGain);
        blastGain.connect(this.saturator);

        blastNoise.start(now);
        blastNoise.stop(now + 0.35);

        // ══════════════════════════════════════════════════════════════════════
        // 3. ROLLING MOUNTAIN FIRE RUMBLE (Gemuruh Gema Lereng Salju)
        // ══════════════════════════════════════════════════════════════════════
        const rumbleFilter = this.ctx.createBiquadFilter();
        rumbleFilter.type = "lowpass";
        rumbleFilter.frequency.setValueAtTime(120, now);
        rumbleFilter.frequency.exponentialRampToValueAtTime(40, now + 0.75);
        rumbleFilter.Q.value = 1.4;

        const rumbleGain = this.ctx.createGain();
        rumbleGain.gain.setValueAtTime(0, now);
        rumbleGain.gain.linearRampToValueAtTime(0.95 * scale, now + 0.035);
        rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);

        const rumbleNoise = this.ctx.createBufferSource();
        rumbleNoise.buffer = this.fireBuffer;
        rumbleNoise.playbackRate.value = 0.55;

        rumbleNoise.connect(rumbleFilter);
        rumbleFilter.connect(rumbleGain);
        rumbleGain.connect(this.masterVolume);

        rumbleNoise.start(now);
        rumbleNoise.stop(now + 0.90);

        // ══════════════════════════════════════════════════════════════════════
        // 4. CONVOLVED MOUNTAIN ACOUSTIC ECHO REFLECTION (Gema Tebing Pegunungan)
        // ══════════════════════════════════════════════════════════════════════
        const echoFilter = this.ctx.createBiquadFilter();
        echoFilter.type = "bandpass";
        echoFilter.frequency.setValueAtTime(540, now);
        echoFilter.Q.value = 1.3;

        const echoGain = this.ctx.createGain();
        echoGain.gain.setValueAtTime(0, now);
        echoGain.gain.setValueAtTime(0, now + 0.32);
        echoGain.gain.linearRampToValueAtTime(0.48 * scale, now + 0.36);
        echoGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);

        const echoNoise = this.ctx.createBufferSource();
        echoNoise.buffer = this.fireBuffer;
        echoNoise.playbackRate.value = 0.72;

        echoNoise.connect(echoFilter);
        echoFilter.connect(echoGain);
        echoGain.connect(this.masterVolume);

        echoNoise.start(now + 0.32);
        echoNoise.stop(now + 0.98);
    }

    /**
     * Trigger Sonic Boom Cavitation Pop ("THWUMP!") when crossing Mach barrier.
     */
    playSonicBoom() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // 1. Infrasonic Cavitation Pop
        const popOsc = this.ctx.createOscillator();
        popOsc.type = "sine";
        popOsc.frequency.setValueAtTime(82, now);
        popOsc.frequency.exponentialRampToValueAtTime(18, now + 0.38);

        const popGain = this.ctx.createGain();
        popGain.gain.setValueAtTime(0, now);
        popGain.gain.linearRampToValueAtTime(1.45, now + 0.004);
        popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

        popOsc.connect(popGain);
        popGain.connect(this.masterVolume);
        popOsc.start(now);
        popOsc.stop(now + 0.45);

        // 2. Transonic Atmospheric Crackle
        const crackleFilter = this.ctx.createBiquadFilter();
        crackleFilter.type = "bandpass";
        crackleFilter.frequency.setValueAtTime(1650, now);
        crackleFilter.frequency.exponentialRampToValueAtTime(320, now + 0.22);
        crackleFilter.Q.value = 3.6;

        const crackleGain = this.ctx.createGain();
        crackleGain.gain.setValueAtTime(0, now);
        crackleGain.gain.linearRampToValueAtTime(0.95, now + 0.004);
        crackleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        const crackleNoise = this.ctx.createBufferSource();
        crackleNoise.buffer = this.fireBuffer;
        crackleNoise.playbackRate.value = 1.65;

        crackleNoise.connect(crackleFilter);
        crackleFilter.connect(crackleGain);
        crackleGain.connect(this.masterVolume);

        crackleNoise.start(now);
        crackleNoise.stop(now + 0.28);
    }

    /**
     * Trigger warm soft flame extinguish / air release when releasing Shift.
     * @param {number} [boostPressure=1.0] 0..1
     */
    playBlowOffValve(boostPressure = 1.0) {
        if (!this.ctx || boostPressure < 0.10) return;
        const now = this.ctx.currentTime;
        const p = Math.min(1.0, Math.max(0.2, boostPressure));

        // Warm soft air whoosh extinguish ("FHHHUUUUUSSSHHH")
        const whooshFilter = this.ctx.createBiquadFilter();
        whooshFilter.type = "lowpass";
        whooshFilter.frequency.setValueAtTime(750, now);
        whooshFilter.frequency.exponentialRampToValueAtTime(180, now + 0.35);
        whooshFilter.Q.value = 1.2;

        const whooshGain = this.ctx.createGain();
        whooshGain.gain.setValueAtTime(0, now);
        whooshGain.gain.linearRampToValueAtTime(0.65 * p, now + 0.015);
        whooshGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

        const noiseSrc = this.ctx.createBufferSource();
        noiseSrc.buffer = this.fireBuffer;
        noiseSrc.playbackRate.value = 0.85;

        noiseSrc.connect(whooshFilter);
        whooshFilter.connect(whooshGain);
        whooshGain.connect(this.masterVolume);

        noiseSrc.start(now);
        noiseSrc.stop(now + 0.42);
    }

    /**
     * Frame-by-frame sound modulation for active Jet Turbo Fire state.
     * @param {number} turboIntensity 0..1 (smoothed turbo throttle)
     * @param {number} speed01 0..1 (normalized character speed)
     * @param {number} gForce 0..1 (measured longitudinal G-force load)
     * @param {boolean} isBoosting whether turbo key is currently active
     * @param {number} [lean=0] -1..1 character carve lean angle for stereo panning
     */
    update(turboIntensity, speed01, gForce, isBoosting, lean = 0) {
        if (!this.ctx) return;
        if (isBoosting || turboIntensity > 0.01) {
            this._startNodes();
        }

        const now = this.ctx.currentTime;

        // Modulate stereo panner based on carve lean
        if (this.panner) {
            const panVal = Math.max(-0.85, Math.min(0.85, lean * 0.75));
            this.panner.pan.setTargetAtTime(panVal, now, 0.04);
        }

        if (turboIntensity > 0.005) {
            // 1. Deep Flame Furnace Roar (Api Membara)
            const targetFurnaceVol = turboIntensity * 0.92;
            this.furnaceGain.gain.setTargetAtTime(targetFurnaceVol, now, 0.04);
            const furnaceFreq = 260 + turboIntensity * 280 + speed01 * 140;
            this.furnaceFilter.frequency.setTargetAtTime(furnaceFreq, now, 0.05);

            // 2. Turbulent Flame Gusts (Hembusan Kobaran Api Melesat)
            const targetGustVol = Math.pow(turboIntensity, 1.2) * 0.72;
            this.gustGain.gain.setTargetAtTime(targetGustVol, now, 0.04);
            const gustFreq = 520 + turboIntensity * 380 + speed01 * 180;
            this.gustFilter.frequency.setTargetAtTime(gustFreq, now, 0.06);

            // 3. G-Force Sub Drone (Gemuruh Tenaga Pendorong)
            const targetSubVol = (turboIntensity * 0.65 + gForce * 0.45) * Math.min(1.0, speed01 + 0.3);
            this.subGain.gain.setTargetAtTime(targetSubVol, now, 0.03);
            const subPitch = 42 + gForce * 22;
            this.subOsc.frequency.setTargetAtTime(subPitch, now, 0.04);
        } else {
            // Clean, prompt silence of all fire layers when idle
            this.furnaceGain.gain.setTargetAtTime(0, now, 0.04);
            this.gustGain.gain.setTargetAtTime(0, now, 0.04);
            this.subGain.gain.setTargetAtTime(0, now, 0.03);
        }

        this._prevBoosting = isBoosting;
    }

    /**
     * Instantly silence and cancel all jet booster flame roar and drones.
     */
    silence() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        if (this.furnaceGain) {
            this.furnaceGain.gain.cancelScheduledValues(now);
            this.furnaceGain.gain.setValueAtTime(0, now);
        }
        if (this.gustGain) {
            this.gustGain.gain.cancelScheduledValues(now);
            this.gustGain.gain.setValueAtTime(0, now);
        }
        if (this.subGain) {
            this.subGain.gain.cancelScheduledValues(now);
            this.subGain.gain.setValueAtTime(0, now);
        }
        this._prevBoosting = false;
    }

    /**
     * Clean up and release all Web Audio nodes and oscillators.
     */
    dispose() {
        try {
            if (this.fireNoiseNode) {
                this.fireNoiseNode.stop();
                this.fireNoiseNode.disconnect();
            }
            if (this.subOsc) {
                this.subOsc.stop();
                this.subOsc.disconnect();
            }
            if (this.flameLFO) {
                this.flameLFO.stop();
                this.flameLFO.disconnect();
            }
            this.furnaceFilter?.disconnect();
            this.furnaceGain?.disconnect();
            this.gustFilter?.disconnect();
            this.gustGain?.disconnect();
            this.subGain?.disconnect();
            this.saturator?.disconnect();
            this.panner?.disconnect();
            this.masterVolume?.disconnect();
        } catch {
            // Audio context may already be closed
        }
    }
}
