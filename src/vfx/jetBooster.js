/**
 * @module jetBooster — 3D Arcane Booster VFX System (WebGPU / WGSL).
 *
 * Implements high-impact 3D supersonic arcane thrusters and stasis runic sigils:
 *  - SACRED LUMBAR SIGIL: Concentric glowing arcane mandala floating behind player's cloak lumbar.
 *  - DUAL STASIS FOCUS NODES: Floating counter-rotating runic stasis rings at nozzle origins.
 *  - SINGLE FLUIDIC CURVED FLAME RIBBON: Single sleek world-space dynamic trailing fire stream
 *    that curves naturally along the player's path and evaporates swiftly behind.
 *  - SACRED SHOCK RINGS: Expanding chromatic Fabry-Pérot interference shockwaves.
 *  - DYNAMIC LIGHT SPILL: Injects luminous thrust glow onto garments and snow.
 *  - ELEMENTAL PALETTE ADAPTATION: Multi-tone arcane spectra (Sol-Flare, Cryo, Void, Verdant, Celestial).
 *
 * Zero runtime allocations per frame (pre-allocated typed arrays, scratch vectors & matrices).
 */

import { Vector3, Matrix, Color3 } from "@babylonjs/core/Maths/math";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { S } from "../core/settings.js";
import { expDamp } from "../core/mathUtils.js";
import { whenReady } from "../core/gpuUtil.js";

// ══════════════════════════════════════════════════════════════════════
// 1. CONFIGURATION & CONSTANTS
// ══════════════════════════════════════════════════════════════════════

export const TRAIL_CONFIG = {
    knots: 24,             // Compact 24 spine segments for short, responsive trail
    life: 0.16,            // Short, snappy ~0.16s lifetime (rapid clean evaporation)
    downAngle: 0.22,       // ~13 deg downward nozzle pitch
    baseRadius: 0.052,     // Resting radius of the flame ribbon
    radiusGrowth: 0.055,   // Additional radius per unit of turbo intensity
    ejectSpeedBase: 10.0,  // Base ejection speed along nozzle vector
    ejectSpeedScale: 14.0, // Ejection speed boost scaling
};

export const SIGIL_CONFIG = {
    radius: 0.36,          // World radius of lumbar mandala disk
    segs: 24,              // Radial resolution
    waistOffset: 0.88,     // Vertical height from character base
    backOffset: -0.36,     // Forward/backward offset from pelvis
    carveDrift: 0.10,      // Centrifugal slip displacement
};

export const NODE_CONFIG = {
    radius: 0.12,          // Stasis focus ring radius
    segs: 16,              // Radial resolution
    waistOffset: 0.78,     // Vertical height from character base
    backOffset: -0.28,     // Forward/backward offset
    span: 0.12,            // Lateral offset from spine center
};

export const RINGS_CONFIG = {
    count: 6,              // Max shock rings in pool
    segs: 20,              // Radial segment count
    innerRadius: 0.45,     // Normalized inner hole
    outerRadius: 1.0,      // Normalized outer rim
};

export const EMBER_CONFIG = {
    count: 72,             // Pool capacity for supersonic ember sparks
    minLife: 0.10,         // Minimum lifespan seconds
    maxLife: 0.26,         // Maximum lifespan seconds
    ejectSpeedMin: 24.0,   // Supersonic backward ejection m/s
    ejectSpeedMax: 54.0,   // High-speed ejection m/s
    spreadCone: 0.16,      // Cone half-angle in radians
};

// Skin palette exhaust color mappings (Magical Arcane Spectra)
export const JET_PALETTES = {
    ice: {
        core: new Color3(0.95, 0.98, 1.0),      // Soft star white
        flame: new Color3(0.12, 0.68, 0.98),    // Electric cosmic cyan & azure fire
        edge: new Color3(0.04, 0.18, 0.80),     // Deep cobalt blue & violet fringe
    },
    fire: {
        core: new Color3(1.0, 0.98, 0.90),      // Solar incandescent white
        flame: new Color3(1.0, 0.55, 0.10),     // Liquid gold & amber
        edge: new Color3(0.95, 0.12, 0.08),     // Crimson solar flare prominence
    },
    void: {
        core: new Color3(0.98, 0.92, 1.0),      // Singularity white-violet
        flame: new Color3(0.72, 0.18, 0.98),    // Deep void magenta
        edge: new Color3(0.18, 0.02, 0.48),     // Event horizon ultraviolet
    },
    nature: {
        core: new Color3(0.94, 1.0, 0.92),      // Pure mint starlight
        flame: new Color3(0.18, 0.92, 0.45),    // Emerald celestial fire
        edge: new Color3(0.08, 0.48, 0.28),     // Deep boreal forest green
    },
    gold: {
        core: new Color3(1.0, 0.99, 0.92),      // Pearlescent solar white
        flame: new Color3(1.0, 0.82, 0.25),     // Radiant imperial gold
        edge: new Color3(0.92, 0.48, 0.06),     // Warm amber radiance
    },
};

// Scratch matrices & vectors (zero per-frame runtime allocations)
const _worldSigil = new Matrix();
const _worldNodeL = new Matrix();
const _worldNodeR = new Matrix();
const _worldRing = new Matrix();
const _posCenter = new Vector3();
const _posL = new Vector3();
const _posR = new Vector3();
const _rotMat = new Matrix();
const _scaleMat = new Matrix();
const _transMat = new Matrix();
const _scratchCam = new Vector3(0, 5, -10);
const _scratchCamRight = new Vector3(1, 0, 0);
const _scratchCamUp = new Vector3(0, 1, 0);
const _scratchCamPos = new Vector3(0, 5, -10);

// ══════════════════════════════════════════════════════════════════════
// 2. JET BOOSTER SYSTEM CLASS
// ══════════════════════════════════════════════════════════════════════

export class JetBoosterSystem {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {any} [spells]
     */
    constructor(scene, spells) {
        this.scene = scene;
        this.spells = spells || null;

        this.intensity = 0;
        this.sigilAlpha = 0;
        this.sigilRoll = 0;
        this.time = 0;
        this._prevTurboK = 0;
        this._ringSpawnTimer = 0;
        this._ignitionFlashTimer = 0;
        this._lastScorchX = undefined;
        this._lastScorchZ = undefined;
        this._emberSpawnAccum = 0;

        // 1. Single Central Dynamic Flame Ribbon
        this.trail = this._initTrailData();
        this.trailMesh = this._buildCrossRibbonMesh("jetTrailMesh");
        this.exhaustMat = this._makeExhaustMaterial("jetExhaustMat");
        this.trailMesh.material = this.exhaustMat;
        this.trailMesh.renderingGroupId = 2;

        // 2. Lumbar Arcane Sigil & Dual Stasis Focus Nodes
        this.sigilMesh = this._buildDiskMesh("jetSigilMesh", SIGIL_CONFIG.radius, SIGIL_CONFIG.segs);
        this.sigilMat = this._makeSigilMaterial("jetSigilMat");
        this.sigilMesh.material = this.sigilMat;
        this.sigilMesh.renderingGroupId = 2;
        this.sigilMesh.isVisible = false;

        this.nodeMeshL = this._buildDiskMesh("jetNodeMeshL", NODE_CONFIG.radius, NODE_CONFIG.segs);
        this.nodeMeshR = this._buildDiskMesh("jetNodeMeshR", NODE_CONFIG.radius, NODE_CONFIG.segs);
        this.nodeMatL = this._makeSigilMaterial("jetNodeMatL");
        this.nodeMatR = this._makeSigilMaterial("jetNodeMatR");
        this.nodeMeshL.material = this.nodeMatL;
        this.nodeMeshR.material = this.nodeMatR;
        this.nodeMeshL.renderingGroupId = 2;
        this.nodeMeshR.renderingGroupId = 2;
        this.nodeMeshL.isVisible = false;
        this.nodeMeshR.isVisible = false;

        // 3. Supersonic Shock Rings Pool
        this.rings = [];
        this.ringMeshes = [];
        this.ringMats = [];
        for (let i = 0; i < RINGS_CONFIG.count; i++) {
            this.rings.push({
                pos: new Vector3(),
                dir: new Vector3(),
                age: 1.0,
                life: 0.32,
                active: false,
            });
            const rMesh = this._buildRingMesh(`jetRingMesh_${i}`);
            const rMat = this._makeRingMaterial(`jetRingMat_${i}`);
            rMesh.material = rMat;
            rMesh.renderingGroupId = 2;
            rMesh.isVisible = false;
            this.ringMeshes.push(rMesh);
            this.ringMats.push(rMat);
        }

        // 4. Supersonic Ember Spark Flecks System
        this.embers = [];
        for (let i = 0; i < EMBER_CONFIG.count; i++) {
            this.embers.push({
                x: 0, y: 0, z: 0,
                vx: 0, vy: 0, vz: 0,
                age: 1.0,
                life: 0.20,
                size: 0.045,
                r: 1, g: 1, b: 1, a: 0,
                active: false,
            });
        }
        this._emberDataBuffer = new Float32Array(EMBER_CONFIG.count * 4 * 4);
        this._emberVelBuffer = new Float32Array(EMBER_CONFIG.count * 4 * 4);
        this._emberColorBuffer = new Float32Array(EMBER_CONFIG.count * 4 * 4);

        this.emberMesh = this._buildEmberMesh("jetEmberMesh");
        this.emberMat = this._makeEmberMaterial("jetEmberMat");
        this.emberMesh.material = this.emberMat;
        this.emberMesh.renderingGroupId = 2;
        this.emberMesh.isVisible = false;
    }

    // ══════════════════════════════════════════════════════════════════
    // MAIN UPDATE LOOP (High-Level Coordinator)
    // ══════════════════════════════════════════════════════════════════

    /**
     * Advance Jet Booster simulation, update world-space flame ribbons, and render.
     * @param {number} dt seconds
     * @param {import("../character/controller.js").CharacterController} character
     * @param {import("../core/camera.js").CameraRig} rig
     * @param {import("../terrain/deformation.js").DeformationField} [deformation]
     * @param {import("./particles.js").SprayField} [spray]
     */
    update(dt, character, rig, deformation, spray) {
        this.time += dt;

        const turboK = character.getTurboIntensity ? character.getTurboIntensity() : 0;
        const isSurfing = Boolean(character.surfActive && character.surf > 0.45);
        const isGrounded = character.grounded;

        // Detect sudden ignition burst trigger
        const justIgnited = this._prevTurboK <= 0.05 && turboK > 0.05;
        this._prevTurboK = turboK;
        this._ignitionFlashTimer = Math.max(0, this._ignitionFlashTimer - dt);
        if (justIgnited) {
            this._ignitionFlashTimer = 0.28; // High-lux explosive detonation flash
        }

        // Update throttle and sigil opacity
        this._updateThrustIntensity(isSurfing, turboK, dt);

        const visible = this.intensity > 0.005;
        const sigilVisible = this.sigilAlpha > 0.01;

        this.trailMesh.isVisible = visible;
        this.sigilMesh.isVisible = sigilVisible;
        this.nodeMeshL.isVisible = sigilVisible;
        this.nodeMeshR.isVisible = sigilVisible;

        if (!visible && !sigilVisible && this.rings.every(r => !r.active) && this._ignitionFlashTimer <= 0) return;

        // Orientation & Kinematics
        const skinName = S.characterSkin || "ice";
        const pal = JET_PALETTES[skinName] || JET_PALETTES.ice;
        const facing = character.facing;
        const pitch = (character.pitch || 0) + (character.getRecoilKick ? character.getRecoilKick() * -0.32 : 0);
        const roll = character.lean ? character.lean * 0.25 : 0;
        const carve = character.carve || 0;

        const fwdX = Math.sin(facing);
        const fwdZ = Math.cos(facing);
        const rgtX = Math.cos(facing);
        const rgtZ = -Math.sin(facing);

        // Nozzle origins
        const waistY = character.position.y + NODE_CONFIG.waistOffset;
        const baseX = character.position.x + fwdX * NODE_CONFIG.backOffset;
        const baseZ = character.position.z + fwdZ * NODE_CONFIG.backOffset;

        _posCenter.set(baseX, waistY, baseZ);
        _posL.set(baseX - rgtX * NODE_CONFIG.span, waistY, baseZ - rgtZ * NODE_CONFIG.span);
        _posR.set(baseX + rgtX * NODE_CONFIG.span, waistY, baseZ + rgtZ * NODE_CONFIG.span);

        const pitchRot = Math.PI * 0.5 - pitch - TRAIL_CONFIG.downAngle;
        const ejectSpeed = TRAIL_CONFIG.ejectSpeedBase + turboK * TRAIL_CONFIG.ejectSpeedScale;

        // 1. Solve Single Dynamic World-Space Curved Flame Ribbon
        if (visible) {
            this._renderFlameTrail(turboK, carve, fwdX, fwdZ, rgtX, rgtZ, ejectSpeed, dt, rig, pal);
        }

        // 2. Compose Lumbar Arcane Sigil with Centrifugal Banking
        if (sigilVisible) {
            this._renderSigilAndNodes(character, turboK, facing, pitch, roll, carve, fwdX, fwdZ, rgtX, rgtZ, pitchRot, dt, pal);
        }

        // 3. Update Supersonic Shock Rings Pool
        this._renderShockRings(turboK, facing, pitchRot, roll, fwdX, fwdZ, dt, pal);

        // 4. AAA Dynamic Arcane Thrust Light Spill (Combustion Turbulence + Detonation Flash)
        if (this.intensity > 0.04 || this._ignitionFlashTimer > 0) {
            this._renderLightSpill(character, waistY, fwdX, fwdZ, rgtX, rgtZ, turboK, pal);
        }

        // 5. Supersonic Ember Spark Flecks Streaming & Detonation Bursts
        this._updateEmberSparks(dt, character, _posL, _posR, fwdX, fwdZ, rgtX, rgtZ, pal, turboK, visible, justIgnited);

        // 6. Terrain Scorch Trench & Explosive Particle Dust Blast
        this._applyTerrainDeformation(
            character, facing, fwdX, fwdZ, rgtX, rgtZ, carve,
            turboK, isGrounded, isSurfing, justIgnited, visible, deformation, spray
        );
    }

    // ══════════════════════════════════════════════════════════════════
    // MODULAR SUB-RENDERERS
    // ══════════════════════════════════════════════════════════════════

    /** Update thrust intensity and sigil opacity with asymmetrical rise/fall easing. */
    _updateThrustIntensity(isSurfing, turboK, dt) {
        const targetIntensity = (isSurfing && turboK > 0.01) ? (0.70 + turboK * 0.60) : 0.0;
        const rampSpeed = targetIntensity > this.intensity ? 20.0 : 8.0;
        this.intensity = expDamp(this.intensity, targetIntensity, rampSpeed, dt);

        const targetSigil = (isSurfing && turboK > 0.01) ? 0.95 : 0.0;
        this.sigilAlpha = expDamp(this.sigilAlpha, targetSigil, 8.0, dt);
    }

    /** Update trail spline physics, regenerate mesh buffers, and upload shader uniforms. */
    _renderFlameTrail(turboK, carve, fwdX, fwdZ, rgtX, rgtZ, ejectSpeed, dt, rig, pal) {
        this._updateTrailSpine(this.trail, _posCenter, fwdX, fwdZ, rgtX, rgtZ, carve, ejectSpeed, dt, turboK);
        this._generateRibbonMesh(this.trail, this.trailMesh, turboK);

        const camPos = rig?.camera?.position || _scratchCam;
        this.exhaustMat.setFloat("uTime", this.time);
        this.exhaustMat.setFloat("uIntensity", this.intensity);
        this.exhaustMat.setFloat("uTurboK", turboK);
        this.exhaustMat.setColor3("uCoreColor", pal.core);
        this.exhaustMat.setColor3("uFlameColor", pal.flame);
        this.exhaustMat.setColor3("uEdgeColor", pal.edge);
        this.exhaustMat.setVector3("cameraPos", camPos);
    }

    /** Compose and transform lumbar sigil & counter-rotating stasis focus nodes. */
    _renderSigilAndNodes(character, turboK, facing, pitch, roll, carve, fwdX, fwdZ, rgtX, rgtZ, pitchRot, dt, pal) {
        // Dynamic centrifugal banking & spring response when turning/carving
        const targetSigilRoll = -roll * 0.70 - carve * 0.45;
        this.sigilRoll = expDamp(this.sigilRoll || 0, targetSigilRoll, 14.0, dt);

        // Centrifugal slip drift: sigil shifts slightly outward during hard cornering
        const carveDrift = carve * SIGIL_CONFIG.carveDrift;
        const sigilY = character.position.y + SIGIL_CONFIG.waistOffset;
        const sigilX = character.position.x + fwdX * SIGIL_CONFIG.backOffset - rgtX * carveDrift;
        const sigilZ = character.position.z + fwdZ * SIGIL_CONFIG.backOffset - rgtZ * carveDrift;

        Matrix.RotationYawPitchRollToRef(facing + Math.PI, -pitch * 0.85, this.sigilRoll, _rotMat);
        const sigilScale = 0.90 + turboK * 0.28 + Math.abs(carve) * 0.10;
        Matrix.ScalingToRef(sigilScale, sigilScale, sigilScale, _scaleMat);
        Matrix.TranslationToRef(sigilX, sigilY, sigilZ, _transMat);
        _scaleMat.multiplyToRef(_rotMat, _worldSigil);
        _worldSigil.multiplyToRef(_transMat, _worldSigil);

        this.sigilMat.setMatrix("world", _worldSigil);
        this.sigilMat.setFloat("uTime", this.time);
        this.sigilMat.setFloat("uIntensity", Math.max(0.2, this.intensity));
        this.sigilMat.setFloat("uTurboK", turboK);
        this.sigilMat.setFloat("uAlpha", this.sigilAlpha);
        this.sigilMat.setColor3("uCoreColor", pal.core);
        this.sigilMat.setColor3("uFlameColor", pal.flame);
        this.sigilMat.setColor3("uEdgeColor", pal.edge);

        // Stasis Focus Nodes (counter-rotating at nozzle origins)
        Matrix.RotationYawPitchRollToRef(facing, pitchRot, roll, _rotMat);
        const nodeScale = 0.80 + turboK * 0.25;
        Matrix.ScalingToRef(nodeScale, nodeScale, nodeScale, _scaleMat);

        Matrix.TranslationToRef(_posL.x, _posL.y, _posL.z, _transMat);
        _scaleMat.multiplyToRef(_rotMat, _worldNodeL);
        _worldNodeL.multiplyToRef(_transMat, _worldNodeL);

        Matrix.TranslationToRef(_posR.x, _posR.y, _posR.z, _transMat);
        _scaleMat.multiplyToRef(_rotMat, _worldNodeR);
        _worldNodeR.multiplyToRef(_transMat, _worldNodeR);

        this.nodeMatL.setMatrix("world", _worldNodeL);
        this.nodeMatL.setFloat("uTime", this.time);
        this.nodeMatL.setFloat("uIntensity", Math.max(0.2, this.intensity));
        this.nodeMatL.setFloat("uTurboK", turboK);
        this.nodeMatL.setFloat("uAlpha", this.sigilAlpha);
        this.nodeMatL.setColor3("uCoreColor", pal.core);
        this.nodeMatL.setColor3("uFlameColor", pal.flame);
        this.nodeMatL.setColor3("uEdgeColor", pal.edge);

        this.nodeMatR.setMatrix("world", _worldNodeR);
        this.nodeMatR.setFloat("uTime", this.time + 1.57); // Phase shift for counter-rotation visual
        this.nodeMatR.setFloat("uIntensity", Math.max(0.2, this.intensity));
        this.nodeMatR.setFloat("uTurboK", turboK);
        this.nodeMatR.setFloat("uAlpha", this.sigilAlpha);
        this.nodeMatR.setColor3("uCoreColor", pal.core);
        this.nodeMatR.setColor3("uFlameColor", pal.flame);
        this.nodeMatR.setColor3("uEdgeColor", pal.edge);
    }

    /** Spawn and animate supersonic shock rings with chromatic interference scaling. */
    _renderShockRings(turboK, facing, pitchRot, roll, fwdX, fwdZ, dt, pal) {
        if (turboK > 0.20 && this.intensity > 0.45) {
            this._ringSpawnTimer -= dt;
            if (this._ringSpawnTimer <= 0) {
                this._spawnRing(_posCenter, fwdX, fwdZ, turboK);
                this._ringSpawnTimer = Math.max(0.06, 0.14 - turboK * 0.06);
            }
        }

        for (let i = 0; i < RINGS_CONFIG.count; i++) {
            const r = this.rings[i];
            if (!r.active) {
                this.ringMeshes[i].isVisible = false;
                continue;
            }
            r.age += dt;
            if (r.age >= r.life) {
                r.active = false;
                this.ringMeshes[i].isVisible = false;
                continue;
            }

            const p = r.age / r.life;
            r.pos.x += r.dir.x * 2.0 * dt;
            r.pos.y += r.dir.y * 2.0 * dt;
            r.pos.z += r.dir.z * 2.0 * dt;

            const scale = (0.15 + p * 1.2) * (1.0 + turboK * 0.45);
            const alpha = Math.sin(p * Math.PI) * (0.65 + turboK * 0.35);

            Matrix.RotationYawPitchRollToRef(facing, pitchRot, roll, _rotMat);
            Matrix.ScalingToRef(scale, scale, scale, _scaleMat);
            Matrix.TranslationToRef(r.pos.x, r.pos.y, r.pos.z, _transMat);
            _scaleMat.multiplyToRef(_rotMat, _worldRing);
            _worldRing.multiplyToRef(_transMat, _worldRing);

            const m = this.ringMeshes[i];
            m.isVisible = true;
            this.ringMats[i].setMatrix("world", _worldRing);
            this.ringMats[i].setFloat("uScale", scale);
            this.ringMats[i].setFloat("uAlpha", alpha);
            this.ringMats[i].setColor3("uColor", pal.flame);
        }
    }

    /**
     * Add AAA dynamic physical flame light with multi-octave combustion flicker,
     * incandescent temperature shifts, ground plume trailing elongation, and shock detonation flash.
     */
    _renderLightSpill(character, waistY, fwdX, fwdZ, rgtX, rgtZ, turboK, pal) {
        if (!this.spells?.lights) return;

        // 1. Multi-Octave Turbulent Combustion Flicker (31.4Hz, 17.8Hz, 6.2Hz)
        const t = this.time;
        const flameFlicker = 1.0 +
            Math.sin(t * 31.4) * 0.09 +
            Math.sin(t * 17.8 + 1.2) * 0.07 +
            Math.sin(t * 6.2) * 0.11;

        // Micro spatial dancing of the nozzle flame root
        const jitterX = Math.sin(t * 37.0) * 0.035;
        const jitterY = Math.cos(t * 29.0) * 0.025;
        const jitterZ = Math.sin(t * 43.0) * 0.035;

        // 2. Detonation Ignition Flash (Decaying high-lux shockwave)
        const flash01 = this._ignitionFlashTimer / 0.28;
        const flashBoost = flash01 > 0 ? (flash01 * flash01 * 3.2) : 0;
        const flashRadius = flash01 > 0 ? (flash01 * 5.5) : 0;

        // 3. Dynamic Incandescent Color Temperature Shift:
        // Shifts from deep rich flame hue to intense white-hot incandescence under high thrust / ignition
        const whiteHotK = Math.min(1.0, turboK * 0.70 + (flash01 > 0 ? 0.45 : 0));
        const coreR = pal.flame.r * (1.0 - whiteHotK) + pal.core.r * whiteHotK;
        const coreG = pal.flame.g * (1.0 - whiteHotK) + pal.core.g * whiteHotK;
        const coreB = pal.flame.b * (1.0 - whiteHotK) + pal.core.b * whiteHotK;

        // 4. Primary Nozzle Ignition Core (Direct lower-back body & garment illumination)
        const coreX = _posCenter.x - fwdX * 0.28 + jitterX;
        const coreY = waistY - 0.10 + jitterY;
        const coreZ = _posCenter.z - fwdZ * 0.28 + jitterZ;
        const coreRadius = (5.5 + turboK * 7.5 + flashRadius) * flameFlicker;
        const coreGain = (this.intensity * (4.2 + turboK * 5.5) + flashBoost) * flameFlicker;

        this.spells.lights.add(coreX, coreY, coreZ, coreRadius, coreR, coreG, coreB, coreGain);

        // 5. Speed-Responsive Trailing Ground Light Pool (Sub-surface snow illumination)
        if (this.intensity > 0.08 || flash01 > 0) {
            const speed = character?.speed || 0;
            const carve = character?.carve || 0;
            // Elongates backward dynamically as character accelerates across terrain
            const trailOffset = 1.2 + (speed / 30.0) * 1.8;
            const groundX = _posCenter.x - fwdX * trailOffset - rgtX * (carve * 0.35);
            const groundY = waistY - 0.70;
            const groundZ = _posCenter.z - fwdZ * trailOffset - rgtZ * (carve * 0.35);

            const groundRadius = (4.5 + turboK * 5.5 + (speed / 30.0) * 3.0 + flashRadius * 0.6) * (0.92 + Math.sin(t * 14.5) * 0.08);
            const groundGain = (this.intensity * (2.8 + turboK * 3.8) + flashBoost * 0.6) * flameFlicker;

            this.spells.lights.add(groundX, groundY, groundZ, groundRadius, pal.flame.r, pal.flame.g, pal.flame.b, groundGain);
        }
    }

    /** Apply physical ground impact (continuous snow trench on snow field, razor ice sparks & clean reflections on ice lake). */
    _applyTerrainDeformation(character, facing, fwdX, fwdZ, rgtX, rgtZ, carve, turboK, isGrounded, isSurfing, justIgnited, visible, deformation, spray) {
        const iceFactor = character.iceFactor || 0;
        const snowWeight = Math.max(0, 1.0 - iceFactor * 1.5);
        const onIce = iceFactor > 0.15;

        // A. Sudden Ignition Shockwave Blast (Detonation flash)
        if (justIgnited && isGrounded) {
            const blastX = character.position.x - fwdX * 0.70;
            const blastZ = character.position.z - fwdZ * 0.70;

            // Stamp blast crater only on soft snow (never on solid glass ice)
            if (deformation && snowWeight > 0.05) {
                const blastDepth = 0.18 * snowWeight;
                const blastBerm = 0.10 * snowWeight;
                const blastRadius = 1.10 * snowWeight;
                deformation.brush(blastX, blastZ, blastRadius, blastDepth, blastBerm, 0.95, 1.0, facing, 1.3, 0.40);
            }

            // Radial explosive shockwave particles
            if (spray) {
                if (!onIce) {
                    const blastCount = 32;
                    for (let i = 0; i < blastCount; i++) {
                        const ang = (i / blastCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
                        const spd = 4.5 + Math.random() * 5.0;
                        const vx = Math.cos(ang) * spd - fwdX * 2.2;
                        const vz = Math.sin(ang) * spd - fwdZ * 2.2;
                        const vy = 0.8 + Math.random() * 2.2;
                        const px = blastX + Math.cos(ang) * 0.35;
                        const py = character.position.y + 0.08;
                        const pz = blastZ + Math.sin(ang) * 0.35;
                        const size = 0.18 + Math.random() * 0.22;
                        const life = 0.50 + Math.random() * 0.35;
                        spray.emit(px, py, pz, vx, vy, vz, size, life, 0, 2.6);
                    }
                } else if (spray.emitIceSparks) {
                    spray.emitIceSparks(blastX, character.position.y + 0.06, blastZ, -fwdX * 5.0, 1.3, -fwdZ * 5.0, 14, 1.4);
                }
            }
        }

        // B. Continuous Thermal Snow Trench (sub-stepped along path to eliminate dashed zipper lines) & Billowing Dust
        if (visible && isGrounded && isSurfing) {
            const scorchDist = 0.60 + turboK * 0.35;
            const scorchX = character.position.x - fwdX * scorchDist;
            const scorchZ = character.position.z - fwdZ * scorchDist;

            // Only stamp thermal ditch on soft snow with sub-stepping for seamless, unbroken trench lines.
            // On solid ice lake, deformation is completely skipped to avoid broken/dashed zipper decals.
            if (deformation && snowWeight > 0.05) {
                const prevX = (this._lastScorchX !== undefined) ? this._lastScorchX : scorchX;
                const prevZ = (this._lastScorchZ !== undefined) ? this._lastScorchZ : scorchZ;
                this._lastScorchX = scorchX;
                this._lastScorchZ = scorchZ;

                const dist = Math.hypot(scorchX - prevX, scorchZ - prevZ);
                const subSteps = Math.min(8, Math.max(1, Math.ceil(dist / 0.16)));

                const trenchRadius = (0.38 + turboK * 0.22) * snowWeight;
                const trenchDepth = (0.065 + turboK * 0.075) * snowWeight;
                const trenchBerm = (0.040 + turboK * 0.050) * snowWeight;

                for (let s = 0; s < subSteps; s++) {
                    const t = (s + 1) / subSteps;
                    const px = prevX + (scorchX - prevX) * t;
                    const pz = prevZ + (scorchZ - prevZ) * t;
                    deformation.brush(px, pz, trenchRadius, trenchDepth, trenchBerm, 0.95, 1.0, facing, 1.4, 0.30);
                }
            } else {
                this._lastScorchX = undefined;
                this._lastScorchZ = undefined;
            }

            // Particle emission from ground impact:
            if (spray) {
                if (snowWeight > 0.05) {
                    const puffs = Math.floor((3 + Math.floor(turboK * 4)) * snowWeight);
                    for (let i = 0; i < puffs; i++) {
                        const sx = scorchX + (Math.random() - 0.5) * 0.35;
                        const sz = scorchZ + (Math.random() - 0.5) * 0.35;
                        const sy = character.position.y + 0.06 + Math.random() * 0.08;
                        const bvx = -fwdX * (8.0 + Math.random() * 9.0) - rgtX * (carve * 4.0) + (Math.random() - 0.5) * 2.2;
                        const bvy = 0.8 + Math.random() * 2.2;
                        const bvz = -fwdZ * (8.0 + Math.random() * 9.0) - rgtZ * (carve * 4.0) + (Math.random() - 0.5) * 2.2;
                        const pSize = 0.16 + Math.random() * 0.20;
                        const pLife = 0.40 + Math.random() * 0.30;
                        spray.emit(sx, sy, sz, bvx, bvy, bvz, pSize, pLife, 0, 3.0);
                    }
                }

                if (onIce && spray.emitIceSparks) {
                    const sparkCount = (Math.abs(carve) > 0.20) ? 4 : 2;
                    spray.emitIceSparks(scorchX, character.position.y + 0.05, scorchZ, -fwdX * 8.0, 0.9, -fwdZ * 8.0, sparkCount, 1.2);
                }
            }
        } else {
            this._lastScorchX = undefined;
            this._lastScorchZ = undefined;
        }
    }

    // ══════════════════════════════════════════════════════════════════
    // SPLINE & RIBBON GENERATION
    // ══════════════════════════════════════════════════════════════════

    _initTrailData() {
        const k = TRAIL_CONFIG.knots;
        return {
            x: new Float32Array(k),
            y: new Float32Array(k),
            z: new Float32Array(k),
            vx: new Float32Array(k),
            vy: new Float32Array(k),
            vz: new Float32Array(k),
            age: new Float32Array(k).fill(1.0),
            initialized: false,
            positions: new Float32Array(k * 4 * 3),
            normals: new Float32Array(k * 4 * 3),
            uvs: new Float32Array(k * 4 * 2),
        };
    }

    _updateTrailSpine(trail, nozzlePos, fwdX, fwdZ, rgtX, rgtZ, carve, ejectSpeed, dt, turboK) {
        const k = TRAIL_CONFIG.knots;
        if (!trail.initialized) {
            for (let i = 0; i < k; i++) {
                trail.x[i] = nozzlePos.x - fwdX * (i * 0.04);
                trail.y[i] = nozzlePos.y;
                trail.z[i] = nozzlePos.z - fwdZ * (i * 0.04);
                trail.vx[i] = -fwdX * ejectSpeed;
                trail.vy[i] = -0.10;
                trail.vz[i] = -fwdZ * ejectSpeed;
                trail.age[i] = (i / (k - 1)) * TRAIL_CONFIG.life;
            }
            trail.initialized = true;
            return;
        }

        // Shift older knots along spine
        for (let i = k - 1; i >= 1; i--) {
            trail.x[i] = trail.x[i - 1];
            trail.y[i] = trail.y[i - 1];
            trail.z[i] = trail.z[i - 1];
            trail.vx[i] = trail.vx[i - 1];
            trail.vy[i] = trail.vy[i - 1];
            trail.vz[i] = trail.vz[i - 1];
            trail.age[i] = trail.age[i - 1] + dt;

            trail.x[i] += trail.vx[i] * dt * 0.55;
            trail.y[i] += trail.vy[i] * dt * 0.55;
            trail.z[i] += trail.vz[i] * dt * 0.55;
        }

        // Insert new active head knot with carve-vector deflection
        const carveLat = carve * 3.8;
        trail.x[0] = nozzlePos.x;
        trail.y[0] = nozzlePos.y;
        trail.z[0] = nozzlePos.z;
        trail.vx[0] = -fwdX * ejectSpeed - rgtX * carveLat + (Math.random() - 0.5) * 0.6;
        trail.vy[0] = -0.10 + (Math.random() - 0.5) * 0.4;
        trail.vz[0] = -fwdZ * ejectSpeed - rgtZ * carveLat + (Math.random() - 0.5) * 0.6;
        trail.age[0] = 0;
    }

    _generateRibbonMesh(trail, mesh, turboK) {
        const k = TRAIL_CONFIG.knots;
        const pos = trail.positions;
        const norm = trail.normals;
        const baseRadius = TRAIL_CONFIG.baseRadius + turboK * TRAIL_CONFIG.radiusGrowth;

        for (let i = 0; i < k; i++) {
            const v = i / (k - 1);
            const px = trail.x[i];
            const py = trail.y[i];
            const pz = trail.z[i];

            // Tangent along trail
            let tx, ty, tz;
            if (i < k - 1) {
                tx = trail.x[i + 1] - px;
                ty = trail.y[i + 1] - py;
                tz = trail.z[i + 1] - pz;
            } else {
                tx = px - trail.x[i - 1];
                ty = py - trail.y[i - 1];
                tz = pz - trail.z[i - 1];
            }
            let tLen = Math.hypot(tx, ty, tz);
            if (tLen < 0.0001) {
                tx = 0; ty = 0; tz = -1; tLen = 1;
            }
            tx /= tLen; ty /= tLen; tz /= tLen;

            // Binormal (horizontal perpendicular)
            let bx = -tz;
            let by = 0;
            let bz = tx;
            let bLen = Math.hypot(bx, bz);
            if (bLen < 0.0001) {
                bx = 1; by = 0; bz = 0;
            } else {
                bx /= bLen; bz /= bLen;
            }

            // Normal (vertical perpendicular)
            let nx = ty * bz - tz * by;
            let ny = tz * bx - tx * bz;
            let nz = tx * by - ty * bx;

            // Dynamic flame envelope: expands gently, then tapers off quickly at the tail
            const age01 = Math.min(1.0, trail.age[i] / TRAIL_CONFIG.life);
            const width = baseRadius * (1.0 + v * 1.1) * (1.0 - v * v * 0.95) * (1.0 - age01);

            const vBase = i * 4;

            // Plane 1: Horizontal quad
            pos[vBase * 3] = px - bx * width;
            pos[vBase * 3 + 1] = py - by * width;
            pos[vBase * 3 + 2] = pz - bz * width;
            norm[vBase * 3] = nx; norm[vBase * 3 + 1] = ny; norm[vBase * 3 + 2] = nz;

            pos[(vBase + 1) * 3] = px + bx * width;
            pos[(vBase + 1) * 3 + 1] = py + by * width;
            pos[(vBase + 1) * 3 + 2] = pz + bz * width;
            norm[(vBase + 1) * 3] = nx; norm[(vBase + 1) * 3 + 1] = ny; norm[(vBase + 1) * 3 + 2] = nz;

            // Plane 2: Vertical quad
            pos[(vBase + 2) * 3] = px - nx * width;
            pos[(vBase + 2) * 3 + 1] = py - ny * width;
            pos[(vBase + 2) * 3 + 2] = pz - nz * width;
            norm[(vBase + 2) * 3] = bx; norm[(vBase + 2) * 3 + 1] = by; norm[(vBase + 2) * 3 + 2] = bz;

            pos[(vBase + 3) * 3] = px + nx * width;
            pos[(vBase + 3) * 3 + 1] = py + ny * width;
            pos[(vBase + 3) * 3 + 2] = pz + nz * width;
            norm[(vBase + 3) * 3] = bx; norm[(vBase + 3) * 3 + 1] = by; norm[(vBase + 3) * 3 + 2] = bz;
        }

        mesh.updateVerticesData("position", pos);
        mesh.updateVerticesData("normal", norm);
    }

    _spawnRing(posCenter, fwdX, fwdZ, turboK) {
        for (let i = 0; i < RINGS_CONFIG.count; i++) {
            const r = this.rings[i];
            if (!r.active) {
                r.pos.set(posCenter.x, posCenter.y, posCenter.z);
                r.dir.set(-fwdX, -0.12, -fwdZ);
                r.age = 0;
                r.life = 0.22 + turboK * 0.10;
                r.active = true;
                break;
            }
        }
    }

    // ══════════════════════════════════════════════════════════════════
    // MESH BUILDERS & MATERIAL FACTORIES
    // ══════════════════════════════════════════════════════════════════

    _buildCrossRibbonMesh(name) {
        const k = TRAIL_CONFIG.knots;
        const numVerts = k * 4;
        const positions = new Float32Array(numVerts * 3);
        const normals = new Float32Array(numVerts * 3);
        const uvs = new Float32Array(numVerts * 2);
        const indices = [];

        for (let i = 0; i < k; i++) {
            const v = i / (k - 1);
            const vBase = i * 4;

            uvs[vBase * 2] = 0.0;
            uvs[vBase * 2 + 1] = v;
            uvs[(vBase + 1) * 2] = 1.0;
            uvs[(vBase + 1) * 2 + 1] = v;

            uvs[(vBase + 2) * 2] = 0.0;
            uvs[(vBase + 2) * 2 + 1] = v;
            uvs[(vBase + 3) * 2] = 1.0;
            uvs[(vBase + 3) * 2 + 1] = v;
        }

        for (let i = 0; i < k - 1; i++) {
            const vBase = i * 4;
            const nextBase = (i + 1) * 4;

            indices.push(vBase, nextBase, vBase + 1);
            indices.push(vBase + 1, nextBase, nextBase + 1);

            indices.push(vBase + 2, nextBase + 2, vBase + 3);
            indices.push(vBase + 3, nextBase + 2, nextBase + 3);
        }

        const vd = new VertexData();
        vd.positions = positions;
        vd.normals = normals;
        vd.uvs = uvs;
        vd.indices = indices;

        const mesh = new Mesh(name, this.scene);
        vd.applyToMesh(mesh, true);
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
        return mesh;
    }

    _buildDiskMesh(name, radius = 0.5, segs = 16) {
        const positions = new Float32Array((segs + 2) * 3);
        const normals = new Float32Array((segs + 2) * 3);
        const uvs = new Float32Array((segs + 2) * 2);
        const indices = [];

        positions[0] = 0; positions[1] = 0; positions[2] = 0;
        normals[0] = 0; normals[1] = 0; normals[2] = 1;
        uvs[0] = 0.5; uvs[1] = 0.5;

        for (let i = 0; i <= segs; i++) {
            const angle = (i / segs) * Math.PI * 2;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);
            const vi = i + 1;

            positions[vi * 3] = cosA * radius;
            positions[vi * 3 + 1] = sinA * radius;
            positions[vi * 3 + 2] = 0;

            normals[vi * 3] = 0;
            normals[vi * 3 + 1] = 0;
            normals[vi * 3 + 2] = 1;

            uvs[vi * 2] = cosA * 0.5 + 0.5;
            uvs[vi * 2 + 1] = sinA * 0.5 + 0.5;
        }

        for (let i = 1; i <= segs; i++) {
            indices.push(0, i, i + 1);
        }

        const vd = new VertexData();
        vd.positions = positions;
        vd.normals = normals;
        vd.uvs = uvs;
        vd.indices = indices;

        const mesh = new Mesh(name, this.scene);
        vd.applyToMesh(mesh, false);
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
        return mesh;
    }

    _buildRingMesh(name) {
        const segs = RINGS_CONFIG.segs;
        const positions = new Float32Array((segs + 1) * 2 * 3);
        const uvs = new Float32Array((segs + 1) * 2 * 2);
        const indices = [];

        for (let i = 0; i <= segs; i++) {
            const angle = (i / segs) * Math.PI * 2;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);

            const v0 = i * 2;
            const v1 = i * 2 + 1;

            positions[v0 * 3] = cosA * RINGS_CONFIG.innerRadius;
            positions[v0 * 3 + 1] = 0;
            positions[v0 * 3 + 2] = sinA * RINGS_CONFIG.innerRadius;
            uvs[v0 * 2] = cosA * 0.25 + 0.5;
            uvs[v0 * 2 + 1] = sinA * 0.25 + 0.5;

            positions[v1 * 3] = cosA * RINGS_CONFIG.outerRadius;
            positions[v1 * 3 + 1] = 0;
            positions[v1 * 3 + 2] = sinA * RINGS_CONFIG.outerRadius;
            uvs[v1 * 2] = cosA * 0.5 + 0.5;
            uvs[v1 * 2 + 1] = sinA * 0.5 + 0.5;
        }

        for (let i = 0; i < segs; i++) {
            const a = i * 2;
            indices.push(a, a + 1, a + 2);
            indices.push(a + 1, a + 3, a + 2);
        }

        const vd = new VertexData();
        vd.positions = positions;
        vd.uvs = uvs;
        vd.indices = indices;

        const mesh = new Mesh(name, this.scene);
        vd.applyToMesh(mesh, false);
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
        return mesh;
    }

    _makeExhaustMaterial(name) {
        const mat = new ShaderMaterial(
            name,
            this.scene,
            { vertex: "jetExhaust", fragment: "jetExhaust" },
            {
                attributes: ["position", "normal", "uv"],
                uniforms: [
                    "viewProjection", "world", "uTime", "uIntensity", "uTurboK",
                    "uCoreColor", "uFlameColor", "uEdgeColor", "cameraPos"
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.alphaMode = Constants.ALPHA_ADD;
        mat.needAlphaBlending = () => true;
        mat.needAlphaTesting = () => false;
        return mat;
    }

    _makeSigilMaterial(name) {
        const mat = new ShaderMaterial(
            name,
            this.scene,
            { vertex: "jetSigil", fragment: "jetSigil" },
            {
                attributes: ["position", "uv"],
                uniforms: [
                    "viewProjection", "world", "uTime", "uIntensity",
                    "uTurboK", "uAlpha", "uCoreColor", "uFlameColor", "uEdgeColor"
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.alphaMode = Constants.ALPHA_ADD;
        mat.needAlphaBlending = () => true;
        mat.needAlphaTesting = () => false;
        return mat;
    }

    _makeRingMaterial(name) {
        const mat = new ShaderMaterial(
            name,
            this.scene,
            { vertex: "jetRing", fragment: "jetRing" },
            {
                attributes: ["position", "uv"],
                uniforms: ["viewProjection", "world", "uScale", "uAlpha", "uColor"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.alphaMode = Constants.ALPHA_ADD;
        mat.needAlphaBlending = () => true;
        mat.needAlphaTesting = () => false;
        return mat;
    }

    /**
     * Simulate and render supersonic ember spark flecks streaming from nozzle exhausts.
     */
    _updateEmberSparks(dt, character, posL, posR, fwdX, fwdZ, rgtX, rgtZ, pal, turboK, visible, justIgnited) {
        // 1. Spark Ejection Controller
        if (justIgnited) {
            // Explosive detonation spark burst
            const burstCount = 22;
            for (let i = 0; i < burstCount; i++) {
                this._spawnEmber(
                    _posCenter.x, _posCenter.y, _posCenter.z,
                    -fwdX, -fwdZ,
                    character, pal, turboK, true
                );
            }
        } else if (visible && turboK > 0.05) {
            const emitRate = 80 + turboK * 220; // 80 to 300 sparks/sec
            this._emberSpawnAccum += dt * emitRate;
            const toSpawn = Math.min(8, Math.floor(this._emberSpawnAccum));
            if (toSpawn > 0) {
                this._emberSpawnAccum -= toSpawn;
                for (let i = 0; i < toSpawn; i++) {
                    const useLeft = (Math.random() < 0.5);
                    const origin = useLeft ? posL : posR;
                    this._spawnEmber(
                        origin.x, origin.y, origin.z,
                        -fwdX, -fwdZ,
                        character, pal, turboK, false
                    );
                }
            }
        }

        // 2. Camera Orientation for Billboarding
        const cam = this.scene.activeCamera;
        if (cam) {
            const v = cam.getViewMatrix();
            _scratchCamRight.set(v.m[0], v.m[4], v.m[8]);
            _scratchCamUp.set(v.m[1], v.m[5], v.m[9]);
            _scratchCamPos.copyFrom(cam.globalPosition || cam.position);
        }

        // 3. Physics Step & Buffer Packing
        let liveCount = 0;
        const dBuf = this._emberDataBuffer;
        const vBuf = this._emberVelBuffer;
        const cBuf = this._emberColorBuffer;

        for (let i = 0; i < EMBER_CONFIG.count; i++) {
            const em = this.embers[i];
            if (!em.active) {
                // Zero scale collapses unused quad vertices
                for (let c = 0; c < 4; c++) {
                    const idx = (i * 4 + c) * 4;
                    dBuf[idx + 3] = 0;
                    cBuf[idx + 3] = 0;
                }
                continue;
            }

            em.age += dt;
            if (em.age >= em.life) {
                em.active = false;
                for (let c = 0; c < 4; c++) {
                    const idx = (i * 4 + c) * 4;
                    dBuf[idx + 3] = 0;
                    cBuf[idx + 3] = 0;
                }
                continue;
            }

            liveCount++;
            const age01 = em.age / em.life;

            // Supersonic drag, micro-gravity, and high-frequency turbulent flutter
            const dragK = Math.exp(-2.5 * dt);
            em.vx = em.vx * dragK + (Math.random() - 0.5) * 8.0 * dt;
            em.vy = (em.vy - 3.2 * dt) * dragK + (Math.random() - 0.5) * 6.0 * dt;
            em.vz = em.vz * dragK + (Math.random() - 0.5) * 8.0 * dt;

            em.x += em.vx * dt;
            em.y += em.vy * dt;
            em.z += em.vz * dt;

            // Pack 4 quad vertices
            for (let c = 0; c < 4; c++) {
                const idx = (i * 4 + c) * 4;
                dBuf[idx] = em.x;
                dBuf[idx + 1] = em.y;
                dBuf[idx + 2] = em.z;
                dBuf[idx + 3] = em.size;

                vBuf[idx] = em.vx;
                vBuf[idx + 1] = em.vy;
                vBuf[idx + 2] = em.vz;
                vBuf[idx + 3] = age01;

                cBuf[idx] = em.r;
                cBuf[idx + 1] = em.g;
                cBuf[idx + 2] = em.b;
                cBuf[idx + 3] = em.a;
            }
        }

        if (liveCount > 0) {
            this.emberMesh.isVisible = true;
            this.emberMesh.updateVerticesData("emberData", dBuf);
            this.emberMesh.updateVerticesData("emberVel", vBuf);
            this.emberMesh.updateVerticesData("emberColor", cBuf);

            this.emberMat.setMatrix("viewProjection", this.scene.getTransformMatrix());
            this.emberMat.setVector3("camRight", _scratchCamRight);
            this.emberMat.setVector3("camUp", _scratchCamUp);
            this.emberMat.setVector3("cameraPos", _scratchCamPos);
        } else {
            this.emberMesh.isVisible = false;
        }
    }

    _spawnEmber(x, y, z, ejectX, ejectZ, character, pal, turboK, isDetonation) {
        let slot = null;
        for (let i = 0; i < EMBER_CONFIG.count; i++) {
            if (!this.embers[i].active) {
                slot = this.embers[i];
                break;
            }
        }
        if (!slot) return;

        slot.active = true;
        slot.age = 0;
        slot.life = isDetonation 
            ? (0.18 + Math.random() * 0.16) 
            : (EMBER_CONFIG.minLife + Math.random() * (EMBER_CONFIG.maxLife - EMBER_CONFIG.minLife));

        slot.x = x + (Math.random() - 0.5) * 0.08;
        slot.y = y + (Math.random() - 0.5) * 0.08;
        slot.z = z + (Math.random() - 0.5) * 0.08;

        const speed = isDetonation
            ? (32.0 + Math.random() * 36.0)
            : (EMBER_CONFIG.ejectSpeedMin + Math.random() * (EMBER_CONFIG.ejectSpeedMax - EMBER_CONFIG.ejectSpeedMin) * (0.8 + turboK * 0.5));

        // Supersonic cone ejection
        const spread = isDetonation ? 0.80 : EMBER_CONFIG.spreadCone;
        const rx = (Math.random() - 0.5) * spread;
        const ry = (Math.random() - 0.5) * spread;
        const rz = (Math.random() - 0.5) * spread;

        const charVx = character.velocity?.x || 0;
        const charVy = character.velocity?.y || 0;
        const charVz = character.velocity?.z || 0;

        slot.vx = (ejectX + rx) * speed + charVx * 0.35;
        slot.vy = ry * speed * 0.5 + charVy * 0.35 + (isDetonation ? 2.2 : 0.6);
        slot.vz = (ejectZ + rz) * speed + charVz * 0.35;

        slot.size = isDetonation 
            ? (0.052 + Math.random() * 0.040)
            : (0.032 + Math.random() * 0.032 * (1.0 + turboK * 0.5));

        // Color blending: mostly hot elemental flame with white-hot core
        const whiteHot = (Math.random() < 0.45);
        if (whiteHot) {
            slot.r = pal.core.r;
            slot.g = pal.core.g;
            slot.b = pal.core.b;
            slot.a = 2.4 + turboK * 1.4;
        } else {
            slot.r = pal.flame.r;
            slot.g = pal.flame.g;
            slot.b = pal.flame.b;
            slot.a = 1.9 + turboK * 1.2;
        }
    }

    _buildEmberMesh(name) {
        const count = EMBER_CONFIG.count;
        const positions = new Float32Array(count * 4 * 3);
        const uvs = new Float32Array(count * 4 * 2);
        const indices = new Uint32Array(count * 6);
        const emberData = new Float32Array(count * 4 * 4);
        const emberVel = new Float32Array(count * 4 * 4);
        const emberColor = new Float32Array(count * 4 * 4);

        const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];
        const UV_CORNERS = [0, 0, 1, 0, 1, 1, 0, 1];

        for (let i = 0; i < count; i++) {
            for (let c = 0; c < 4; c++) {
                const vi = (i * 4 + c);
                const po = vi * 3;
                positions[po] = CORNERS[c * 2];
                positions[po + 1] = CORNERS[c * 2 + 1];
                positions[po + 2] = 0;

                const uo = vi * 2;
                uvs[uo] = UV_CORNERS[c * 2];
                uvs[uo + 1] = UV_CORNERS[c * 2 + 1];
            }
            const b = i * 4;
            const q = i * 6;
            indices[q] = b;
            indices[q + 1] = b + 1;
            indices[q + 2] = b + 2;
            indices[q + 3] = b;
            indices[q + 4] = b + 2;
            indices[q + 5] = b + 3;
        }

        const mesh = new Mesh(name, this.scene);
        const vd = new VertexData();
        vd.positions = positions;
        vd.uvs = uvs;
        vd.indices = indices;
        vd.applyToMesh(mesh, true); // dynamic

        mesh.setVerticesData("emberData", emberData, true, 4);
        mesh.setVerticesData("emberVel", emberVel, true, 4);
        mesh.setVerticesData("emberColor", emberColor, true, 4);

        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.doNotSyncBoundingInfo = true;
        mesh.renderingGroupId = 2;
        return mesh;
    }

    _makeEmberMaterial(name) {
        const mat = new ShaderMaterial(
            name,
            this.scene,
            { vertex: "jetEmber", fragment: "jetEmber" },
            {
                attributes: ["position", "uv", "emberData", "emberVel", "emberColor"],
                uniforms: ["viewProjection", "camRight", "camUp", "cameraPos"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.alphaMode = Constants.ALPHA_ADD;
        mat.disableDepthWrite = true;
        mat.needAlphaBlending = () => true;
        mat.needAlphaTesting = () => false;
        return mat;
    }

    // ══════════════════════════════════════════════════════════════════
    // LIFECYCLE MANAGEMENT
    // ══════════════════════════════════════════════════════════════════

    async warmUp() {
        await whenReady(this.exhaustMat, "jetExhaustMat", [this.trailMesh, false]);
        await whenReady(this.sigilMat, "jetSigilMat", [this.sigilMesh, false]);
        await whenReady(this.emberMat, "jetEmberMat", [this.emberMesh, false]);
    }

    dispose() {
        this.trailMesh?.dispose();
        this.exhaustMat?.dispose();

        this.sigilMesh?.dispose();
        this.sigilMat?.dispose();

        this.nodeMeshL?.dispose();
        this.nodeMeshR?.dispose();
        this.nodeMatL?.dispose();
        this.nodeMatR?.dispose();

        this.emberMesh?.dispose();
        this.emberMat?.dispose();

        for (let i = 0; i < this.ringMeshes.length; i++) {
            this.ringMeshes[i]?.dispose();
            this.ringMats[i]?.dispose();
        }
        this.ringMeshes = [];
        this.ringMats = [];
    }
}
