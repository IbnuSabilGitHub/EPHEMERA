/**
 * ambient.js — Procedural Snow Field Soundscape
 *
 * Tidak ada musik. Tidak ada melodi. Hanya suara yang akan kamu dengar
 * jika benar-benar berdiri di tengah hamparan salju yang luas dan sunyi.
 *
 * Seluruhnya dihasilkan via Web Audio API — zero asset, zero file audio.
 *
 * ─── ARSITEKTUR LAYER ────────────────────────────────────────────────────────
 *
 *  [A] BASE WIND DRONE
 *      Pink noise yang di-bandpass di ~80–180 Hz — resonansi frekuensi rendah
 *      angin melewati padang terbuka. Hampir tidak terdengar, tapi terasa
 *      ketika dimatikan. Berubah sangat pelan (LFO 0.008 Hz).
 *
 *  [B] WIND BODY
 *      White noise di-lowpass (~400 Hz) + bandpass (~900 Hz) — "tubuh" utama
 *      hembusan angin. Volume berfluktuasi pelan mengikuti "wind envelope"
 *      yang berubah organik. Ini adalah suara dominan.
 *
 *  [C] WIND SIBILANCE / WHISPER
 *      High-pass noise (~3 kHz) — desisan tipis yang muncul saat angin kuat.
 *      Seperti suara butiran salju kecil terbawa angin melewati telinga.
 *      Coupled ke wind envelope tapi dengan delay dan smoothing berbeda.
 *
 *  [D] WIND GUST (sporadic)
 *      Sesekali (setiap 15–45 detik), hembusan angin tiba-tiba lebih kuat
 *      selama 2–6 detik, lalu mereda. Dibuat dengan envelope gain burst
 *      di atas layer B, bukan layer terpisah — seamless blend.
 *
 *  [E] DEEP PRESSURE (sub-infrasonic feel)
 *      Sine ~28–35 Hz, volume sangat rendah — frekuensi ini lebih dirasakan
 *      secara fisik daripada didengar. Angin kencang di padang terbuka
 *      menghasilkan ini. Hanya aktif saat wind level tinggi.
 *
 *  [F] SPATIAL REVERB
 *      Convolver dengan IR yang mensimulasikan ruang terbuka besar
 *      (open field / padang — bukan gua, bukan ruangan). Salju menyerap
 *      frekuensi tinggi → IR gelap dan warm.
 *
 * ─── REAKTIVITAS TERHADAP GAME STATE ─────────────────────────────────────────
 *
 *  update(windLevel, playerSpeed, isSurfing, dt) dipanggil tiap frame.
 *
 *  playerSpeed 0..1  — kecepatan pemain (menambah "rush" di layer C)
 *  isSurfing   bool  — saat surf, tambah low whoosh dan boost sibilance
 *
 * ─── PARAMETER YANG BISA DIUBAH (F1 overlay) ─────────────────────────────────
 *  setWindVolume(0..1)    — volume master angin
 *  triggerGust()          — paksa gust sekarang
 *
 */

import { getProgress } from "../core/progress.js";
import { S, onChange } from "../core/settings.js";

// ── module state ─────────────────────────────────────────────────────────────

let _ctx = null;

// Nodes
let _masterGain     = null;
let _reverbSend     = null;
let _convolver      = null;
let _dryBus         = null;

// Layer A — base drone
let _droneSource    = null;   // noise buffer source (looping)
let _droneBP        = null;   // bandpass filter
let _droneGain      = null;

// Layer B — wind body
let _bodySource     = null;
let _bodyLP         = null;   // lowpass
let _bodyBP         = null;   // bandpass (parallel)
let _bodyGain       = null;
let _bodyModGain    = null;   // LFO-driven amplitude modulation

// Layer C — sibilance / whisper
let _sibSource      = null;
let _sibHP          = null;
let _sibGain        = null;

// Layer D — gust burst (rides on top of bodyGain)
let _gustGain       = null;
let _gustPending    = false;
let _gustTimer      = 20.0;   // seconds to first gust

// Layer E — deep pressure sine
let _pressureOsc    = null;
let _pressureGain   = null;
let _pressureLFO    = null;
let _pressureLFOGain= null;

// LFOs
let _windLFO        = null;   // master wind swell (very slow)
let _windLFOGain    = null;
let _windLFOGain2   = null;   // separate gain for sibilance coupling

// Runtime state
let _isSilenced     = true;   // Start completely silenced until expedition starts
let _windLevel      = 0.25;   // base wind intensity (0..1)
let _smoothedWind   = 0.25;   // for smooth transitions
let _smoothedSpeed  = 0.0;
let _isSurfing      = false;

// Gust state (manual envelope to prevent Web Audio scheduling conflicts)
let _gustState      = 'IDLE';
let _gustEnvelope   = 0.0;
let _gustIntensity  = 0.0;
let _gustTimerLocal = 0.0;
let _gustAttack     = 1.0;
let _gustHold       = 1.0;
let _gustRelease    = 1.0;

// Noise buffer (shared across all noise sources)
let _noiseBuffer    = null;

// ── public API ───────────────────────────────────────────────────────────────

/**
 * Initialize the ambient system. Call once after AudioContext is created.
 * @param {AudioContext} audioCtx
 */
export function initAmbient(audioCtx, destination = audioCtx.destination) {
    _ctx = audioCtx;
    const dest = destination || _ctx.destination;
    const now = _ctx.currentTime;

    // ── Master output chain ─────────────────────────────────────────────
    _masterGain = _ctx.createGain();
    _masterGain.gain.value = 0.0; // Start completely muted for Main Menu
    _masterGain.connect(dest);

    // Sync master volume
    if (typeof onChange !== 'undefined') {
        onChange('masterAudio', (val) => {
            if (_masterGain && _ctx && !_isSilenced) {
                const curTime = _ctx.currentTime;
                _masterGain.gain.setTargetAtTime(val, curTime, 0.1);
            }
        });
    }

    // Global gentle low-pass (snow absorbs highs, ~4kHz shelf)
    const globalLP = _ctx.createBiquadFilter();
    globalLP.type = 'lowpass';
    globalLP.frequency.value = 4200;
    globalLP.Q.value = 0.4;
    globalLP.connect(_masterGain);

    // ── Reverb — open snowy field ───────────────────────────────────────
    // Open field reverb: long pre-delay, slow build, warm dark tail
    // (not a room — a landscape)
    _convolver = _ctx.createConvolver();
    _convolver.buffer = _buildOpenFieldReverb(3.8);

    const wetGain = _ctx.createGain();
    wetGain.gain.value = 0.38;
    _convolver.connect(wetGain);
    wetGain.connect(globalLP);

    _dryBus = _ctx.createGain();
    _dryBus.gain.value = 0.62;
    _dryBus.connect(globalLP);

    _reverbSend = _ctx.createGain();
    _reverbSend.gain.value = 1.0;
    _reverbSend.connect(_convolver);

    // ── Generate shared noise buffer ────────────────────────────────────
    // 4 seconds of white noise, looped. Long enough to not feel periodic.
    _noiseBuffer = _buildNoiseBuffer(4.0);

    // ── Slow wind swell LFO: 0.012 Hz ≈ one cycle per 83 seconds ───────
    // This drives the organic "breathing" of wind volume.
    _windLFO = _ctx.createOscillator();
    _windLFO.type = 'sine';
    _windLFO.frequency.value = 0.012;

    _windLFOGain = _ctx.createGain();
    _windLFOGain.gain.value = 0.0; // set per-layer below

    _windLFOGain2 = _ctx.createGain();
    _windLFOGain2.gain.value = 0.0;

    _windLFO.connect(_windLFOGain);
    _windLFO.connect(_windLFOGain2);
    _windLFO.start(now);

    // ── [A] Base Drone — low rumble ─────────────────────────────────────
    _droneGain = _ctx.createGain();
    _droneGain.gain.value = 0.0;
    _droneGain.connect(_reverbSend);
    _droneGain.connect(_dryBus);

    _droneBP = _ctx.createBiquadFilter();
    _droneBP.type = 'bandpass';
    _droneBP.frequency.value = 110;  // center freq of low rumble
    _droneBP.Q.value = 0.8;          // wide-ish band

    const droneSource = _makeNoiseSource();
    droneSource.connect(_droneBP);
    _droneBP.connect(_droneGain);

    // Subtle frequency drift on the bandpass center (makes it organic)
    const droneLFO = _ctx.createOscillator();
    droneLFO.type = 'sine';
    droneLFO.frequency.value = 0.021; // very slow
    const droneLFOGain = _ctx.createGain();
    droneLFOGain.gain.value = 22; // ±22 Hz drift around 110Hz center
    droneLFO.connect(droneLFOGain);
    droneLFOGain.connect(_droneBP.frequency);
    droneLFO.start(now);

    droneSource.start(now);
    _droneSource = droneSource;

    // ── [B] Wind Body — main wind character ─────────────────────────────
    _bodyModGain = _ctx.createGain();
    _bodyModGain.gain.value = 0.0; // starts silent, updateAmbient fades in
    _bodyModGain.connect(_reverbSend);
    _bodyModGain.connect(_dryBus);

    // LFO modulates body volume → organic swell
    _windLFOGain.gain.value = 0.065; // ±0.065 swell on top of base
    _windLFOGain.connect(_bodyModGain.gain);

    // Two parallel filters on same noise source for richer texture:
    // LP branch (~380 Hz) = the "body" warmth
    _bodyLP = _ctx.createBiquadFilter();
    _bodyLP.type = 'lowpass';
    _bodyLP.frequency.value = 380;
    _bodyLP.Q.value = 0.6;

    // BP branch (~700 Hz, narrow) = the mid "character" of wind
    _bodyBP = _ctx.createBiquadFilter();
    _bodyBP.type = 'bandpass';
    _bodyBP.frequency.value = 700;
    _bodyBP.Q.value = 1.8;

    const lpGain = _ctx.createGain();
    lpGain.gain.value = 0.7;
    const bpGain = _ctx.createGain();
    bpGain.gain.value = 0.3;

    const bodySource = _makeNoiseSource();
    bodySource.connect(_bodyLP);
    bodySource.connect(_bodyBP);
    _bodyLP.connect(lpGain);
    _bodyBP.connect(bpGain);
    lpGain.connect(_bodyModGain);
    bpGain.connect(_bodyModGain);
    bodySource.start(now);
    _bodySource = bodySource;

    // ── [C] Sibilance / Whisper — high frequency hiss ───────────────────
    _sibGain = _ctx.createGain();
    _sibGain.gain.value = 0.0;
    _sibGain.connect(_reverbSend);
    _sibGain.connect(_dryBus);

    // LFO coupling (same LFO, different gain) so sibilance swells with wind
    _windLFOGain2.gain.value = 0.02;
    _windLFOGain2.connect(_sibGain.gain);

    _sibHP = _ctx.createBiquadFilter();
    _sibHP.type = 'highpass';
    _sibHP.frequency.value = 3200;
    _sibHP.Q.value = 0.5;

    // Second bandpass on top of highpass to notch the harshest frequencies
    const sibBP = _ctx.createBiquadFilter();
    sibBP.type = 'bandpass';
    sibBP.frequency.value = 5500;
    sibBP.Q.value = 1.5;

    const sibLP = _ctx.createBiquadFilter();
    sibLP.type = 'lowpass';
    sibLP.frequency.value = 7500; // cap at 7.5kHz — not too bright
    sibLP.Q.value = 0.4;

    const sibSource = _makeNoiseSource();
    sibSource.connect(_sibHP);
    _sibHP.connect(sibBP);
    sibBP.connect(sibLP);
    sibLP.connect(_sibGain);
    sibSource.start(now);
    _sibSource = sibSource;

    // ── [D] Gust burst gain (rides on body layer) ────────────────────────
    // Gust is just an extra gain node inserted before _bodyModGain so it
    // boosts all body filters simultaneously for a natural surge.
    // Implemented in _triggerGust() dynamically.
    _gustGain = _ctx.createGain();
    _gustGain.gain.value = 1.0; // neutral by default

    // ── [E] Deep pressure oscillator ─────────────────────────────────────
    _pressureGain = _ctx.createGain();
    _pressureGain.gain.value = 0.0;
    // Route to dry bus only — sub frequencies don't reverb well
    _pressureGain.connect(_dryBus);

    _pressureOsc = _ctx.createOscillator();
    _pressureOsc.type = 'sine';
    _pressureOsc.frequency.value = 32; // ~32 Hz: felt more than heard

    // Slight slow frequency drift on the pressure too
    _pressureLFO = _ctx.createOscillator();
    _pressureLFO.type = 'sine';
    _pressureLFO.frequency.value = 0.031;
    _pressureLFOGain = _ctx.createGain();
    _pressureLFOGain.gain.value = 4; // ±4 Hz drift around 32Hz
    _pressureLFO.connect(_pressureLFOGain);
    _pressureLFOGain.connect(_pressureOsc.frequency);

    _pressureOsc.connect(_pressureGain);
    _pressureOsc.start(now);
    _pressureLFO.start(now);
}

let _smoothedIce = 0.0;

/**
 * Called every frame from main.js.
 *
 * @param {number} playerSpeed  0..1  — normalized player speed
 * @param {boolean} isSurfing   — is the player currently surfing?
 * @param {number} dt           — delta time in seconds
 * @param {number} [iceFactor=0] — continuous ice factor at current position (0..1)
 */
export function updateAmbient(playerSpeed, isSurfing, dt, iceFactor = 0) {
    if (!_ctx || _ctx.state !== 'running' || _isSilenced) return;
    const now = _ctx.currentTime;
    
    const windLevel = typeof S !== 'undefined' && typeof S.windAudio !== 'undefined' ? S.windAudio : 0.25;

    // ── Smooth inputs (avoid zipper noise on rapid changes) ─────────────
    // Wind: slow smooth (1.5s to reach target) — weather changes gradually
    _smoothedWind  += (windLevel  - _smoothedWind)  * Math.min(1, dt / 1.5);
    // Speed: faster smooth (0.3s) — player speed changes quickly
    _smoothedSpeed += (playerSpeed - _smoothedSpeed) * Math.min(1, dt / 0.3);
    _smoothedIce   += (iceFactor   - _smoothedIce)   * Math.min(1, dt / 1.0);
    _isSurfing = isSurfing;

    const w = _smoothedWind;   // shorthand
    const s = _smoothedSpeed;
    const ice = _smoothedIce;

    // ── Gust Envelope (JS-based to prevent Web Audio scheduling conflicts) ───
    if (_gustState === 'ATTACK') {
        _gustTimerLocal += dt;
        _gustEnvelope = Math.min(1.0, _gustTimerLocal / _gustAttack);
        if (_gustTimerLocal >= _gustAttack) {
            _gustState = 'HOLD';
            _gustTimerLocal = 0;
        }
    } else if (_gustState === 'HOLD') {
        _gustTimerLocal += dt;
        if (_gustTimerLocal >= _gustHold) {
            _gustState = 'RELEASE';
            _gustTimerLocal = 0;
        }
    } else if (_gustState === 'RELEASE') {
        _gustTimerLocal += dt;
        _gustEnvelope = Math.max(0.0, 1.0 - (_gustTimerLocal / _gustRelease));
        if (_gustTimerLocal >= _gustRelease) {
            _gustState = 'IDLE';
            _gustPending = false;
        }
    }

    const gustBodyMod = _gustEnvelope * (0.15 + _gustIntensity * 0.35);
    const gustSibMod  = _gustEnvelope * (0.02 + _gustIntensity * 0.05);
    const gustLPMod   = _gustEnvelope * 180;

    // ── [A] Base Drone ───────────────────────────────────────────────────
    // Always present but very quiet, slightly louder when wind is stronger.
    // Time constant 2.0s = gradual, never abrupt.
    const droneTarget = 0.08 + w * 0.12 + ice * 0.03;
    _droneGain.gain.setTargetAtTime(droneTarget, now, 2.0);

    // ── [B] Wind Body ────────────────────────────────────────────────────
    // Core mapping: calm (w=0) → soft rustle; strong (w=1) → full howl.
    // Curve is quadratic so it ramps up faster at the high end.
    const bodyBase = 0.12 + (w * w) * 0.52;
    // Player speed heavily dictates the "whoosh" / rushing wind effect
    const bodyBoost = s * 0.22; 
    // Surf is just a small extra flavor now
    const surfBoost = isSurfing ? 0.04 : 0.0;
    const bodyTarget = bodyBase + bodyBoost + surfBoost + gustBodyMod;
    // Time constant 0.8s for body — responds noticeably but not instantly
    _bodyModGain.gain.setTargetAtTime(bodyTarget, now, 0.8);

    // Shift body LP cutoff slightly with wind & open ice expanse
    const lpCutoffTarget = 280 + w * 200 + s * 180 + ice * 120 + gustLPMod;
    _bodyLP.frequency.setTargetAtTime(lpCutoffTarget, now, 1.2);

    // ── [C] Sibilance / Whisper ──────────────────────────────────────────
    // Only appears above wind ~0.3 or on open ice. Texture of icy wind.
    let sibTarget = 0.0;
    if (w > 0.25) {
        sibTarget = ((w - 0.25) / 0.75) * 0.055;
    }
    sibTarget += s * 0.055 + ice * 0.025; // high speed or open ice = crisp sibilance
    if (isSurfing) sibTarget += 0.010; 
    _sibGain.gain.setTargetAtTime(sibTarget + gustSibMod, now, 0.5);


    // ── [D] Gust timing ─────────────────────────────────────────────────
    _gustTimer -= dt;
    if (_gustTimer <= 0 && !_gustPending) {
        // Gust probability scales with wind level — more likely when windy
        if (Math.random() < 0.55 + w * 0.35) {
            _triggerGust(w);
        }
        // Schedule next gust check: 15–45s (shorter when windy)
        const windBonus = w * 12;
        _gustTimer = 15 + Math.random() * 30 - windBonus;
    }

    // ── [E] Deep Pressure ────────────────────────────────────────────────
    // Only audible/felt when wind is strong or player is moving fast.
    // This one is mostly sub-perceptual — removes the "flatness" of still air.
    const pressureTarget = (w > 0.5)
        ? (w - 0.5) * 0.10 + (s * 0.05)
        : (s * 0.045);
    _pressureGain.gain.setTargetAtTime(pressureTarget, now, 1.5);
}

/**
 * Trigger a wind gust immediately.
 * @param {number} intensity  0..1
 */
export function triggerGust(intensity = 0.6) {
    if (!_ctx || _gustPending) return;
    _triggerGust(intensity);
}

/**
 * Instantly silence and cancel all ambient wind noise (used for Main Menu).
 */
export function silenceAmbient() {
    _isSilenced = true;
    if (!_ctx || !_masterGain) return;
    const now = _ctx.currentTime;
    _masterGain.gain.cancelScheduledValues(now);
    _masterGain.gain.setValueAtTime(0, now);
}

/**
 * Restore ambient wind volume (used when entering PLAYING state).
 */
export function restoreAmbient() {
    _isSilenced = false;
    if (!_ctx || !_masterGain) return;
    const now = _ctx.currentTime;
    const targetVol = typeof S !== 'undefined' && typeof S.masterAudio !== 'undefined' ? S.masterAudio : 1.0;
    _masterGain.gain.cancelScheduledValues(now);
    _masterGain.gain.setTargetAtTime(targetVol, now, 0.2);
}

// ── internals ────────────────────────────────────────────────────────────────

/**
 * Triggers a gust: ramps up body+sibilance gains, holds, then ramps back.
 * Doesn't create new nodes — just schedules gain automation.
 * @param {number} baseWind  current wind level (0..1)
 */
function _triggerGust(baseWind) {
    if (!_ctx || _gustState !== 'IDLE') return;
    _gustPending = true;

    // Gust intensity: random but influenced by base wind
    _gustIntensity = 0.4 + Math.random() * 0.6 * (0.5 + baseWind * 0.5);
    // Gust duration: 2.5–6 seconds
    _gustHold      = 2.5 + Math.random() * 3.5;
    // Attack: fast surge (0.4–1.0s); Release: slow fade (1.5–3.0s)
    _gustAttack    = 0.4 + Math.random() * 0.6;
    _gustRelease   = 1.5 + Math.random() * 1.5;

    _gustState = 'ATTACK';
    _gustTimerLocal = 0;
}

/**
 * Create a looping AudioBufferSourceNode from the shared noise buffer.
 * Each layer gets its own source node so filters don't interfere.
 */
function _makeNoiseSource() {
    const source = _ctx.createBufferSource();
    source.buffer = _noiseBuffer;
    source.loop = true;
    // Randomize loop start to desynchronize layers (avoids comb filtering)
    source.loopStart = Math.random() * _noiseBuffer.duration;
    source.loopEnd   = _noiseBuffer.duration;
    return source;
}

/**
 * Build a white noise AudioBuffer.
 * Using a long buffer (6s) so the loop period is long and less detectable.
 * @param {number} duration  seconds
 */
function _buildNoiseBuffer(duration) {
    // Use a prime-ish length to avoid obvious periodicity when looped
    const sampleRate = _ctx.sampleRate;
    const length     = Math.floor(sampleRate * duration);
    const buffer     = _ctx.createBuffer(2, length, sampleRate);

    // Pink noise approximation: whiten first, then apply 1/f shaping
    // True pink noise sounds more natural than white noise through filters
    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);

        // Paul Kellet's pink noise approximation (lightweight, good quality)
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
            b6 = white * 0.115926;
            data[i] = pink;
        }
    }

    return buffer;
}

/**
 * Build an open-field reverb impulse response.
 *
 * Open field characteristics:
 * - Long pre-delay (45ms) — you're far from any reflecting surface
 * - Slow diffuse build — no sharp early reflections (no walls nearby)
 * - Long tail (3.8s) but not too bright — snow absorbs high frequencies
 * - Dark: IIR low-pass simulation throughout the tail
 *
 * @param {number} duration  seconds
 * @returns {AudioBuffer}
 */
function _buildOpenFieldReverb(duration) {
    const sampleRate     = _ctx.sampleRate;
    const length         = Math.floor(sampleRate * duration);
    const buffer         = _ctx.createBuffer(2, length, sampleRate);
    const preDelayFrames = Math.floor(sampleRate * 0.045); // 45ms open field pre-delay

    for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);

        // No sharp early reflections (open field — no nearby walls)
        // Just one very subtle distant ground reflection per channel
        const groundReflectTime = ch === 0 ? 0.055 : 0.062; // slightly different per ear
        const grIdx = Math.floor(sampleRate * groundReflectTime);
        if (grIdx < length) {
            data[grIdx] = 0.12 * (ch === 0 ? 1 : -0.9); // subtle polarity difference = width
        }

        // Diffuse tail with IIR low-pass (snow absorption characteristic)
        // Pink noise + exponential decay + filter darkening over time
        let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0; // pink noise state
        let lpState = 0;

        for (let i = preDelayFrames; i < length; i++) {
            const t = (i - preDelayFrames) / (length - preDelayFrames);

            // Slow build then exponential decay (open field: no instant reverb)
            let envelope;
            if (t < 0.08) {
                envelope = t / 0.08; // 0 → 1 over first 8% of duration
            } else {
                envelope = Math.pow(1.0 - t, 2.8);
            }

            const white = Math.random() * 2 - 1;
            b0 = 0.99886*b0 + white*0.0555179;
            b1 = 0.99332*b1 + white*0.0750759;
            b2 = 0.96900*b2 + white*0.1538520;
            b3 = 0.86650*b3 + white*0.3104856;
            b4 = 0.55000*b4 + white*0.5329522;
            b5 = -0.7616*b5 - white*0.0168980;
            const pink = (b0+b1+b2+b3+b4+b5+b6+white*0.5362) * 0.11;
            b6 = white * 0.115926;

            // Progressive darkening: LP coefficient tightens as tail extends
            // (Snow absorbs more high frequencies the longer the path)
            const lpCoeff = 0.45 + t * 0.38; // 0.45 at start → 0.83 at end
            lpState = lpCoeff * lpState + (1.0 - lpCoeff) * pink;

            data[i] += lpState * envelope * 0.85;
        }
    }

    return buffer;
}
