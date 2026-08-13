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

export function playFootstep(speed, x, y, z, isIce = false) {
    if (!_audioCtx || !_noiseBuffer) return;

    const isSprinting = speed > 3.0;
    
    // Pitch: higher and sharper on solid ice (crystalline click) vs deeper thud on soft snow
    let pitch = isIce ? (1.5 + Math.random() * 0.35) : (0.5 + Math.random() * 0.15); 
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

    // Filter adjustments for ice vs snow
    node.filter.type = isIce ? "highpass" : "lowpass";
    node.filter.frequency.value = isIce ? 3400 : (isSprinting ? 1600 : 1200);

    const source = _audioCtx.createBufferSource();
    source.buffer = _noiseBuffer;
    source.playbackRate.value = pitch;
    source.connect(node.filter);

    const now = _audioCtx.currentTime;
    
    node.gainNode.gain.cancelScheduledValues(now);
    node.gainNode.gain.setValueAtTime(0, now);
    
    if (isIce) {
        // Ice click: sharp attack, quick decay
        node.gainNode.gain.linearRampToValueAtTime(finalGain * 0.8, now + 0.008);
        node.gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    } else if (isSprinting) {
        // Sprint on snow
        node.gainNode.gain.linearRampToValueAtTime(finalGain, now + 0.015);
        node.gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        node.gainNode.gain.linearRampToValueAtTime(0, now + 0.17);
    } else {
        // Walk on snow
        node.gainNode.gain.linearRampToValueAtTime(finalGain, now + 0.04);
        node.gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
        node.gainNode.gain.linearRampToValueAtTime(0, now + 0.35);
    }

    source.start(now);
}

export function setSFXVolume(v) {
    _volumeSFX = Math.max(0, Math.min(1, v));
}

export function playLanding(impact) {
    if (!_audioCtx || !_noiseBuffer || impact <= 0) return;

    const now = _audioCtx.currentTime;
    
    // 1. Thud Layer (Low frequency thump)
    const thudFilter = _audioCtx.createBiquadFilter();
    thudFilter.type = "lowpass";
    thudFilter.frequency.value = 150 + (impact * 200); 
    thudFilter.Q.value = 1.0;

    const thudGain = _audioCtx.createGain();
    const thudVol = (0.5 + impact * 0.8) * _volumeSFX;
    thudGain.gain.setValueAtTime(0, now);
    thudGain.gain.linearRampToValueAtTime(thudVol, now + 0.015);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2 + (impact * 0.2));
    
    const thudSource = _audioCtx.createBufferSource();
    thudSource.buffer = _noiseBuffer;
    thudSource.playbackRate.value = 0.2 + (impact * 0.1); 

    thudSource.connect(thudFilter);
    thudFilter.connect(thudGain);
    thudGain.connect(_destination);
    
    // 2. Crunch Layer (Mid/High frequency snow break)
    const crunchFilter = _audioCtx.createBiquadFilter();
    crunchFilter.type = "bandpass";
    crunchFilter.frequency.value = 800 + (impact * 600); 
    crunchFilter.Q.value = 0.7;

    const crunchGain = _audioCtx.createGain();
    const crunchVol = (0.3 + impact * 0.6) * _volumeSFX;
    crunchGain.gain.setValueAtTime(0, now);
    crunchGain.gain.linearRampToValueAtTime(crunchVol, now + 0.01);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15 + (impact * 0.15));

    const crunchSource = _audioCtx.createBufferSource();
    crunchSource.buffer = _noiseBuffer;
    crunchSource.playbackRate.value = 0.8 + (Math.random() * 0.4);

    crunchSource.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    crunchGain.connect(_destination);

    thudSource.start(now);
    crunchSource.start(now);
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
}