/**
 * Procedural wind ambience using Web Audio API.
 * Modulated by character speed, surfing state, and time-based gusts.
 */

import { getProgress } from "../core/progress.js";

const RAMP_TIME = 0.3;

/** @type {AudioContext|null} */
let _audioCtx = null;
let _noiseSource = null;
let _bandpass = null;
let _lowpass = null;
let _masterGain = null;

let _volumeWind = 0.7;

/**
 * Initializes the wind audio graph.
 * @param {AudioContext} audioCtx
 */
export function initWind(audioCtx) {
    if (_audioCtx) return;
    _audioCtx = audioCtx;

    const progress = getProgress();
    _volumeWind = progress.settings?.volumeWind ?? 0.7;

    // 1. Extended buffer to 8 seconds to prevent recognizable looping patterns
    const bufferSize = audioCtx.sampleRate * 8; 
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1; // White noise
    }

    _noiseSource = audioCtx.createBufferSource();
    _noiseSource.buffer = buffer;
    _noiseSource.loop = true;

    _bandpass = audioCtx.createBiquadFilter();
    _bandpass.type = "bandpass";
    _bandpass.frequency.value = 400; // Base ambient hum
    _bandpass.Q.value = 0.5;

    _lowpass = audioCtx.createBiquadFilter();
    _lowpass.type = "lowpass";
    _lowpass.frequency.value = 400; // Start low

    _masterGain = audioCtx.createGain();
    _masterGain.gain.value = 0; // Start silent

    // Graph connection
    _noiseSource.connect(_bandpass);
    _bandpass.connect(_lowpass);
    _lowpass.connect(_masterGain);
    _masterGain.connect(audioCtx.destination);

    _noiseSource.start();
}

/**
 * Called per frame to modulate wind parameters based on gameplay.
 * @param {number} speed01 
 * @param {boolean} isSurfing 
 * @param {number} weatherIntensity 0 (clear) to 1 (storm)
 */
export function updateWind(speed01, isSurfing, weatherIntensity = 0) {
    if (!_audioCtx || !_masterGain) return;

    const now = _audioCtx.currentTime;

    // 2. Dynamic howling: modulate bandpass center frequency
    // A slow sine wave for howling + faster subtle wave
    const howlOffset = Math.sin(now * 0.4) * 120 + Math.sin(now * 1.1) * 40;
    
    // 3. Random gusts when standing still
    // Gusts can be simulated by combining multiple sines to create peaks
    const gustPhase = Math.sin(now * 0.25) + Math.sin(now * 0.38) + Math.sin(now * 0.71); 
    const gustBase = Math.max(0, gustPhase - 1.2); // Only non-zero during peaks
    const gustMult = (1.0 - speed01); // Only active when stationary or slow

    // Modulate parameters based on speed, state, and weather
    // Massive increase in howling and volume during a storm
    let targetGain = (0.02 + gustBase * 0.04 * gustMult) + speed01 * 0.2 + weatherIntensity * 0.45; 
    let targetFreq = (400 + gustBase * 400 * gustMult) + speed01 * 600 + weatherIntensity * 1200;
    let bandpassFreq = 400 + howlOffset + (gustBase * 250 * gustMult) + weatherIntensity * 800; 

    if (isSurfing) {
        targetGain = 0.1 + speed01 * 0.4 + weatherIntensity * 0.45;
        targetFreq = 800 + speed01 * 1200 + weatherIntensity * 1200;
        bandpassFreq = 600 + howlOffset * 1.5 + weatherIntensity * 800;
    }
    
    targetGain *= _volumeWind;

    // We cancel scheduled values so if speed changes abruptly we don't have weird jumps,
    // we smoothly ramp from current value.
    _masterGain.gain.cancelScheduledValues(now);
    _masterGain.gain.setValueAtTime(_masterGain.gain.value, now);
    _masterGain.gain.linearRampToValueAtTime(targetGain, now + RAMP_TIME);

    _lowpass.frequency.cancelScheduledValues(now);
    _lowpass.frequency.setValueAtTime(_lowpass.frequency.value, now);
    _lowpass.frequency.linearRampToValueAtTime(targetFreq, now + RAMP_TIME);

    _bandpass.frequency.cancelScheduledValues(now);
    _bandpass.frequency.setValueAtTime(_bandpass.frequency.value, now);
    _bandpass.frequency.linearRampToValueAtTime(Math.max(100, bandpassFreq), now + RAMP_TIME);
}

/**
 * Update the master volume setting for the wind.
 * @param {number} v 
 */
export function setWindVolume(v) {
    _volumeWind = Math.max(0, Math.min(1, v));
}
