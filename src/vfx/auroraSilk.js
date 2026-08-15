/**
 * Aurora Silk VFX System (Babylon.js WebGPU / WGSL)
 *
 * Faithfully ports the "Aurora Silk" procedural shader and ribbon mechanics
 * from GeometryPainterThreeJS into Snowflow Demo.
 *
 * Core Features:
 *  - DUAL-LAYER CURTAINS: One geometry rendered with two phase/stature passes for volumetric depth.
 *  - FOLD-LOCKED LIGHTING: Fragment folds locked to vertex displacement phase.
 *  - VERTICAL RAY STREAKS: Drifting aurora rays + bright hem ground contact border.
 *  - 4 PALETTES: Borealis, Twilight, Ember, and Inigo Quilez Cosine Spectrum.
 *  - HEM GLOW: Additive surface contact light pool with soft lateral falloff.
 *  - STAR MOTES: Twinkling stardust sparkles synchronized with curtain waves.
 *  - LIGHT SPILL: Breathing dynamic point lights along the stroke path.
 *  - PERSISTENT TAIL: Luminous billowing trail left behind during snow-surf booster.
 */

import { Vector3, Color3 } from "@babylonjs/core/Maths/math";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { S, onChange } from "../core/settings.js";

const PATH_STEP = 0.25;
const HEIGHT_SEGS = 14;
const MAX_MOTES_PER_SEGMENT = 180;
const MAX_POINTS_PER_SEGMENT = 140;

export const AURORA_PALETTES = {
    Borealis: {
        hem: Color3.FromHexString("#3cffa8").toLinearSpace(),
        mid: Color3.FromHexString("#36c9ff").toLinearSpace(),
        top: Color3.FromHexString("#b26bff").toLinearSpace(),
    },
    Twilight: {
        hem: Color3.FromHexString("#ff8ac2").toLinearSpace(),
        mid: Color3.FromHexString("#a06bff").toLinearSpace(),
        top: Color3.FromHexString("#3d2bd6").toLinearSpace(),
    },
    Ember: {
        hem: Color3.FromHexString("#ffc46a").toLinearSpace(),
        mid: Color3.FromHexString("#ff6a8a").toLinearSpace(),
        top: Color3.FromHexString("#8a3dff").toLinearSpace(),
    },
};

// ------------------------------------------------------------- Segment Instance

class AuroraTrailSegment {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {Array<{pos:Vector3, normal:Vector3, side:Vector3, dist:number}>} path
     * @param {number} seed
     * @param {number} duration
     * @param {any} [spells]
     */
    constructor(scene, path, seed, duration, spells) {
        this.scene = scene;
        this.path = path.map(p => ({
            pos: p.pos.clone(),
            normal: p.normal.clone(),
            side: p.side.clone(),
            dist: p.dist
        }));
        this.total = this.path.length > 0 ? this.path[this.path.length - 1].dist : 0;
        this.grown = 0;
        this.age = 0;
        this.maxDuration = Math.max(duration, 2.0);
        this.lifeAlpha = 1.0;
        this.dead = false;
        this.spells = spells || null;

        this._materials = [];
        this._lights = [];

        // Build Geometries
        this._buildCurtain(seed);
        this._buildHem();
        this._buildMotes(seed);
    }

    _buildCurtain(seed) {
        const path = this.path;
        const cols = path.length;
        if (cols < 2) return;
        const rows = HEIGHT_SEGS + 1;

        const positions = new Float32Array(cols * rows * 3);
        const aUp = new Float32Array(cols * rows * 3);
        const aSide = new Float32Array(cols * rows * 3);
        const aDist = new Float32Array(cols * rows);
        const aV = new Float32Array(cols * rows);
        const aColJit = new Float32Array(cols * rows);
        const indices = [];

        let jit = 1.0;
        let s = seed || 12345;
        const rnd = () => {
            s = (s * 9301 + 49297) % 233280;
            return s / 233280;
        };

        for (let i = 0; i < cols; i++) {
            const p = path[i];
            jit = Math.max(0.68, Math.min(1.32, jit + (rnd() - 0.5) * 0.22));

            for (let r = 0; r < rows; r++) {
                const vi = i * rows + r;
                const v = r / HEIGHT_SEGS;

                positions[vi * 3] = p.pos.x;
                positions[vi * 3 + 1] = p.pos.y;
                positions[vi * 3 + 2] = p.pos.z;

                aUp[vi * 3] = p.normal.x;
                aUp[vi * 3 + 1] = p.normal.y;
                aUp[vi * 3 + 2] = p.normal.z;

                aSide[vi * 3] = p.side.x;
                aSide[vi * 3 + 1] = p.side.y;
                aSide[vi * 3 + 2] = p.side.z;

                aDist[vi] = p.dist;
                aV[vi] = v;
                aColJit[vi] = jit;
            }
        }

        for (let i = 0; i < cols - 1; i++) {
            for (let r = 0; r < rows - 1; r++) {
                const a = i * rows + r;
                const b = (i + 1) * rows + r;
                indices.push(a, b, a + 1);
                indices.push(b, b + 1, a + 1);
            }
        }

        const vd = new VertexData();
        vd.positions = positions;
        vd.indices = indices;

        // Front layer (phase = 0.0, stature = 1.0, dim = 1.0)
        this.frontMat = this._makeCurtainMat(0.0, 1.0, 1.0);
        this.frontMesh = new Mesh("auroraCurtainFront", this.scene);
        vd.applyToMesh(this.frontMesh, false);
        this.frontMesh.setVerticesData("aUp", aUp, false, 3);
        this.frontMesh.setVerticesData("aSide", aSide, false, 3);
        this.frontMesh.setVerticesData("aDist", aDist, false, 1);
        this.frontMesh.setVerticesData("aV", aV, false, 1);
        this.frontMesh.setVerticesData("aColJit", aColJit, false, 1);
        this.frontMesh.material = this.frontMat;
        this.frontMesh.renderingGroupId = 2;
        this.frontMesh.isPickable = false;

        // Back layer (phase = 2.4, stature = 0.72, dim = 0.55)
        this.backMat = this._makeCurtainMat(2.4, 0.72, 0.55);
        this.backMesh = new Mesh("auroraCurtainBack", this.scene);
        vd.applyToMesh(this.backMesh, false);
        this.backMesh.setVerticesData("aUp", aUp, false, 3);
        this.backMesh.setVerticesData("aSide", aSide, false, 3);
        this.backMesh.setVerticesData("aDist", aDist, false, 1);
        this.backMesh.setVerticesData("aV", aV, false, 1);
        this.backMesh.setVerticesData("aColJit", aColJit, false, 1);
        this.backMesh.material = this.backMat;
        this.backMesh.renderingGroupId = 2;
        this.backMesh.isPickable = false;
    }

    _makeCurtainMat(phase, stature, dim) {
        const mat = new ShaderMaterial(
            "auroraCurtain_" + phase,
            this.scene,
            { vertex: "auroraCurtain", fragment: "auroraCurtain" },
            {
                attributes: ["position", "aUp", "aSide", "aDist", "aV", "aColJit"],
                uniforms: [
                    "viewProjection", "uGrown", "uTotal", "uHeight", "uWave", "uFlow",
                    "uPhase", "uStature", "uTime", "uRays", "uBright", "uDim", "uSpectrum",
                    "uHem", "uMid", "uTop", "uLifeAlpha"
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.alphaMode = Constants.ALPHA_ADD;
        mat.needAlphaBlending = () => true;
        mat.needAlphaTesting = () => false;
        mat.setFloat("uPhase", phase);
        mat.setFloat("uStature", stature);
        mat.setFloat("uDim", dim);
        this._materials.push(mat);
        return mat;
    }

    _buildHem() {
        const path = this.path;
        const n = path.length;
        if (n < 2) return;

        const positions = new Float32Array(n * 2 * 3);
        const aSide = new Float32Array(n * 2 * 3);
        const aAcross = new Float32Array(n * 2);
        const aDist = new Float32Array(n * 2);
        const indices = [];

        for (let i = 0; i < n; i++) {
            const p = path[i];
            for (let k = 0; k < 2; k++) {
                const vi = i * 2 + k;
                positions[vi * 3] = p.pos.x + p.normal.x * 0.01;
                positions[vi * 3 + 1] = p.pos.y + p.normal.y * 0.01;
                positions[vi * 3 + 2] = p.pos.z + p.normal.z * 0.01;

                aSide[vi * 3] = p.side.x;
                aSide[vi * 3 + 1] = p.side.y;
                aSide[vi * 3 + 2] = p.side.z;

                aAcross[vi] = k === 0 ? -1.0 : 1.0;
                aDist[vi] = p.dist;
            }
        }

        for (let i = 0; i < n - 1; i++) {
            const a = i * 2;
            indices.push(a, a + 1, a + 2);
            indices.push(a + 1, a + 3, a + 2);
        }

        const vd = new VertexData();
        vd.positions = positions;
        vd.indices = indices;

        this.hemMat = new ShaderMaterial(
            "auroraHem",
            this.scene,
            { vertex: "auroraHem", fragment: "auroraHem" },
            {
                attributes: ["position", "aSide", "aAcross", "aDist"],
                uniforms: [
                    "viewProjection", "uHeight", "uGrown", "uTotal", "uFlow",
                    "uBright", "uHem", "uMid", "uLifeAlpha", "uTime"
                ],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        this.hemMat.backFaceCulling = false;
        this.hemMat.alphaMode = Constants.ALPHA_ADD;
        this.hemMat.needAlphaBlending = () => true;
        this.hemMat.needAlphaTesting = () => false;
        this._materials.push(this.hemMat);

        this.hemMesh = new Mesh("auroraHemMesh", this.scene);
        vd.applyToMesh(this.hemMesh, false);
        this.hemMesh.setVerticesData("aSide", aSide, false, 3);
        this.hemMesh.setVerticesData("aAcross", aAcross, false, 1);
        this.hemMesh.setVerticesData("aDist", aDist, false, 1);
        this.hemMesh.material = this.hemMat;
        this.hemMesh.renderingGroupId = 2;
        this.hemMesh.isPickable = false;
    }

    _buildMotes(seed) {
        const path = this.path;
        if (path.length < 2) return;

        let s = (seed * 1337) || 45678;
        const rnd = () => {
            s = (s * 9301 + 49297) % 233280;
            return s / 233280;
        };

        const moteCount = Math.min(MAX_MOTES_PER_SEGMENT, Math.max(16, Math.floor(this.total * 6)));
        this.motes = [];

        for (let i = 0; i < moteCount; i++) {
            const pIndex = Math.floor(rnd() * path.length);
            const p = path[pIndex];
            const v = Math.pow(rnd(), 1.4); // cluster toward hem

            this.motes.push({
                base: p.pos.clone(),
                up: p.normal.clone(),
                side: p.side.clone(),
                v: v,
                dist: p.dist,
                size: 0.015 + rnd() * 0.025,
                phase: rnd() * Math.PI * 2,
                twinkle: 0.8 + rnd() * 2.5,
                colorMix: rnd(),
            });
        }

        // Build Billboard Mesh for Motes
        const quadCount = this.motes.length;
        const pos = new Float32Array(quadCount * 4 * 3);
        const iPos = new Float32Array(quadCount * 4 * 3);
        const iColor = new Float32Array(quadCount * 4 * 4);
        const iSize = new Float32Array(quadCount * 4);
        const indices = [];

        for (let i = 0; i < quadCount; i++) {
            const baseV = i * 4;
            // Quad corners: (-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)
            pos[(baseV + 0) * 3] = -0.5; pos[(baseV + 0) * 3 + 1] = -0.5; pos[(baseV + 0) * 3 + 2] = 0;
            pos[(baseV + 1) * 3] = 0.5;  pos[(baseV + 1) * 3 + 1] = -0.5; pos[(baseV + 1) * 3 + 2] = 0;
            pos[(baseV + 2) * 3] = 0.5;  pos[(baseV + 2) * 3 + 1] = 0.5;  pos[(baseV + 2) * 3 + 2] = 0;
            pos[(baseV + 3) * 3] = -0.5; pos[(baseV + 3) * 3 + 1] = 0.5;  pos[(baseV + 3) * 3 + 2] = 0;

            indices.push(baseV + 0, baseV + 1, baseV + 2);
            indices.push(baseV + 0, baseV + 2, baseV + 3);
        }

        const vd = new VertexData();
        vd.positions = pos;
        vd.indices = indices;

        this.moteMat = new ShaderMaterial(
            "auroraMoteMat",
            this.scene,
            { vertex: "auroraMote", fragment: "auroraMote" },
            {
                attributes: ["position", "iPos", "iColor", "iSize"],
                uniforms: ["viewProjection", "cameraRight", "cameraUp"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        this.moteMat.backFaceCulling = false;
        this.moteMat.alphaMode = Constants.ALPHA_ADD;
        this.moteMat.needAlphaBlending = () => true;
        this.moteMat.needAlphaTesting = () => false;
        this._materials.push(this.moteMat);

        this.moteMesh = new Mesh("auroraMotes", this.scene);
        vd.applyToMesh(this.moteMesh, false);
        this.moteMesh.setVerticesData("iPos", iPos, true, 3);
        this.moteMesh.setVerticesData("iColor", iColor, true, 4);
        this.moteMesh.setVerticesData("iSize", iSize, true, 1);
        this.moteMesh.material = this.moteMat;
        this.moteMesh.renderingGroupId = 2;
        this.moteMesh.isPickable = false;

        this._moteIPos = iPos;
        this._moteIColor = iColor;
        this._moteISize = iSize;
    }

    update(dt, t, camera, settings) {
        this.age += dt;
        if (this.grown < this.total + 2.0) {
            this.grown += dt * (settings.flow * 8.0 + 12.0);
        }

        // Fade out as age approaches maxDuration
        const fadeStart = this.maxDuration * 0.65;
        if (this.age > fadeStart) {
            this.lifeAlpha = Math.max(0, 1.0 - (this.age - fadeStart) / (this.maxDuration - fadeStart));
        } else {
            this.lifeAlpha = 1.0;
        }

        if (this.age >= this.maxDuration) {
            this.dead = true;
            this.dispose();
            return;
        }

        // Apply uniforms
        const palName = settings.palette || "Borealis";
        const pal = AURORA_PALETTES[palName === "Spectrum" ? "Borealis" : palName] || AURORA_PALETTES.Borealis;
        const isSpectrum = palName === "Spectrum" ? 1.0 : 0.0;

        for (let i = 0; i < this._materials.length; i++) {
            const m = this._materials[i];
            m.setFloat("uTime", t);
            m.setFloat("uGrown", this.grown);
            m.setFloat("uTotal", Math.max(this.total, 0.01));
            m.setFloat("uHeight", settings.height);
            m.setFloat("uWave", settings.wave);
            m.setFloat("uFlow", settings.flow);
            m.setFloat("uRays", settings.rays);
            m.setFloat("uBright", settings.brightness);
            m.setFloat("uSpectrum", isSpectrum);
            m.setColor3("uHem", pal.hem);
            m.setColor3("uMid", pal.mid);
            m.setColor3("uTop", pal.top);
            m.setFloat("uLifeAlpha", this.lifeAlpha);
        }

        // Update Motes
        this._updateMotes(t, camera, settings, pal);
    }

    _updateMotes(t, camera, settings, pal) {
        if (!this.motes || !this.moteMesh || this.motes.length === 0) return;

        const flow = t * settings.flow;
        const open = this.grown;
        const iPos = this._moteIPos;
        const iColor = this._moteIColor;
        const iSize = this._moteISize;
        const count = this.motes.length;
        // Scale sparkles density per segment by the ratio of slider value (0..240)
        const maxActive = Math.min(count, Math.floor(count * (settings.sparkles / 240)));

        for (let i = 0; i < count; i++) {
            const m = this.motes[i];
            const baseV = i * 4;

            if (i >= maxActive || m.dist > open || this.lifeAlpha <= 0.01) {
                for (let k = 0; k < 4; k++) {
                    iSize[baseV + k] = 0;
                    iColor[(baseV + k) * 4 + 3] = 0;
                }
                continue;
            }

            // Wave synchronization with the curtain
            const lift = settings.height * m.v * (0.35 + 0.65 * Math.min((open - m.dist) / 0.4, 1.0));
            const sway = Math.sin(m.dist * 6.3 + flow * 1.1) * settings.wave * 0.17 * Math.pow(m.v, 1.35);
            const bob = Math.sin(flow * 0.6 + m.phase) * 0.02;

            const px = m.base.x + m.up.x * (lift + bob) + m.side.x * (sway + Math.sin(flow * 0.4 + m.phase * 1.7) * 0.02);
            const py = m.base.y + m.up.y * (lift + bob) + m.side.y * (sway + Math.sin(flow * 0.4 + m.phase * 1.7) * 0.02);
            const pz = m.base.z + m.up.z * (lift + bob) + m.side.z * (sway + Math.sin(flow * 0.4 + m.phase * 1.7) * 0.02);

            const tw = Math.pow(0.5 + 0.5 * Math.sin(flow * m.twinkle * 2.0 + m.phase), 2.5);
            const sz = m.size * (0.7 + tw * 0.6);

            // Lerp color between Hem and Top
            const cr = pal.hem.r + (pal.top.r - pal.hem.r) * m.colorMix;
            const cg = pal.hem.g + (pal.top.g - pal.hem.g) * m.colorMix;
            const cb = pal.hem.b + (pal.top.b - pal.hem.b) * m.colorMix;
            const alpha = (0.25 + tw * 1.3) * settings.brightness * this.lifeAlpha;

            for (let k = 0; k < 4; k++) {
                const vi = baseV + k;
                iPos[vi * 3] = px;
                iPos[vi * 3 + 1] = py;
                iPos[vi * 3 + 2] = pz;
                iSize[vi] = sz;

                iColor[vi * 4] = cr;
                iColor[vi * 4 + 1] = cg;
                iColor[vi * 4 + 2] = cb;
                iColor[vi * 4 + 3] = alpha;
            }
        }

        this.moteMesh.updateVerticesData("iPos", iPos);
        this.moteMesh.updateVerticesData("iColor", iColor);
        this.moteMesh.updateVerticesData("iSize", iSize);

        if (camera && this.moteMat) {
            this.moteMat.setVector3("cameraRight", camera.right || new Vector3(1, 0, 0));
            this.moteMat.setVector3("cameraUp", camera.up || new Vector3(0, 1, 0));
        }
    }

    dispose() {
        if (this.frontMesh) this.frontMesh.dispose();
        if (this.backMesh) this.backMesh.dispose();
        if (this.hemMesh) this.hemMesh.dispose();
        if (this.moteMesh) this.moteMesh.dispose();
        for (let i = 0; i < this._materials.length; i++) {
            this._materials[i].dispose();
        }
        this._materials = [];
    }
}

// ------------------------------------------------------------- Master System

export class AuroraSilkSystem {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../spells/spellSystem.js").SpellSystem} [spells]
     */
    constructor(scene, terrain, spells) {
        this.scene = scene;
        this.terrain = terrain;
        this.spells = spells || null;

        /** @type {AuroraTrailSegment[]} */
        this.segments = [];

        /** @type {Array<{pos:Vector3, normal:Vector3, side:Vector3, dist:number}>} */
        this._activePath = [];
        this._prevPos = new Vector3();
        this._travelled = 0;
        this._wasBoosting = false;
        this._seed = 1337;

        this.settings = {
            palette: S.auroraPalette || "Borealis",
            height: S.auroraHeight || 1.2,
            wave: S.auroraWave || 0.65,
            flow: S.auroraFlow || 1.2,
            rays: S.auroraRays || 0.75,
            brightness: S.auroraBrightness || 1.6,
            sparkles: S.auroraSparkles !== undefined ? S.auroraSparkles : 160,
            lightSpill: S.auroraLightSpill || 1.2,
            duration: S.auroraTrailDuration || 8.0,
        };

        this._listenSettings();
    }

    _listenSettings() {
        onChange([
            "auroraPalette", "auroraHeight", "auroraWave", "auroraFlow",
            "auroraRays", "auroraBrightness", "auroraSparkles", "auroraLightSpill",
            "auroraTrailDuration"
        ], () => {
            this.settings.palette = S.auroraPalette || "Borealis";
            this.settings.height = Number(S.auroraHeight) || 1.2;
            this.settings.wave = Number(S.auroraWave) || 0.65;
            this.settings.flow = Number(S.auroraFlow) || 1.2;
            this.settings.rays = Number(S.auroraRays) || 0.75;
            this.settings.brightness = Number(S.auroraBrightness) || 1.6;
            this.settings.sparkles = Number(S.auroraSparkles) !== undefined ? Number(S.auroraSparkles) : 160;
            this.settings.lightSpill = Number(S.auroraLightSpill) || 1.2;
            this.settings.duration = Number(S.auroraTrailDuration) || 8.0;
        });
    }

    /**
     * @param {number} dt
     * @param {import("../character/controller.js").CharacterController} character
     * @param {number} time
     * @param {import("../core/camera.js").CameraRig} [rig]
     */
    update(dt, character, time, rig) {
        const isBoosting = (character.boostActive || S.auroraAlwaysOn) && character.grounded && character.speed > 1.5;

        // Trace path while boosting
        if (isBoosting) {
            const fx = Math.sin(character.facing);
            const fz = Math.cos(character.facing);
            // Lay behind the boots
            const bx = character.position.x - fx * 0.25;
            const bz = character.position.z - fz * 0.25;
            const by = this.terrain ? this.terrain.heightAt(bx, bz) : character.position.y;
            const curPos = new Vector3(bx, by, bz);

            if (!this._wasBoosting || this._activePath.length === 0) {
                this._commitActiveSegment();
                this._activePath = [];
                this._travelled = 0;
                this._prevPos.copyFrom(curPos);

                const norm = new Vector3(0, 1, 0);
                if (this.terrain) this.terrain.normalAt(bx, bz, norm);
                const tangent = new Vector3(fx, 0, fz);
                const side = Vector3.Cross(tangent, norm).normalize();

                this._activePath.push({
                    pos: curPos.clone(),
                    normal: norm,
                    side: side,
                    dist: 0
                });
            } else {
                const stepDist = Vector3.Distance(curPos, this._prevPos);
                if (stepDist >= PATH_STEP) {
                    this._travelled += stepDist;
                    this._prevPos.copyFrom(curPos);

                    const norm = new Vector3(0, 1, 0);
                    if (this.terrain) this.terrain.normalAt(bx, bz, norm);
                    const tangent = new Vector3(fx, 0, fz);
                    const side = Vector3.Cross(tangent, norm).normalize();

                    this._activePath.push({
                        pos: curPos.clone(),
                        normal: norm,
                        side: side,
                        dist: this._travelled
                    });

                    // If path reaches buffer cap, flush and start linked segment
                    if (this._activePath.length >= MAX_POINTS_PER_SEGMENT) {
                        this._commitActiveSegment();
                        this._activePath = [{
                            pos: curPos.clone(),
                            normal: norm,
                            side: side,
                            dist: 0
                        }];
                        this._travelled = 0;
                    }
                }
            }
            this._wasBoosting = true;
        } else {
            if (this._wasBoosting) {
                this._commitActiveSegment();
                this._wasBoosting = false;
            }
        }

        // Update all living trail segments
        for (let i = this.segments.length - 1; i >= 0; i--) {
            const seg = this.segments[i];
            seg.update(dt, time, rig, this.settings);
            if (seg.dead) {
                this.segments.splice(i, 1);
            }
        }

        // Dynamic light spill injection to the spells light pool (subsurface light on snow/robe/spray)
        if (this.spells && this.spells.lights && this.settings.lightSpill > 0.05) {
            const palName = this.settings.palette || "Borealis";
            const pal = AURORA_PALETTES[palName === "Spectrum" ? "Borealis" : palName] || AURORA_PALETTES.Borealis;

            // Gather all path points with their respective fade factors (newest to oldest)
            const allPoints = [];

            // Active path is fully alive (alpha = 1.0):
            for (let i = this._activePath.length - 1; i >= 0; i--) {
                allPoints.push({ pos: this._activePath[i].pos, alpha: 1.0 });
            }
            // Segments fade out over time:
            for (let s = this.segments.length - 1; s >= 0; s--) {
                const seg = this.segments[s];
                if (seg.lifeAlpha > 0.01) {
                    for (let i = seg.path.length - 1; i >= 0; i--) {
                        allPoints.push({ pos: seg.path[i].pos, alpha: seg.lifeAlpha });
                    }
                }
            }

            if (allPoints.length > 0) {
                const numLights = 4;
                // Target distances (in meters) behind the player board to place our 4 cascading lights
                const targetSpacing = [0.0, 7.0, 16.0, 27.0];
                const targetRadii = [9.0, 8.0, 7.0, 6.0];
                // Base intensities (can be high for massive neon emission)
                const targetIntensities = [28.0, 20.0, 14.0, 8.0];

                let currentIdx = 0;
                let currentDist = 0;

                for (let l = 0; l < numLights; l++) {
                    const targetD = targetSpacing[l];

                    // Advance along allPoints until we reach targetD
                    while (currentIdx < allPoints.length - 1 && currentDist < targetD) {
                        const p1 = allPoints[currentIdx];
                        const p2 = allPoints[currentIdx + 1];
                        const d = Vector3.Distance(p1.pos, p2.pos);
                        if (currentDist + d > targetD) {
                            // Interpolate and place the light
                            const t = (targetD - currentDist) / d;
                            const pos = Vector3.Lerp(p1.pos, p2.pos, t);
                            const alpha = p1.alpha + (p2.alpha - p1.alpha) * t;

                            const breathe = 0.75 + 0.25 * Math.sin(time * 1.5 * this.settings.flow + l * 2.0);
                            const intensity = targetIntensities[l] * this.settings.brightness * (this.settings.lightSpill / 1.2) * breathe * alpha;
                            const radius = targetRadii[l] * (0.85 + 0.15 * Math.sin(time * 0.8 + l));
                            const lColor = l % 2 === 1 ? pal.top : pal.hem;

                            this.spells.lights.add(
                                pos.x, pos.y + 0.25, pos.z,
                                radius,
                                lColor.r, lColor.g, lColor.b,
                                intensity
                            );

                            currentDist = targetD;
                            break;
                        }
                        currentDist += d;
                        currentIdx++;
                    }

                    // Fallback: if we run out of path but still have lights, place at the oldest trail point with decay
                    if (currentIdx >= allPoints.length - 1 && l < numLights) {
                        const pt = allPoints[allPoints.length - 1];
                        if (pt) {
                            const breathe = 0.75 + 0.25 * Math.sin(time * 1.5 * this.settings.flow + l * 2.0);
                            const decay = Math.max(0, 1.0 - (targetD - currentDist) / 10.0);
                            const intensity = targetIntensities[l] * this.settings.brightness * (this.settings.lightSpill / 1.2) * breathe * decay * pt.alpha;
                            const radius = targetRadii[l] * (0.85 + 0.15 * Math.sin(time * 0.8 + l));
                            const lColor = l % 2 === 1 ? pal.top : pal.hem;

                            if (intensity > 0.05) {
                                this.spells.lights.add(
                                    pt.pos.x, pt.pos.y + 0.25, pt.pos.z,
                                    radius,
                                    lColor.r, lColor.g, lColor.b,
                                    intensity
                                );
                            }
                        }
                        break;
                    }
                }
            }
        }
    }

    _commitActiveSegment() {
        if (this._activePath.length >= 3) {
            this._seed = (this._seed + 1) % 99999;
            const seg = new AuroraTrailSegment(
                this.scene,
                this._activePath,
                this._seed,
                this.settings.duration,
                this.spells
            );
            this.segments.push(seg);
        }
        this._activePath = [];
    }

    dispose() {
        for (let i = 0; i < this.segments.length; i++) {
            this.segments[i].dispose();
        }
        this.segments = [];
    }
}
