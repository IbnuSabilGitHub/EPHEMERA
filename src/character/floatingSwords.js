/**
 * @module floatingSwords — AAA Procedural Floating Golden Swords Accessory (Sacred Blades Array).
 *
 * Modeled accurately after the user reference image:
 *  - 6 Symmetrical Astral Golden Blades arranged in a tiered celestial wing arc behind the back.
 *  - High-definition 3D diamond faceting: raised central spine ridge, stepped chevron wings
 *    (lateral diamond barbs), apex diamond finial, and razor-sharp needle tip.
 *  - PBR Noble Gold WebGPU WGSL Material with complex metallic reflectance, GGX specular glints,
 *    and Sky LUT environment reflections (non-flat, multi-toned gold).
 *  - Pulsating Holy Core luminescence, runic spine veins, and ethereal celestial rim Fresnel halo.
 *  - True Floating & Hovering Physics:
 *      * Multi-frequency harmonic idle hover (vertical breathing bob, lateral drift, depth sway).
 *      * Inertial spring-damper lag (expDamp) following character running, jumping, and surfing.
 *      * Dynamic aerodynamic banking tilt when carving or turning.
 *  - Sparkling Golden Stardust & Divine Flare Particles (64 motes) drifting from blade tips.
 *  - Soft golden point light pool emission behind character.
 *  - Zero-Allocation Render Loop.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";
import { S } from "../core/settings.js";
import { B_CHEST } from "./figure.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { expDamp } from "../core/mathUtils.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { Constants } from "@babylonjs/core/Engines/constants";

const SWORD_COUNT = 6;
const MAX_MOTES = 72;
const CHAR_CASCADES = 2;

// ------------------------------------------------------- module-scope scratch
const _scratchVec = new Vector3();
const _scratchCamRight = new Vector3(1, 0, 0);
const _scratchCamUp = new Vector3(0, 1, 0);
const _scratchCamPos = new Vector3();
const _scratchSplits = new Vector4(0, 0, 0, 0);
const _scratchLag = new Vector3(0, 0, 0);
const _scratchTilt = new Vector3(0, 0, 0);
const _scratchAero = new Vector4(1, 0, 0, 0);

// Rest configuration for the 6 blades in bind space (relative to chest bone B_CHEST = 2 at 0, 1.26, 0)
const BLADE_CONFIGS = [
    // 0: Outer Left
    { cx: -0.44, cy: 1.30, cz: -0.29, roll:  0.44, yaw:  0.18, pitch: 0.05 },
    // 1: Mid Left
    { cx: -0.28, cy: 1.38, cz: -0.32, roll:  0.24, yaw:  0.10, pitch: 0.04 },
    // 2: Inner Left
    { cx: -0.11, cy: 1.45, cz: -0.34, roll:  0.07, yaw:  0.03, pitch: 0.02 },
    // 3: Inner Right
    { cx:  0.11, cy: 1.45, cz: -0.34, roll: -0.07, yaw: -0.03, pitch: 0.02 },
    // 4: Mid Right
    { cx:  0.28, cy: 1.38, cz: -0.32, roll: -0.24, yaw: -0.10, pitch: 0.04 },
    // 5: Outer Right
    { cx:  0.44, cy: 1.30, cz: -0.29, roll: -0.44, yaw: -0.18, pitch: 0.05 },
];

function rotX(x, y, z, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [x, c * y - s * z, s * y + c * z];
}
function rotY(x, y, z, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c * x + s * z, y, -s * x + c * z];
}
function rotZ(x, y, z, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [c * x - s * y, s * x + c * y, z];
}

function xform(x, y, z, pitch, yaw, roll, cx, cy, cz) {
    let [x1, y1, z1] = rotX(x, y, z, pitch);
    let [x2, y2, z2] = rotY(x1, y1, z1, yaw);
    let [x3, y3, z3] = rotZ(x2, y2, z2, roll);
    return [x3 + cx, y3 + cy, z3 + cz];
}

function normalize3(vx, vy, vz) {
    const l = Math.hypot(vx, vy, vz) || 1;
    return [vx / l, vy / l, vz / l];
}

function xformDir(nx, ny, nz, pitch, yaw, roll) {
    let [x1, y1, z1] = rotX(nx, ny, nz, pitch);
    let [x2, y2, z2] = rotY(x1, y1, z1, yaw);
    let [x3, y3, z3] = rotZ(x2, y2, z2, roll);
    return normalize3(x3, y3, z3);
}

export class FloatingSwords {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     * @param {import("@babylonjs/core/Materials/Textures/rawTexture").RawTexture} charTex
     * @param {import("./figure.js").Figure} figure
     */
    constructor(scene, sky, shadows, charTex, figure) {
        this.scene = scene;
        this.sky = sky;
        this.shadows = shadows;
        this.charTex = charTex;
        this.figure = figure;

        this._visible = true;
        this._time = 0;

        // Inertial spring-damper state
        this._lagX = 0;
        this._lagY = 0;
        this._lagZ = 0;

        this._pitch = 0;
        this._roll = 0;
        this._yaw = 0;

        // Aerodynamic wing state (Surfing, Drift & Airborne dynamics)
        this._spanScale = 1.0;
        this._sweepBack = 0.0;
        this._elevation = 0.0;
        this._flutter = 0.0;
        this._landingShock = 0.0;
        this._glowMultiplier = 1.0;

        // ---- 1. Build Procedural Geometry ---------------------------------
        this.mesh = this._buildSwordsMesh(scene);
        this.mesh.renderingGroupId = 1;

        // ---- 2. Build Shader Materials -------------------------------------
        this.material = this._makeSwordsMaterial();
        this.mesh.material = this.material;

        // ---- 3. Shadow Depth Materials -------------------------------------
        this._depthMats = [];
        shadows.registerCaster(
            this.mesh, (c) => this._makeDepthMaterial(c), CHAR_CASCADES
        );

        // ---- 4. Particle Sparkle Field -------------------------------------
        this._initParticles(scene);

        this.triangles = this.mesh.metadata.triangles;
    }

    /**
     * Builds the 6 faceted golden blades matching the reference image.
     */
    _buildSwordsMesh(scene) {
        const pos = [];
        const nrm = [];
        const uv = [];
        const aux = []; // (x: spineDist, y: height01, z: seed, w: bladeIdx)
        const bi = [];
        const bw = [];
        const idx = [];

        this.bladeTipPositions = [];

        function addVert(px, py, pz, nx, ny, nz, u, v, spineDist, h01, seed, bladeIdx) {
            const vi = pos.length / 3;
            pos.push(px, py, pz);
            nrm.push(nx, ny, nz);
            uv.push(u, v);
            aux.push(spineDist, h01, seed, bladeIdx);
            bi.push(B_CHEST, 0, 0, 0);
            bw.push(1.0, 0, 0, 0);
            return vi;
        }

        function addQuad(a, b, c, d) {
            idx.push(a, b, c, a, c, d);
        }


        // Longitudinal profile stations along the sword body (total length ~0.88m, +37.5% longer, +35% wider)
        // [y, halfWidth, halfThickness]
        const STATIONS = [
            [ 0.440, 0.001, 0.001], // 0: Top Apex Tip
            [ 0.385, 0.029, 0.012], // 1: Top Diamond Finial widest
            [ 0.345, 0.020, 0.009], // 2: Neck Waist Cinch
            [ 0.275, 0.035, 0.013], // 3: Wing Upper Ramp
            [ 0.205, 0.062, 0.017], // 4: Wing Outer Peak (Stepped Chevron Barb)
            [ 0.150, 0.035, 0.013], // 5: Wing Notch Return
            [ 0.040, 0.038, 0.012], // 6: Upper Blade Body
            [-0.110, 0.031, 0.010], // 7: Mid Blade Body
            [-0.250, 0.023, 0.008], // 8: Lower Blade Body
            [-0.370, 0.013, 0.005], // 9: Pre-tip Needle Taper
            [-0.440, 0.001, 0.001], // 10: Bottom Needle Tip
        ];

        // 8 points around diamond-chamfer perimeter
        // [unitX, unitZ, spineDistFactor]
        const PERIMETER = [
            [ 0.00,  1.00, 0.00], // 0: Front spine ridge
            [ 0.82,  0.35, 0.55], // 1: Front-Right bevel
            [ 1.00,  0.00, 1.00], // 2: Right razor cutting edge
            [ 0.82, -0.35, 0.55], // 3: Back-Right bevel
            [ 0.00, -1.00, 0.00], // 4: Back spine ridge
            [-0.82, -0.35, 0.55], // 5: Back-Left bevel
            [-1.00,  0.00, 1.00], // 6: Left razor cutting edge
            [-0.82,  0.35, 0.55], // 7: Front-Left bevel
        ];



        for (let bIdx = 0; bIdx < SWORD_COUNT; bIdx++) {
            const cfg = BLADE_CONFIGS[bIdx];
            const seed = bIdx * 17.3;

            // Store tip, wing, and spine world/bind spawn points for particles
            const [topX, topY, topZ] = xform(0, 0.44, 0, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);
            const [botX, botY, botZ] = xform(0, -0.44, 0, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);
            const [wingLX, wingLY, wingLZ] = xform(-0.062, 0.205, 0, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);
            const [wingRX, wingRY, wingRZ] = xform( 0.062, 0.205, 0, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);
            const [spineMidX, spineMidY, spineMidZ] = xform(0, 0.06, 0.012, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);
            const [spineLowX, spineLowY, spineLowZ] = xform(0, -0.18, 0.010, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);

            this.bladeTipPositions.push(
                new Vector3(topX, topY, topZ),
                new Vector3(botX, botY, botZ),
                new Vector3(wingLX, wingLY, wingLZ),
                new Vector3(wingRX, wingRY, wingRZ),
                new Vector3(spineMidX, spineMidY, spineMidZ),
                new Vector3(spineLowX, spineLowY, spineLowZ)
            );

            // Build rings of vertices for this blade
            const rings = [];
            for (let sIdx = 0; sIdx < STATIONS.length; sIdx++) {
                const [sy, hw, ht] = STATIONS[sIdx];
                const h01 = (sy + 0.44) / 0.88; // 0 at bottom, 1 at top
                const ringVerts = [];

                for (let pIdx = 0; pIdx < PERIMETER.length; pIdx++) {
                    const [ux, uz, spineDist] = PERIMETER[pIdx];
                    const lx = ux * hw;
                    const ly = sy;
                    const lz = uz * ht;

                    // Compute clean facet normal in local space
                    const [lnx, lny, lnz] = normalize3(ux, 0.12 * Math.sign(sy), uz);

                    // Transform to bind-space world coordinates
                    const [wx, wy, wz] = xform(lx, ly, lz, cfg.pitch, cfg.yaw, cfg.roll, cfg.cx, cfg.cy, cfg.cz);
                    const [wnx, wny, wnz] = xformDir(lnx, lny, lnz, cfg.pitch, cfg.yaw, cfg.roll);

                    const uCoord = pIdx / PERIMETER.length;
                    const vi = addVert(
                        wx, wy, wz,
                        wnx, wny, wnz,
                        uCoord, h01,
                        spineDist, h01, seed, bIdx
                    );
                    ringVerts.push(vi);
                }
                rings.push(ringVerts);
            }

            // Connect rings with quads
            for (let sIdx = 0; sIdx < STATIONS.length - 1; sIdx++) {
                const r0 = rings[sIdx];
                const r1 = rings[sIdx + 1];
                for (let pIdx = 0; pIdx < PERIMETER.length; pIdx++) {
                    const nextP = (pIdx + 1) % PERIMETER.length;
                    addQuad(r0[pIdx], r0[nextP], r1[nextP], r1[pIdx]);
                }
            }
        }

        const mesh = new Mesh("charFloatingSwords", scene);
        const vd = new VertexData();
        vd.positions = new Float32Array(pos);
        vd.normals = new Float32Array(nrm);
        vd.indices = new Uint32Array(idx);
        vd.uvs = new Float32Array(uv);
        vd.applyToMesh(mesh, false);

        mesh.setVerticesData("aux", new Float32Array(aux), false, 4);
        mesh.setVerticesData("boneIdx", new Float32Array(bi), false, 4);
        mesh.setVerticesData("boneWt", new Float32Array(bw), false, 4);

        mesh.alwaysSelectAsActiveMesh = true;
        mesh.isPickable = false;
        mesh.freezeWorldMatrix();
        mesh.doNotSyncBoundingInfo = true;
        mesh.metadata = { triangles: idx.length / 3, vertices: pos.length / 3 };
        return mesh;
    }

    _makeSwordsMaterial() {
        const uniforms = [
            "viewProjection", "cameraPos", "time",
            "sunDir", "sunRadiance", "shR",
            "cascadeMatrices", "cascadeSplits", "cascadeParams",
            "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
            "ambientIntensity", "swordsGlow",
            "swordLag", "swordTilt", "swordAero",
            ...SPELL_LIGHT_UNIFORMS,
        ];

        const mat = new ShaderMaterial(
            "charSwordsMat", this.scene,
            { vertex: "swords", fragment: "swords" },
            {
                attributes: ["position", "normal", "uv", "aux", "boneIdx", "boneWt"],
                uniforms,
                samplers: ["charTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );

        mat.backFaceCulling = false;
        mat.setTexture("charTex", this.charTex);
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        return mat;
    }

    _makeDepthMaterial(cascade) {
        const mat = new ShaderMaterial(
            "swordsDepth" + cascade, this.scene,
            { vertex: "swordsDepth", fragment: "terrainDepth" },
            {
                attributes: ["position", "aux", "boneIdx", "boneWt"],
                uniforms: ["lightViewProjection", "time", "swordLag", "swordTilt", "swordAero"],
                samplers: ["charTex"],
                shaderLanguage: ShaderLanguage.WGSL,
                defines: ["CHAR_CASCADE " + cascade],
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("charTex", this.charTex);
        this._depthMats.push(mat);
        return mat;
    }

    registerPrepass(depth) {
        const mat = new ShaderMaterial(
            "swordsPrepass", this.scene,
            { vertex: "charPrepass", fragment: "prepass" },
            {
                attributes: ["position", "boneIdx", "boneWt"],
                uniforms: ["viewProjection"],
                samplers: ["charTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("charTex", this.charTex);
        depth.registerCaster(this.mesh, mat);
        this._prepassMat = mat;
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PARTICLE SPARKLE SYSTEM (Sacred Golden Stardust & Flare Motes)
    // ══════════════════════════════════════════════════════════════════════════
    _initParticles(scene) {
        this._motePos = new Float32Array(MAX_MOTES * 3);
        this._moteVel = new Float32Array(MAX_MOTES * 3);
        this._moteLife = new Float32Array(MAX_MOTES);
        this._moteMaxLife = new Float32Array(MAX_MOTES);
        this._moteSeed = new Float32Array(MAX_MOTES);

        const qPositions = new Float32Array(MAX_MOTES * 4 * 3);
        const qUvs = new Float32Array(MAX_MOTES * 4 * 2);
        const qIndices = new Uint32Array(MAX_MOTES * 6);

        this._iPos = new Float32Array(MAX_MOTES * 4 * 3);
        this._iColor = new Float32Array(MAX_MOTES * 4 * 4);
        this._iSize = new Float32Array(MAX_MOTES * 4);

        for (let i = 0; i < MAX_MOTES; i++) {
            const baseV = i * 4;
            const baseI = i * 6;

            qPositions[(baseV + 0) * 3] = -0.5; qPositions[(baseV + 0) * 3 + 1] = -0.5; qPositions[(baseV + 0) * 3 + 2] = 0;
            qPositions[(baseV + 1) * 3] =  0.5; qPositions[(baseV + 1) * 3 + 1] = -0.5; qPositions[(baseV + 1) * 3 + 2] = 0;
            qPositions[(baseV + 2) * 3] =  0.5; qPositions[(baseV + 2) * 3 + 1] =  0.5; qPositions[(baseV + 2) * 3 + 2] = 0;
            qPositions[(baseV + 3) * 3] = -0.5; qPositions[(baseV + 3) * 3 + 1] =  0.5; qPositions[(baseV + 3) * 3 + 2] = 0;

            qUvs[(baseV + 0) * 2] = 0; qUvs[(baseV + 0) * 2 + 1] = 0;
            qUvs[(baseV + 1) * 2] = 1; qUvs[(baseV + 1) * 2 + 1] = 0;
            qUvs[(baseV + 2) * 2] = 1; qUvs[(baseV + 2) * 2 + 1] = 1;
            qUvs[(baseV + 3) * 2] = 0; qUvs[(baseV + 3) * 2 + 1] = 1;

            qIndices[baseI + 0] = baseV + 0;
            qIndices[baseI + 1] = baseV + 1;
            qIndices[baseI + 2] = baseV + 2;
            qIndices[baseI + 3] = baseV + 0;
            qIndices[baseI + 4] = baseV + 2;
            qIndices[baseI + 5] = baseV + 3;
        }

        const quadMesh = new Mesh("swordsMotesQuad", scene);
        const vd = new VertexData();
        vd.positions = qPositions;
        vd.uvs = qUvs;
        vd.indices = qIndices;
        vd.applyToMesh(quadMesh, false);

        quadMesh.setVerticesData("iPos", this._iPos, true, 3);
        quadMesh.setVerticesData("iColor", this._iColor, true, 4);
        quadMesh.setVerticesData("iSize", this._iSize, true, 1);

        quadMesh.alwaysSelectAsActiveMesh = true;
        quadMesh.isPickable = false;
        quadMesh.freezeWorldMatrix();
        quadMesh.doNotSyncBoundingInfo = true;
        quadMesh.renderingGroupId = 2; // Transparent overlay pass

        const moteMat = new ShaderMaterial(
            "swordsMoteMat", scene,
            { vertex: "swordsMote", fragment: "swordsMote" },
            {
                attributes: ["position", "uv", "iPos", "iColor", "iSize"],
                uniforms: ["viewProjection", "cameraRight", "cameraUp"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        moteMat.backFaceCulling = false;
        moteMat.alphaMode = Constants.ALPHA_ADD;
        moteMat.needAlphaBlending = () => true;
        moteMat.needAlphaTesting = () => false;
        moteMat.disableDepthWrite = true;
        quadMesh.material = moteMat;

        this.moteMesh = quadMesh;
        this.moteMat = moteMat;
        this._spawnTimer = 0;
    }

    /**
     * Per-frame update loop.
     * @param {number} dt
     * @param {number} time
     * @param {import("./controller.js").CharacterController} controller
     * @param {any} [spellLights]
     */
    update(dt, time, controller, spellLights) {
        this._time = time;
        if (!this._visible) return;

        // ── 1. Local Kinematic Projection & Surfing State ──────────────────
        const facing = controller.facing || 0;
        const sinF = Math.sin(facing);
        const cosF = Math.cos(facing);

        const vx = controller.velocity.x;
        const vz = controller.velocity.z;
        const vFwd = vx * sinF + vz * cosF;
        const vLat = vx * cosF - vz * sinF;

        const ax = controller.acceleration.x;
        const az = controller.acceleration.z;
        const aFwd = ax * sinF + az * cosF;
        const aLat = ax * cosF - az * sinF;

        const surf = controller.surf || 0;
        const speed01 = controller.speed01 || 0;
        const turbo = controller.turboIntensity || 0;
        const drift = controller.driftFactor || 0;
        const isAirborne = controller.grounded === false;

        // ── 2. Landing Shock Absorption & Rebound ───────────────────────────
        if (controller.landingImpact && controller.landingImpact > 0.03) {
            this._landingShock = -Math.min(0.14, controller.landingImpact * 0.035);
        }
        this._landingShock = expDamp(this._landingShock, 0, 8.5, dt);

        // ── 3. Dynamic Aerodynamic Wing Morphing ─────────────────────────────
        // In surf: spreads wider for glider stability (+35%).
        // In power-drift: flares out like air-brakes (+38%).
        // In airborne: spreads into full celestial wings (+40%).
        // In turbo: tightens into a streamlined supersonic needle (-38%).
        const targetSpan = Math.max(0.68, 1.0 + surf * 0.35 + drift * 0.38 + (isAirborne ? 0.40 : 0) - turbo * 0.38);

        // Swept-back aerodynamic rake (blades sweep back with speed & surf)
        const targetSweep = surf * 0.14 * (0.4 + 0.6 * speed01) + turbo * 0.16;

        // Elevation adjustment: lowers in surf for aggressive stance, lifts high airborne
        const targetElevation = -0.05 * surf + (isAirborne ? 0.09 : 0) + this._landingShock;

        // High-speed wind shear vibration (12-16 Hz aero-flutter)
        const targetFlutter = surf * Math.pow(speed01, 1.35) * (1.0 + turbo * 1.3);

        this._spanScale = expDamp(this._spanScale, targetSpan, 7.0, dt);
        this._sweepBack = expDamp(this._sweepBack, targetSweep, 7.0, dt);
        this._elevation = expDamp(this._elevation, targetElevation, 8.5, dt);
        this._flutter   = expDamp(this._flutter, targetFlutter, 10.0, dt);

        // ── 4. Inertial Spring-Damper Physics Lag & Carving Tilt ─────────────
        const targetLagX = -vLat * 0.012 - aLat * 0.0014;
        const targetLagY = -controller.velocity.y * 0.012;
        const targetLagZ = -vFwd * 0.014 - aFwd * 0.0016;

        this._lagX = expDamp(this._lagX, targetLagX, 7.5, dt);
        this._lagY = expDamp(this._lagY, targetLagY, 6.0, dt);
        this._lagZ = expDamp(this._lagZ, targetLagZ, 7.5, dt);

        // Dynamic banking roll into carving turns (amplified up to ~35 deg in surf/turbo)
        const rollGain = 0.035 + 0.055 * surf + 0.035 * turbo;
        let targetRoll = -vLat * rollGain - aLat * 0.008;
        targetRoll = Math.max(-0.62, Math.min(0.62, targetRoll));

        // Aerodynamic pitch alignment & tail-slide drift yaw
        const targetPitch = 0.04 * surf + vFwd * 0.016 + aFwd * 0.002;
        const targetYaw   = -vLat * (0.016 + 0.024 * drift);

        this._pitch = expDamp(this._pitch, targetPitch, 8.0, dt);
        this._roll  = expDamp(this._roll, targetRoll, 8.5, dt);
        this._yaw   = expDamp(this._yaw, targetYaw, 8.0, dt);

        // ── 5. Chest Bone Transform in World Space ───────────────────────────
        const skin = this.figure.skin;
        const b = B_CHEST * 16;
        const cMat0 = skin[b],     cMat1 = skin[b + 1], cMat2 = skin[b + 2];
        const cMat4 = skin[b + 4], cMat5 = skin[b + 5], cMat6 = skin[b + 6];
        const cMat8 = skin[b + 8], cMat9 = skin[b + 9], cMat10 = skin[b + 10];
        const cMat12 = skin[b + 12], cMat13 = skin[b + 13], cMat14 = skin[b + 14];

        // Center of floating sword array in chest local coordinate frame:
        // Local: X=0, Y=0.14 (upper spine/shoulder level), Z=-0.26 (between back and swords)
        const localX = 0;
        const localY = 0.14 + this._elevation;
        const localZ = -0.26 - this._sweepBack;

        this._swordWorldX = cMat0 * localX + cMat4 * localY + cMat8 * localZ + cMat12;
        this._swordWorldY = cMat1 * localX + cMat5 * localY + cMat9 * localZ + cMat13;
        this._swordWorldZ = cMat2 * localX + cMat6 * localY + cMat10 * localZ + cMat14;
        this._turboFactor = turbo;
        this._glowBoost = 1.0 + surf * 0.35 + turbo * 0.95;

        // ── 6. Fallback Dynamic Point Light (if passed directly) ─────────────
        if (spellLights && spellLights.add) {
            this.declareLight(spellLights, time);
        }

        // ── 7. Update Sparkling Golden Stardust & Jet Wake Particles ─────────
        if (S.swordsParticles !== false) {
            this._updateParticles(dt, time, controller, surf, turbo, cMat0, cMat1, cMat2, cMat4, cMat5, cMat6, cMat8, cMat9, cMat10, cMat12, cMat13, cMat14);
        } else {
            this._iSize.fill(0);
            this.moteMesh.updateVerticesData("iSize", this._iSize);
        }
    }

    /**
     * Declares the sacred golden point light into the global spell light pool.
     * Called right before spells.flushLights() so it is uploaded to terrain, robe, and swords.
     * @param {import("../spells/spellLights.js").SpellLights} spellLights
     * @param {number} time
     */
    declareLight(spellLights, time) {
        if (!this._visible) return;
        if (spellLights && spellLights.add && (S.swordsGlow || 1.0) > 0.05) {
            const glowVal = (S.swordsGlow !== undefined ? S.swordsGlow : 1.0);
            const pulse = 0.92 + 0.14 * Math.sin(time * 2.5);
            spellLights.add(
                this._swordWorldX, this._swordWorldY, this._swordWorldZ,
                4.5 + (this._turboFactor || 0) * 1.6, // 4.5m radius expanding to ~6.1m in turbo
                1.40, 1.08, 0.42,                    // Radiant golden amber light
                1.15 * glowVal * pulse * (this._glowBoost || 1.0)
            );
        }
    }

    _updateParticles(dt, time, controller, surf, turbo, m0, m1, m2, m4, m5, m6, m8, m9, m10, m12, m13, m14) {
        this._spawnTimer += dt;
        const spawnInterval = 0.028;

        while (this._spawnTimer >= spawnInterval) {
            this._spawnTimer -= spawnInterval;

            if (!this.bladeTipPositions || this.bladeTipPositions.length === 0) break;

            for (let i = 0; i < MAX_MOTES; i++) {
                if (this._moteLife[i] <= 0) {
                    const pointIdx = Math.floor(Math.random() * this.bladeTipPositions.length);
                    const spawnPt = this.bladeTipPositions[pointIdx];

                    // Transform bind point to world space via chest bone skin matrix
                    const wx = m0 * spawnPt.x + m4 * spawnPt.y + m8 * spawnPt.z + m12;
                    const wy = m1 * spawnPt.x + m5 * spawnPt.y + m9 * spawnPt.z + m13;
                    const wz = m2 * spawnPt.x + m6 * spawnPt.y + m10 * spawnPt.z + m14;

                    const o = i * 3;
                    this._motePos[o]     = wx + (Math.random() - 0.5) * 0.016;
                    this._motePos[o + 1] = wy + (Math.random() - 0.5) * 0.016;
                    this._motePos[o + 2] = wz + (Math.random() - 0.5) * 0.016;

                    // Silky fluid drift: gentle upward buoyancy, subtle radial drift, gentle inertia lag
                    const swirlAngle = Math.random() * Math.PI * 2;
                    const driftSpeed = 0.024 + Math.random() * 0.036;
                    const velLag = 0.06 + 0.06 * surf + 0.10 * turbo;
                    this._moteVel[o]     = Math.cos(swirlAngle) * driftSpeed - controller.velocity.x * velLag;
                    this._moteVel[o + 1] = 0.055 + Math.random() * 0.065; // Soft weightless levitation
                    this._moteVel[o + 2] = Math.sin(swirlAngle) * driftSpeed - controller.velocity.z * velLag;

                    const maxL = 0.90 + Math.random() * 0.65; // 0.9s to 1.55s
                    this._moteLife[i] = maxL;
                    this._moteMaxLife[i] = maxL;
                    this._moteSeed[i] = Math.random() * 100.0;
                    break;
                }
            }
        }

        // Simulate live motes & write to instance arrays
        for (let i = 0; i < MAX_MOTES; i++) {
            const baseV = i * 4;
            if (this._moteLife[i] > 0) {
                this._moteLife[i] -= dt;
                const o = i * 3;

                // Soft air-current wander (fluid, gentle floating ember motion)
                const seed = this._moteSeed[i];
                const wanderX = Math.sin(time * 2.2 + seed) * 0.014;
                const wanderZ = Math.cos(time * 1.8 + seed * 1.2) * 0.014;

                this._motePos[o]     += (this._moteVel[o] + wanderX) * dt;
                this._motePos[o + 1] += this._moteVel[o + 1] * dt;
                this._motePos[o + 2] += (this._moteVel[o + 2] + wanderZ) * dt;

                const px = this._motePos[o];
                const py = this._motePos[o + 1];
                const pz = this._motePos[o + 2];

                const life01 = Math.max(0, this._moteLife[i] / this._moteMaxLife[i]);
                const fadeInOut = Math.sin(life01 * Math.PI);

                // Gentle crystalline twinkle (organic breathing pulse)
                const twinkle = 0.85 + 0.15 * Math.sin(time * 12.0 + seed);

                // Refined golden micro-dot sizing:
                // Quad is 4.5cm to 6.8cm, with concentrated bright micro-dot core (~1.5cm)
                const baseSize = 0.045 + 0.020 * Math.sin(seed);
                const sz = baseSize * Math.pow(fadeInOut, 0.65);

                // Noble 24K Celestial Gold Stardust:
                const isChampagne = (seed % 2.0 < 0.45);
                const cr = isChampagne ? 1.45 : 1.32;
                const cg = isChampagne ? 1.25 : 1.05;
                const cb = isChampagne ? 0.65 : 0.38;
                const alpha = Math.min(1.0, fadeInOut * twinkle * 1.10);

                for (let k = 0; k < 4; k++) {
                    const vi = baseV + k;
                    this._iPos[vi * 3]     = px;
                    this._iPos[vi * 3 + 1] = py;
                    this._iPos[vi * 3 + 2] = pz;
                    this._iColor[vi * 4]     = cr;
                    this._iColor[vi * 4 + 1] = cg;
                    this._iColor[vi * 4 + 2] = cb;
                    this._iColor[vi * 4 + 3] = alpha;
                    this._iSize[vi] = sz;
                }
            } else {
                for (let k = 0; k < 4; k++) {
                    this._iSize[baseV + k] = 0;
                    this._iColor[(baseV + k) * 4 + 3] = 0;
                }
            }
        }

        this.moteMesh.updateVerticesData("iPos", this._iPos);
        this.moteMesh.updateVerticesData("iColor", this._iColor);
        this.moteMesh.updateVerticesData("iSize", this._iSize);
    }

    /**
     * Reset inertial lag, aerodynamics, and particles on spawn or teleport.
     */
    reset() {
        this._lagX = 0;
        this._lagY = 0;
        this._lagZ = 0;
        this._pitch = 0;
        this._roll = 0;
        this._yaw = 0;
        this._spanScale = 1.0;
        this._sweepBack = 0.0;
        this._elevation = 0.0;
        this._flutter = 0.0;
        this._landingShock = 0.0;
        this._spawnTimer = 0;
        if (this._moteLife) {
            this._moteLife.fill(0);
        }
        if (this._iSize) {
            this._iSize.fill(0);
        }
        if (this._iColor) {
            this._iColor.fill(0);
        }
        if (this.moteMesh) {
            this.moteMesh.updateVerticesData("iSize", this._iSize);
            this.moteMesh.updateVerticesData("iColor", this._iColor);
        }
    }

    /**
     * Push uniforms once per frame after camera & shadows are updated.
     * @param {Vector3} cameraPos
     */
    sync(cameraPos) {
        if (!this._visible) return;

        const sky = this.sky;
        const sh = this.shadows;
        const m = this.material;

        _scratchCamPos.copyFrom(cameraPos);
        m.setVector3("cameraPos", _scratchCamPos);
        m.setFloat("time", this._time);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);

        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        _scratchSplits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", _scratchSplits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.4);
        m.setFloat("shadowBias", 0.010);

        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);
        m.setFloat("swordsGlow", (S.swordsGlow !== undefined ? S.swordsGlow : 1.0) * this._glowMultiplier);

        _scratchLag.set(this._lagX, this._lagY, this._lagZ);
        m.setVector3("swordLag", _scratchLag);

        _scratchTilt.set(this._pitch, this._roll, this._yaw);
        m.setVector3("swordTilt", _scratchTilt);

        _scratchAero.set(this._spanScale, this._sweepBack, this._elevation, this._flutter);
        m.setVector4("swordAero", _scratchAero);

        // Update shadow depth materials with identical motion parameters
        for (let i = 0; i < this._depthMats.length; i++) {
            const dm = this._depthMats[i];
            dm.setFloat("time", this._time);
            dm.setVector3("swordLag", _scratchLag);
            dm.setVector3("swordTilt", _scratchTilt);
            dm.setVector4("swordAero", _scratchAero);
        }

        // Camera billboarding and projection for particles
        const cam = this.scene.activeCamera;
        if (cam && this.moteMat) {
            const camView = cam.getViewMatrix();
            _scratchCamRight.set(camView.m[0], camView.m[4], camView.m[8]); // Right
            this.moteMat.setVector3("cameraRight", _scratchCamRight);
            _scratchCamUp.set(camView.m[1], camView.m[5], camView.m[9]); // Up
            this.moteMat.setVector3("cameraUp", _scratchCamUp);
            this.moteMat.setMatrix("viewProjection", this.scene.getTransformMatrix());
        }
    }

    setVisible(v) {
        this._visible = !!v;
        this.mesh.isVisible = this._visible;
        if (this.moteMesh) this.moteMesh.isVisible = this._visible;
    }

    async warmUp() {
        await whenReady(this.material, "charFloatingSwords material", [this.mesh, false]);
        for (let i = 0; i < this._depthMats.length; i++) {
            await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
        }
        if (this._prepassMat) {
            await whenReady(this._prepassMat, "swordsPrepass", [this.mesh, false]);
        }
        if (this.moteMat) {
            await whenReady(this.moteMat, "swordsMoteMat", [this.moteMesh, false]);
        }
    }

    dispose() {
        this.mesh.dispose();
        this.material.dispose();
        if (this.moteMesh) this.moteMesh.dispose();
        if (this.moteMat) this.moteMat.dispose();
        for (const m of this._depthMats) m.dispose();
        if (this._prepassMat) this._prepassMat.dispose();
    }
}
