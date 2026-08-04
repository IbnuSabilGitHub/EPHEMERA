/**
 * Procedural wind ambience using Web Audio API.
 * Modulated by character speed and surfing state.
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

    const bufferSize = audioCtx.sampleRate * 2; // 2 seconds loop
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
 */
export function updateWind(speed01, isSurfing) {
    if (!_audioCtx || !_masterGain) return;

    // Modulate parameters based on speed and state
    let targetGain = 0.02 + speed01 * 0.2; // ambient hum when stationary
    let targetFreq = 400 + speed01 * 600;

    if (isSurfing) {
        targetGain = 0.1 + speed01 * 0.4;
        targetFreq = 800 + speed01 * 1200;
    }
    
    targetGain *= _volumeWind;

    const now = _audioCtx.currentTime;

    // We cancel scheduled values so if speed changes abruptly we don't have weird jumps,
    // we smoothly ramp from current value.
    _masterGain.gain.cancelScheduledValues(now);
    _masterGain.gain.setValueAtTime(_masterGain.gain.value, now);
    _masterGain.gain.linearRampToValueAtTime(targetGain, now + RAMP_TIME);

    _lowpass.frequency.cancelScheduledValues(now);
    _lowpass.frequency.setValueAtTime(_lowpass.frequency.value, now);
    _lowpass.frequency.linearRampToValueAtTime(targetFreq, now + RAMP_TIME);
}

/**
 * Update the master volume setting for the wind.
 * @param {number} v 
 */
export function setWindVolume(v) {
    _volumeWind = Math.max(0, Math.min(1, v));
}
