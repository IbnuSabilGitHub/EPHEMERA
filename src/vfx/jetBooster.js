/**
 * @module jetBooster — 3D Jet Booster VFX System (WebGPU/WGSL).
 *
 * Implements high-impact 3D supersonic thruster plumes mounted behind the character:
 *  - DUAL THRUSTER CONES: Tapered plasma exhaust cones with dynamic length & radius scaling.
 *  - SUPERSONIC MACH DIAMONDS: Concentric compression shock disks strobing at 30-50Hz.
 *  - TURBULENT FLUTTER: High-frequency procedural exhaust flutter and heat shimmering.
 *  - SHOCKWAVE EXPANSION RINGS: Periodic supersonic shock rings trailing behind the character.
 *  - DYNAMIC LIGHT SPILL: Injects luminous thrust glow onto character garments and snow.
 *  - SKIN PALETTE ADAPTATION: Exhaust colors automatically adapt to character skin (Ice, Fire, Void, Nature, Gold).
 *
 * Allocation per frame: none (pre-allocated matrices and scratch vectors).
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

// Skin palette exhaust color mappings
const JET_PALETTES = {
    ice: {
        core: new Color3(0.92, 0.98, 1.0),
        flame: new Color3(0.22, 0.72, 1.0),
        edge: new Color3(0.48, 0.28, 0.95),
    },
    fire: {
        core: new Color3(1.0, 0.96, 0.85),
        flame: new Color3(1.0, 0.45, 0.08),
        edge: new Color3(0.85, 0.08, 0.12),
    },
    void: {
        core: new Color3(0.96, 0.88, 1.0),
        flame: new Color3(0.68, 0.18, 0.95),
        edge: new Color3(0.22, 0.04, 0.45),
    },
    nature: {
        core: new Color3(0.92, 1.0, 0.88),
        flame: new Color3(0.20, 0.88, 0.42),
        edge: new Color3(0.10, 0.45, 0.22),
    },
    gold: {
        core: new Color3(1.0, 0.98, 0.85),
        flame: new Color3(1.0, 0.78, 0.22),
        edge: new Color3(0.88, 0.52, 0.08),
    },
};

// Scratch matrices & vectors (zero per-frame allocation)
const _worldLeft = new Matrix();
const _worldRight = new Matrix();
const _worldRing = new Matrix();
const _posL = new Vector3();
const _posR = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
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
        this.flameLength = 0.4;
        this.flameRadius = 0.08;

        // Shockwave rings pool
        this.rings = [];
        for (let i = 0; i < NUM_RINGS; i++) {
            this.rings.push({
                pos: new Vector3(),
                dir: new Vector3(),
                age: 1.0,
                life: 0.35,
                scale: 0.1,
                active: false,
            });
        }
        this._ringSpawnTimer = 0;

        // 1. Build Left & Right Exhaust Plume Meshes
        this.coneMeshLeft = this._buildConeMesh("jetConeL");
        this.coneMeshRight = this._buildConeMesh("jetConeR");

        this.exhaustMatLeft = this._makeExhaustMaterial("jetExhaustMatL");
        this.exhaustMatRight = this._makeExhaustMaterial("jetExhaustMatR");

        this.coneMeshLeft.material = this.exhaustMatLeft;
        this.coneMeshRight.material = this.exhaustMatRight;

        this.coneMeshLeft.renderingGroupId = 2;
        this.coneMeshRight.renderingGroupId = 2;

        // 2. Build Shock Ring Meshes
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

    _buildConeMesh(name) {
        const segs = 16;
        const hSegs = 8;
        const cols = segs + 1;
        const rows = hSegs + 1;

        const positions = new Float32Array(cols * rows * 3);
        const normals = new Float32Array(cols * rows * 3);
        const uvs = new Float32Array(cols * rows * 2);
        const indices = [];

        for (let r = 0; r <= hSegs; r++) {
            const v = r / hSegs; // 0 at nozzle, 1 at tip
            const y = -v; // points down -Y in local space
            for (let c = 0; c <= segs; c++) {
                const u = c / segs;
                const angle = u * Math.PI * 2;
                const cosA = Math.cos(angle);
                const sinA = Math.sin(angle);

                const vi = r * cols + c;
                positions[vi * 3] = cosA;
                positions[vi * 3 + 1] = y;
                positions[vi * 3 + 2] = sinA;

                normals[vi * 3] = cosA;
                normals[vi * 3 + 1] = 0;
                normals[vi * 3 + 2] = sinA;

                uvs[vi * 2] = u;
                uvs[vi * 2 + 1] = v;
            }
        }

        for (let r = 0; r < hSegs; r++) {
            for (let c = 0; c < segs; c++) {
                const a = r * cols + c;
                const b = (r + 1) * cols + c;
                indices.push(a, b, a + 1);
                indices.push(b, b + 1, a + 1);
            }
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
                    "viewProjection", "world", "uLength", "uRadius",
                    "uTime", "uIntensity", "uFlutter", "uTurboK",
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
     * Advance Jet Booster simulation, update positions, and render plumes.
     * @param {number} dt seconds
     * @param {import("../character/controller.js").CharacterController} character
     * @param {import("../core/camera.js").CameraRig} rig
     */
    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} character
     * @param {import("../core/camera.js").CameraRig} rig
     * @param {import("../terrain/deformation.js").DeformationField} [deformation]
     */
    update(dt, character, rig, deformation) {
        if (deformation) this._deformation = deformation;
        this.time += dt;

        const turboK = character.getTurboIntensity ? character.getTurboIntensity() : 0;
        const isSurfing = character.surf > 0.3;
        const isGrounded = character.grounded;

        // Target visual intensity:
        // - In Jet Turbo: 1.0 (blazing plasma!)
        // - While regular surfing / idle: 0.0 (extinguished for maximum ignition contrast)
        const targetIntensity = (isSurfing && turboK > 0.01) ? (0.35 + turboK * 0.65) : 0.0;
        this.intensity = expDamp(this.intensity, targetIntensity, turboK > 0.01 ? 16.0 : 8.0, dt);

        const visible = this.intensity > 0.02;
        this.coneMeshLeft.isVisible = visible;
        this.coneMeshRight.isVisible = visible;

        if (!visible && this.rings.every(r => !r.active)) return;

        // Dynamic length and radius scaling
        const targetLength = isSurfing ? (0.45 + turboK * 2.2 + character.speed01 * 0.35) : 0.05;
        const targetRadius = 0.075 + turboK * 0.12;

        this.flameLength = expDamp(this.flameLength, targetLength, 12.0, dt);
        this.flameRadius = expDamp(this.flameRadius, targetRadius, 10.0, dt);

        // Get Skin Palette colors
        const skinName = S.characterSkin || "ice";
        const pal = JET_PALETTES[skinName] || JET_PALETTES.ice;

        // ══════════════════════════════════════════════════════════════════
        // 1. Calculate Thruster World Positions (Waist / Lower Back Mounting)
        // ══════════════════════════════════════════════════════════════════
        const facing = character.facing;
        const pitch = (character.pitch || 0) + (character.getRecoilKick ? character.getRecoilKick() * -0.32 : 0);
        const roll = character.lean ? character.lean * 0.25 : 0;

        const fwdX = Math.sin(facing);
        const fwdZ = Math.cos(facing);
        const rgtX = Math.cos(facing);
        const rgtZ = -Math.sin(facing);

        // Position: waist height (~0.76m), mounted slightly behind the back (-0.18m)
        const waistY = character.position.y + 0.74;
        const backOffset = -0.16;
        const nozzleSpan = 0.14; // half distance between dual thrusters

        const baseX = character.position.x + fwdX * backOffset;
        const baseZ = character.position.z + fwdZ * backOffset;

        _posL.set(baseX - rgtX * nozzleSpan, waistY, baseZ - rgtZ * nozzleSpan);
        _posR.set(baseX + rgtX * nozzleSpan, waistY, baseZ + rgtZ * nozzleSpan);

        // Jet blast direction: pointing backward along facing and slightly down (-14deg)
        const downAngle = 0.24; // rad (~14 deg)
        // Construct exhaust orientation: Local -Y aligns with exhaust stream
        // Rotation: Yaw around Y, Pitch around X, Roll around Z
        const cosP = Math.cos(pitch + downAngle);
        const sinP = Math.sin(pitch + downAngle);

        // Compose local transform matrix for Left and Right thruster cones
        const pitchRot = Math.PI * 0.5 - pitch - downAngle;
        Matrix.RotationYawPitchRollToRef(facing, pitchRot, roll, _rotMat);
        Matrix.ScalingToRef(1.0, 1.0, 1.0, _scaleMat);

        Matrix.TranslationToRef(_posL.x, _posL.y, _posL.z, _transMat);
        _scaleMat.multiplyToRef(_rotMat, _worldLeft);
        _worldLeft.multiplyToRef(_transMat, _worldLeft);

        Matrix.TranslationToRef(_posR.x, _posR.y, _posR.z, _transMat);
        _scaleMat.multiplyToRef(_rotMat, _worldRight);
        _worldRight.multiplyToRef(_transMat, _worldRight);

        // ══════════════════════════════════════════════════════════════════
        // 2. Update Exhaust Plume Materials & Uniforms
        // ══════════════════════════════════════════════════════════════════
        const flutter = 0.15 + turboK * 0.85;

        this._updateMatUniforms(this.exhaustMatLeft, _worldLeft, this.flameLength, this.flameRadius, flutter, turboK, pal, rig);
        this._updateMatUniforms(this.exhaustMatRight, _worldRight, this.flameLength, this.flameRadius, flutter, turboK, pal, rig);

        // ══════════════════════════════════════════════════════════════════
        // 3. Supersonic Shockwave Rings Update & Spawning
        // ══════════════════════════════════════════════════════════════════
        if (turboK > 0.25 && isSurfing) {
            this._ringSpawnTimer -= dt;
            if (this._ringSpawnTimer <= 0) {
                this._spawnShockRing(baseX, waistY, baseZ, -fwdX, -fwdZ);
                this._ringSpawnTimer = 0.08 / Math.max(0.3, turboK);
            }
        }

        // Update active rings
        for (let i = 0; i < NUM_RINGS; i++) {
            const r = this.rings[i];
            const rMesh = this.ringMeshes[i];
            const rMat = this.ringMats[i];

            if (r.active) {
                r.age += dt;
                const progress = r.age / r.life;
                if (progress >= 1.0) {
                    r.active = false;
                    rMesh.isVisible = false;
                } else {
                    rMesh.isVisible = true;
                    // Propagate ring backward along exhaust vector
                    r.pos.x += r.dir.x * dt * 16.0;
                    r.pos.z += r.dir.z * dt * 16.0;
                    // Explosive ease-out expansion: rapid initial burst from nozzle, decelerating outward
                    const burstScale = Math.pow(progress, 0.62);
                    r.scale = 0.16 + burstScale * (1.5 + turboK * 0.9);

                    const alpha = Math.sin(progress * Math.PI) * (0.65 + turboK * 0.45);

                    Matrix.RotationYawPitchRollToRef(facing, pitchRot, roll, _rotMat);
                    Matrix.TranslationToRef(r.pos.x, r.pos.y, r.pos.z, _transMat);
                    _rotMat.multiplyToRef(_transMat, _worldRing);

                    rMat.setMatrix("world", _worldRing);
                    rMat.setFloat("uScale", r.scale);
                    rMat.setFloat("uAlpha", alpha);
                    rMat.setColor3("uColor", pal.flame);
                }
            } else {
                rMesh.isVisible = false;
            }
        }

        // ══════════════════════════════════════════════════════════════════
        // 4. Dynamic Point Light Spill (Subsurface glow on snow & robe)
        // ══════════════════════════════════════════════════════════════════
        if (this.spells && this.spells.lights && this.intensity > 0.08) {
            const lightColor = pal.flame;
            const lightRadius = 2.5 + turboK * 3.5;
            const lightIntensity = this.intensity * (8.0 + turboK * 16.0);

            // Place dynamic thruster light at midpoint between dual nozzles
            const midX = baseX;
            const midY = waistY - 0.15;
            const midZ = baseZ;

            this.spells.lights.add(midX, midY, midZ, lightRadius, lightColor.r, lightColor.g, lightColor.b, lightIntensity);
        }

        // ══════════════════════════════════════════════════════════════════
        // 5. Environmental Snow Blast
        //
        // The plasma exhaust at several thousand Kelvin instantly compresses
        // and partially vitrifies the snowpack underneath. We paint this into
        // the deformation buffer as a high-compression, partially-glazed
        // elongated ellipse pointing backward along the exhaust vector.
        //
        // Channels written:
        //   B (compression) — denser, darker, tigher specular
        //   A (ice)         — partially refrozen, specular and smooth
        //   R (depression)  — slight crater from pressure wave
        //   G (berm)        — minor displaced rim around crater
        // ══════════════════════════════════════════════════════════════════
        if (this._deformation && turboK > 0.05 && isGrounded) {
            // Blast footprint scales with throttle. At min turbo: subtle 0.9 m
            // compressed patch. At max: a 2.2 m × 5.5 m glazed channel.
            const blastRadius   = 0.9  + turboK * 1.3;   // 0.9 → 2.2 m
            const blastDepth    = 0.010 + turboK * 0.030; // 1 → 4 cm depression
            const blastBerm     = 0.005 + turboK * 0.012; // slight raised rim
            const blastComp     = 0.50 + turboK * 0.50;   // 0.5 → 1.0 compression
            const blastIce      = 0.12 + turboK * 0.45;   // 0.12 → 0.57 ice glaze
            const blastElongate = 2.2  + turboK * 1.5;   // 2.2 → 3.7× elongation
            const blastEdge     = 0.35;                   // medium soft rim
            // Blast centre: half a metre behind nozzle, at ground level
            const blastX = baseX - fwdX * 0.5;
            const blastZ = baseZ - fwdZ * 0.5;
            // Yaw points into the exhaust stream (backward along facing)
            const blastYaw = facing + Math.PI;

            this._deformation.brush(
                blastX, blastZ,
                blastRadius, blastDepth, blastBerm,
                blastComp, blastIce,
                blastYaw, blastElongate, blastEdge
            );
        }
    }

    _updateMatUniforms(mat, worldMatrix, length, radius, flutter, turboK, pal, rig) {
        mat.setMatrix("world", worldMatrix);
        mat.setFloat("uLength", length);
        mat.setFloat("uRadius", radius);
        mat.setFloat("uTime", this.time);
        mat.setFloat("uIntensity", this.intensity);
        mat.setFloat("uFlutter", flutter);
        mat.setFloat("uTurboK", turboK);   // drives tip-whip amplitude in vertex shader
        mat.setColor3("uCoreColor", pal.core);
        mat.setColor3("uFlameColor", pal.flame);
        mat.setColor3("uEdgeColor", pal.edge);
        if (rig && rig.camera) {
            mat.setVector3("cameraPos", rig.camera.position);
        }
    }

    _spawnShockRing(x, y, z, dirX, dirZ) {
        for (let i = 0; i < NUM_RINGS; i++) {
            const r = this.rings[i];
            if (!r.active) {
                r.active = true;
                r.pos.set(x, y, z);
                r.dir.set(dirX, 0, dirZ).normalize();
                r.age = 0;
                r.life = 0.28;
                r.scale = 0.2;
                break;
            }
        }
    }

    async warmUp() {
        await whenReady(this.exhaustMatLeft, "jetExhaustLeft", [this.coneMeshLeft, false]);
        await whenReady(this.exhaustMatRight, "jetExhaustRight", [this.coneMeshRight, false]);
        for (let i = 0; i < NUM_RINGS; i++) {
            await whenReady(this.ringMats[i], "jetRing_" + i, [this.ringMeshes[i], false]);
        }
    }

    dispose() {
        this.coneMeshLeft.dispose();
        this.coneMeshRight.dispose();
        this.exhaustMatLeft.dispose();
        this.exhaustMatRight.dispose();
        for (let i = 0; i < NUM_RINGS; i++) {
            this.ringMeshes[i].dispose();
            this.ringMats[i].dispose();
        }
    }
}
