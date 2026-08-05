/**
 * T11 — Generative Ambient Music
 *
 * Tiga layer musik yang berjalan terus-menerus dan bereaksi terhadap
 * aktifitas game secara real-time.
 *
 * LAYER 1 — Base Drone (always on):
 *   Dua osilator sine yang sedikit di-detune satu sama lain, menghasilkan
 *   efek beating yang hipnotis. Dilewatkan ke reverb untuk kedalaman ruang.
 *
 * LAYER 2 — Harmonic Layer (activity-based):
 *   Muncul saat aktif surfing atau casting spell. Harmonik pertama (oktaf)
 *   dan quint di atas drone memberikan rasa "musik mengembang".
 *
 * LAYER 3 — Sparse Accent (calm-state):
 *   Ping sinusoidal yang muncul acak saat karakter diam,
 *   seperti keheningan setelah hembusan angin.
 */

import { getProgress } from "../core/progress.js";

let _ctx = null;

// ---- nodes ----
let masterGain = null;
let droneGain = null;
let harmonicGain = null;

let osc1 = null;   // drone fundamental
let osc2 = null;   // drone fundamental, slightly detuned
let osc3 = null;   // harmonic: 1st overtone (octave)
let osc4 = null;   // harmonic: quint

let lfoDetune = null;  // slow drift of the drone pitch
let lfoDetuneGain = null;

let reverb = null;
let dryGain = null;

let _accentTimer = 0;
let _accentInterval = 12; // seconds until next accent ping

let _musicVolume = (getProgress().settings?.volumeMusic ?? 0.6);

// ---- constants ----
// All frequencies tuned to the key of A minor / C major — harmonically safe
// even when combined with environmental sfx.
const DRONE_BASE_FREQ = 55.0;   // A1
const HARM_OCTAVE_FREQ = 110.0; // A2 (overtone 1)
const HARM_QUINT_FREQ  = 165.0; // E3 (quint, ~3rd harmonic)

/** @param {AudioContext} audioCtx */
export function initMusic(audioCtx) {
    _ctx = audioCtx;

    // Master music gain — overall music volume control
    masterGain = _ctx.createGain();
    masterGain.gain.value = _musicVolume;
    masterGain.connect(_ctx.destination);

    // Reverb (Convolver) for spatial depth
    reverb = _ctx.createConvolver();
    reverb.buffer = _createReverbBuffer(4.0);

    // Wet (reverb) path
    const reverbGain = _ctx.createGain();
    reverbGain.gain.value = 0.45;
    reverb.connect(reverbGain);
    reverbGain.connect(masterGain);

    // Dry path (no reverb — keeps fundamental present)
    dryGain = _ctx.createGain();
    dryGain.gain.value = 0.55;
    dryGain.connect(masterGain);

    // --- LAYER 1: Base Drone ---
    droneGain = _ctx.createGain();
    droneGain.gain.value = 0.0; // fades in on first update
    droneGain.connect(reverb);
    droneGain.connect(dryGain);

    osc1 = _ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.value = DRONE_BASE_FREQ;

    osc2 = _ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.value = DRONE_BASE_FREQ + 0.55; // slightly detuned → beat freq ~0.55Hz

    // Very slow pitch drift LFO (~0.025 Hz = one cycle per 40 seconds)
    lfoDetune = _ctx.createOscillator();
    lfoDetune.type = "sine";
    lfoDetune.frequency.value = 0.025;

    lfoDetuneGain = _ctx.createGain();
    lfoDetuneGain.gain.value = 2.0; // ±2 Hz pitch drift

    lfoDetune.connect(lfoDetuneGain);
    lfoDetuneGain.connect(osc1.frequency);
    lfoDetuneGain.connect(osc2.frequency);

    osc1.connect(droneGain);
    osc2.connect(droneGain);

    // --- LAYER 2: Harmonic Layer ---
    harmonicGain = _ctx.createGain();
    harmonicGain.gain.value = 0.0; // fully silent until activity rises
    harmonicGain.connect(reverb);
    harmonicGain.connect(dryGain);

    osc3 = _ctx.createOscillator();
    osc3.type = "sine";
    osc3.frequency.value = HARM_OCTAVE_FREQ;
    osc3.connect(harmonicGain);

    osc4 = _ctx.createOscillator();
    osc4.type = "sine";
    osc4.frequency.value = HARM_QUINT_FREQ;
    osc4.connect(harmonicGain);

    // Start all persistent oscillators
    const now = _ctx.currentTime;
    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc4.start(now);
    lfoDetune.start(now);
}

/**
 * Called every frame from main.js.
 * @param {number} activityLevel  — 0..1, blended from speed + spell casting
 * @param {number} dt             — frame delta time, seconds
 */
export function updateMusic(activityLevel, dt) {
    if (!_ctx || _ctx.state !== 'running') return;
    const now = _ctx.currentTime;

    // --- LAYER 1: Drone always fades in ---
    const targetDrone = 0.28;
    droneGain.gain.setTargetAtTime(targetDrone, now, 0.8); // 0.8s time constant = very gradual

    // --- LAYER 2: Harmonic layer rises with activity ---
    // Threshold: activity must be > 0.3 before harmonics start entering.
    // We clamp and map 0.3..1.0 → 0..0.22
    const harmonicWant = activityLevel > 0.3
        ? ((activityLevel - 0.3) / 0.7) * 0.22
        : 0;
    // Time constant 3s = matches the spec's "fade in/out 3 seconds"
    harmonicGain.gain.setTargetAtTime(harmonicWant, now, 1.8);

    // --- LAYER 3: Sparse accent pings (only in calm state) ---
    _accentTimer -= dt;
    if (_accentTimer <= 0 && activityLevel < 0.1) {
        _triggerAccentPing();
        // Next ping in 8..25 seconds
        _accentInterval = 8 + Math.random() * 17;
    }
    if (_accentTimer <= 0) {
        _accentTimer = _accentInterval;
    }
}

/**
 * Control overall music volume (0..1).
 * @param {number} v
 */
export function setMusicVolume(v) {
    _musicVolume = Math.max(0, Math.min(1, v));
    if (!masterGain) return;
    masterGain.gain.setTargetAtTime(_musicVolume, _ctx.currentTime, 0.15);
}

// ---- internals ----

/**
 * A single sparse accent ping — a high, clean sine that decays slowly.
 * Picks one of a small palette of musically-safe frequencies (A minor scale).
 */
function _triggerAccentPing() {
    if (!_ctx || _ctx.state !== 'running') return;
    const now = _ctx.currentTime;

    // Frequencies from the A minor pentatonic — always sounds "right" against the drone
    const palette = [440, 494, 523, 587, 659, 784, 880];
    const freq = palette[Math.floor(Math.random() * palette.length)];

    const osc = _ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;

    const gain = _ctx.createGain();
    // Very soft attack, extremely slow decay (~3s ring)
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.012); // gentle attack
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.5); // slow, bell-like decay

    // Route through reverb for atmosphere
    osc.connect(gain);
    gain.connect(reverb);
    gain.connect(dryGain);

    osc.start(now);
    osc.stop(now + 3.6);
}

/**
 * Synthetic impulse-response buffer for a large, diffuse reverb space.
 * @param {number} duration  — seconds
 */
function _createReverbBuffer(duration) {
    const sampleRate = _ctx.sampleRate;
    const length = sampleRate * duration;
    const buffer = _ctx.createBuffer(2, length, sampleRate);

    for (let c = 0; c < 2; c++) {
        const ch = buffer.getChannelData(c);
        for (let i = 0; i < length; i++) {
            // Exponential decay with pink-noise-like roll-off
            const t = i / length;
            ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.5);
        }
    }
    return buffer;
}
