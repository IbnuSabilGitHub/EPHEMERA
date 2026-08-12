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

        this._started = false;
        this._wasSurfing = false;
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
     * Updates the surf audio based on character state.
     * @param {number} speed01 - Character speed normalized (0.0 to 1.0)
     * @param {number} speed01
     * @param {number} carve
     * @param {boolean} isSurfing
     * @param {number} [isIceFactor=0]
     */
    updateSurf(speed01, carve, isSurfing, isIceFactor = 0) {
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
            // Scrape comes in when carving hard OR surfing across frozen lake es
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
            } else {
                this.rumbleGain.gain.setTargetAtTime(0, now, 0.1);
                this.hissGain.gain.setTargetAtTime(0, now, 0.1);
                this.scrapeGain.gain.setTargetAtTime(0, now, 0.1);
            }
        }

        this._wasSurfing = isSurfing;
    }
}
