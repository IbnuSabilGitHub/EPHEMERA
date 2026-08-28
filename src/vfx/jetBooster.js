/**
 * @module jetBooster — 3D Arcane Booster VFX System (WebGPU/WGSL).
 *
 * Implements high-impact 3D supersonic arcane thrusters and stasis runic sigils:
 *  - SACRED LUMBAR SIGIL: Concentric glowing arcane mandala floating behind player's cloak lumbar.
 *  - DUAL STASIS FOCUS NODES: Floating counter-rotating runic stasis rings at nozzle origins.
 *  - SINGLE FLUIDIC CURVED FLAME RIBBON: Single sleek world-space dynamic trailing fire stream
 *    that curves naturally along the player's path and evaporates swiftly behind.
 *  - 12-POINT SACRED SHOCK RINGS: Expanding chromatic Fabry-Pérot interference shockwaves.
 *  - DYNAMIC LIGHT SPILL: Injects luminous thrust glow onto garments and snow.
 *  - ELEMENTAL PALETTE ADAPTATION: Multi-tone arcane spectra (Sol-Flare, Cryo, Void, Verdant, Celestial).
 *
 * Allocation per frame: none (pre-allocated typed arrays and scratch vectors).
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

const NUM_RINGS = 6;
const KNOTS = 24; // Compact 24 spine segments for short, responsive trail
const TRAIL_LIFE = 0.16; // Short, snappy ~0.16s lifetime (rapid clean evaporation)

// Skin palette exhaust color mappings (Magical Arcane Spectra)
const JET_PALETTES = {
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

// Scratch matrices & vectors (zero per-frame allocation)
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
        this._prevTurboK = 0;

        // Shockwave rings pool
        this.rings = [];
        for (let i = 0; i < NUM_RINGS; i++) {
            this.rings.push({
                pos: new Vector3(),
                dir: new Vector3(),
                age: 1.0,
                life: 0.32,
                scale: 0.1,
                active: false,
            });
        }
        this._ringSpawnTimer = 0;

        // ══════════════════════════════════════════════════════════════════
        // 1. Build Single Central World-Space Dynamic Flame Ribbon
        // ══════════════════════════════════════════════════════════════════
        this.trail = this._initTrailData();
        this.trailMesh = this._buildCrossRibbonMesh("jetTrailMesh");
        this.exhaustMat = this._makeExhaustMaterial("jetExhaustMat");

        this.trailMesh.material = this.exhaustMat;
        this.trailMesh.renderingGroupId = 2;

        // ══════════════════════════════════════════════════════════════════
        // 2. Build Lumbar Arcane Sigil & Stasis Focus Nodes
        // ══════════════════════════════════════════════════════════════════
        this.sigilMesh = this._buildDiskMesh("jetSigilMesh", 0.36, 24);
        this.sigilMat = this._makeSigilMaterial("jetSigilMat");
        this.sigilMesh.material = this.sigilMat;
        this.sigilMesh.renderingGroupId = 2;
        this.sigilMesh.isVisible = false;

        this.nodeMeshL = this._buildDiskMesh("jetNodeMeshL", 0.12, 16);
        this.nodeMeshR = this._buildDiskMesh("jetNodeMeshR", 0.12, 16);
        this.nodeMatL = this._makeSigilMaterial("jetNodeMatL");
        this.nodeMatR = this._makeSigilMaterial("jetNodeMatR");
        this.nodeMeshL.material = this.nodeMatL;
        this.nodeMeshR.material = this.nodeMatR;
        this.nodeMeshL.renderingGroupId = 2;
        this.nodeMeshR.renderingGroupId = 2;
        this.nodeMeshL.isVisible = false;
        this.nodeMeshR.isVisible = false;

        // ══════════════════════════════════════════════════════════════════
        // 3. Build Shock Ring Meshes
        // ══════════════════════════════════════════════════════════════════
        this.ringMeshes = [];
        this.ringMats = [];
        for (let i = 0; i < NUM_RINGS; i++) {
            const rMesh = this._buildRingMesh("jetRingMesh_" + i);
            const rMat = this._makeRingMaterial("jetRingMat_" + i);
            rMesh.material = rMat;
            rMesh.renderingGroupId = 2;
            rMesh.isVisible = false;
            this.ringMeshes.push(rMesh);
            this.ringMats.push(rMat);
        }

        this.time = 0;
    }

    _initTrailData() {
        return {
            x: new Float32Array(KNOTS),
            y: new Float32Array(KNOTS),
            z: new Float32Array(KNOTS),
            vx: new Float32Array(KNOTS),
            vy: new Float32Array(KNOTS),
            vz: new Float32Array(KNOTS),
            age: new Float32Array(KNOTS).fill(1.0),
            initialized: false,
            positions: new Float32Array(KNOTS * 4 * 3),
            normals: new Float32Array(KNOTS * 4 * 3),
            uvs: new Float32Array(KNOTS * 4 * 2),
        };
    }

    _buildCrossRibbonMesh(name) {
        const numVerts = KNOTS * 4;
        const positions = new Float32Array(numVerts * 3);
        const normals = new Float32Array(numVerts * 3);
        const uvs = new Float32Array(numVerts * 2);
        const indices = [];

        // Generate static topology (2 quads / 4 triangles per segment)
        for (let i = 0; i < KNOTS; i++) {
            const v = i / (KNOTS - 1);
            const vBase = i * 4;

            // Plane 1: Horizontal (UV: u=0 and u=1)
            uvs[vBase * 2] = 0.0;
            uvs[vBase * 2 + 1] = v;
            uvs[(vBase + 1) * 2] = 1.0;
            uvs[(vBase + 1) * 2 + 1] = v;

            // Plane 2: Vertical (UV: u=0 and u=1)
            uvs[(vBase + 2) * 2] = 0.0;
            uvs[(vBase + 2) * 2 + 1] = v;
            uvs[(vBase + 3) * 2] = 1.0;
            uvs[(vBase + 3) * 2 + 1] = v;
        }

        for (let i = 0; i < KNOTS - 1; i++) {
            const vBase = i * 4;
            const nextBase = (i + 1) * 4;

            // Plane 1 quads
            indices.push(vBase, nextBase, vBase + 1);
            indices.push(vBase + 1, nextBase, nextBase + 1);

            // Plane 2 quads
            indices.push(vBase + 2, nextBase + 2, vBase + 3);
            indices.push(vBase + 3, nextBase + 2, nextBase + 3);
        }

        const vd = new VertexData();
        vd.positions = positions;
        vd.normals = normals;
        vd.uvs = uvs;
        vd.indices = indices;

        const mesh = new Mesh(name, this.scene);
        vd.applyToMesh(mesh, true); // updatable = true
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
        return mesh;
    }

    _buildDiskMesh(name, radius = 0.5, segs = 16) {
        const positions = new Float32Array((segs + 1 + 1) * 3);
        const normals = new Float32Array((segs + 1 + 1) * 3);
        const uvs = new Float32Array((segs + 1 + 1) * 2);
        const indices = [];

        positions[0] = 0;
        positions[1] = 0;
        positions[2] = 0;
        normals[0] = 0;
        normals[1] = 0;
        normals[2] = 1;
        uvs[0] = 0.5;
        uvs[1] = 0.5;

        for (let i = 0; i <= segs; i++) {
            const u = i / segs;
            const angle = u * Math.PI * 2;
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
        const segs = 20;
        const positions = new Float32Array((segs + 1) * 2 * 3);
        const uvs = new Float32Array((segs + 1) * 2 * 2);
        const indices = [];

        for (let i = 0; i <= segs; i++) {
            const u = i / segs;
            const angle = u * Math.PI * 2;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);

            const v0 = i * 2;
            const v1 = i * 2 + 1;

            // Inner circle
            positions[v0 * 3] = cosA * 0.45;
            positions[v0 * 3 + 1] = 0;
            positions[v0 * 3 + 2] = sinA * 0.45;
            uvs[v0 * 2] = cosA * 0.25 + 0.5;
            uvs[v0 * 2 + 1] = sinA * 0.25 + 0.5;

            // Outer circle
            positions[v1 * 3] = cosA * 1.0;
            positions[v1 * 3 + 1] = 0;
            positions[v1 * 3 + 2] = sinA * 1.0;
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
     * Advance Jet Booster simulation, update world-space flame ribbons, and render.
     * @param {number} dt seconds
     * @param {import("../character/controller.js").CharacterController} character
     * @param {import("../core/camera.js").CameraRig} rig
     * @param {import("../terrain/deformation.js").DeformationField} [deformation]
     * @param {import("./particles.js").SprayField} [spray]
     */
    update(dt, character, rig, deformation, spray) {
        if (deformation) this._deformation = deformation;
        this.time += dt;

        const turboK = character.getTurboIntensity ? character.getTurboIntensity() : 0;
        const isSurfing = Boolean(character.surfActive && character.surf > 0.45);
        const isGrounded = character.grounded;

        // Detect sudden ignition burst trigger
        const justIgnited = this._prevTurboK <= 0.05 && turboK > 0.05;
        this._prevTurboK = turboK;

        // Target thrust intensity (rises aggressively, decays smoothly)
        const targetIntensity = (isSurfing && turboK > 0.01) ? (0.70 + turboK * 0.60) : 0.0;
        const rampSpeed = targetIntensity > this.intensity ? 20.0 : 8.0;
        this.intensity = expDamp(this.intensity, targetIntensity, rampSpeed, dt);

        const targetSigil = (isSurfing && turboK > 0.01) ? 0.95 : 0.0;
        this.sigilAlpha = expDamp(this.sigilAlpha, targetSigil, 8.0, dt);

        const visible = this.intensity > 0.005;
        this.trailMesh.isVisible = visible;

        const sigilVisible = this.sigilAlpha > 0.01;
        this.sigilMesh.isVisible = sigilVisible;
        this.nodeMeshL.isVisible = sigilVisible;
        this.nodeMeshR.isVisible = sigilVisible;

        if (!visible && !sigilVisible && this.rings.every(r => !r.active)) return;

        // Get Skin Palette colors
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

        // Waist-level lower-back nozzle positions
        const waistY = character.position.y + 0.78;
        const backOffset = -0.28;
        const nozzleSpan = 0.12;

        const baseX = character.position.x + fwdX * backOffset;
        const baseZ = character.position.z + fwdZ * backOffset;

        _posCenter.set(baseX, waistY, baseZ);
        _posL.set(baseX - rgtX * nozzleSpan, waistY, baseZ - rgtZ * nozzleSpan);
        _posR.set(baseX + rgtX * nozzleSpan, waistY, baseZ + rgtZ * nozzleSpan);

        // Backward ejection vector for flame stream (short, high-velocity)
        const downAngle = 0.22; // ~13 deg
        const pitchRot = Math.PI * 0.5 - pitch - downAngle;
        const ejectSpeed = 10.0 + turboK * 14.0;

        // ══════════════════════════════════════════════════════════════════
        // 2. Solve Single Dynamic World-Space Curved Flame Ribbon
        // ══════════════════════════════════════════════════════════════════
        if (visible) {
            this._updateTrailSpine(this.trail, _posCenter, fwdX, fwdZ, rgtX, rgtZ, carve, ejectSpeed, dt, turboK);
            this._generateRibbonMesh(this.trail, this.trailMesh, turboK);

            const camPos = rig && rig.camera ? rig.camera.position : new Vector3(0, 5, -10);

            this.exhaustMat.setFloat("uTime", this.time);
            this.exhaustMat.setFloat("uIntensity", this.intensity);
            this.exhaustMat.setFloat("uTurboK", turboK);
            this.exhaustMat.setColor3("uCoreColor", pal.core);
            this.exhaustMat.setColor3("uFlameColor", pal.flame);
            this.exhaustMat.setColor3("uEdgeColor", pal.edge);
            this.exhaustMat.setVector3("cameraPos", camPos);
        }

        // ══════════════════════════════════════════════════════════════════
        // 3. Compose Lumbar Arcane Sigil with Centrifugal Banking
        // ══════════════════════════════════════════════════════════════════
        if (sigilVisible) {
            // Dynamic centrifugal banking & spring response when turning/carving
            const targetSigilRoll = -roll * 0.70 - carve * 0.45;
            this.sigilRoll = expDamp(this.sigilRoll || 0, targetSigilRoll, 14.0, dt);

            // Centrifugal slip drift: sigil shifts slightly outward during hard cornering
            const carveDrift = carve * 0.10;
            const sigilY = character.position.y + 0.88;
            const sigilBack = -0.36;
            const sigilX = character.position.x + fwdX * sigilBack - rgtX * carveDrift;
            const sigilZ = character.position.z + fwdZ * sigilBack - rgtZ * carveDrift;

            // Facing backward outward from spine with responsive banking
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

            // Stasis Nodes: placed at nozzle origins perpendicular to exhaust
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
            this.nodeMatR.setFloat("uTime", this.time + 1.57);
            this.nodeMatR.setFloat("uIntensity", Math.max(0.2, this.intensity));
            this.nodeMatR.setFloat("uTurboK", turboK);
            this.nodeMatR.setFloat("uAlpha", this.sigilAlpha);
            this.nodeMatR.setColor3("uCoreColor", pal.core);
            this.nodeMatR.setColor3("uFlameColor", pal.flame);
            this.nodeMatR.setColor3("uEdgeColor", pal.edge);
        }

        // ══════════════════════════════════════════════════════════════════
        // 4. Update Supersonic Shock Rings Pool
        // ══════════════════════════════════════════════════════════════════
        if (turboK > 0.20 && this.intensity > 0.45) {
            this._ringSpawnTimer -= dt;
            if (this._ringSpawnTimer <= 0) {
                this._spawnRing(_posCenter, fwdX, fwdZ, turboK);
                this._ringSpawnTimer = Math.max(0.06, 0.14 - turboK * 0.06);
            }
        }

        for (let i = 0; i < NUM_RINGS; i++) {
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

        // ══════════════════════════════════════════════════════════════════
        // 5. Dynamic Arcane Thrust Light Spill
        // ══════════════════════════════════════════════════════════════════
        if (this.spells && this.spells.lights && this.intensity > 0.08) {
            const midX = _posCenter.x - fwdX * 0.5;
            const midY = waistY - 0.2;
            const midZ = _posCenter.z - fwdZ * 0.5;
            const lightRadius = 3.5 + turboK * 4.5;
            const lightGain = this.intensity * (2.2 + turboK * 2.8);
            this.spells.lights.add(midX, midY, midZ, lightRadius, pal.flame.r, pal.flame.g, pal.flame.b, lightGain);
        }

        // ══════════════════════════════════════════════════════════════════
        // 6. Terrain Scorch Trench & Explosive Particle Dust Blast
        // ══════════════════════════════════════════════════════════════════
        const iceFactor = character.iceFactor || 0;
        const snowWeight = Math.max(0, 1.0 - iceFactor * 1.2);
        const onIce = iceFactor > 0.25;

        // A. Sudden Ignition Shockwave Blast (Instant Detonation)
        if (justIgnited && isGrounded) {
            const blastX = character.position.x - fwdX * 0.70;
            const blastZ = character.position.z - fwdZ * 0.70;

            // Stamp blast crater (deep on snow, subtle micro-fracture score on solid ice)
            if (deformation) {
                const blastDepth = 0.18 * snowWeight + 0.012 * iceFactor;
                const blastBerm = 0.10 * snowWeight; // Zero berm displacement on solid ice
                const blastRadius = 1.10 * snowWeight + 0.30 * iceFactor;
                const blastElong = 1.3 * snowWeight + 2.5 * iceFactor;
                deformation.brush(blastX, blastZ, blastRadius, blastDepth, blastBerm, 0.95, 1.0, facing, blastElong, onIce ? 0.08 : 0.40);
            }

            // Radial explosive shockwave particles
            if (spray) {
                if (!onIce) {
                    // Powder snow shockwave ring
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
                } else {
                    // Crisp, subtle ice crystal spark shatter on frozen ice
                    if (spray.emitIceSparks) {
                        spray.emitIceSparks(blastX, character.position.y + 0.06, blastZ, -fwdX * 4.0, 1.2, -fwdZ * 4.0, 12, 1.3);
                    }
                }
            }
        }

        // B. Continuous Thermal Snow Trench & Billowing Dust/Steam While Active
        if (visible && isGrounded && isSurfing) {
            const scorchDist = 0.60 + turboK * 0.35;
            const scorchX = character.position.x - fwdX * scorchDist;
            const scorchZ = character.position.z - fwdZ * scorchDist;

            // Paint thermal melt line into deformation field:
            // - Deep trench with snow berms on soft snow
            // - Ultra-fine razor thermal skate incision on hard ice (no giant gouges or berms)
            if (deformation) {
                const trenchRadius = (0.42 + turboK * 0.28) * snowWeight + (0.05 + turboK * 0.03) * iceFactor;
                const trenchDepth = (0.070 + turboK * 0.085) * snowWeight + (0.008 + turboK * 0.008) * iceFactor;
                const trenchBerm = (0.045 + turboK * 0.055) * snowWeight; // Solid ice never displaces berms
                const trenchElong = (2.0 + turboK * 1.5) * snowWeight + (5.0 + turboK * 2.0) * iceFactor;
                deformation.brush(scorchX, scorchZ, trenchRadius, trenchDepth, trenchBerm, 0.95, 1.0, facing, trenchElong, onIce ? 0.05 : 0.25);
            }

            // Particle emission from ground impact:
            if (spray) {
                // Powder puffs only generated when snow is present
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

                // Sharp ice blade sparks on ice
                if (onIce && spray.emitIceSparks) {
                    const sparkCount = (Math.abs(carve) > 0.20) ? 3 : 1;
                    spray.emitIceSparks(scorchX, character.position.y + 0.05, scorchZ, -fwdX * 7.0, 0.9, -fwdZ * 7.0, sparkCount, 1.1);
                }
            }
        }
    }

    _updateTrailSpine(trail, nozzlePos, fwdX, fwdZ, rgtX, rgtZ, carve, ejectSpeed, dt, turboK) {
        if (!trail.initialized) {
            for (let i = 0; i < KNOTS; i++) {
                trail.x[i] = nozzlePos.x - fwdX * (i * 0.04);
                trail.y[i] = nozzlePos.y;
                trail.z[i] = nozzlePos.z - fwdZ * (i * 0.04);
                trail.vx[i] = -fwdX * ejectSpeed;
                trail.vy[i] = -0.10;
                trail.vz[i] = -fwdZ * ejectSpeed;
                trail.age[i] = (i / (KNOTS - 1)) * TRAIL_LIFE;
            }
            trail.initialized = true;
            return;
        }

        // Shift older knots along the spine
        for (let i = KNOTS - 1; i >= 1; i--) {
            trail.x[i] = trail.x[i - 1];
            trail.y[i] = trail.y[i - 1];
            trail.z[i] = trail.z[i - 1];
            trail.vx[i] = trail.vx[i - 1];
            trail.vy[i] = trail.vy[i - 1];
            trail.vz[i] = trail.vz[i - 1];
            trail.age[i] = trail.age[i - 1] + dt;

            // Apply inertia and slight downward drift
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
        const pos = trail.positions;
        const norm = trail.normals;
        const baseRadius = 0.052 + turboK * 0.055;

        for (let i = 0; i < KNOTS; i++) {
            const v = i / (KNOTS - 1);
            const px = trail.x[i];
            const py = trail.y[i];
            const pz = trail.z[i];

            // Compute tangent along trail
            let tx, ty, tz;
            if (i < KNOTS - 1) {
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
            const age01 = Math.min(1.0, trail.age[i] / TRAIL_LIFE);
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
        for (let i = 0; i < NUM_RINGS; i++) {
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

    async warmUp() {
        const meshes = [
            this.trailMesh,
            this.sigilMesh, this.nodeMeshL, this.nodeMeshR,
            ...this.ringMeshes,
        ];
        await whenReady(this.exhaustMat, "jetExhaustMat", [this.trailMesh, false]);
        await whenReady(this.sigilMat, "jetSigilMat", [this.sigilMesh, false]);
    }

    dispose() {
        if (this.trailMesh) this.trailMesh.dispose();
        if (this.exhaustMat) this.exhaustMat.dispose();

        if (this.sigilMesh) this.sigilMesh.dispose();
        if (this.sigilMat) this.sigilMat.dispose();

        if (this.nodeMeshL) this.nodeMeshL.dispose();
        if (this.nodeMeshR) this.nodeMeshR.dispose();
        if (this.nodeMatL) this.nodeMatL.dispose();
        if (this.nodeMatR) this.nodeMatR.dispose();

        for (let i = 0; i < NUM_RINGS; i++) {
            if (this.ringMeshes[i]) this.ringMeshes[i].dispose();
            if (this.ringMats[i]) this.ringMats[i].dispose();
        }
        this.ringMeshes = [];
        this.ringMats = [];
    }
}
