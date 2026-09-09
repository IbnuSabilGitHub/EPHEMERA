/**
 * @module particles — Pooled, CPU-simulated, GPU-billboarded snow spray particle system.
 *
 * One system serves every source of airborne snow in the demo: footfalls now,
 * the snow-surf plume and the spell spray later. That is deliberate. A separate
 * emitter per effect means separate pipelines, separate warm-up, separate
 * sorting, and five slightly different ideas about what lit snow powder looks
 * like. There is one pipeline here and one lighting model.
 *
 * Simulation is on the CPU because the particle count is small (a footfall is
 * eighteen grains) and the alternative — a compute pass plus indirect draw —
 * costs more in dispatch overhead than the whole simulation costs to run. What
 * *is* on the GPU is the expansion: the mesh is a static grid of quads whose
 * only vertex attribute is a particle index and a corner, and the vertex shader
 * fetches the particle's state out of a small data texture. So the CPU writes
 * eight floats per live particle per frame and nothing else crosses the bus.
 *
 * Allocation: none per frame. Everything is a typed array sized at construction,
 * and dead particles are recycled through a free ring rather than compacted.
 */

import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3, Vector4 } from "@babylonjs/core/Maths/math";

import { S } from "../core/settings.js";
import { whenReady, bindMatrixArray } from "../core/gpuUtil.js";
import { CASCADE_COUNT } from "../render/shadows.js";
import { SPELL_LIGHT_UNIFORMS } from "../spells/spellLights.js";

/**
 * Pool size. A hard cap, not a target — an emission is simply dropped when it is
 * exhausted.
 *
 * Sized for the surf plume, which is the heaviest consumer by an order of
 * magnitude and which needs sheer count more than it needs anything else: at
 * 1200 live grains the plume renders as a field of separated soft discs — legible
 * as bokeh, not as snow — and the only thing that turns that into a continuous
 * mass is enough of them to overlap. 75 a metre at 19.5 m/s across two
 * populations lands near 3500 live, and the footfall kick and the spells still
 * have to fit alongside.
 *
 * The cost of the headroom is one pass over the array per frame — 5120 iterations
 * of a dozen flops, which does not register — plus 160 KB of data texture.
 */
const CAPACITY = 5120;

/** Terminal fall speed of a snow grain, m/s. Drag is tuned to land here. */
const TERMINAL = 1.9;

const _right = new Vector3();
const _up = new Vector3();
const _splits = new Vector4();

export class SprayField {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("../terrain/terrain.js").Terrain} terrain
     * @param {import("../render/sky.js").Sky} sky
     * @param {import("../render/shadows.js").ShadowSystem} shadows
     */
    constructor(scene, terrain, sky, shadows) {
        this.scene = scene;
        this.terrain = terrain;
        this.sky = sky;
        this.shadows = shadows;

        this.pos = new Float32Array(CAPACITY * 3);
        this.vel = new Float32Array(CAPACITY * 3);
        this.age = new Float32Array(CAPACITY);
        this.life = new Float32Array(CAPACITY);
        this.size = new Float32Array(CAPACITY);
        this.seed = new Float32Array(CAPACITY);
        /** 0 = powder puff, 1 = heavy clod. Drives edge hardness and opacity. */
        this.kind = new Float32Array(CAPACITY);
        /**
         * Linear drag coefficient, 1/s. Separate from `kind` on purpose.
         *
         * A plume has to look like powder — soft-edged, translucent, puffy —
         * and fly like a stone, because it is a mass of snow launched off a
         * wave at eight metres a second rather than a grain drifting down. With
         * drag welded to appearance, asking for the look costs 5.2/s of drag,
         * which stops the grain dead in 120 ms and inside the wave that threw
         * it.
         */
        this.drag = new Float32Array(CAPACITY);
        /** Index of the next slot to try. Wraps; a live slot is skipped. */
        this._next = 0;
        this.liveCount = 0;

        // Texture rows: 0 = (x, y, z, size), 1 = (age01, seed, kind, alpha).
        this._texData = new Float32Array(CAPACITY * 2 * 4);
        this.dataTex = RawTexture.CreateRGBATexture(
            this._texData, CAPACITY, 2, scene,
            false, false,
            Constants.TEXTURE_NEAREST_SAMPLINGMODE,
            Constants.TEXTURETYPE_FLOAT
        );
        this.dataTex.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.dataTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;

        this.mesh = buildQuadMesh(scene);
        this.material = this._makeMaterial();
        this.mesh.material = this.material;
        // After the opaque pass: these are alpha-blended and write no depth.
        this.mesh.renderingGroupId = 2;

        this._camPos = new Vector3();
        this._t = 0;
    }

    _makeMaterial() {
        const mat = new ShaderMaterial(
            "spray", this.scene, { vertex: "spray", fragment: "spray" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "cameraPos", "camRight", "camUp",
                    "sunDir", "sunRadiance", "shR",
                    "cascadeMatrices", "cascadeSplits", "cascadeParams",
                    "shadowTexel", "shadowSoftness", "shadowBias",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity",
                    ...SPELL_LIGHT_UNIFORMS,
                ],
                samplers: ["sprayTex", "skyLUT", "cascade0", "cascade1", "cascade2"],
                shaderLanguage: ShaderLanguage.WGSL,
                needAlphaBlending: true,
            }
        );
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        mat.alphaMode = Constants.ALPHA_COMBINE;
        // ShaderMaterial decides blending from `alpha` and its option flag; this
        // makes it unambiguous whichever version is underneath.
        mat.needAlphaBlending = () => true;
        mat.setTexture("sprayTex", this.dataTex);
        mat.setTexture("skyLUT", this.sky.lut);
        for (let i = 0; i < CASCADE_COUNT; i++) {
            mat.setTexture("cascade" + i, this.shadows.maps[i]);
        }
        return mat;
    }

    /**
     * Clear all particles and reset capacity on spawn or teleport.
     */
    reset() {
        this.life.fill(0);
        this.age.fill(0);
        this.liveCount = 0;
        this._texData.fill(0);
        if (this.dataTex) this.dataTex.update(this._texData);
        if (this.mesh) this.mesh.isVisible = false;
    }

    /**
     * Emit one grain. Everything is world space.
     *
     * @param {number} x @param {number} y @param {number} z
     * @param {number} vx @param {number} vy @param {number} vz
     * @param {number} size metres, radius
     * @param {number} life seconds
     * @param {number} kind 0 powder, 1 clod — appearance only
     * @param {number} [drag] 1/s. Defaults to the fall-in-place value for a
     *   grain of settling powder; pass something near 1 for anything thrown.
     */
    emit(x, y, z, vx, vy, vz, size, life, kind, drag) {
        // Find a free slot. Bounded scan: after CAPACITY tries the pool is full
        // and the emission is simply dropped, which at these counts never
        // happens and is the right failure anyway — a hitch is worse than a
        // missing grain.
        let i = this._next;
        for (let n = 0; n < CAPACITY; n++) {
            if (this.age[i] >= this.life[i]) break;
            i = (i + 1) % CAPACITY;
            if (n === CAPACITY - 1) return;
        }
        this._next = (i + 1) % CAPACITY;

        const o = i * 3;
        this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
        this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
        this.age[i] = 0;
        this.life[i] = life;
        this.size[i] = size;
        this.kind[i] = kind;
        this.drag[i] = drag === undefined ? (kind > 0.5 ? 1.1 : 5.2) : drag;
        this.seed[i] = (i * 0.618033 + x * 0.137 + z * 0.311) % 1;
    }

    /**
     * Advance and upload.
     * @param {number} dt
     * @param {Vector3} cameraPos
     */
    update(dt, cameraPos) {
        this._t += dt;
        this._camPos.copyFrom(cameraPos);

        const h = Math.min(dt, 1 / 30);
        const wa = (S.windDirection * Math.PI) / 180;
        const wx = Math.sin(wa) * 2.4 * S.windStrength;
        const wz = Math.cos(wa) * 2.4 * S.windStrength;

        const d = this._texData;
        let live = 0;

        for (let i = 0; i < CAPACITY; i++) {
            const o = i * 3;
            const to = i * 4;
            const t1 = (CAPACITY + i) * 4;

            if (this.age[i] >= this.life[i]) {
                // A dead slot still has to be written, or the last frame's
                // corpse keeps rendering. Zero size collapses the quad.
                d[to + 3] = 0;
                d[t1 + 3] = 0;
                continue;
            }

            this.age[i] += h;
            const a01 = this.age[i] / this.life[i];

            // Drag toward the wind horizontally and toward terminal vertically.
            // A settling grain reaches equilibrium almost at once; anything
            // thrown hard carries its arc. See the note on `drag` above.
            const k = this.drag[i];
            const vy = this.vel[o + 1];
            this.vel[o] += (wx - this.vel[o]) * Math.min(1, k * h);
            this.vel[o + 2] += (wz - this.vel[o + 2]) * Math.min(1, k * h);
            this.vel[o + 1] = vy + (-9.81 - k * (vy + TERMINAL)) * h;

            this.pos[o] += this.vel[o] * h;
            this.pos[o + 1] += this.vel[o + 1] * h;
            this.pos[o + 2] += this.vel[o + 2] * h;

            // Settle on the snow instead of falling through it. The grain does
            // not bounce — it is snow landing on snow — it just stops and fades.
            const g = this.terrain.heightAt(this.pos[o], this.pos[o + 2]);
            if (this.pos[o + 1] < g) {
                this.pos[o + 1] = g;
                this.vel[o] *= 0.2; this.vel[o + 1] = 0; this.vel[o + 2] *= 0.2;
                // Kill it faster once it is down.
                this.age[i] += h * 2.5;
            }

            // Puffs expand as they disperse; clods do not.
            const grow = this.kind[i] > 0.5 ? 1.0 : 1.0 + a01 * 1.3;
            // Fade in fast, out slowly.
            const alpha =
                Math.min(1, a01 * 8) * (1 - a01) * (1 - a01);

            d[to] = this.pos[o];
            d[to + 1] = this.pos[o + 1];
            d[to + 2] = this.pos[o + 2];
            d[to + 3] = this.size[i] * grow;
            d[t1] = a01;
            d[t1 + 1] = this.seed[i];
            d[t1 + 2] = this.kind[i];
            d[t1 + 3] = alpha;
            live++;
        }

        this.liveCount = live;
        this.dataTex.update(d);
        this._pushUniforms();
    }

    _pushUniforms() {
        const m = this.material;
        const sky = this.sky;
        const sh = this.shadows;
        const cam = this.scene.activeCamera;

        // Billboard basis, straight off the view matrix.
        const v = cam.getViewMatrix();
        _right.set(v.m[0], v.m[4], v.m[8]);
        _up.set(v.m[1], v.m[5], v.m[9]);

        m.setVector3("cameraPos", this._camPos);
        m.setVector3("camRight", _right);
        m.setVector3("camUp", _up);
        m.setVector3("sunDir", sky.sunDir);
        m.setColor3("sunRadiance", sky.sunRadiance);
        m.setArray4("shR", sky.sh);

        bindMatrixArray(m, "cascadeMatrices", sh.matrixData);
        _splits.set(sh.splits[0], sh.splits[1], sh.splits[2], sh.splits[3]);
        m.setVector4("cascadeSplits", _splits);
        m.setArray4("cascadeParams", sh.paramData);
        m.setFloat("shadowTexel", sh.texelSize);
        m.setFloat("shadowSoftness", 1.6);
        m.setFloat("shadowBias", 0.05);

        m.setFloat("fogDensity", S.fogDensity);
        m.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        m.setFloat("fogStart", S.fogStart);
        m.setFloat("aerialStrength", S.aerialStrength);
        m.setFloat("ambientIntensity", S.ambientIntensity);
    }
    emitLandingDust(pos, intensity, isIce = false) {
        if (intensity <= 0.001) return;
        const iceVal = typeof isIce === "boolean" ? (isIce ? 1.0 : 0.0) : Math.max(0, Math.min(1, isIce));
        
        // Scale count directly by intensity so zero/low intensity emits zero/few particles
        const rawCount = iceVal > 0.5 ? (12 + Math.floor(intensity * 18)) : (24 + Math.floor(intensity * 36));
        const count = Math.floor(rawCount * Math.min(1.0, intensity * 2.5));
        if (count <= 0) return;

        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const particleIsIce = Math.random() < iceVal;
            const speedScale = particleIsIce ? 1.6 : 1.0;
            const speed = (2.5 + Math.random() * 3.5) * intensity * speedScale;
            
            const vx = Math.cos(angle) * speed;
            const vz = Math.sin(angle) * speed;
            const vy = (particleIsIce ? 0.8 + Math.random() * 1.8 : 1.5 + Math.random() * 2.5) * intensity;

            const size = particleIsIce ? (0.008 + Math.random() * 0.012) : (0.15 + Math.random() * 0.25);
            const life = particleIsIce ? (0.35 + Math.random() * 0.35) : (0.8 + Math.random() * 0.6);
            const kind = particleIsIce ? 1 : 0; // 1 = ice clod/chip, 0 = powder puff
            const drag = particleIsIce ? (0.4 + Math.random() * 0.6) : (1.2 + Math.random() * 1.5);

            // Offset position slightly outwards radially to look like a ring expanding from the feet
            const offsetDist = 0.15 + Math.random() * 0.15;
            const px = pos.x + Math.cos(angle) * offsetDist;
            const py = pos.y + 0.05;
            const pz = pos.z + Math.sin(angle) * offsetDist;

            this.emit(px, py, pz, vx, vy, vz, size, life, kind, drag);
        }
    }


    /**
     * Emits sharp, high-speed crystalline ice blade sparks along board carving edge.
     */
    emitIceSparks(x, y, z, vx, vy, vz, count = 1, speedScale = 1.0) {
        for (let i = 0; i < count; i++) {
            const spread = 0.35;
            const rx = (Math.random() - 0.5) * spread;
            const ry = Math.random() * 0.20;
            const rz = (Math.random() - 0.5) * spread;

            const px = x + rx;
            const py = y + 0.03 + ry;
            const pz = z + rz;

            const svx = vx * speedScale + (Math.random() - 0.5) * 2.2;
            const svy = Math.abs(vy) + 0.6 + Math.random() * 1.8;
            const svz = vz * speedScale + (Math.random() - 0.5) * 2.2;

            const size = 0.025 + Math.random() * 0.040;
            const life = 0.35 + Math.random() * 0.40;
            const kind = 1;
            const drag = 0.4 + Math.random() * 0.5;

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }
    }

    /**
     * Emits fine crystalline ice skate shavings along boots/skate edges on frozen ice.
     * Delicate, non-exaggerated chips with crisp low-trajectory fan.
     */
    emitIceSkateShavings(x, y, z, vx, vy, vz, count = 2) {
        for (let i = 0; i < count; i++) {
            const spread = 0.18;
            const rx = (Math.random() - 0.5) * spread;
            const rz = (Math.random() - 0.5) * spread;

            const px = x + rx;
            const py = y + 0.025;
            const pz = z + rz;

            const svx = vx * 0.60 + (Math.random() - 0.5) * 1.2;
            const svy = 0.30 + Math.random() * 0.45;
            const svz = vz * 0.60 + (Math.random() - 0.5) * 1.2;

            const size = 0.014 + Math.random() * 0.018; // delicate, realistic scale
            const life = 0.26 + Math.random() * 0.20;
            const kind = 1; // 1 = faceted ice crystal chip
            const drag = 0.8 + Math.random() * 0.6;

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }
    }

    /**
     * Emits explosive ignition shockwave and backfire propellant plume on turbo engagement.
     * @param {{x: number, y: number, z: number}} pos
     * @param {number} facing
     * @param {number} [iceFactor=0]
     */
    emitTurboIgnitionBlast(pos, facing, iceFactor = 0) {
        const onIce = iceFactor > 0.25;
        const snowScale = Math.max(0, 1.0 - iceFactor * 1.2);
        const count = onIce ? 16 : 32;
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        const rx = Math.cos(facing);
        const rz = -Math.sin(facing);

        // 1. Backward high-velocity propellant cone
        for (let i = 0; i < count; i++) {
            const coneAngle = (Math.random() - 0.5) * 0.45;
            const cosC = Math.cos(coneAngle);
            const sinC = Math.sin(coneAngle);
            const jetSpeed = 12.0 + Math.random() * 16.0;
            const spreadVert = 0.4 + Math.random() * (onIce ? 1.8 : 3.2);

            // Backward vector rotated by lateral coneAngle
            const dirX = -fx * cosC + rx * sinC;
            const dirZ = -fz * cosC + rz * sinC;

            const svx = dirX * jetSpeed;
            const svy = spreadVert;
            const svz = dirZ * jetSpeed;

            const px = pos.x - fx * 0.45 + (Math.random() - 0.5) * 0.20;
            const py = pos.y + 0.08 + Math.random() * 0.10;
            const pz = pos.z - fz * 0.45 + (Math.random() - 0.5) * 0.20;

            const size = onIce ? (0.015 + Math.random() * 0.025) : (0.040 + Math.random() * 0.065);
            const life = onIce ? (0.22 + Math.random() * 0.20) : (0.35 + Math.random() * 0.30);
            const kind = onIce ? 1 : (Math.random() < 0.65 ? 1 : 0); // 1 = crisp glinting ice crystals on ice
            const drag = onIce ? 0.6 : (0.8 + Math.random() * 1.2);

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }

        // 2. Radial ground expansion shock ring (only on soft snow, not on hard ice)
        const ringCount = Math.floor(16 * snowScale);
        for (let i = 0; i < ringCount; i++) {
            const ang = (i / ringCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
            const ringSpeed = 5.5 + Math.random() * 4.5;
            const rvx = Math.cos(ang) * ringSpeed;
            const rvz = Math.sin(ang) * ringSpeed;
            const rvy = 0.5 + Math.random() * 1.2;

            const px = pos.x + Math.cos(ang) * 0.25;
            const py = pos.y + 0.05;
            const pz = pos.z + Math.sin(ang) * 0.25;

            const size = 0.07 + Math.random() * 0.09;
            const life = 0.35 + Math.random() * 0.25;
            const kind = 0; // soft expanding powder ring
            const drag = 2.4 + Math.random() * 1.5;

            this.emit(px, py, pz, rvx, rvy, rvz, size, life, kind, drag);
        }
    }

    /**
     * Emits continuous high-pressure jet exhaust plume and trailing sparks while turbo is active.
     * @param {{x: number, y: number, z: number}} pos
     * @param {number} facing
     * @param {number} speed
     * @param {number} turboIntensity
     * @param {number} [iceFactor=0]
     */
    emitTurboExhaust(pos, facing, speed, turboIntensity, iceFactor = 0) {
        if (turboIntensity <= 0.05) return;
        const count = Math.min(8, Math.max(2, Math.floor(turboIntensity * 6)));
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        const rx = Math.cos(facing);
        const rz = -Math.sin(facing);

        for (let i = 0; i < count; i++) {
            const jetSpeed = (14.0 + Math.random() * 16.0) * turboIntensity;
            const latJitter = (Math.random() - 0.5) * 2.2;
            const vertJitter = 0.4 + Math.random() * 2.2;

            const svx = -fx * jetSpeed + rx * latJitter;
            const svy = vertJitter;
            const svz = -fz * jetSpeed + rz * latJitter;

            // Spawn at tail of the surfboard
            const px = pos.x - fx * 0.55 + rx * (Math.random() - 0.5) * 0.22;
            const py = pos.y + 0.06 + Math.random() * 0.08;
            const pz = pos.z - fz * 0.55 + rz * (Math.random() - 0.5) * 0.22;

            const isSpark = Math.random() < (0.45 + iceFactor * 0.35);
            const size = isSpark ? (0.015 + Math.random() * 0.025) : (0.055 + Math.random() * 0.075);
            const life = isSpark ? (0.22 + Math.random() * 0.25) : (0.35 + Math.random() * 0.30);
            const kind = isSpark ? 1 : 0;
            const drag = isSpark ? 0.6 : 1.8;

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }
    }

    /**
     * Emits soft cooling exhaust vapor puff upon releasing boost.
     * @param {{x: number, y: number, z: number}} pos
     * @param {number} facing
     * @param {number} pressure 0..1
     */
    emitTurboVentPuff(pos, facing, pressure = 1.0) {
        const count = Math.floor(8 + pressure * 10);
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        const rx = Math.cos(facing);
        const rz = -Math.sin(facing);

        for (let i = 0; i < count; i++) {
            const spreadLat = (Math.random() - 0.5) * 2.4;
            const puffSpeed = 3.0 + Math.random() * 4.5 * pressure;
            const svx = -fx * puffSpeed + rx * spreadLat;
            const svy = 0.8 + Math.random() * 1.5;
            const svz = -fz * puffSpeed + rz * spreadLat;

            const px = pos.x - fx * 0.45 + rx * (Math.random() - 0.5) * 0.3;
            const py = pos.y + 0.08 + Math.random() * 0.1;
            const pz = pos.z - fz * 0.45 + rz * (Math.random() - 0.5) * 0.3;

            const size = 0.06 + Math.random() * 0.08 * pressure;
            const life = 0.28 + Math.random() * 0.22;
            const kind = 0; // soft expanding cooling mist
            const drag = 2.2 + Math.random() * 1.0;

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }
    }

    /**
     * Emits billowing thermal steam clouds from superheated plasma exhaust sublimating ice/snow.
     * @param {{x: number, y: number, z: number}} pos
     * @param {number} facing
     * @param {number} turboK 0..1
     * @param {boolean|number} [isIce=false]
     */
    emitTurboSteamSublimation(pos, facing, turboK = 1.0, isIce = false) {
        if (turboK <= 0.05) return;
        const count = isIce ? Math.floor(1 + turboK * 2) : Math.floor(2 + turboK * 4);
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        const rx = Math.cos(facing);
        const rz = -Math.sin(facing);

        for (let i = 0; i < count; i++) {
            const spreadLat = (Math.random() - 0.5) * (isIce ? 0.40 : 0.75);
            const spreadBack = -0.3 - Math.random() * (isIce ? 0.4 : 0.8);
            const px = pos.x + rx * spreadLat + fx * spreadBack;
            const py = pos.y + 0.04 + Math.random() * 0.15;
            const pz = pos.z + rz * spreadLat + fz * spreadBack;

            // Billowing steam: slight backward drift and gentle buoyant upward lift
            const svx = -fx * (1.2 + Math.random() * 1.8) + rx * (Math.random() - 0.5) * 1.5;
            const svy = (isIce ? 0.5 + Math.random() * 1.2 : 0.8 + Math.random() * 2.0) + turboK * 1.0;
            const svz = -fz * (1.2 + Math.random() * 1.8) + rz * (Math.random() - 0.5) * 1.5;

            const size = isIce ? (0.025 + Math.random() * 0.025) : (0.035 + Math.random() * 0.040 * (1.0 + turboK * 0.5));
            const life = isIce ? (0.35 + Math.random() * 0.25) : (0.50 + Math.random() * 0.40);
            const kind = 0; // 0 = soft expanding wispy steam cloud
            const drag = 2.4 + Math.random() * 1.2;

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }
    }

    /**
     * Emits Prandtl-Glauert Singularity condensation vapor cone when crossing Mach barrier.
     * @param {{x: number, y: number, z: number}} pos
     * @param {number} facing
     * @param {number} speed
     */
    emitSonicBoomVaporCone(pos, facing, speed) {
        const count = 32;
        const fx = Math.sin(facing);
        const fz = Math.cos(facing);
        const rx = Math.cos(facing);
        const rz = -Math.sin(facing);

        for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
            const r = 0.85 + Math.random() * 0.65;
            const px = pos.x + rx * Math.cos(ang) * r - fx * 0.2;
            const py = pos.y + 0.75 + Math.sin(ang) * (r * 0.7);
            const pz = pos.z + rz * Math.cos(ang) * r - fz * 0.2;

            // Radial expanding cone ring
            const svx = rx * Math.cos(ang) * 4.5 + fx * (speed * 0.4);
            const svy = Math.sin(ang) * 3.5;
            const svz = rz * Math.cos(ang) * 4.5 + fz * (speed * 0.4);

            const size = 0.065 + Math.random() * 0.08;
            const life = 0.28 + Math.random() * 0.20;
            const kind = 0; // soft condensation vapor
            const drag = 3.2;

            this.emit(px, py, pz, svx, svy, svz, size, life, kind, drag);
        }
    }



    async warmUp() {
        await whenReady(this.material, "spray material", [this.mesh, false]);
    }

    dispose() {
        this.mesh.dispose();
        this.material.dispose();
        this.dataTex.dispose();
    }
}

/**
 * A static grid of quads. `position` is `(particleIndex, cornerX, cornerY)` and
 * carries no geometry at all — the vertex shader places every corner.
 */
function buildQuadMesh(scene) {
    const pos = new Float32Array(CAPACITY * 4 * 3);
    const idx = new Uint32Array(CAPACITY * 6);
    const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];

    for (let i = 0; i < CAPACITY; i++) {
        for (let c = 0; c < 4; c++) {
            const o = (i * 4 + c) * 3;
            pos[o] = i;
            pos[o + 1] = CORNERS[c * 2];
            pos[o + 2] = CORNERS[c * 2 + 1];
        }
        const b = i * 4;
        const q = i * 6;
        idx[q] = b; idx[q + 1] = b + 1; idx[q + 2] = b + 2;
        idx[q + 3] = b; idx[q + 4] = b + 2; idx[q + 5] = b + 3;
    }

    const mesh = new Mesh("spray", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.applyToMesh(mesh, false);
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    mesh.metadata = { triangles: CAPACITY * 2, vertices: CAPACITY * 4 };
    return mesh;
}

export { CAPACITY as SPRAY_CAPACITY };

/**
 * Emits slow-moving mist from deep, fresh snow tracks under correct weather conditions.
 */
export class SublimationEmitter {
    /**
     * @param {SprayField} spray
     * @param {import("../render/sky.js").Sky} sky
     */
    constructor(spray, sky) {
        this.spray = spray;
        this.sky = sky;
        
        this.maxTracks = 100;
        this.tracks = new Float32Array(this.maxTracks * 4); // x, y, z, age
        this.trackIndex = 0;
        
        this.activeMistCount = 0;
        this.timeSinceLastEmit = 0;
    }

    /**
     * @param {number} x
     * @param {number} y
     * @param {number} z
     * @param {number} depth 
     */
    addTrack(x, y, z, depth) {
        if (depth > 0.4) {
            const idx = this.trackIndex * 4;
            this.tracks[idx] = x;
            this.tracks[idx + 1] = y;
            this.tracks[idx + 2] = z;
            this.tracks[idx + 3] = 0; // age = 0
            
            this.trackIndex = (this.trackIndex + 1) % this.maxTracks;
        }
    }

    reset() {
        this.tracks.fill(999);
        this.trackIndex = 0;
        this.activeMistCount = 0;
        this.timeSinceLastEmit = 0;
    }

    /**
     * @param {number} dt 
     * @param {{x: number, y: number, z: number}} characterPos
     */
    update(dt, characterPos) {
        // Age tracks and count active valid tracks
        let validTrackIndices = [];
        for (let i = 0; i < this.maxTracks; i++) {
            const idx = i * 4;
            if (this.tracks[idx + 3] < 10.0) { // Valid if younger than 10s
                this.tracks[idx + 3] += dt;
                validTrackIndices.push(i);
            }
        }

        // Mist conditions
        const sunElevationRad = 20 * Math.PI / 180;
        if (this.sky.sunElevation > sunElevationRad) return;
        
        // Decrement our estimate of active particles
        // Assumes lifetime ~3 seconds average. 
        this.activeMistCount = Math.max(0, this.activeMistCount - (this.activeMistCount / 3.0) * dt);

        if (validTrackIndices.length === 0) return;
        
        this.timeSinceLastEmit += dt;
        // Limit emission to not exceed 200 particles
        // 200 particles / 3s lifetime = ~66 particles/sec max rate
        const maxEmitRate = 60;
        const targetEmits = Math.floor(this.timeSinceLastEmit * maxEmitRate);
        
        if (targetEmits > 0) {
            this.timeSinceLastEmit -= targetEmits / maxEmitRate;
            
            // Sample up to 10 points per frame to spawn mist
            const sampleCount = Math.min(10, targetEmits);
            
            for (let i = 0; i < sampleCount; i++) {
                if (this.activeMistCount >= 200) break;

                const rIdx = validTrackIndices[Math.floor(Math.random() * validTrackIndices.length)];
                const baseIdx = rIdx * 4;
                
                const tx = this.tracks[baseIdx];
                const ty = this.tracks[baseIdx + 1];
                const tz = this.tracks[baseIdx + 2];
                
                // Distance to character check (limit to ~15m radius)
                const dx = tx - characterPos.x;
                const dz = tz - characterPos.z;
                if (dx * dx + dz * dz > 225) continue;

                // Random offsets for particle
                const px = tx + (Math.random() - 0.5) * 0.4;
                const pz = tz + (Math.random() - 0.5) * 0.4;
                const py = ty + 0.05 + Math.random() * 0.05;

                // Very slow upwards velocity with slight wind drift
                const wa = (this.spray.sky ? this.spray.sky.windAngle : 0); // Wind is handled by SprayField update
                const vx = (Math.random() - 0.5) * 0.05; 
                const vy = 0.1 + Math.random() * 0.2;
                const vz = (Math.random() - 0.5) * 0.05;

                const size = 0.02 + Math.random() * 0.03;
                const life = 2.0 + Math.random() * 2.0;
                const kind = 0; // Powder, translucent
                const drag = 1.0; 

                this.spray.emit(px, py, pz, vx, vy, vz, size, life, kind, drag);
                this.activeMistCount++;
            }
        }
    }
}
