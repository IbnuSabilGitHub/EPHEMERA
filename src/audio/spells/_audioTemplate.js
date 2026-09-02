/**
 * @module _audioTemplate — Boilerplate reference for Web Audio procedural spell synthesizers.
 *
 * COPY THIS FILE when creating audio for a new spell.
 *
 * Rules:
 *   1. 100% Procedural Web Audio API — NO .mp3 or .wav samples.
 *   2. Use 3D PannerNode or connect through audioBridge spatial listener.
 *   3. Clean up oscillators/nodes on stop to prevent audio graph leaks.
 */

export class SpellAudioTemplate {
    /**
     * @param {AudioContext} ctx
     * @param {GainNode} masterGain
     */
    constructor(ctx, masterGain) {
        this.ctx = ctx;
        this.masterGain = masterGain;

        // Dedicated gain node for volume scaling
        this.gain = ctx.createGain();
        this.gain.gain.value = 0.5;

        // 3D Spatial Panner
        this.panner = ctx.createPanner();
        this.panner.panningModel = "HRTF";
        this.panner.distanceModel = "inverse";
        this.panner.refDistance = 3.0;
        this.panner.maxDistance = 60.0;
        this.panner.rolloffFactor = 1.2;

        this.panner.connect(this.gain);
        this.gain.connect(this.masterGain);

        this.isPlaying = false;
        this._activeOsc = null;
    }

    /**
     * Update 3D world position of sound source (called from audioBridge).
     * @param {number} x
     * @param {number} y
     * @param {number} z
     */
    setPosition(x, y, z) {
        if (this.panner.positionX) {
            this.panner.positionX.value = x;
            this.panner.positionY.value = y;
            this.panner.positionZ.value = z;
        } else {
            this.panner.setPosition(x, y, z);
        }
    }

    /**
     * Play cast / launch sound.
     * @param {number} x World position X
     * @param {number} y World position Y
     * @param {number} z World position Z
     */
    playCast(x, y, z) {
        this.setPosition(x, y, z);
        const now = this.ctx.currentTime;

        // Synthesize frequency sweep (chirp / ice crack)
        const osc = this.ctx.createOscillator();
        const oscGain = this.ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.35);

        oscGain.gain.setValueAtTime(0.4, now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        osc.connect(oscGain);
        oscGain.connect(this.panner);

        osc.start(now);
        osc.stop(now + 0.36);
    }

    /**
     * Set master volume multiplier for this spell.
     * @param {number} val 0..1
     */
    setVolume(val) {
        this.gain.gain.setValueAtTime(val * 0.5, this.ctx.currentTime);
    }
}
