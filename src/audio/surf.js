/**
 * @module surf — Procedural surf audio: continuous board-on-snow sound with carve/hockey-stop.
 *
 * Driven by: `character.speed01`, `character.carve`, `character.iceFactor`,
 * and `character.hockeyStopping`. Call `updateSurf()` every frame while playing.
 *
 * Allocation per frame: none (AudioParam automation only).
 */
import { getProgress } from "../core/progress.js";

export class SurfAudio {
    /**
     * @param {AudioContext} audioCtx
     * @param {AudioNode} [destination]
     */
    constructor(audioCtx, destination) {
        this.ctx = audioCtx;
        const dest = destination || this.ctx.destination;
        
        // Master Volume for Surf Audio
        this.masterVolume = this.ctx.createGain();
        this.masterVolume.gain.value = (getProgress().settings?.volumeSFX ?? 0.8) * 0.5; // Base volume
        this.masterVolume.connect(dest);

        // Continuous Pink Noise source for a much softer, more natural sound than white noise
        this.noise = this.ctx.createBufferSource();
        this.noise.buffer = this._createPinkNoiseBuffer(5.0); // 5 second loop
        this.noise.loop = true;

        // --- LAYER 1: Deep Rumble (The board pressing into the snow) ---
        // A lowpass filter that gives the sound "weight".
        this.rumbleFilter = this.ctx.createBiquadFilter();
        this.rumbleFilter.type = "lowpass";
        this.rumbleFilter.frequency.value = 150; 
        this.rumbleFilter.Q.value = 0.2; // Very soft, non-resonant curve

        this.rumbleGain = this.ctx.createGain();
        this.rumbleGain.gain.value = 0; // Controlled by speed

        // --- LAYER 2: Powder Snow Hiss (The fine spray of snow being displaced) ---
        // A bandpass filter focusing on the high "shhhh" frequencies.
        this.hissFilter = this.ctx.createBiquadFilter();
        this.hissFilter.type = "bandpass";
        this.hissFilter.frequency.value = 2500;
        this.hissFilter.Q.value = 0.5; // Wide, airy band

        this.hissGain = this.ctx.createGain();
        this.hissGain.gain.value = 0; // Controlled by speed

        // --- LAYER 3: Ice Scrape (Sharp carving) ---
        // Highpass filter for the sharp, icy scraping sound
        this.scrapeFilter = this.ctx.createBiquadFilter();
        this.scrapeFilter.type = "highpass";
        this.scrapeFilter.frequency.value = 3500;
        this.scrapeFilter.Q.value = 1.2;

        this.scrapeGain = this.ctx.createGain();
        this.scrapeGain.gain.value = 0; // Controlled by carve load

        // --- LFO: Subtle Texture / Micro-bumps (Board chatter) ---
        // Instead of harsh tremolo, we use a very soft amplitude modulation 
        // to make the rumble feel like it's sliding over uneven snow.
        this.chatterLfo = this.ctx.createOscillator();
        this.chatterLfo.type = "sine";
        this.chatterLfo.frequency.value = 8.0; 

        this.chatterLfoGain = this.ctx.createGain();
        this.chatterLfoGain.gain.value = 0; 
        
        this.chatterNode = this.ctx.createGain();
        this.chatterNode.gain.value = 1.0; 
        
        this.chatterLfo.connect(this.chatterLfoGain);
        this.chatterLfoGain.connect(this.chatterNode.gain);

        // --- Routing ---
        // Noise feeds into filters
        this.noise.connect(this.rumbleFilter);
        this.noise.connect(this.hissFilter);
        this.noise.connect(this.scrapeFilter);

        // Rumble goes through chatter (uneven ground) -> master
        this.rumbleFilter.connect(this.chatterNode);
        this.chatterNode.connect(this.rumbleGain);
        this.rumbleGain.connect(this.masterVolume);

        // Hiss is mostly smooth spray, goes straight to master
        this.hissFilter.connect(this.hissGain);
        this.hissGain.connect(this.masterVolume);

        // Scrape goes straight to master
        this.scrapeFilter.connect(this.scrapeGain);
        this.scrapeGain.connect(this.masterVolume);

        // --- LAYER 4: Ice Ambient Creak (stationary/slow on solid ice)
        // A very quiet, low-frequency rumble + occasional subtle creak that plays
        // only when the character is standing or moving slowly on deep ice.
        this.iceAmbientGain = this.ctx.createGain();
        this.iceAmbientGain.gain.value = 0;

        this.iceAmbientFilter = this.ctx.createBiquadFilter();
        this.iceAmbientFilter.type = "lowpass";
        this.iceAmbientFilter.frequency.value = 80;
        this.iceAmbientFilter.Q.value = 3.5; // slight resonance for ice-body hum

        this.noise.connect(this.iceAmbientFilter);
        this.iceAmbientFilter.connect(this.iceAmbientGain);
        this.iceAmbientGain.connect(this.masterVolume);

        // --- LAYER 5: Blade edge screech oscillator (carving hard on ice)
        // A synthesized high-frequency tone simulating metal edge cutting frozen surface.
        this.edgeScreechOsc = this.ctx.createOscillator();
        this.edgeScreechOsc.type = "sawtooth";
        this.edgeScreechOsc.frequency.value = 2800;

        this.edgeScreechFilter = this.ctx.createBiquadFilter();
        this.edgeScreechFilter.type = "bandpass";
        this.edgeScreechFilter.frequency.value = 3200;
        this.edgeScreechFilter.Q.value = 4.0; // tight band for metallic quality

        this.edgeScreechGain = this.ctx.createGain();
        this.edgeScreechGain.gain.value = 0;

        this.edgeScreechOsc.connect(this.edgeScreechFilter);
        this.edgeScreechFilter.connect(this.edgeScreechGain);
        this.edgeScreechGain.connect(this.masterVolume);
        this.edgeScreechOsc.start(0);

        this._started = false;
        this._wasSurfing = false;
        this._prevHockeyStopping = false;
    }

    /**
     * Generates a buffer of Pink Noise (1/f noise). 
     * Pink noise is much softer and warmer to the human ear compared to harsh White noise,
     * making it perfect for natural elements like wind, water, and soft snow friction.
     */
    _createPinkNoiseBuffer(duration) {
        const length = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const channel = buffer.getChannelData(0);
        
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            // Paul Kellett's refined method for pink noise filter
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
            b6 = white * 0.115926;
            channel[i] = pink * 0.11; // Normalize to roughly [-1, 1]
        }
        return buffer;
    }

    setVolume(v) {
        const safeV = Math.max(0, Math.min(1, v));
        this.masterVolume.gain.setTargetAtTime(safeV * 0.5, this.ctx.currentTime, 0.1);
    }

    /**
     * Instantly silence all active surf friction & carving audio layers (used on Pause).
     */
    silence() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        this.rumbleGain.gain.cancelScheduledValues(now);
        this.hissGain.gain.cancelScheduledValues(now);
        this.scrapeGain.gain.cancelScheduledValues(now);
        this.edgeScreechGain.gain.cancelScheduledValues(now);
        this.iceAmbientGain.gain.cancelScheduledValues(now);

        this.rumbleGain.gain.setTargetAtTime(0, now, 0.02);
        this.hissGain.gain.setTargetAtTime(0, now, 0.02);
        this.scrapeGain.gain.setTargetAtTime(0, now, 0.02);
        this.edgeScreechGain.gain.setTargetAtTime(0, now, 0.02);
        this.iceAmbientGain.gain.setTargetAtTime(0, now, 0.02);

        this._wasSurfing = false;
    }

    /**
     * Plays a one-shot hockey stop screech burst.
     * Call this once per hockey-stop event (not every frame).
     * @param {number} speed - character speed in m/s
     */
    playHockeyStopScreech(speed) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const speedK = Math.min(1.0, speed / 12.0);

        // Sharp metallic screech — short, percussive, high-frequency
        const screeFilter = this.ctx.createBiquadFilter();
        screeFilter.type = "bandpass";
        screeFilter.frequency.value = 3800 + speedK * 1200;
        screeFilter.Q.value = 3.0;

        const screeGain = this.ctx.createGain();
        const vol = (0.28 + speedK * 0.38) * (this.masterVolume.gain.value / 0.5);
        screeGain.gain.setValueAtTime(0, now);
        screeGain.gain.linearRampToValueAtTime(vol, now + 0.012); // very fast attack
        screeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14 + speedK * 0.08);

        const src = this.ctx.createBufferSource();
        src.buffer = this._createPinkNoiseBuffer(0.3);
        src.playbackRate.value = 1.6 + speedK * 0.8;
        src.connect(screeFilter);
        screeFilter.connect(screeGain);
        screeGain.connect(this.masterVolume);
        src.start(now);

        // Sub-layer: a short low "skid thud" for weight
        const thudFilter = this.ctx.createBiquadFilter();
        thudFilter.type = "lowpass";
        thudFilter.frequency.value = 200;
        const thudGain = this.ctx.createGain();
        thudGain.gain.setValueAtTime(0, now);
        thudGain.gain.linearRampToValueAtTime(0.18 * speedK, now + 0.008);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        const thudSrc = this.ctx.createBufferSource();
        thudSrc.buffer = this._createPinkNoiseBuffer(0.2);
        thudSrc.playbackRate.value = 0.4;
        thudSrc.connect(thudFilter);
        thudFilter.connect(thudGain);
        thudGain.connect(this.masterVolume);
        thudSrc.start(now);
    }

    /**
     * Plays a procedural audio pulse when crossing the shoreline boundary between snow and ice.
     * @param {number} speed
     * @param {boolean} isEnteringIce
     */
    playShorelineTransition(speed, isEnteringIce) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const speedK = Math.min(1.0, Math.max(0.2, speed / 5.4));

        const filter = this.ctx.createBiquadFilter();
        filter.type = isEnteringIce ? "highpass" : "bandpass";
        filter.frequency.value = isEnteringIce ? 3800 : 900;
        filter.Q.value = isEnteringIce ? 1.5 : 0.8;

        const gainNode = this.ctx.createGain();
        const vol = 0.35 * speedK;
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(vol, now + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

        const src = this.ctx.createBufferSource();
        src.buffer = this._createPinkNoiseBuffer(0.25);
        src.playbackRate.value = isEnteringIce ? 1.4 : 0.7;

        src.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(this.masterVolume);

        src.start(now);
    }

    /**
     * Updates the surf audio based on character state.
     * @param {number} speed01 - Character speed normalized (0.0 to 1.0)
     * @param {number} speed01
     * @param {number} carve
     * @param {boolean} isSurfing
     * @param {number} [isIceFactor=0]
     */
    updateSurf(speed01, carve, isSurfing, isIceFactor = 0, hockeyStopping = false) {
        if (!this._started && isSurfing) {
            this.noise.start(0);
            this.chatterLfo.start(0);
            this._started = true;
        }

        const now = this.ctx.currentTime;

        if (isSurfing) {
            // Speed drives both volume and frequency
            
            // Rumble increases with speed
            const targetRumble = speed01 * 0.45 * (1.0 - 0.3 * isIceFactor);
            // Hiss comes in strongly at high speed on snow, but drops on smooth ice
            const targetHiss = Math.pow(speed01, 1.5) * 0.35 * (1.0 - 0.75 * isIceFactor); 
            // Scrape comes in when carving hard OR surfing across frozen lake ice
            const carveMagnitude = Math.abs(carve);
            const iceScrapeBonus = isIceFactor * (0.35 + carveMagnitude * 0.45);
            const targetScrape = Math.min(1.0, (carveMagnitude * 0.6 + iceScrapeBonus) * speed01);

            if (!this._wasSurfing) {
                // Smooth fade in
                this.rumbleGain.gain.cancelScheduledValues(now);
                this.rumbleGain.gain.setValueAtTime(this.rumbleGain.gain.value, now);
                this.rumbleGain.gain.linearRampToValueAtTime(targetRumble, now + 0.3);

                this.hissGain.gain.cancelScheduledValues(now);
                this.hissGain.gain.setValueAtTime(this.hissGain.gain.value, now);
                this.hissGain.gain.linearRampToValueAtTime(targetHiss, now + 0.4);
                
                this.scrapeGain.gain.cancelScheduledValues(now);
                this.scrapeGain.gain.setValueAtTime(this.scrapeGain.gain.value, now);
                this.scrapeGain.gain.linearRampToValueAtTime(targetScrape, now + 0.4);
            } else {
                this.rumbleGain.gain.setTargetAtTime(targetRumble, now, 0.1);
                this.hissGain.gain.setTargetAtTime(targetHiss, now, 0.1);
                this.scrapeGain.gain.setTargetAtTime(targetScrape, now, 0.1);
            }
            
            // As speed increases, the board presses harder and creates higher frequencies
            const rumbleFreq = 150 + (speed01 * 300); // 150Hz -> 450Hz
            const hissFreq = 2000 + (speed01 * 3000); // 2kHz -> 5kHz
            
            this.rumbleFilter.frequency.setTargetAtTime(rumbleFreq, now, 0.15);
            this.hissFilter.frequency.setTargetAtTime(hissFreq, now, 0.15);

            // Subtle chatter (0.1 max variation) to simulate surface bumps
            const targetChatter = speed01 * 0.1;
            this.chatterLfoGain.gain.setTargetAtTime(targetChatter, now, 0.1);

            // --- [8] Blade edge screech: metallic tone proportional to ice + carve + speed
            const edgeLoad = isIceFactor * carveMagnitude * speed01;
            const targetEdgeScreech = edgeLoad * 0.22;
            this.edgeScreechGain.gain.setTargetAtTime(targetEdgeScreech, now, 0.08);
            // Screech pitch rises with speed and carve depth
            const screechFreq = 2400 + carveMagnitude * 1800 + speed01 * 800;
            this.edgeScreechOsc.frequency.setTargetAtTime(screechFreq, now, 0.05);
            this.edgeScreechFilter.frequency.setTargetAtTime(screechFreq * 1.1, now, 0.05);

            // --- [9b] Hockey stop: fire one-shot screech on transition into stop
            if (hockeyStopping && !this._prevHockeyStopping) {
                this.playHockeyStopScreech(speed01 * 19.5);
            }

        } else {
            // Fade out completely when not surfing or airborne
            if (this._wasSurfing) {
                this.rumbleGain.gain.cancelScheduledValues(now);
                this.hissGain.gain.cancelScheduledValues(now);
                this.scrapeGain.gain.cancelScheduledValues(now);
                
                this.rumbleGain.gain.setValueAtTime(this.rumbleGain.gain.value, now);
                this.hissGain.gain.setValueAtTime(this.hissGain.gain.value, now);
                this.scrapeGain.gain.setValueAtTime(this.scrapeGain.gain.value, now);
                
                this.rumbleGain.gain.linearRampToValueAtTime(0, now + 0.2);
                this.hissGain.gain.linearRampToValueAtTime(0, now + 0.3);
                this.scrapeGain.gain.linearRampToValueAtTime(0, now + 0.2);
                
                this.chatterLfoGain.gain.setTargetAtTime(0, now, 0.2);
                this.edgeScreechGain.gain.setTargetAtTime(0, now, 0.15);
            } else {
                this.rumbleGain.gain.setTargetAtTime(0, now, 0.1);
                this.hissGain.gain.setTargetAtTime(0, now, 0.1);
                this.scrapeGain.gain.setTargetAtTime(0, now, 0.1);
                this.edgeScreechGain.gain.setTargetAtTime(0, now, 0.1);
            }
        }

        // --- [7] Ice ambient creak: low hum when standing/slow on solid ice
        // Only active outside of active surfing (walking, idle on ice)
        const iceStandingK = isIceFactor * Math.max(0, 1.0 - speed01 * 3.5);
        const targetAmbient = iceStandingK * 0.09;
        this.iceAmbientGain.gain.setTargetAtTime(targetAmbient, now, 0.6); // slow fade

        this._wasSurfing = isSurfing;
        this._prevHockeyStopping = hockeyStopping;
    }

    /**
     * Instantly silence and cancel all surf audio oscillators and gains.
     */
    silence() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        if (this.rumbleGain) {
            this.rumbleGain.gain.cancelScheduledValues(now);
            this.rumbleGain.gain.setValueAtTime(0, now);
        }
        if (this.hissGain) {
            this.hissGain.gain.cancelScheduledValues(now);
            this.hissGain.gain.setValueAtTime(0, now);
        }
        if (this.scrapeGain) {
            this.scrapeGain.gain.cancelScheduledValues(now);
            this.scrapeGain.gain.setValueAtTime(0, now);
        }
        if (this.iceAmbientGain) {
            this.iceAmbientGain.gain.cancelScheduledValues(now);
            this.iceAmbientGain.gain.setValueAtTime(0, now);
        }
        if (this.edgeScreechGain) {
            this.edgeScreechGain.gain.cancelScheduledValues(now);
            this.edgeScreechGain.gain.setValueAtTime(0, now);
        }
        if (this.chatterLfoGain) {
            this.chatterLfoGain.gain.cancelScheduledValues(now);
            this.chatterLfoGain.gain.setValueAtTime(0, now);
        }
        this._wasSurfing = false;
        this._prevHockeyStopping = false;
    }
}
