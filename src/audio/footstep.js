/**
 * Procedural footstep audio - Atmospheric Snow Tuning
 */

import { getProgress } from "../core/progress.js";

const POOL_SIZE = 4;
let _poolIdx = 0;
const _pool = [];

/** @type {AudioContext|null} */
let _audioCtx = null;
let _noiseBuffer = null;
let _volumeSFX = 0.8;
let _destination = null;

export function initFootstep(audioCtx, destination = audioCtx.destination) {
    if (_audioCtx) return;
    _audioCtx = audioCtx;
    _destination = destination || audioCtx.destination;

    const progress = getProgress();
    _volumeSFX = progress.settings?.volumeSFX ?? 0.8;

    // 1. DURASI DIPERPANJANG: 
    // Diperpanjang ke 0.4 detik untuk memberi ruang pada suara salju yang perlahan hancur terinjak
    const duration = 0.4; 
    const bufferSize = Math.floor(audioCtx.sampleRate * duration);
    _noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = _noiseBuffer.getChannelData(0);
    
    // Generasi Brown Noise (Tetap sama, teksturnya sudah bagus)
    for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.5;
        if (i > 0) {
            data[i] = (data[i] + data[i-1] * 0.8) / 1.8;
        }
    }

    for (let i = 0; i < POOL_SIZE; i++) {
        // 2. FILTERING ATMOSFERIK:
        // Menggunakan lowpass untuk memberikan efek suara lingkungan bersalju yang menyerap echo.
        // Ini memotong suara tajam (harsh highs) sepenuhnya, menyisakan suara berat dan "crunchy"
        const filter = audioCtx.createBiquadFilter();
        filter.type = "lowpass"; 
        filter.frequency.value = 1200; // Memotong frekuensi tinggi yang mengganggu
        filter.Q.value = 0.8; // Memberikan sedikit resonansi pada titik potong untuk tekstur es

        const gainNode = audioCtx.createGain();
        gainNode.gain.value = 0;

        filter.connect(gainNode);
        gainNode.connect(_destination);

        _pool.push({ filter, gainNode });
    }
}

export function playFootstep(speed, x, y, z, iceFactor = 0) {
    if (!_audioCtx || !_noiseBuffer) return;

    const iceVal = typeof iceFactor === "boolean" ? (iceFactor ? 1.0 : 0.0) : Math.max(0, Math.min(1, iceFactor));
    const isSprinting = speed > 3.0;
    
    // Pitch: smooth blend between snow thud pitch and ice click pitch
    const snowPitch = 0.5 + Math.random() * 0.15;
    const icePitch = 1.5 + Math.random() * 0.35;
    let pitch = snowPitch * (1.0 - iceVal) + icePitch * iceVal; 
    if (isSprinting) {
        pitch += 0.2;
    }

    // Adjust gain
    let baseGain = 0.25 + (Math.min(speed, 6.0) / 6.0) * 0.25;
    if (isSprinting) {
        baseGain *= 1.2;
    }
    const finalGain = baseGain * _volumeSFX;

    const node = _pool[_poolIdx];
    _poolIdx = (_poolIdx + 1) % POOL_SIZE;

    // Filter adjustments for continuous ice transition
    node.filter.type = iceVal > 0.65 ? "highpass" : (iceVal < 0.25 ? "lowpass" : "bandpass");
    const freqSnow = isSprinting ? 1600 : 1200;
    const freqIce = 3400;
    node.filter.frequency.value = freqSnow * (1.0 - iceVal) + freqIce * iceVal;

    const source = _audioCtx.createBufferSource();
    source.buffer = _noiseBuffer;
    source.playbackRate.value = pitch;
    source.connect(node.filter);

    const now = _audioCtx.currentTime;
    
    node.gainNode.gain.cancelScheduledValues(now);
    node.gainNode.gain.setValueAtTime(0, now);
    
    // Smooth envelope blending between click (fast) and step (sustained)
    const attackTime = 0.04 * (1.0 - iceVal) + 0.008 * iceVal;
    const decayTime = (isSprinting ? 0.15 : 0.25) * (1.0 - iceVal) + 0.08 * iceVal;
    
    node.gainNode.gain.linearRampToValueAtTime(finalGain * (1.0 - 0.2 * iceVal), now + attackTime);
    node.gainNode.gain.exponentialRampToValueAtTime(0.001, now + attackTime + decayTime);

    source.start(now);
}

export function setSFXVolume(v) {
    _volumeSFX = Math.max(0, Math.min(1, v));
}

export function playLanding(impact, iceFactor = 0) {
    if (!_audioCtx || !_noiseBuffer || impact <= 0) return;

    const iceVal = typeof iceFactor === "boolean" ? (iceFactor ? 1.0 : 0.0) : Math.max(0, Math.min(1, iceFactor));
    const now = _audioCtx.currentTime;
    
    // 1. Thud Layer (Low frequency thump, active on snow & semi-ice)
    const thudWeight = 1.0 - 0.5 * iceVal;
    if (thudWeight > 0.1) {
        const thudFilter = _audioCtx.createBiquadFilter();
        thudFilter.type = "lowpass";
        thudFilter.frequency.value = 150 + (impact * 200); 
        thudFilter.Q.value = 1.0;

        const thudGain = _audioCtx.createGain();
        const thudVol = (0.5 + impact * 0.8) * _volumeSFX * thudWeight;
        thudGain.gain.setValueAtTime(0, now);
        thudGain.gain.linearRampToValueAtTime(thudVol, now + 0.015);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2 + (impact * 0.2));
        
        const thudSource = _audioCtx.createBufferSource();
        thudSource.buffer = _noiseBuffer;
        thudSource.playbackRate.value = 0.2 + (impact * 0.1); 

        thudSource.connect(thudFilter);
        thudFilter.connect(thudGain);
        thudGain.connect(_destination);
        thudSource.start(now);
    }
    
    // 2. Crunch Layer (Mid/High frequency snow break)
    const crunchWeight = 1.0 - iceVal;
    if (crunchWeight > 0.05) {
        const crunchFilter = _audioCtx.createBiquadFilter();
        crunchFilter.type = "bandpass";
        crunchFilter.frequency.value = 800 + (impact * 600); 
        crunchFilter.Q.value = 0.7;

        const crunchGain = _audioCtx.createGain();
        const crunchVol = (0.3 + impact * 0.6) * _volumeSFX * crunchWeight;
        crunchGain.gain.setValueAtTime(0, now);
        crunchGain.gain.linearRampToValueAtTime(crunchVol, now + 0.01);
        crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15 + (impact * 0.15));

        const crunchSource = _audioCtx.createBufferSource();
        crunchSource.buffer = _noiseBuffer;
        crunchSource.playbackRate.value = 0.8 + (Math.random() * 0.4);

        crunchSource.connect(crunchFilter);
        crunchFilter.connect(crunchGain);
        crunchGain.connect(_destination);
        crunchSource.start(now);
    }

    // 3. Ice Crack & Snap Layer (Active when iceFactor > 0.1)
    if (iceVal > 0.1) {
        playIceCrackImpact(impact * iceVal);
    }
}

export function playIceCrackImpact(impact) {
    if (!_audioCtx || !_noiseBuffer || impact <= 0) return;

    const now = _audioCtx.currentTime;

    // 1. Ice Snap Layer (Highpass 4200Hz sharp crystal crack)
    const snapFilter = _audioCtx.createBiquadFilter();
    snapFilter.type = "highpass";
    snapFilter.frequency.value = 4200;

    const snapGain = _audioCtx.createGain();
    const snapVol = (0.6 + impact * 0.7) * _volumeSFX;
    snapGain.gain.setValueAtTime(0, now);
    snapGain.gain.linearRampToValueAtTime(snapVol, now + 0.005);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    const snapSource = _audioCtx.createBufferSource();
    snapSource.buffer = _noiseBuffer;
    snapSource.playbackRate.value = 1.8 + Math.random() * 0.4;
    snapSource.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(_destination);

    // 2. Sub-Ice Resonance Layer (Low frequency 120Hz ice body boom)
    const boomFilter = _audioCtx.createBiquadFilter();
    boomFilter.type = "lowpass";
    boomFilter.frequency.value = 120 + impact * 80;

    const boomGain = _audioCtx.createGain();
    const boomVol = (0.4 + impact * 0.6) * _volumeSFX;
    boomGain.gain.setValueAtTime(0, now);
    boomGain.gain.linearRampToValueAtTime(boomVol, now + 0.02);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    const boomSource = _audioCtx.createBufferSource();
    boomSource.buffer = _noiseBuffer;
    boomSource.playbackRate.value = 0.3;
    boomSource.connect(boomFilter);
    boomFilter.connect(boomGain);
    boomGain.connect(_destination);

    snapSource.start(now);
    boomSource.start(now);

    // 3. Ice Plate Resonance Tail (Mid 280-500Hz, long decay — sound traveling through ice)
    // A frozen lake is a large rigid plate: a crack propagates as a low rumble that
    // reverberates for several hundred milliseconds, like distant thunder in the ice.
    const resonanceFilter = _audioCtx.createBiquadFilter();
    resonanceFilter.type = "bandpass";
    resonanceFilter.frequency.value = 280 + impact * 120; // 280–400Hz sweet spot for ice plate
    resonanceFilter.Q.value = 6.0; // narrow resonance — ice plate has a specific natural frequency

    const resonanceGain = _audioCtx.createGain();
    const resonanceVol = (0.18 + impact * 0.28) * _volumeSFX;
    resonanceGain.gain.setValueAtTime(0, now);
    resonanceGain.gain.linearRampToValueAtTime(resonanceVol, now + 0.035); // slightly slower onset
    resonanceGain.gain.setTargetAtTime(0.001, now + 0.12, 0.14 + impact * 0.22); // long tail

    const resonanceSource = _audioCtx.createBufferSource();
    resonanceSource.buffer = _noiseBuffer;
    resonanceSource.playbackRate.value = 0.55 + impact * 0.2;
    resonanceSource.connect(resonanceFilter);
    resonanceFilter.connect(resonanceGain);
    resonanceGain.connect(_destination);
    resonanceSource.start(now);
}