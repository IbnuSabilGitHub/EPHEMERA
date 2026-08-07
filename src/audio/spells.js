/**
 * Audio signatures for the five spells.
 * Web Audio API procedural generation with dynamic states & physics.
 */

import { getProgress } from "../core/progress.js";

export class SpellAudio {
    /**
     * @param {AudioContext} audioCtx
     */
    constructor(audioCtx) {
        this.ctx = audioCtx;
        
        // Master Gain Node untuk kontrol volume global yang dinamis
        this.masterVolume = this.ctx.createGain();
        // Sedikit di-boost (* 1.3) agar default-nya lebih nyaring
        this.masterVolume.gain.value = (getProgress().settings?.volumeSFX ?? 0.8) * 1.3;
        this.masterVolume.connect(this.ctx.destination);

        // Create convolution reverb buffer for Reverb tail (Bloom)
        this.reverbBuffer = this._createReverbBuffer(2.5);

        // Keep track of active looping nodes to stop them later
        this.loops = new Map();
    }

    _createPanner() {
        const panner = this.ctx.createPanner();
        panner.panningModel = 'equalpower'; // Jauh lebih efisien dari HRTF untuk performa
        panner.distanceModel = 'exponential';
        panner.refDistance = 10.0; // Diperbesar agar suara 100% kuat pada jarak kamera ke karakter
        panner.maxDistance = 100.0;
        panner.rolloffFactor = 1.0; // Pelemahan suara lebih landai (tidak langsung senyap)
        return panner;
    }

    setVolume(v) {
        const safeV = Math.max(0, Math.min(1, v));
        this.masterVolume.gain.setTargetAtTime(safeV, this.ctx.currentTime, 0.1);
    }
    
    _ensureCtx() {
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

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

    _createNoiseBuffer(duration) {
        const length = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            channel[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }

    updatePosition(index, x, y, z, speed = 0, ammo = 3) {
        if (!this.ctx) return;
        const loop = this.loops.get(index);
        if (loop && loop.panner) {
            loop.panner.positionX.setTargetAtTime(x, this.ctx.currentTime, 0.05);
            loop.panner.positionY.setTargetAtTime(y, this.ctx.currentTime, 0.05);
            loop.panner.positionZ.setTargetAtTime(z, this.ctx.currentTime, 0.05);
        }
    }

    startSpell(index, x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
 
        // Bersihkan spell selain Ribbon (karena Ribbon punya state internal)
        if (index !== 5 && this.loops.has(index)) {
            this.stopSpell(index, x, y, z);
        }
 
        switch (index) {
            case 0: this._startSweep(now, x, y, z); break;
            case 1: this._startGlacialShards(now, x, y, z); break;
            case 2: this._startBloom(now, x, y, z); break;
            case 3: this._startCrystallize(now, x, y, z); break;
            case 4: this._startVortex(now, x, y, z); break;
            case 5: this._startRibbon(now, x, y, z); break;
        }
    }
 
    stopSpell(index, x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
 
        switch (index) {
            case 0: this._stopSweep(now, x, y, z); break;
            case 1: this._stopGlacialShards(now); break;
            case 2: this._stopBloom(now, x, y, z); break;
            case 3: this._stopCrystallize(now, x, y, z); break;
            case 4: this._stopVortex(now); break;
            case 5: this.dissipateRibbon(x, y, z); break;
        }
    }

    // ------------------------------------------------------------- 
    // SPELL 2: RIBBON (DYNAMIC WATERBENDING)
    // ------------------------------------------------------------- 
    _startRibbon(now, x, y, z) {
        // MEKANIK RECALL: Jika air sedang terbang, tarik kembali!
        if (this.loops.has(5)) {
            const oldLoop = this.loops.get(5);
            if (oldLoop.state === 'thrown') {
                // Suara "Snap Back" (air ditarik kembali membelah udara)
                const recallOsc = this.ctx.createOscillator();
                recallOsc.type = "sine";
                recallOsc.frequency.setValueAtTime(200, now);
                recallOsc.frequency.exponentialRampToValueAtTime(800, now + 0.2);
                
                const recallGain = this.ctx.createGain();
                recallGain.gain.setValueAtTime(0, now);
                recallGain.gain.linearRampToValueAtTime(0.5, now + 0.05);
                recallGain.gain.linearRampToValueAtTime(0.01, now + 0.3);
                
                let panner = oldLoop.panner;
                if (panner) {
                    recallOsc.connect(recallGain).connect(panner);
                } else {
                    recallOsc.connect(recallGain).connect(this.masterVolume);
                }
                
                recallOsc.start(now);
                recallOsc.stop(now + 0.3);
            }
            // Hentikan suara lama
            this._killRibbonLoop(now, 0.1);
        }

        // --- STATE: HOLD / CONTROL (DINAMIS & ANTI-BOSAN) ---
        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(5.0); 
        noise.loop = true;

        // 1. Base Water Rushing (Deru aliran air, menggunakan Lowpass agar tidak terdengar seperti angin)
        const baseFilter = this.ctx.createBiquadFilter();
        baseFilter.type = "lowpass";
        baseFilter.frequency.value = 800 + Math.random() * 200;

        // 2. Water Bubbling/Splashing (Gemericik dan buih air)
        const bubbleFilter = this.ctx.createBiquadFilter();
        bubbleFilter.type = "bandpass";
        bubbleFilter.Q.value = 4.0 + Math.random(); // Resonansi tajam untuk tetesan
        bubbleFilter.frequency.value = 1200 + Math.random() * 300; 

        // LFO 1: Rapid Gurgle (Kecepatan gemericik buih air)
        const lfoChurn = this.ctx.createOscillator();
        lfoChurn.type = "triangle"; // Sweep merata
        lfoChurn.frequency.value = 7.0 + Math.random() * 3.0; // 7-10 Hz (cepat)
        const churnGain = this.ctx.createGain();
        churnGain.gain.value = 800; // Rentang sweep buih lebar
        lfoChurn.connect(churnGain).connect(bubbleFilter.frequency);

        // LFO 2: Macro Drift (Menggeser nada air perlahan, seperti ombak/arus)
        const lfoDrift = this.ctx.createOscillator();
        lfoDrift.type = "sine";
        lfoDrift.frequency.value = 0.2; 
        const driftGain = this.ctx.createGain();
        driftGain.gain.value = 300;
        lfoDrift.connect(driftGain).connect(baseFilter.frequency);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.7, now + 0.2); // Fade in saat digenggam

        // Parallel routing: Deru + Buih
        const panner = this._createPanner();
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

        this.loops.set(5, { 
            state: 'held', 
            noise, 
            filter: baseFilter, // Reference untuk stop/thrown state
            bubbleFilter: bubbleFilter,
            gain, 
            lfos: [lfoChurn, lfoDrift],
            panner
        });
    }

    throwRibbon(x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;

        // --- STATE: THROWN (FISIKA JARAK) ---
        const loop = this.loops.get(5);
        if (loop && loop.state === 'held') {
            loop.state = 'thrown';

            // 1. Air melesat awal (Frekuensi filter naik sekilas lalu turun)
            loop.filter.frequency.cancelScheduledValues(now);
            loop.filter.frequency.setValueAtTime(loop.filter.frequency.value, now);
            loop.filter.frequency.linearRampToValueAtTime(900, now + 0.1); 
            
            // 2. Air Absorption Physics (Semakin jauh, frekuensi meredam/muffled)
            // Mengubah menjadi 150Hz perlahan mensimulasikan frekuensi tinggi hilang ditelan jarak
            loop.filter.frequency.exponentialRampToValueAtTime(150, now + 1.5);

            // 3. Distance Attenuation (Volume mengecil secara eksponensial)
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.setValueAtTime(loop.gain.gain.value, now);
            loop.gain.gain.exponentialRampToValueAtTime(0.02, now + 1.5);
            
            // Suara "Whoosh" tolakan pemain
            const whoosh = this.ctx.createOscillator();
            whoosh.type = "triangle";
            whoosh.frequency.setValueAtTime(300, now);
            whoosh.frequency.exponentialRampToValueAtTime(40, now + 0.4);
            
            const wGain = this.ctx.createGain();
            wGain.gain.setValueAtTime(0.5, now);
            wGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
            
            whoosh.connect(wGain).connect(loop.panner);
            whoosh.start(now);
            whoosh.stop(now + 0.4);
        }
    }

    // Panggil dari Game Engine saat proyektil menabrak
    hitRibbon(x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
        
        let pX = x, pY = y, pZ = z;
        const loop = this.loops.get(5);
        if (loop && loop.panner) {
            // Jika ada panner lama, kita bisa pakai posisinya, tapi koordinat baru lebih akurat
        }

        this._killRibbonLoop(now, 0);

        const panner = this._createPanner();
        panner.positionX.value = pX;
        panner.positionY.value = pY;
        panner.positionZ.value = pZ;
        panner.connect(this.masterVolume);

        // --- Realistic Water Splash ---

        // 1. Water Mass Impact (Benturan badan air utama / Slosh)
        const massNoise = this.ctx.createBufferSource();
        massNoise.buffer = this._createNoiseBuffer(0.4);
        
        const massFilter = this.ctx.createBiquadFilter();
        massFilter.type = "lowpass";
        massFilter.frequency.setValueAtTime(1200, now);
        massFilter.frequency.exponentialRampToValueAtTime(150, now + 0.3); // Tajam ke tumpul

        const massGain = this.ctx.createGain();
        massGain.gain.setValueAtTime(0.8, now);
        massGain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);

        massNoise.connect(massFilter).connect(massGain).connect(panner);
        massNoise.start(now);

        // 2. High-frequency Droplets (Percikan buih & tetesan menyebar)
        const droplets = this.ctx.createBufferSource();
        droplets.buffer = this._createNoiseBuffer(0.5);

        const dropletFilter = this.ctx.createBiquadFilter();
        dropletFilter.type = "bandpass";
        dropletFilter.Q.value = 2.0;
        // Sapuan frekuensi naik tajam meniru efek air menyembur ke luar
        dropletFilter.frequency.setValueAtTime(1500, now);
        dropletFilter.frequency.exponentialRampToValueAtTime(5000, now + 0.2);

        const dropletGain = this.ctx.createGain();
        dropletGain.gain.setValueAtTime(1.0, now);
        // Decay tajam agar percikan terasa "crisp"
        dropletGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

        droplets.connect(dropletFilter).connect(dropletGain).connect(panner);
        droplets.start(now);

        // 3. Liquid "Plop" (Bunyi letupan tegangan permukaan cairan)
        const plopOsc = this.ctx.createOscillator();
        plopOsc.type = "sine";
        // Nada turun seketika mencirikan cairan berongga
        plopOsc.frequency.setValueAtTime(600, now);
        plopOsc.frequency.exponentialRampToValueAtTime(200, now + 0.15); 
        
        const plopGain = this.ctx.createGain();
        plopGain.gain.setValueAtTime(0.5, now);
        plopGain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);

        plopOsc.connect(plopGain).connect(panner);
        plopOsc.start(now);
        plopOsc.stop(now + 0.15);
    }

    // Panggil dari Game Engine saat proyektil menghilang (batas jarak)
    dissipateRibbon(x = 0, y = 0, z = 0) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
        
        const loop = this.loops.get(5);
        if (loop) {
            // Fizzle out pelan-pelan
            loop.filter.frequency.linearRampToValueAtTime(100, now + 0.4);
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.linearRampToValueAtTime(0.01, now + 0.4);
            
            loop.noise.stop(now + 0.4);
            loop.lfos.forEach(lfo => lfo.stop(now + 0.4));
            this.loops.delete(5);
        }

        // --- NEW SFX: EVAPORATE / FIZZLE (Air menguap/menyusut hilang) ---
        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const hiss = this.ctx.createBufferSource();
        hiss.buffer = this._createNoiseBuffer(0.6);
        
        const hissFilter = this.ctx.createBiquadFilter();
        hissFilter.type = "highpass";
        hissFilter.frequency.setValueAtTime(2000, now);
        hissFilter.frequency.linearRampToValueAtTime(6000, now + 0.5); // Nada naik seiring menguap

        const hissGain = this.ctx.createGain();
        hissGain.gain.setValueAtTime(0, now);
        hissGain.gain.linearRampToValueAtTime(0.4, now + 0.1);
        hissGain.gain.exponentialRampToValueAtTime(0.01, now + 0.6);

        hiss.connect(hissFilter).connect(hissGain).connect(panner);
        hiss.start(now);
    }

    _killRibbonLoop(now, delay = 0) {
        const loop = this.loops.get(5);
        if (loop) {
            const stopTime = now + delay;
            loop.gain.gain.cancelScheduledValues(now);
            loop.gain.gain.linearRampToValueAtTime(0.01, stopTime); 
            loop.noise.stop(stopTime);
            loop.lfos.forEach(o => o.stop(stopTime));
            this.loops.delete(5);
        }
    }

    playWhoosh(x, y, z) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
        
        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(0.6);
        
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

    // ------------------------------------------------------------- 
    // SPELL 2: GLACIAL SHARDS
    // ------------------------------------------------------------- 
    _startGlacialShards(now, x, y, z) {
        // High crystalline ice chime rise
        const osc = this.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(1400, now + 0.35);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.55, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        osc.connect(gain).connect(panner);
        osc.start(now);
        osc.stop(now + 0.35);

        // Subtly add a quick white noise puff to simulate ice forming rapidly
        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(0.25);
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = 3.5;
        filter.frequency.value = 1600;

        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.35, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        noise.connect(filter).connect(noiseGain).connect(panner);
        noise.start(now);
        noise.stop(now + 0.25);

        // Tiny randomized ice crackles (glass snaps) on activation
        for (let i = 0; i < 3; i++) {
            const crack = this.ctx.createOscillator();
            crack.type = "sine";
            crack.frequency.setValueAtTime(2500 + Math.random() * 1500, now);
            
            const crackGain = this.ctx.createGain();
            const delay = 0.05 + Math.random() * 0.2;
            const startT = now + delay;
            crackGain.gain.setValueAtTime(0, startT);
            crackGain.gain.linearRampToValueAtTime(0.12, startT + 0.002);
            crackGain.gain.exponentialRampToValueAtTime(0.001, startT + 0.05);

            crack.connect(crackGain).connect(panner);
            crack.start(startT);
            crack.stop(startT + 0.06);
        }
    }

    _stopGlacialShards(now) {
        // No loop to stop
    }

    // ------------------------------------------------------------- SWEEP
    _startSweep(now, x, y, z) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(1.0);
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(80 + Math.random() * 40, now);
        filter.frequency.exponentialRampToValueAtTime(1200 + Math.random() * 600, now + 0.35 + Math.random() * 0.15);
        filter.Q.value = 1.5 + Math.random();

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.7 + Math.random() * 0.2, now + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.8 + Math.random() * 0.2);

        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        noise.connect(filter).connect(gain).connect(panner);
        noise.start(now);
        
        this.loops.set(0, { panner });
    }

    _stopSweep(now, x, y, z) {
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(70 + Math.random() * 20, now);
        osc.frequency.exponentialRampToValueAtTime(15 + Math.random() * 10, now + 0.2);

        const gain = this.ctx.createGain();
        const duration = 0.15 + Math.random() * 0.1;
        gain.gain.setValueAtTime(0.6 + Math.random() * 0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

        let panner;
        const loop = this.loops.get(0);
        if (loop && loop.panner) panner = loop.panner;
        
        if (panner) {
            osc.connect(gain).connect(panner);
        } else {
            osc.connect(gain).connect(this.masterVolume);
        }
        
        osc.start(now);
        osc.stop(now + duration);
        this.loops.delete(0);
    }

    // ------------------------------------------------------------- BLOOM
    _startBloom(now, x, y, z) {
        const panner = this._createPanner();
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
        noise.buffer = this._createNoiseBuffer(0.5);
        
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

        this.loops.set(2, { convolver, thudOsc, noise, panner });
    }

    _stopBloom(now, x, y, z) {
        if (this.loops.has(2)) {
            this.loops.delete(2);
        }
    }

    // ------------------------------------------------------------- CRYSTALLIZE
    _startCrystallize(now, x, y, z) {
        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // --- GLASS CRACK & SHATTER ---
        
        // 1. Initial Crack (Suara retakan/benturan es utama)
        const crack = this.ctx.createBufferSource();
        crack.buffer = this._createNoiseBuffer(0.3);
        
        const crackFilter = this.ctx.createBiquadFilter();
        crackFilter.type = "bandpass";
        crackFilter.frequency.value = 1800; // Frekuensi retakan (snap)
        crackFilter.Q.value = 1.5;
        
        const crackGain = this.ctx.createGain();
        crackGain.gain.setValueAtTime(0, now);
        crackGain.gain.linearRampToValueAtTime(1.0, now + 0.01); // Attack sangat cepat
        crackGain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);

        crack.connect(crackFilter).connect(crackGain).connect(panner);
        crack.start(now);
        crack.stop(now + 0.2);

        // 2. High-pass burst (Suara pecahan kaca menyebar)
        const smash = this.ctx.createBufferSource();
        smash.buffer = this._createNoiseBuffer(0.5);

        const smashFilter = this.ctx.createBiquadFilter();
        smashFilter.type = "highpass";
        smashFilter.frequency.value = 4000; // Bright glass noise

        const smashGain = this.ctx.createGain();
        smashGain.gain.setValueAtTime(0, now);
        smashGain.gain.linearRampToValueAtTime(0.8, now + 0.02);
        smashGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

        smash.connect(smashFilter).connect(smashGain).connect(panner);
        smash.start(now);
        smash.stop(now + 0.4);

        // 3. 30 Shards (Serpihan Kaca berjatuhan mengikuti algoritma Gravitasi)
        const SHARDS = 30;
        for (let i = 0; i < SHARDS; i++) {
            const type = Math.random() > 0.5 ? "sine" : "triangle";
            const freq = 2500 + Math.random() * 5500; // Rentang nada pecahan kaca
            
            // Rumus Gravitasi: Serpihan menumpuk di 0.0s, menyebar hingga 0.9s
            const delay = Math.pow(Math.random(), 2) * 0.9; 
            const startT = now + delay;
            
            const shardOsc = this.ctx.createOscillator();
            shardOsc.type = type;
            shardOsc.frequency.value = freq;
            
            const shardGain = this.ctx.createGain();
            shardGain.gain.setValueAtTime(0, startT);
            shardGain.gain.linearRampToValueAtTime(0.06 + Math.random() * 0.04, startT + 0.005); // Ping tajam
            shardGain.gain.exponentialRampToValueAtTime(0.001, startT + 0.1 + Math.random() * 0.15);

            shardOsc.connect(shardGain).connect(panner);
            shardOsc.start(startT);
            shardOsc.stop(startT + 0.3);
        }

        // 4. Low Thud (Memberi sensasi kekuatan kristal menembus tanah)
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

    _stopCrystallize(now, x, y, z) {
        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // Saat spell selesai/menghilang, beri efek sisa serpihan kristal yang lembut (melt/fade)
        for (let i = 0; i < 5; i++) {
            const tinkle = this.ctx.createOscillator();
            tinkle.type = "sine";
            tinkle.frequency.value = 3500 + Math.random() * 2000; 
            
            const gain = this.ctx.createGain();
            const start = now + Math.random() * 0.4;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.02, start + 0.02); // Sangat pelan
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);

            tinkle.connect(gain).connect(panner);
            tinkle.start(start);
            tinkle.stop(start + 0.4);
        }
    }

    // ------------------------------------------------------------- VORTEX
    _startVortex(now, x, y, z) {
        const drone = this.ctx.createOscillator();
        drone.type = "triangle";
        const droneBase = 45 + Math.random() * 10;
        drone.frequency.setValueAtTime(droneBase, now);
        drone.frequency.exponentialRampToValueAtTime(droneBase + 80 + Math.random() * 40, now + 0.8 + Math.random() * 0.4);

        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(2.0); 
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

    playShardWhoosh(x, y, z) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // High glass whistling slide (ice spike cutting air)
        const osc = this.ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1500, now);
        osc.frequency.exponentialRampToValueAtTime(4500, now + 0.28);

        // Triangle chime "ping" on launch
        const ping = this.ctx.createOscillator();
        ping.type = "triangle";
        ping.frequency.setValueAtTime(3000, now);
        ping.frequency.exponentialRampToValueAtTime(800, now + 0.1);

        const noise = this.ctx.createBufferSource();
        noise.buffer = this._createNoiseBuffer(0.28);
        const filter = this.ctx.createBiquadFilter();
        filter.type = "highpass";
        filter.frequency.setValueAtTime(2500, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.55, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

        const pingGain = this.ctx.createGain();
        pingGain.gain.setValueAtTime(0.35, now);
        pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.10);

        osc.connect(gain);
        noise.connect(filter).connect(gain);
        ping.connect(pingGain).connect(panner);
        gain.connect(panner);

        osc.start(now);
        ping.start(now);
        noise.start(now);
        osc.stop(now + 0.28);
        ping.stop(now + 0.10);
        noise.stop(now + 0.28);
    }

    playShardHit(x, y, z) {
        if (!this.ctx) return;
        this._ensureCtx();
        const now = this.ctx.currentTime;
        const panner = this._createPanner();
        panner.positionX.value = x;
        panner.positionY.value = y;
        panner.positionZ.value = z;
        panner.connect(this.masterVolume);

        // 1. Initial sharp glass crash snap (highpass noise with very fast attack)
        const snap = this.ctx.createBufferSource();
        snap.buffer = this._createNoiseBuffer(0.3);
        const snapFilter = this.ctx.createBiquadFilter();
        snapFilter.type = "highpass";
        snapFilter.frequency.setValueAtTime(4500, now);

        const snapGain = this.ctx.createGain();
        snapGain.gain.setValueAtTime(0, now);
        snapGain.gain.linearRampToValueAtTime(0.95, now + 0.003); // Instant crash
        snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

        snap.connect(snapFilter).connect(snapGain).connect(panner);
        snap.start(now);
        snap.stop(now + 0.18);

        // 2. High-pass metallic glass shards ring (resonance)
        const ringOsc = this.ctx.createOscillator();
        ringOsc.type = "triangle";
        ringOsc.frequency.setValueAtTime(3200, now);
        ringOsc.frequency.linearRampToValueAtTime(2800, now + 0.12);
        
        const ringGain = this.ctx.createGain();
        ringGain.gain.setValueAtTime(0.4, now);
        ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        
        ringOsc.connect(ringGain).connect(panner);
        ringOsc.start(now);
        ringOsc.stop(now + 0.12);

        // 3. Staggered glass fragments tinkle/chimes (15 shards)
        const SHARDS = 15;
        for (let i = 0; i < SHARDS; i++) {
            const osc = this.ctx.createOscillator();
            // Mix sine (bell chimes) and triangle (glass ring)
            osc.type = Math.random() > 0.45 ? "sine" : "triangle";
            
            // Random glass frequencies
            const freq = 2200 + Math.random() * 5000;
            osc.frequency.setValueAtTime(freq, now);
            // Pitch sliding downward to simulate physical fragments falling
            osc.frequency.exponentialRampToValueAtTime(freq * 0.12, now + 0.08 + Math.random() * 0.22);

            const gainNode = this.ctx.createGain();
            const delay = Math.pow(Math.random(), 1.5) * 0.18;
            const startTime = now + delay;
            const duration = 0.08 + Math.random() * 0.22;

            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(0.35 + Math.random() * 0.2, startTime + 0.004);
            gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

            osc.connect(gainNode).connect(panner);
            osc.start(startTime);
            osc.stop(startTime + duration + 0.05);
        }

        // 4. Low impact thump for body weight
        const thump = this.ctx.createOscillator();
        thump.type = "sine";
        thump.frequency.setValueAtTime(140, now);
        thump.frequency.exponentialRampToValueAtTime(25, now + 0.16);

        const thumpGain = this.ctx.createGain();
        thumpGain.gain.setValueAtTime(0, now);
        thumpGain.gain.linearRampToValueAtTime(0.45, now + 0.008);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

        thump.connect(thumpGain).connect(panner);
        thump.start(now);
        thump.stop(now + 0.16);

        // 5. High frequency snow/glass dust hiss
        const dust = this.ctx.createBufferSource();
        dust.buffer = this._createNoiseBuffer(0.25);
        const dustFilter = this.ctx.createBiquadFilter();
        dustFilter.type = "highpass";
        dustFilter.frequency.setValueAtTime(3500, now);

        const dustGain = this.ctx.createGain();
        dustGain.gain.setValueAtTime(0.3, now);
        dustGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        dust.connect(dustFilter).connect(dustGain).connect(panner);
        dust.start(now);
        dust.stop(now + 0.25);
    }
}