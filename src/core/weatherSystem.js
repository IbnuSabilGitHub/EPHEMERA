/**
 * Weather Events System (Dynamic Snowfall)
 *
 * State machine sederhana:
 *   CLEAR ──(random 90–240s)──→ SNOWFALL ──(random 30–90s)──→ CLEAR
 *
 * Saat SNOWFALL:
 *   - Partikel salju jatuh dari atas kamera (mengikuti posisi kamera)
 *   - sunRadiance sky dikurangi (langit mendung / overcast)
 *   - S.refillRate dinaikkan agar jejak tertutup lebih cepat
 *   - Wind audio mendapat intensity lebih tinggi
 *
 * Saat kembali ke CLEAR: semua efek fade out smooth.
 */

import { S, set } from "./settings.js";

/** @enum {string} */
const STATE = {
    CLEAR: "clear",
    SNOWFALL: "snowfall",
    TRANSITION_IN: "transition_in",
    TRANSITION_OUT: "transition_out",
};

const TRANSITION_DURATION = 8.0;  // seconds to crossfade between states

// Duration ranges (seconds)
const CLEAR_MIN = 90;
const CLEAR_MAX = 240;
const SNOW_MIN = 30;
const SNOW_MAX = 90;

// Snowfall emitter: how many particles to emit per second at full intensity
const SNOWFALL_RATE = 1500;  // grains/sec

// Grid size around camera to emit snowflakes (metres)
const EMIT_RADIUS = 18;
const EMIT_HEIGHT = 14;    // how far above camera to spawn

let _terrain = null;
let _spray = null;

let _state = STATE.CLEAR;
let _stateTimer = 0;         // time remaining in current state
let _transitionProgress = 0; // 0 = fully clear, 1 = fully snowfall
let _intensity = 0;          // 0..1 read externally
let _emitAccum = 0;          // fractional particle accumulator

let _clearDuration = _randRange(CLEAR_MIN, CLEAR_MAX);
let _snowDuration = 0;

// Track base values to restore when clearing
let _baseRefillRate = 1.0;
let _baseFogDensity = 0.0072;

function _randRange(min, max) {
    return min + Math.random() * (max - min);
}

/**
 * Initialize the weather system.
 * @param {import("../terrain/terrain.js").Terrain} terrain
 * @param {import("../vfx/particles.js").SprayField} spray
 */
export function initWeather(terrain, spray) {
    _terrain = terrain;
    _spray = spray;
    _baseRefillRate = S.refillRate;
    _baseFogDensity = S.fogDensity;
    _stateTimer = _clearDuration;
    _state = STATE.CLEAR;
}

/**
 * Called every frame.
 * @param {number} dt
 * @param {{ position: { x: number, y: number, z: number } }} character
 */
export function updateWeather(dt, character) {
    _stateTimer -= dt;

    // ---- State machine transitions ----
    if (_state === STATE.CLEAR && _stateTimer <= 0) {
        _state = STATE.TRANSITION_IN;
        _stateTimer = _randRange(SNOW_MIN, SNOW_MAX);
        _snowDuration = _stateTimer;
    } else if (_state === STATE.SNOWFALL && _stateTimer <= 0) {
        _state = STATE.TRANSITION_OUT;
        _stateTimer = _clearDuration; // reset the timer for next clear phase
    } else if (_state === STATE.TRANSITION_IN) {
        _transitionProgress = Math.min(1, _transitionProgress + dt / TRANSITION_DURATION);
        if (_transitionProgress >= 1) {
            _state = STATE.SNOWFALL;
            // Timer was already set above; keep remaining snowfall duration
        }
    } else if (_state === STATE.TRANSITION_OUT) {
        _transitionProgress = Math.max(0, _transitionProgress - dt / TRANSITION_DURATION);
        if (_transitionProgress <= 0) {
            _state = STATE.CLEAR;
            _clearDuration = _randRange(CLEAR_MIN, CLEAR_MAX);
            _stateTimer = _clearDuration;
            // Restore base settings
            set("refillRate", _baseRefillRate);
            set("fogDensity", _baseFogDensity);
        }
    }

    _intensity = _transitionProgress;

    // ---- Side effects ----
    if (_intensity > 0.001) {
        _applyWeatherEffects();
        _emitSnowflakes(dt, character);
    }
}

/**
 * Force toggle the weather state manually (useful for testing/debug).
 * @param {boolean} snow - True to transition to SNOWFALL, false to transition to CLEAR.
 */
export function forceWeather(snow) {
    if (snow) {
        if (_state === STATE.CLEAR || _state === STATE.TRANSITION_OUT) {
            _state = STATE.TRANSITION_IN;
            _stateTimer = _randRange(SNOW_MIN, SNOW_MAX);
            _snowDuration = _stateTimer;
        }
    } else {
        if (_state === STATE.SNOWFALL || _state === STATE.TRANSITION_IN) {
            _state = STATE.TRANSITION_OUT;
            _stateTimer = _clearDuration;
        }
    }
}

/**
 * Returns the current weather intensity (0..1).
 * 0 = fully clear, 1 = peak snowfall.
 */
export function getWeatherIntensity() {
    return _intensity;
}

// ---- internals ----

function _applyWeatherEffects() {
    // Increase snow refill rate: tracks close up faster in a storm
    const targetRefill = _baseRefillRate + _intensity * 3.0;
    set("refillRate", targetRefill);

    // Increase fog for a whiteout effect
    const targetFog = _baseFogDensity + _intensity * 0.04;
    set("fogDensity", targetFog);

    // Darken sunIntensity heavily to simulate deep overcast
    // sunIntensity: 4.2 baseline → fade to 0.4 at peak storm
    const targetSun = 4.2 - _intensity * 3.8;
    set("sunIntensity", targetSun);

    // Bump ambient blue heavily to make shadows feel very cold
    const targetAmbient = 1.0 + _intensity * 1.2;
    set("ambientBlue", targetAmbient);
}

function _emitSnowflakes(dt, character) {
    if (!_spray) return;

    const cx = character.position.x;
    const cy = character.position.y;
    const cz = character.position.z;

    const wa = (S.windDirection * Math.PI) / 180;
    const windX = Math.sin(wa) * S.windStrength;
    const windZ = Math.cos(wa) * S.windStrength;

    // Accumulate fractional count
    _emitAccum += SNOWFALL_RATE * _intensity * dt;
    const count = Math.floor(_emitAccum);
    _emitAccum -= count;

    for (let i = 0; i < count; i++) {
        // Random offset in a disc around the camera
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * EMIT_RADIUS;

        const px = cx + Math.cos(angle) * dist;
        const pz = cz + Math.sin(angle) * dist;
        const py = cy + EMIT_HEIGHT + Math.random() * 4;

        // Mostly downward, slightly in wind direction
        const vx = windX * (0.5 + Math.random() * 0.6);
        const vy = -(1.2 + Math.random() * 0.8); // downward, faster in storm
        const vz = windZ * (0.5 + Math.random() * 0.6);

        const size = 0.04 + Math.random() * 0.08;  // bigger, visible snowflakes
        const life = 4.0 + Math.random() * 3.0;    // float down slowly
        const kind = 0;  // powder
        const drag = 0.4 + Math.random() * 0.3;    // low drag = floaty

        _spray.emit(px, py, pz, vx, vy, vz, size, life, kind, drag);
    }
}
