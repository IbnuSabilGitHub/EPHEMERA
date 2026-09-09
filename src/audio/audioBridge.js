/**
 * @module audioBridge — Spell audio dispatch layer.
 *
 * Owns the per-frame logic that watches spell state and drives SpellAudio
 * accordingly: position extraction, start/stop detection, ribbon-specific
 * transitions (hold → throw → splash), and whoosh proximity detection.
 *
 * This module was extracted from main.js (previously ~110 lines inline in
 * the render loop). The render loop now calls a single function:
 *
 *   `audioBridge.tick(dt, time, spells, character, rig, spellAudio, spray)`
 *
 * Spell index → spell name mapping (matches spellAudio.spells[]):
 *   0 = Sweep
 *   1 = GlacialShards
 *   2 = Bloom
 *   3 = Crystallize
 *   4 = Vortex
 *   5 = Ribbon
 *   6 = IceSpikes
 *
 * Ribbon has extra state (held → throw → splash) that requires tracking
 * two extra boolean flags across frames.
 *
 * Allocation per frame: none.
 */

import { silenceAmbient, restoreAmbient } from "./ambient.js";
import { GAME_STATES } from "../core/gameState.js";

// ═══════════════ INTER-FRAME STATE ═══════════════

/** Whether each spell was active last frame. Used for start/stop detection. */
const prevSpellActive = new Array(7).fill(false);

/** Ribbon-specific: was the ribbon held (not yet thrown) last frame? */
let prevRibbonHeld = false;

/** Ribbon-specific: has the _splashed flag already been acknowledged? */
let prevRibbonSplashed = false;

/** Throttle for whoosh sound: wall-clock time of last whoosh. */
let lastWhooshTime = -Infinity;

// ═══════════════ POSITION EXTRACTION ═══════════════

/**
 * Resolve the world-space position for a spell's audio panner.
 *
 * Each spell stores its active tip/origin in different fields. This function
 * normalises that to a flat (x, y, z) triple.
 *
 * @param {number} i  Spell index (0..6)
 * @param {object} spell  The spell instance
 * @param {import("../character/controller.js").CharacterController} character
 * @returns {{ px: number, py: number, pz: number }}
 */
function resolveSpellPosition(i, spell, character) {
    let px = 0, py = 0, pz = 0;
    if (i === 0) {          // Sweep — tip of the beam in world space
        px = spell.ox + spell.dx * spell.reach;
        py = character.position.y;
        pz = spell.oz + spell.dz * spell.reach;
    } else if (i === 1) {   // GlacialShards — at caster
        px = character.position.x;
        py = character.position.y;
        pz = character.position.z;
    } else if (i === 2 || i === 3) { // Bloom & Crystallize — spell's world pos
        px = spell.x; py = spell.y; pz = spell.z;
    } else if (i === 4) {   // Vortex — elevated above ground by 2 m
        px = spell.x;
        py = character.position.y + 2.0;
        pz = spell.z;
    } else if (i === 5) {   // Ribbon — live tip position
        px = spell.tipX; py = spell.tipY; pz = spell.tipZ;
    } else if (i === 6) {   // IceSpikes — spell's world pos
        px = spell.x; py = spell.y; pz = spell.z;
    }
    return { px, py, pz };
}

// ═══════════════ PER-FRAME TICK ═══════════════

/**
 * Drive all spell audio for this frame. Call once per frame while the game is
 * PLAYING, after `spells.update()` and before `scene.render()`.
 *
 * @param {number} time     Accumulated game time in seconds (for whoosh throttle)
 * @param {import("../spells/spellSystem.js").SpellSystem} spells
 * @param {import("../character/controller.js").CharacterController} character
 * @param {import("../audio/spells.js").SpellAudio} spellAudio
 * @param {import("../vfx/particles.js").SprayField} spray
 */
export function tickSpellAudio(time, spells, character, spellAudio, spray) {
    for (let i = 0; i < spells.spells.length; i++) {
        // Crystallize is only "active" for audio purposes while the crystals
        // are still growing — not for the full lifetime of the frozen field.
        let isActive = spells.spells[i].active;
        if (i === 3) isActive = spells.crystallize.isGrowing();

        const spell = spells.spells[i];
        const { px, py, pz } = resolveSpellPosition(i, spell, character);

        // ── Start / stop edge detection ──────────────────────────────────────
        if (isActive && !prevSpellActive[i]) {
            spellAudio.startSpell(i, px, py, pz);
            prevSpellActive[i] = true;
            if (i === 5) { prevRibbonHeld = true; prevRibbonSplashed = false; }
        } else if (!isActive && prevSpellActive[i]) {
            spellAudio.stopSpell(i, px, py, pz);
            prevSpellActive[i] = false;
            if (i === 5) { prevRibbonHeld = false; prevRibbonSplashed = false; }
        }

        // ── Ribbon-specific: hold → throw → splash transitions ───────────────
        if (isActive && i === 5) {
            if (spell.held && !prevRibbonHeld) {
                prevRibbonHeld = true;
                spellAudio.startSpell(5, px, py, pz);
            } else if (!spell.held && prevRibbonHeld) {
                spellAudio.throwRibbon(px, py, pz);
                prevRibbonHeld = false;
            }

            // Water spray at character feet while ribbon is held + surfing
            if (spell.held && character.surfActive && character.grounded && spray) {
                _emitRibbonSurfSpray(spray, character);
            }

            // Splash sound (fires once per splash event)
            if (spell._splashed && !prevRibbonSplashed) {
                spellAudio.hitRibbon(px, py, pz);
                prevRibbonSplashed = true;
            }

            // Whoosh when the ribbon tip passes close and fast
            const dx = px - character.position.x;
            const dy = py - (character.position.y + 1.0);
            const dz = pz - character.position.z;
            const distSq = dx * dx + dy * dy + dz * dz;
            const speedSq = spell._vx * spell._vx + spell._vy * spell._vy + spell._vz * spell._vz;
            if (distSq < 20.0 && speedSq > 144.0 && (time - lastWhooshTime) > 0.5) {
                spellAudio.playWhoosh(px, py, pz);
                lastWhooshTime = time;
            }
        }

        // ── Continuous position update (for 3D panner) ───────────────────────
        if (isActive) {
            spellAudio.updatePosition(i, px, py, pz, character.speed, spells.glacialShards.ammo);
        }
    }
}

// ═══════════════ HELPERS ═══════════════

/**
 * Emit water/snow droplets at the character's feet while the ribbon is held
 * and the player is actively surfing. Simulates water lubrication on the snow.
 *
 * @param {import("../vfx/particles.js").SprayField} spray
 * @param {import("../character/controller.js").CharacterController} character
 */
function _emitRibbonSurfSpray(spray, character) {
    const px = character.position.x;
    const py = character.position.y;
    const pz = character.position.z;
    const fx = Math.sin(character.facing);
    const fz = Math.cos(character.facing);
    const total = Math.random() < 0.4 ? 2 : 1;

    for (let k = 0; k < total; k++) {
        const isDrop = Math.random() < 0.6;
        spray.emit(
            px - fx * 0.4 + (Math.random() - 0.5) * 0.3,
            py + 0.05,
            pz - fz * 0.4 + (Math.random() - 0.5) * 0.3,
            -fx * character.speed * 0.2 + (Math.random() - 0.5) * 1.5,
            1.5 + Math.random() * 2.0,
            -fz * character.speed * 0.2 + (Math.random() - 0.5) * 1.5,
            isDrop ? 0.020 + Math.random() * 0.034 : 0.055 + Math.random() * 0.095,
            0.4 + Math.random() * 0.4,
            isDrop ? 1 : 0,  // 1 = droplet, 0 = powder/mist
            isDrop ? 0.6 : 2.2
        );
    }
}

/**
 * Applies master audio routing, filtering, and volume ducking based on game state changes.
 * Centralizes all audio mute, pause low-pass filtering, and ambient restoration.
 *
 * @param {string} state Current GAME_STATES
 * @param {string} prevState Previous GAME_STATES
 * @param {AudioContext} audioCtx
 * @param {Object} nodes
 * @param {BiquadFilterNode} [nodes.pauseFilter]
 * @param {GainNode} [nodes.pauseGain]
 * @param {import("./surf.js").SurfAudio} [nodes.surfAudio]
 * @param {import("./turboAudio.js").TurboAudio} [nodes.turboAudio]
 * @param {import("./spells.js").SpellAudio} [nodes.spellAudio]
 */
export function applyGameStateAudio(state, prevState, audioCtx, { pauseFilter, pauseGain, surfAudio, turboAudio, spellAudio }) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;

    if (state === GAME_STATES.PLAYING) {
        // Full clear audio spectrum and volume
        if (pauseFilter) pauseFilter.frequency.setTargetAtTime(22050, now, 0.12);
        if (pauseGain) {
            pauseGain.gain.cancelScheduledValues(now);
            pauseGain.gain.setTargetAtTime(1.0, now, 0.15);
        }
        restoreAmbient();
    } else if (state === GAME_STATES.PAUSED) {
        if (prevState === GAME_STATES.MAIN_MENU) {
            // Remained muted if settings opened from Main Menu
            if (pauseGain) {
                pauseGain.gain.cancelScheduledValues(now);
                pauseGain.gain.setTargetAtTime(0.0, now, 0.05);
            }
        } else {
            // In-game pause: warm muffled lowpass filter (450Hz) and duck volume to 35%
            if (pauseFilter) pauseFilter.frequency.setTargetAtTime(450, now, 0.08);
            if (pauseGain) {
                pauseGain.gain.cancelScheduledValues(now);
                pauseGain.gain.setTargetAtTime(0.35, now, 0.08);
            }
        }

        // Freeze all continuous movement/channel SFX
        if (surfAudio) surfAudio.silence();
        if (turboAudio) turboAudio.silence();
        if (spellAudio) spellAudio.silence();
    } else if (state === GAME_STATES.MAIN_MENU) {
        // Instant silence for Main Menu
        if (pauseGain) {
            pauseGain.gain.cancelScheduledValues(now);
            pauseGain.gain.setTargetAtTime(0.0, now, 0.05);
        }
        silenceAmbient();
        if (surfAudio) surfAudio.silence();
        if (turboAudio) turboAudio.silence();
        if (spellAudio) spellAudio.silence();
    }
}

