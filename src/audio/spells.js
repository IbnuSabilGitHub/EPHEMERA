/**
 * Audio signatures for the five spells.
 * Web Audio API procedural generation.
 */

import { getProgress } from "../core/progress.js";

export class SpellAudio {
    /**
     * @param {AudioContext} audioCtx
     */
    constructor(audioCtx) {
        this.ctx = audioCtx;
        
        // [FIX] Gunakan Master Gain Node untuk kontrol volume global yang dinamis
        this.masterVolume = this.ctx.createGain();
        this.masterVolume.gain.value = getProgress().settings?.volumeSFX ?? 0.8;
        this.masterVolume.connect(this.ctx.destination);

        // Create convolution reverb buffer for Reverb tail (Bloom)
        this.reverbBuffer = this._createReverbBuffer(2.5);

        // Keep track of active looping nodes to stop them later
        this.loops = new Map();
    }

    setVolume(v) {
        // [FIX] Update master volume secara realtime
        const safeV = Math.max(0, Math.min(1, v));
        this.masterVolume.gain.setTargetAtTime(safeV, this.ctx.currentTime, 0.1);
    }
    
    // [FIX] Memastikan AudioContext berjalan (Browser Autoplay Policy)
    _ensureCtx() {
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    /**
     * @param {number} duration 
     * @returns {AudioBuffer}
     */
    _createReverbBuffer(duration) {
        const length = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
            const channel = buffer.getChannelData(c);
            for (let i = 0; i < length; i++) {
                channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
            }
        }
        return buffer;
    }

    /**
     * @param {number} duration 
     * @returns {AudioBuffer}
     */
    _createNoiseBuffer(duration) {
        const length = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            channel[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    startSpell(index) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;

        // [FIX] Bersihkan spell lama jika user spam klik sebelum stopSpell dipanggil
        if (this.loops.has(index)) {
            this.stopSpell(index);
        }

        switch (index) {
            case 0: this._startSweep(now); break;
            case 1: this._startRibbon(now); break;
            case 2: this._startBloom(now); break;
            case 3: this._startCrystallize(now); break;
            case 4: this._startVortex(now); break;
        }
    }

    stopSpell(index) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        switch (index) {
            case 0: this._stopSweep(now); break;
            case 1: this._stopRibbon(now); break;
            case 2: this._stopBloom(now); break;
            case 3: this._stopCrystallize(now); break;
            case 4: this._stopVortex(now); break;
        }
    }

    // ------------------------------------------------------------- SWEEP
    _startSweep(now) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(1.0);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        // [TUNED] Sweep diperlebar (100 -> 1500) dan diberi sedikit Resonansi (Q=2) agar lebih "magis"
        filter.frequency.setValueAtTime(100, now);
        filter.frequency.exponentialRampToValueAtTime(1500, now + 0.4);
        filter.Q.value = 2;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.8, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.9);

        noise.connect(filter).connect(gain).connect(this.masterVolume);
        noise.start(now);
    }

    _stopSweep(now) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(80, now);
        osc.frequency.exponentialRampToValueAtTime(20, now + 0.2);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.7, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);

        osc.connect(gain).connect(this.masterVolume);
        osc.start(now);
        osc.stop(now + 0.2);
    }

    // ------------------------------------------------------------- RIBBON
    _startRibbon(now) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.3);

        const lfo = this.ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = 6;

        const lfoGain = this.ctx.createGain();
        // [TUNED] Mengurangi intensitas vibrato sedikit agar tidak terdengar fals
        lfoGain.gain.value = 30; 
        lfo.connect(lfoGain).connect(osc.frequency);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.4, now + 0.2);

        osc.connect(gain).connect(this.masterVolume);
        osc.start(now);
        lfo.start(now);

        this.loops.set(1, { osc, lfo, gain });
    }

    _stopRibbon(now) {
        const loop = this.loops.get(1);
        if (loop) {
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
            loop.gain.gain.linearRampToValueAtTime(0.01, now + 0.5); // [FIX] linear to 0 kadang glitch, pakai 0.01
            loop.osc.stop(now + 0.5);
            loop.lfo.stop(now + 0.5);
            this.loops.delete(1);
        }
    }

    // ------------------------------------------------------------- BLOOM
    _startBloom(now) {
        // [FIX] Buat Convolver di awal dan routing suara ke dalamnya
        const convolver = this.ctx.createConvolver();
        convolver.buffer = this.reverbBuffer;
        convolver.connect(this.masterVolume);

        // Dry Mix Gain (suara langsung)
        const dryGain = this.ctx.createGain();
        dryGain.connect(this.masterVolume);

        const thudOsc = this.ctx.createOscillator();
        thudOsc.type = "sine";
        thudOsc.frequency.setValueAtTime(120, now);
        thudOsc.frequency.exponentialRampToValueAtTime(30, now + 0.4);
        
        const thudGain = this.ctx.createGain();
        thudGain.gain.setValueAtTime(0.9, now);
        thudGain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);

        // Hubungkan thud ke Reverb & Dry
        thudOsc.connect(thudGain);
        thudGain.connect(convolver);
        thudGain.connect(dryGain);
        thudOsc.start(now);
        thudOsc.stop(now + 0.6);

        // Shimmer
        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(0.5);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 4000;
        filter.Q.value = 5;

        const shimmerGain = this.ctx.createGain();
        shimmerGain.gain.setValueAtTime(0, now);
        shimmerGain.gain.linearRampToValueAtTime(0.4, now + 0.05);
        shimmerGain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);

        // Hubungkan shimmer ke Reverb & Dry
        noise.connect(filter).connect(shimmerGain);
        shimmerGain.connect(convolver);
        shimmerGain.connect(dryGain);
        noise.start(now);

        // Simpan referensi reverb tail jika dipanggil stop
        this.loops.set(2, { convolver, thudOsc, noise });
    }

    _stopBloom(now) {
        // [FIX] Tidak perlu membuat noise baru. 
        // Reverb dari _startBloom otomatis akan memiliki "tail" (ekor gema) karena Convolver-nya.
        // Kita cukup menghapus referensi memori.
        if (this.loops.has(2)) {
            this.loops.delete(2);
        }
    }

    // ------------------------------------------------------------- CRYSTALLIZE
    _startCrystallize(now) {
        const ping = this.ctx.createOscillator();
        ping.type = "sine";
        ping.frequency.value = 2400;

        const pingGain = this.ctx.createGain();
        pingGain.gain.setValueAtTime(0.4, now);
        pingGain.gain.exponentialRampToValueAtTime(0.01, now + 0.5);
        
        ping.connect(pingGain).connect(this.masterVolume);
        ping.start(now);
        ping.stop(now + 0.5);

        const hum1 = this.ctx.createOscillator();
        hum1.type = "triangle";
        hum1.frequency.value = 1200;
        
        const hum2 = this.ctx.createOscillator();
        hum2.type = "sine";
        hum2.frequency.value = 1215; 

        const humGain = this.ctx.createGain();
        humGain.gain.setValueAtTime(0, now);
        humGain.gain.linearRampToValueAtTime(0.15, now + 0.5);

        // [TUNED] Tambahan Tremolo (LFO) pada gain agar hum terdengar "hidup" dan berkilau
        const tremolo = this.ctx.createOscillator();
        tremolo.type = "sine";
        tremolo.frequency.value = 4; // 4x getaran per detik
        const tremoloGain = this.ctx.createGain();
        tremoloGain.gain.value = 0.4;
        tremolo.connect(tremoloGain).connect(humGain.gain);

        hum1.connect(humGain).connect(this.masterVolume);
        hum2.connect(humGain).connect(this.masterVolume);
        
        hum1.start(now);
        hum2.start(now);
        tremolo.start(now);

        this.loops.set(3, { oscs: [hum1, hum2, tremolo], gain: humGain });
    }

    _stopCrystallize(now) {
        const loop = this.loops.get(3);
        if (loop) {
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
            loop.gain.gain.linearRampToValueAtTime(0.01, now + 0.6);
            loop.oscs.forEach(o => o.stop(now + 0.6));
            this.loops.delete(3);
        }

        // Tinkle effect
        for (let i = 0; i < 4; i++) {
            const tinkle = this.ctx.createOscillator();
            tinkle.type = "sine";
            tinkle.frequency.value = 3000 + Math.random() * 1000;
            
            const gain = this.ctx.createGain();
            const start = now + Math.random() * 0.2;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.1, start + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.01, start + 0.3);

            tinkle.connect(gain).connect(this.masterVolume);
            tinkle.start(start);
            tinkle.stop(start + 0.3);
        }
    }

    // ------------------------------------------------------------- VORTEX
    _startVortex(now) {
        const drone = this.ctx.createOscillator();
        drone.type = "triangle";
        drone.frequency.setValueAtTime(50, now);
        drone.frequency.exponentialRampToValueAtTime(150, now + 1.0);

        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(2.0); // Cukup 2 dtk jika diloop
        noise.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        
        // [TUNED] Q dinaikkan dari 1 ke 8. Ini KUNCI utama agar noise terdengar seperti "angin berputar"
        filter.Q.value = 8; 
        
        const lfo = this.ctx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.value = 2; // Kecepatan sirkulasi pusaran

        const lfoGain = this.ctx.createGain();
        lfoGain.gain.value = 800; 
        lfo.connect(lfoGain).connect(filter.frequency);
        filter.frequency.value = 1000;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.3, now + 0.5);

        drone.connect(gain);
        noise.connect(filter).connect(gain);
        gain.connect(this.masterVolume);
        
        drone.start(now);
        noise.start(now);
        lfo.start(now);

        this.loops.set(4, { oscs: [drone, noise, lfo], gain });
    }

    _stopVortex(now) {
        const loop = this.loops.get(4);
        if (loop) {
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
            loop.gain.gain.linearRampToValueAtTime(0.01, now + 1.0);
            
            const drone = loop.oscs[0];
            drone.frequency.cancelScheduledValues(now);
            drone.frequency.setValueAtTime(drone.frequency.value, now);
            drone.frequency.exponentialRampToValueAtTime(30, now + 0.8);

            loop.oscs.forEach(o => o.stop(now + 1.0));
            this.loops.delete(4);
        }
    }
}