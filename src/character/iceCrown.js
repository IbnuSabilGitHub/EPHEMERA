/**
 * @module iceCrown — AAA Procedural Glacial Ice Crown Accessory.
 *
 * Modeled accurately after real-world raw quartz & icicle tiara crowns:
 *  - Interlocking Diamond Chevron Base Band with 7 Embedded Diamond Cabochon Gems.
 *  - 24 Dense Jagged Crystal Spires: Tallest central icicle spire, graduated flanking
 *    spires, and interlocking secondary crystal teeth in every gap.
 *  - Multi-tier Chiseled Facets: 6-sided polygonal crystal shafts with organic micro-fractures.
 *  - Blend-Skinned to B_HEAD (Bone 4) for seamless locomotion & posture locking.
 *  - Frosted Base to Vibrant Glacial Blue Crystal Gradient.
 *  - Sparkling Diamond Stardust & Star Flare Particles (72 motes) drifting from spire peaks.
 *  - Tasteful, Elegant Luminescence (Non-overbearing subtle breathing core + Fresnel rim halo).
 *  - Zero-Allocation Render Loop.
 */

import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";
import { S } from "../core/settings.js";
import { B_HEAD } from "./figure.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";
import { Constants } from "@babylonjs/core/Engines/constants";

// ------------------------------------------------------------- Geometry Config
const CROWN_COLUMNS = 24; // 12 primary tall spires + 12 interlocking teeth
const CROWN_RAD_X = 0.126; // Slightly enlarged radius for prominent fit around brow/hood
const CROWN_RAD_Z = 0.133;
const CROWN_Y = 1.830; // Adjusted height on head
const CROWN_Z_OFF = 0.057; // Forward position around forehead

const MAX_MOTES = 72; // Rich particle stardust sparkle pool
const CHAR_CASCADES = 2;

// ------------------------------------------------------- module-scope scratch
const _scratchVec = new Vector3();
const _scratchCamRight = new Vector3(1, 0, 0);
const _scratchCamUp = new Vector3(0, 1, 0);
const _scratchCamPos = new Vector3();
const _scratchSplits = new Vector4(0, 0, 0, 0);

export class IceCrown {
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

        // ---- 1. Build Procedural Geometry ---------------------------------
        this.mesh = this._buildCrownMesh(scene);
        this.mesh.renderingGroupId = 1;

        // ---- 2. Build Shader Materials -------------------------------------
        this.material = this._makeCrownMaterial();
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
     * Builds the raw quartz crystal icicle crown geometry.
     */
    _buildCrownMesh(scene) {
        const pos = [];
        const nrm = [];
        const uv = [];
        const aux = []; // (x: type [0=base, 1=spire, 2=tooth, 3=gem], y: height01, z: seed, w: columnIdx)
        const bi = [];
        const bw = [];
        const idx = [];

        function addVert(px, py, pz, nx, ny, nz, u, v, type, h01, seed, colIdx) {
            const vi = pos.length / 3;
            pos.push(px, py, pz);
            nrm.push(nx, ny, nz);
            uv.push(u, v);
            aux.push(type, h01, seed, colIdx || 0);
            bi.push(B_HEAD, 0, 0, 0);
            bw.push(1.0, 0, 0, 0);
            return vi;
        }

        function addTri(a, b, c) {
            idx.push(a, b, c);
        }

        function addQuad(a, b, c, d) {
            idx.push(a, b, c, a, c, d);
        }        this.spireTipPositions = [];
        this.gemPositions = [];

        function normalize3(vx, vy, vz) {
            const l = Math.hypot(vx, vy, vz) || 1;
            return [vx / l, vy / l, vz / l];
        }

        function cross3(ax, ay, az, bx, by, bz) {
            return [
                ay * bz - az * by,
                az * bx - ax * bz,
                ax * by - ay * bx
            ];
        }

        function dot3(ax, ay, az, bx, by, bz) {
            return ax * bx + ay * by + az * bz;
        }

        // ══════════════════════════════════════════════════════════════════════
        // ══════════════════════════════════════════════════════════════════════
        // 1. DUAL INTERTWINED THORN VINES (Alpha & Beta Spine Loops)
        // ══════════════════════════════════════════════════════════════════════
        // Modeled faithfully after 3D viewport reference (Image 1) and Anime Elf (Image 2):
        // - Two intertwining brier vines that wrap the head ellipse in a double-helix weave.
        // - Front forehead: Vine 0 drops down forming an elegant V-drop tiara notch,
        //   while Vine 1 crosses over it slightly higher.
        // - Temples and Rear: The two vines weave around each other (4 full weave cycles),
        //   providing organic interlocking brier rope aesthetics.
        function getVineSpinePoint(vineId, u) {
            const theta = u * Math.PI * 2;
            const cosT = Math.cos(theta); // +1 at front (+Z), -1 at back (-Z)
            const sinT = Math.sin(theta); // +1 at right (+X), -1 at left (-X)

            let dFront = Math.abs(theta);
            if (dFront > Math.PI) dFront = Math.PI * 2 - dFront;
            const frontBell = Math.exp(-Math.pow(dFront, 2) / 0.18);
            const weaveWave = Math.sin(theta * 4.0);
            const rWave = Math.cos(theta * 4.0);

            let x, y, z;
            if (vineId === 0) {
                // Vine 0 (Alpha): Front V-drop tiara notch (-Y in front)
                const rMod = 1.0 + rWave * 0.036 + frontBell * 0.042 + Math.sin(theta * 8.0) * 0.008;
                x = sinT * CROWN_RAD_X * rMod;
                z = CROWN_Z_OFF + cosT * CROWN_RAD_Z * rMod;
                y = CROWN_Y - cosT * 0.008 - frontBell * 0.024 + weaveWave * 0.013 + Math.cos(theta * 6.0) * 0.002;
            } else {
                // Vine 1 (Beta): Front crossover arch (+Y in front)
                const rMod = 1.0 - rWave * 0.036 - frontBell * 0.024 - Math.sin(theta * 8.0) * 0.008;
                x = sinT * CROWN_RAD_X * rMod;
                z = CROWN_Z_OFF + cosT * CROWN_RAD_Z * rMod;
                y = CROWN_Y - cosT * 0.006 + frontBell * 0.016 - weaveWave * 0.013 - Math.cos(theta * 6.0) * 0.002;
            }
            return [x, y, z];
        }

        const STEPS = 64;
        const TUBE_SIDES = 6;

        for (let vId = 0; vId < 2; vId++) {
            const spine = [];
            for (let k = 0; k < STEPS; k++) {
                spine.push(getVineSpinePoint(vId, k / STEPS));
            }

            const tangents = [];
            for (let k = 0; k < STEPS; k++) {
                const prev = spine[(k - 1 + STEPS) % STEPS];
                const next = spine[(k + 1) % STEPS];
                tangents.push(normalize3(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]));
            }

            // Bishop rotation-minimizing frame (prevents tube twisting)
            const normals = [];
            const binormals = [];

            let n0 = normalize3(spine[0][0], 0, spine[0][2] - CROWN_Z_OFF);
            const d0 = dot3(n0[0], n0[1], n0[2], tangents[0][0], tangents[0][1], tangents[0][2]);
            n0 = normalize3(n0[0] - tangents[0][0] * d0, n0[1] - tangents[0][1] * d0, n0[2] - tangents[0][2] * d0);

            let curN = n0;
            normals.push(curN);
            binormals.push(normalize3(...cross3(tangents[0][0], tangents[0][1], tangents[0][2], curN[0], curN[1], curN[2])));

            for (let k = 1; k < STEPS; k++) {
                const T = tangents[k];
                const dt = dot3(curN[0], curN[1], curN[2], T[0], T[1], T[2]);
                curN = normalize3(curN[0] - T[0] * dt, curN[1] - T[1] * dt, curN[2] - T[2] * dt);
                const curB = normalize3(...cross3(T[0], T[1], T[2], curN[0], curN[1], curN[2]));
                normals.push(curN);
                binormals.push(curB);
            }

            // Loop twist closure
            const dtEnd = dot3(curN[0], curN[1], curN[2], tangents[0][0], tangents[0][1], tangents[0][2]);
            const endProj = normalize3(curN[0] - tangents[0][0] * dtEnd, curN[1] - tangents[0][1] * dtEnd, curN[2] - tangents[0][2] * dtEnd);
            const cosTwist = Math.max(-1, Math.min(1, dot3(n0[0], n0[1], n0[2], endProj[0], endProj[1], endProj[2])));
            const crossTwist = cross3(n0[0], n0[1], n0[2], endProj[0], endProj[1], endProj[2]);
            const signTwist = dot3(crossTwist[0], crossTwist[1], crossTwist[2], tangents[0][0], tangents[0][1], tangents[0][2]) >= 0 ? 1 : -1;
            const totalTwist = Math.acos(cosTwist) * signTwist;

            for (let k = 0; k < STEPS; k++) {
                const frac = k / STEPS;
                const corrAngle = -totalTwist * frac;
                const cosC = Math.cos(corrAngle);
                const sinC = Math.sin(corrAngle);
                const N = normals[k];
                const B = binormals[k];
                normals[k] = [N[0] * cosC + B[0] * sinC, N[1] * cosC + B[1] * sinC, N[2] * cosC + B[2] * sinC];
                binormals[k] = normalize3(...cross3(tangents[k][0], tangents[k][1], tangents[k][2], normals[k][0], normals[k][1], normals[k][2]));
            }

            const vineRings = [];
            for (let k = 0; k < STEPS; k++) {
                const p = spine[k];
                const n = normals[k];
                const b = binormals[k];
                const rad = 0.0050 * (1.0 + 0.18 * Math.sin(k * 0.65 + vId * 3.1));

                const ring = [];
                for (let h = 0; h < TUBE_SIDES; h++) {
                    const phi = (h / TUBE_SIDES) * Math.PI * 2;
                    const cosP = Math.cos(phi);
                    const sinP = Math.sin(phi);
                    const nx = n[0] * cosP + b[0] * sinP;
                    const ny = n[1] * cosP + b[1] * sinP;
                    const nz = n[2] * cosP + b[2] * sinP;
                    const px = p[0] + nx * rad;
                    const py = p[1] + ny * rad;
                    const pz = p[2] + nz * rad;
                    const vi = addVert(
                        px, py, pz,
                        nx, ny, nz,
                        h / TUBE_SIDES, k / STEPS,
                        0.0, 0.0, k * 2.3 + vId * 100.0, vId
                    );
                    ring.push(vi);
                }
                vineRings.push(ring);
            }

            for (let k = 0; k < STEPS; k++) {
                const nextK = (k + 1) % STEPS;
                const r0 = vineRings[k];
                const r1 = vineRings[nextK];
                for (let h = 0; h < TUBE_SIDES; h++) {
                    const nextH = (h + 1) % TUBE_SIDES;
                    addQuad(r0[h], r1[h], r1[nextH], r0[nextH]);
                }
            }
        }

        // ══════════════════════════════════════════════════════════════════════
        // 2. PROCEDURAL SHARP THORNS & BRANCHING HORNS
        // ══════════════════════════════════════════════════════════════════════
        // Generates sharp tapered thorn horns radiating from the vines:
        // - Swept-back upper horns at temples and rear (antler-like crystal brier tines).
        // - Delicate sharp brow thorns pointing forward/downward over forehead.
        // - Secondary sharp twigs scattered along the vines.
        const THORN_RINGS = 4;
        const THORN_SIDES = 5;

        const buildThorn = (origin, outDir, curveDir, length, rootRadius, seed, vineId) => {
            const prevRings = [];
            const dir = normalize3(outDir[0], outDir[1], outDir[2]);
            let tNorm = [0, 1, 0];
            if (Math.abs(dot3(dir[0], dir[1], dir[2], 0, 1, 0)) > 0.88) {
                tNorm = [1, 0, 0];
            }
            const tSide = normalize3(...cross3(dir[0], dir[1], dir[2], tNorm[0], tNorm[1], tNorm[2]));
            const tUp = normalize3(...cross3(tSide[0], tSide[1], tSide[2], dir[0], dir[1], dir[2]));

            for (let s = 0; s <= THORN_RINGS; s++) {
                const s01 = s / THORN_RINGS;
                const segDist = length * s01;
                const curveAmt = s01 * s01;
                const cx = origin[0] + dir[0] * segDist + curveDir[0] * curveAmt;
                const cy = origin[1] + dir[1] * segDist + curveDir[1] * curveAmt;
                const cz = origin[2] + dir[2] * segDist + curveDir[2] * curveAmt;

                const rad = rootRadius * Math.pow(1.0 - s01, 1.15);

                if (s === THORN_RINGS) {
                    // Needle-sharp crystal apex tip (where particle motes spawn)
                    const tipVert = addVert(
                        cx, cy, cz,
                        dir[0], dir[1], dir[2],
                        0.5, 1.0,
                        1.0, 1.0, seed, vineId
                    );
                    this.spireTipPositions.push(new Vector3(cx, cy, cz));

                    const lastRing = prevRings[THORN_RINGS - 1];
                    for (let h = 0; h < THORN_SIDES; h++) {
                        const nextH = (h + 1) % THORN_SIDES;
                        addTri(tipVert, lastRing[h], lastRing[nextH]);
                    }
                } else {
                    const ring = [];
                    for (let h = 0; h < THORN_SIDES; h++) {
                        const phi = (h / THORN_SIDES) * Math.PI * 2;
                        const cosP = Math.cos(phi);
                        const sinP = Math.sin(phi);
                        const nx = tSide[0] * cosP + tUp[0] * sinP;
                        const ny = tSide[1] * cosP + tUp[1] * sinP;
                        const nz = tSide[2] * cosP + tUp[2] * sinP;
                        const px = cx + nx * rad;
                        const py = cy + ny * rad;
                        const pz = cz + nz * rad;
                        const vi = addVert(
                            px, py, pz,
                            nx, ny, nz,
                            h / THORN_SIDES, s01,
                            1.0, s01, seed, vineId
                        );
                        ring.push(vi);
                    }
                    prevRings.push(ring);

                    if (s > 0) {
                        const r0 = prevRings[s - 1];
                        const r1 = prevRings[s];
                        for (let h = 0; h < THORN_SIDES; h++) {
                            const nextH = (h + 1) % THORN_SIDES;
                            addQuad(r0[h], r1[h], r1[nextH], r0[nextH]);
                        }
                    }
                }
            }
        };

        // Thorn configurations matching 3D viewport (Image 1) & Anime Elf (Image 2)
        const thornDefs = [
            // ── Prominent Swept-Back Temple & Rear Horns (Right Side) ────────
            { vine: 1, u: 0.15, dir: [0.65, 0.40, -0.45], curve: [0.018, 0.030, -0.024], len: 0.065, rad: 0.0042 },
            { vine: 0, u: 0.22, dir: [0.80, 0.52, -0.55], curve: [0.024, 0.042, -0.034], len: 0.094, rad: 0.0048 }, // Main tall horn
            { vine: 1, u: 0.29, dir: [0.65, 0.58, -0.70], curve: [0.017, 0.034, -0.036], len: 0.074, rad: 0.0043 },
            { vine: 0, u: 0.36, dir: [0.40, 0.48, -0.80], curve: [0.012, 0.026, -0.034], len: 0.058, rad: 0.0038 },

            // ── Prominent Swept-Back Temple & Rear Horns (Left Side) ─────────
            { vine: 0, u: 0.85, dir: [-0.65, 0.40, -0.45], curve: [-0.018, 0.030, -0.024], len: 0.065, rad: 0.0042 },
            { vine: 1, u: 0.78, dir: [-0.80, 0.52, -0.55], curve: [-0.024, 0.042, -0.034], len: 0.094, rad: 0.0048 }, // Main tall horn
            { vine: 0, u: 0.71, dir: [-0.65, 0.58, -0.70], curve: [-0.017, 0.034, -0.036], len: 0.074, rad: 0.0043 },
            { vine: 1, u: 0.64, dir: [-0.40, 0.48, -0.80], curve: [-0.012, 0.026, -0.034], len: 0.058, rad: 0.0038 },

            // ── Delicate Front Brow Thorns (Over Forehead - as in Image 2) ───
            { vine: 0, u: 0.00, dir: [0.00, -0.60, 0.80], curve: [0.000, -0.012, 0.008], len: 0.032, rad: 0.0036 }, // Center V drop
            { vine: 0, u: 0.038, dir: [0.32, -0.32, 0.88], curve: [0.008, -0.012, 0.010], len: 0.034, rad: 0.0034 },
            { vine: 1, u: 0.962, dir: [-0.32, -0.32, 0.88], curve: [-0.008, -0.012, 0.010], len: 0.034, rad: 0.0034 },
            { vine: 1, u: 0.078, dir: [0.52, -0.15, 0.82], curve: [0.010, -0.010, 0.012], len: 0.038, rad: 0.0036 },
            { vine: 0, u: 0.922, dir: [-0.52, -0.15, 0.82], curve: [-0.010, -0.010, 0.012], len: 0.038, rad: 0.0036 },

            // ── Intermediate Brier Branch Spikes (Upper & Outward Accents) ───
            { vine: 1, u: 0.11, dir: [0.55, 0.40, 0.35], curve: [0.012, 0.017, 0.006], len: 0.042, rad: 0.0034 },
            { vine: 0, u: 0.89, dir: [-0.55, 0.40, 0.35], curve: [-0.012, 0.017, 0.006], len: 0.042, rad: 0.0034 },
            { vine: 0, u: 0.44, dir: [0.22, 0.50, -0.82], curve: [0.006, 0.022, -0.026], len: 0.048, rad: 0.0036 },
            { vine: 1, u: 0.56, dir: [-0.22, 0.50, -0.82], curve: [-0.006, 0.022, -0.026], len: 0.048, rad: 0.0036 },
            { vine: 1, u: 0.50, dir: [0.00, 0.60, -0.80], curve: [0.000, 0.024, -0.030], len: 0.056, rad: 0.0038 }, // Rear crossover crown spike
        ];

        for (let tIdx = 0; tIdx < thornDefs.length; tIdx++) {
            const def = thornDefs[tIdx];
            const origin = getVineSpinePoint(def.vine, def.u);
            buildThorn(origin, def.dir, def.curve, def.len, def.rad, tIdx * 13.7, def.vine);
        }

        // ══════════════════════════════════════════════════════════════════════
        // Finalize Mesh & Vertex Buffers
        // ══════════════════════════════════════════════════════════════════════
        const mesh = new Mesh("charIceCrown", scene);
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

    /**
     * Crown WebGPU WGSL Surface Material.
     */
    _makeCrownMaterial() {
        const uniforms = [
            "viewProjection", "cameraPos", "time",
            "sunDir", "sunRadiance", "shR",
            "cascadeMatrices", "cascadeSplits", "cascadeParams",
            "shadowTexel", "shadowSoftness", "shadowBias",
            "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
            "ambientIntensity", "sssStrength", "crownGlow",
            ...SPELL_LIGHT_UNIFORMS,
        ];

        const mat = new ShaderMaterial(
            "charCrownMat", this.scene,
            { vertex: "crown", fragment: "crown" },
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
            "crownDepth" + cascade, this.scene,
            { vertex: "crownDepth", fragment: "terrainDepth" },
            {
                attributes: ["position", "boneIdx", "boneWt"],
                uniforms: ["lightViewProjection"],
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
            "crownPrepass", this.scene,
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
    // PARTICLE SPARKLE SYSTEM (Crown Ice Stardust & Spark Motes)
    // ══════════════════════════════════════════════════════════════════════════
    _initParticles(scene) {
        this._motePos = new Float32Array(MAX_MOTES * 3);
        this._moteVel = new Float32Array(MAX_MOTES * 3);
        this._moteLife = new Float32Array(MAX_MOTES);
        this._moteMaxLife = new Float32Array(MAX_MOTES);
        this._moteSeed = new Float32Array(MAX_MOTES);

        // Pre-allocated per-vertex quad buffers (4 vertices per quad)
        const qPositions = new Float32Array(MAX_MOTES * 4 * 3);
        const qUvs = new Float32Array(MAX_MOTES * 4 * 2);
        const qIndices = new Uint32Array(MAX_MOTES * 6);

        this._iPos = new Float32Array(MAX_MOTES * 4 * 3);
        this._iColor = new Float32Array(MAX_MOTES * 4 * 4);
        this._iSize = new Float32Array(MAX_MOTES * 4);

        for (let i = 0; i < MAX_MOTES; i++) {
            const baseV = i * 4;
            const baseI = i * 6;

            // Quad corners: (-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)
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

        const quadMesh = new Mesh("crownMotesQuad", scene);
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
            "crownMoteMat", scene,
            { vertex: "crownMote", fragment: "crownMote" },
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

        // Head bone transform in world space
        const skin = this.figure.skin;
        const b = B_HEAD * 16;
        const hMat0 = skin[b],     hMat1 = skin[b + 1], hMat2 = skin[b + 2];
        const hMat4 = skin[b + 4], hMat5 = skin[b + 5], hMat6 = skin[b + 6];
        const hMat8 = skin[b + 8], hMat9 = skin[b + 9], hMat10 = skin[b + 10];
        const hMat12 = skin[b + 12], hMat13 = skin[b + 13], hMat14 = skin[b + 14];

        // Head center in world coordinates
        this._headWorldX = hMat12;
        this._headWorldY = hMat13 + 0.18;
        this._headWorldZ = hMat14;

        // ── 1. Dynamic Point Light Emission (Soft, Elegant Ambient) ──────────
        if (spellLights && spellLights.add) {
            this.declareLight(spellLights, time);
        }

        // ── 2. Update Sparkling Ice Particles ────────────────────────────────
        if (S.crownParticles !== false) {
            this._updateParticles(dt, time, controller, hMat0, hMat1, hMat2, hMat4, hMat5, hMat6, hMat8, hMat9, hMat10, hMat12, hMat13, hMat14);
        } else {
            // Hide all motes if disabled
            this._iSize.fill(0);
            this.moteMesh.updateVerticesData("iSize", this._iSize);
        }
    }

    declareLight(spellLights, time) {
        if (!this._visible) return;
        if (spellLights && spellLights.add && (S.crownGlow || 1.0) > 0.05) {
            const glowVal = (S.crownGlow !== undefined ? S.crownGlow : 1.0);
            const pulse = 0.90 + 0.15 * Math.sin(time * 2.4);
            spellLights.add(
                this._headWorldX, this._headWorldY, this._headWorldZ,
                2.4, // 2.4m radius soft falloff
                0.20, 0.75, 1.35, // Linear ice cyan/sapphire glow
                0.55 * glowVal * pulse // Elegant, non-overpowering
            );
        }
    }

    _updateParticles(dt, time, controller, m0, m1, m2, m4, m5, m6, m8, m9, m10, m12, m13, m14) {
        this._spawnTimer += dt;
        const spawnInterval = 0.028;

        // Spawn new motes at spire tips or gem nodes
        while (this._spawnTimer >= spawnInterval) {
            this._spawnTimer -= spawnInterval;

            const allSpawnPoints = (this.gemPositions.length > 0 && Math.random() < 0.3)
                ? this.gemPositions
                : this.spireTipPositions;

            if (allSpawnPoints.length === 0) break;

            // Find free slot in ring buffer
            for (let i = 0; i < MAX_MOTES; i++) {
                if (this._moteLife[i] <= 0) {
                    const pointIdx = Math.floor(Math.random() * allSpawnPoints.length);
                    const spawnPt = allSpawnPoints[pointIdx];

                    // Transform bind point to world space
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
                    this._moteVel[o]     = Math.cos(swirlAngle) * driftSpeed - controller.velocity.x * 0.08;
                    this._moteVel[o + 1] = 0.055 + Math.random() * 0.065; // Soft weightless levitation
                    this._moteVel[o + 2] = Math.sin(swirlAngle) * driftSpeed - controller.velocity.z * 0.08;

                    const maxL = 0.90 + Math.random() * 0.65; // 0.9s to 1.55s
                    this._moteLife[i] = maxL;
                    this._moteMaxLife[i] = maxL;
                    this._moteSeed[i] = Math.random() * 100.0;
                    break;
                }
            }
        }

        // Simulate live motes & upload to vertex instance buffers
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

                // Refined glacial micro-dot sizing:
                // Quad is 4.5cm to 6.8cm, with concentrated bright micro-dot core (~1.5cm)
                const baseSize = 0.045 + 0.020 * Math.sin(seed);
                const sz = baseSize * Math.pow(fadeInOut, 0.65);

                // Noble Glacial Diamond & Sapphire Stardust:
                const isDiamond = (seed % 2.0 < 0.45);
                const cr = isDiamond ? 0.70 : 0.40;
                const cg = isDiamond ? 1.15 : 0.90;
                const cb = isDiamond ? 1.70 : 1.50;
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
        m.setFloat("sssStrength", S.sssStrength);
        m.setFloat("crownGlow", S.crownGlow !== undefined ? S.crownGlow : 1.0);

        // Sync mote particle camera billboarding and projection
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
        await whenReady(this.material, "charIceCrown material", [this.mesh, false]);
        for (let i = 0; i < this._depthMats.length; i++) {
            await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
        }
        if (this._prepassMat) {
            await whenReady(this._prepassMat, "crownPrepass", [this.mesh, false]);
        }
        if (this.moteMat) {
            await whenReady(this.moteMat, "crownMoteMat", [this.moteMesh, false]);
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
