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

// ------------------------------------------------------------- Geometry Config
const CROWN_COLUMNS = 24; // 12 primary tall spires + 12 interlocking teeth
const CROWN_RAD_X = 0.112; // Snugly fits around upper brow/hood
const CROWN_RAD_Z = 0.118;
const CROWN_Y = 1.758; // User adjusted height on head
const CROWN_Z_OFF = 0.055; // User adjusted forward position

const MAX_MOTES = 72; // Rich particle stardust sparkle pool
const CHAR_CASCADES = 2;

// ------------------------------------------------------- module-scope scratch
const _scratchVec = new Vector3();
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
        }

        this.spireTipPositions = [];
        this.gemPositions = [];

        // ══════════════════════════════════════════════════════════════════════
        // 1. RAW CRYSTAL COLUMNS (Interlocking Chevron Base + Jagged Spires)
        // ══════════════════════════════════════════════════════════════════════
        const N = CROWN_COLUMNS;
        const HEX_SIDES = 6;

        for (let i = 0; i < N; i++) {
            const theta = (i / N) * Math.PI * 2;
            const cosT = Math.cos(theta); // +1 at front (+Z), -1 at back (-Z)
            const sinT = Math.sin(theta); // +1 at right (+X), -1 at left (-X)

            // Symmetrical distance from front (0 at theta=0, 1 at theta=PI)
            let dAngle = theta;
            if (dAngle > Math.PI) dAngle = Math.PI * 2 - dAngle;
            const distFromFront = dAngle / Math.PI; // 0.0 at front center, 1.0 at rear center

            // Column base origin on the head ring
            const cx = sinT * CROWN_RAD_X;
            const cz = CROWN_Z_OFF + cosT * CROWN_RAD_Z;
            const cy = CROWN_Y - cosT * 0.014; // Slightly lower at front forehead, higher at rear

            // Unit outward direction (normal to ellipse)
            const outX = sinT * CROWN_RAD_Z;
            const outZ = cosT * CROWN_RAD_X;
            const outY = 0.08 * cosT;
            const outLen = Math.hypot(outX, outY, outZ) || 1;
            const unOutX = outX / outLen, unOutY = outY / outLen, unOutZ = outZ / outLen;

            // Unit tangent direction (along ring circumference)
            const tanX = cosT * CROWN_RAD_X;
            const tanZ = -sinT * CROWN_RAD_Z;
            const tanLen = Math.hypot(tanX, tanZ) || 1;
            const unTanX = tanX / tanLen, unTanZ = tanZ / tanLen;

            const isPrimary = (i % 2 === 0);
            const colSeed = i * 17.3 + (isPrimary ? 1.0 : 50.0);

            if (isPrimary) {
                // ── PRIMARY TALL SPIRE ─────────────────────────────────────────
                // Front center is ~0.175m tall, smoothly graduating to ~0.075m at back
                const spireHeight = 0.175 * Math.pow(1.0 - distFromFront * 0.58, 1.2) + 0.012;
                const baseWidth = (0.024 * (1.0 - distFromFront * 0.22)) + 0.003;
                const outwardTilt = 0.07 + 0.04 * (1.0 - distFromFront);

                // Spire levels:
                // 0: Base anchor
                // 1: Diamond lower chevron
                // 2: Diamond mid waist (interlocking with neighboring teeth)
                // 3: Diamond upper shoulder / neck
                // 4: Mid shaft
                // 5: Upper needle taper
                const levelData = [
                    { y: 0.000, rW: baseWidth * 0.35, rD: baseWidth * 0.35, h01: 0.00 },
                    { y: 0.014, rW: baseWidth * 0.85, rD: baseWidth * 0.70, h01: 0.08 },
                    { y: 0.030, rW: baseWidth * 1.22, rD: baseWidth * 0.95, h01: 0.18 }, // Diamond interlocking waist
                    { y: 0.048, rW: baseWidth * 0.76, rD: baseWidth * 0.72, h01: 0.28 }, // Shoulder
                    { y: 0.048 + (spireHeight - 0.048) * 0.45, rW: baseWidth * 0.48, rD: baseWidth * 0.48, h01: 0.60 },
                    { y: 0.048 + (spireHeight - 0.048) * 0.85, rW: baseWidth * 0.22, rD: baseWidth * 0.22, h01: 0.90 },
                ];

                const spireRows = [];
                for (let lv = 0; lv < levelData.length; lv++) {
                    const ld = levelData[lv];
                    const ring = [];
                    // Center of this level offset outward by tilt
                    const ly = cy + ld.y;
                    const lx = cx + unOutX * ld.y * outwardTilt;
                    const lz = cz + unOutZ * ld.y * outwardTilt;

                    for (let h = 0; h < HEX_SIDES; h++) {
                        const phi = (h / HEX_SIDES) * Math.PI * 2 + (lv * 0.05);
                        const cosP = Math.cos(phi);
                        const sinP = Math.sin(phi);

                        // Organic crystal facet perturbation
                        const perturb = (Math.sin(i * 7.3 + lv * 4.1 + h * 2.3) * 0.0015);
                        const radW = (ld.rW + perturb);
                        const radD = (ld.rD + perturb);

                        // Offset in column local frame (tangent = width, outward = depth)
                        const px = lx + (unTanX * sinP * radW) + (unOutX * cosP * radD);
                        const py = ly + (unOutY * cosP * radD);
                        const pz = lz + (unTanZ * sinP * radW) + (unOutZ * cosP * radD);

                        const nx = unTanX * sinP + unOutX * cosP;
                        const nz = unTanZ * sinP + unOutZ * cosP;
                        const ny = 0.25 * (1.0 - ld.h01);

                        const vi = addVert(
                            px, py, pz,
                            nx, ny, nz,
                            h / HEX_SIDES, ld.h01,
                            1.0, ld.h01, colSeed, i
                        );
                        ring.push(vi);
                    }
                    spireRows.push(ring);
                }

                // Stitch vertical polygonal faces
                for (let lv = 0; lv < levelData.length - 1; lv++) {
                    const r0 = spireRows[lv];
                    const r1 = spireRows[lv + 1];
                    for (let h = 0; h < HEX_SIDES; h++) {
                        const nextH = (h + 1) % HEX_SIDES;
                        addQuad(r0[h], r1[h], r1[nextH], r0[nextH]);
                    }
                }

                // Pointed crystal apex tip
                const tipY = cy + spireHeight + 0.008;
                const tipX = cx + unOutX * spireHeight * outwardTilt;
                const tipZ = cz + unOutZ * spireHeight * outwardTilt;

                this.spireTipPositions.push(new Vector3(tipX, tipY, tipZ));

                const apexVert = addVert(
                    tipX, tipY, tipZ,
                    unOutX * 0.5, 0.85, unOutZ * 0.5,
                    0.5, 1.0,
                    1.0, 1.0, colSeed, i
                );

                const topRow = spireRows[levelData.length - 1];
                for (let h = 0; h < HEX_SIDES; h++) {
                    const nextH = (h + 1) % HEX_SIDES;
                    addTri(apexVert, topRow[h], topRow[nextH]);
                }

                // ── EMBEDDED DIAMOND ICE GEM CABOCHON (Front rim detail) ─────────
                if (distFromFront <= 0.52) {
                    const gemY = cy + 0.030;
                    const gemX = cx + unOutX * (0.030 * outwardTilt + 0.010);
                    const gemZ = cz + unOutZ * (0.030 * outwardTilt + 0.010);
                    const gemSize = 0.008 * (1.0 - distFromFront * 0.40);

                    this.gemPositions.push(new Vector3(gemX, gemY, gemZ));

                    // 6-sided faceted octahedral cabochon
                    const gemApexFront = addVert(
                        gemX + unOutX * gemSize * 1.5,
                        gemY,
                        gemZ + unOutZ * gemSize * 1.5,
                        unOutX, 0.2, unOutZ,
                        0.5, 0.5,
                        3.0, 0.25, colSeed + 100.0, i
                    );
                    const gemApexBack = addVert(
                        gemX - unOutX * gemSize * 0.4,
                        gemY,
                        gemZ - unOutZ * gemSize * 0.4,
                        -unOutX, 0.0, -unOutZ,
                        0.5, 0.5,
                        3.0, 0.25, colSeed + 100.0, i
                    );

                    const gemRing = [];
                    for (let gh = 0; gh < 6; gh++) {
                        const gphi = (gh / 6) * Math.PI * 2;
                        const gcos = Math.cos(gphi);
                        const gsin = Math.sin(gphi);
                        const gpx = gemX + unTanX * gsin * gemSize;
                        const gpy = gemY + gcos * gemSize;
                        const gpz = gemZ + unTanZ * gsin * gemSize;
                        const gvi = addVert(
                            gpx, gpy, gpz,
                            unOutX * 0.6 + unTanX * gsin * 0.4, gcos * 0.4, unOutZ * 0.6 + unTanZ * gsin * 0.4,
                            gh / 6, 0.25,
                            3.0, 0.25, colSeed + 100.0, i
                        );
                        gemRing.push(gvi);
                    }

                    for (let gh = 0; gh < 6; gh++) {
                        const nextGH = (gh + 1) % 6;
                        addTri(gemApexFront, gemRing[gh], gemRing[nextGH]);
                        addTri(gemApexBack, gemRing[nextGH], gemRing[gh]);
                    }
                }

            } else {
                // ── INTERLOCKING SECONDARY TOOTH (Diamond Chevron Peak) ────────
                // Shorter triangular diamond crystal between the tall spires
                const toothHeight = (0.046 * (1.0 - distFromFront * 0.35)) + 0.008;
                const toothWidth = (0.020 * (1.0 - distFromFront * 0.22)) + 0.002;
                const outwardTilt = 0.06;

                const toothLevels = [
                    { y: 0.000, rW: toothWidth * 0.35, rD: toothWidth * 0.35, h01: 0.00 },
                    { y: 0.016, rW: toothWidth * 1.10, rD: toothWidth * 0.85, h01: 0.35 }, // Diamond waist
                    { y: toothHeight * 0.75, rW: toothWidth * 0.45, rD: toothWidth * 0.40, h01: 0.75 },
                ];

                const toothRows = [];
                for (let lv = 0; lv < toothLevels.length; lv++) {
                    const ld = toothLevels[lv];
                    const ring = [];
                    const ly = cy + ld.y;
                    const lx = cx + unOutX * ld.y * outwardTilt;
                    const lz = cz + unOutZ * ld.y * outwardTilt;

                    for (let h = 0; h < HEX_SIDES; h++) {
                        const phi = (h / HEX_SIDES) * Math.PI * 2;
                        const cosP = Math.cos(phi);
                        const sinP = Math.sin(phi);

                        const px = lx + (unTanX * sinP * ld.rW) + (unOutX * cosP * ld.rD);
                        const py = ly + (unOutY * cosP * ld.rD);
                        const pz = lz + (unTanZ * sinP * ld.rW) + (unOutZ * cosP * ld.rD);

                        const vi = addVert(
                            px, py, pz,
                            unTanX * sinP + unOutX * cosP, 0.2, unTanZ * sinP + unOutZ * cosP,
                            h / HEX_SIDES, ld.h01,
                            2.0, ld.h01, colSeed, i
                        );
                        ring.push(vi);
                    }
                    toothRows.push(ring);
                }

                for (let lv = 0; lv < toothLevels.length - 1; lv++) {
                    const r0 = toothRows[lv];
                    const r1 = toothRows[lv + 1];
                    for (let h = 0; h < HEX_SIDES; h++) {
                        const nextH = (h + 1) % HEX_SIDES;
                        addQuad(r0[h], r1[h], r1[nextH], r0[nextH]);
                    }
                }

                // Tooth apex
                const apexVert = addVert(
                    cx + unOutX * toothHeight * outwardTilt,
                    cy + toothHeight + 0.004,
                    cz + unOutZ * toothHeight * outwardTilt,
                    unOutX * 0.4, 0.9, unOutZ * 0.4,
                    0.5, 1.0,
                    2.0, 1.0, colSeed, i
                );
                const topRow = toothRows[toothLevels.length - 1];
                for (let h = 0; h < HEX_SIDES; h++) {
                    const nextH = (h + 1) % HEX_SIDES;
                    addTri(apexVert, topRow[h], topRow[nextH]);
                }
            }
        }

        // ══════════════════════════════════════════════════════════════════════
        // 2. INNER SOLID CRYSTALLINE BACKING BAND (Continuous Foundation)
        // ══════════════════════════════════════════════════════════════════════
        const INNER_SEGS = 24;
        const innerRows = [];
        const INNER_HEIGHT = 0.034;
        const INNER_RAD_X = CROWN_RAD_X - 0.005;
        const INNER_RAD_Z = CROWN_RAD_Z - 0.005;

        for (let j = 0; j <= 2; j++) {
            const v01 = j / 2;
            const ring = [];
            for (let i = 0; i < INNER_SEGS; i++) {
                const theta = (i / INNER_SEGS) * Math.PI * 2;
                const cosT = Math.cos(theta);
                const sinT = Math.sin(theta);

                const px = sinT * INNER_RAD_X;
                const pz = CROWN_Z_OFF + cosT * INNER_RAD_Z;
                const py = (CROWN_Y - cosT * 0.014) + v01 * INNER_HEIGHT;

                const vi = addVert(
                    px, py, pz,
                    -sinT, 0.1, -cosT, // Facing inward
                    i / INNER_SEGS, v01 * 0.25,
                    0.0, v01 * 0.25, i * 2.1, i
                );
                ring.push(vi);
            }
            innerRows.push(ring);
        }

        for (let j = 0; j < 2; j++) {
            const r0 = innerRows[j];
            const r1 = innerRows[j + 1];
            for (let i = 0; i < INNER_SEGS; i++) {
                const nextI = (i + 1) % INNER_SEGS;
                // Reverse winding for inward facing normals
                addQuad(r0[nextI], r1[nextI], r1[i], r0[i]);
            }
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
                needAlphaBlending: true,
            }
        );
        moteMat.backFaceCulling = false;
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
        const headWorldX = hMat12;
        const headWorldY = hMat13 + 0.18;
        const headWorldZ = hMat14;

        // ── 1. Dynamic Point Light Emission (Soft, Elegant Ambient) ──────────
        if (spellLights && spellLights.add && (S.crownGlow || 1.0) > 0.05) {
            const glowVal = (S.crownGlow !== undefined ? S.crownGlow : 1.0);
            const pulse = 0.90 + 0.15 * Math.sin(time * 2.4);
            spellLights.add(
                headWorldX, headWorldY, headWorldZ,
                2.4, // 2.4m radius soft falloff
                0.20, 0.75, 1.35, // Linear ice cyan/sapphire glow
                0.55 * glowVal * pulse // Elegant, non-overpowering
            );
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

    _updateParticles(dt, time, controller, m0, m1, m2, m4, m5, m6, m8, m9, m10, m12, m13, m14) {
        this._spawnTimer += dt;
        const spawnInterval = 0.025; // Faster emission rate for rich sparkle cloud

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
                    this._motePos[o] = wx + (Math.random() - 0.5) * 0.016;
                    this._motePos[o + 1] = wy + (Math.random() - 0.5) * 0.016;
                    this._motePos[o + 2] = wz + (Math.random() - 0.5) * 0.016;

                    // Drift velocity: rising gently, slight outward float, inheriting wind/character inertia
                    const swirlAngle = Math.random() * Math.PI * 2;
                    const swirlSpeed = 0.03 + Math.random() * 0.04;
                    this._moteVel[o] = Math.cos(swirlAngle) * swirlSpeed - controller.velocity.x * 0.10;
                    this._moteVel[o + 1] = 0.07 + Math.random() * 0.09;
                    this._moteVel[o + 2] = Math.sin(swirlAngle) * swirlSpeed - controller.velocity.z * 0.10;

                    const maxL = 0.9 + Math.random() * 0.7;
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

                this._motePos[o] += this._moteVel[o] * dt;
                this._motePos[o + 1] += this._moteVel[o + 1] * dt;
                this._motePos[o + 2] += this._moteVel[o + 2] * dt;

                const px = this._motePos[o];
                const py = this._motePos[o + 1];
                const pz = this._motePos[o + 2];

                const life01 = Math.max(0, this._moteLife[i] / this._moteMaxLife[i]);
                const fadeInOut = Math.sin(life01 * Math.PI);
                const twinkle = 0.75 + 0.25 * Math.sin(time * 18.0 + this._moteSeed[i]);

                // Dual particle palette: pure diamond white core with cyan stardust
                const isStar = (this._moteSeed[i] % 2.0 < 0.9);
                const cr = isStar ? 0.45 : 0.25;
                const cg = isStar ? 0.92 : 0.80;
                const cb = isStar ? 1.45 : 1.30;
                const alpha = fadeInOut * twinkle;
                const sz = (isStar ? 0.026 : 0.016) * fadeInOut * (0.85 + 0.3 * Math.sin(this._moteSeed[i]));

                for (let k = 0; k < 4; k++) {
                    const vi = baseV + k;
                    this._iPos[vi * 3] = px;
                    this._iPos[vi * 3 + 1] = py;
                    this._iPos[vi * 3 + 2] = pz;
                    this._iColor[vi * 4] = cr;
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

        // Sync mote particle camera billboarding
        const cam = this.scene.activeCamera;
        if (cam && this.moteMat) {
            const camView = cam.getViewMatrix();
            _scratchVec.set(camView.m[0], camView.m[4], camView.m[8]); // Right
            this.moteMat.setVector3("cameraRight", _scratchVec);
            _scratchVec.set(camView.m[1], camView.m[5], camView.m[9]); // Up
            this.moteMat.setVector3("cameraUp", _scratchVec);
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
