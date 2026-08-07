/**
 * Spell 2 — Glacial Shards.
 *
 * Spawns 3 orbiting refractive ice shards that act as projectile ammo.
 * The player can fire them one by one at high velocity using LMB.
 */

import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Constants } from "@babylonjs/core/Engines/constants";
import { S } from "../core/settings.js";
import { SPELL_LIGHT_UNIFORMS } from "./spellLights.js";
import { input } from "../core/input.js";
import { groundRay } from "./bending.js";

const SHARD_COUNT = 3;

const STATE_INACTIVE = 0;
const STATE_ORBITING = 1;
const STATE_FLYING = 2;

export class GlacialShards {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.t = 0;
        this.ammo = 0;
        this.prevLmb = false;
        this.orbitSpeedBoost = 0;
        this.justHit = false;
        this.shards = [];
        this.shardStates = new Int32Array(SHARD_COUNT);
        this.startX = new Float32Array(SHARD_COUNT);
        this.startY = new Float32Array(SHARD_COUNT);
        this.startZ = new Float32Array(SHARD_COUNT);
        this.ctrlX = new Float32Array(SHARD_COUNT);
        this.ctrlY = new Float32Array(SHARD_COUNT);
        this.ctrlZ = new Float32Array(SHARD_COUNT);
        this.targetX = new Float32Array(SHARD_COUNT);
        this.targetY = new Float32Array(SHARD_COUNT);
        this.targetZ = new Float32Array(SHARD_COUNT);
        this.flightProgress = new Float32Array(SHARD_COUNT);
        this.flightSpeed = new Float32Array(SHARD_COUNT);

        // Build 3D assets
        const scene = this.ctx.crystals.scene;
        this.mat = new ShaderMaterial(
            "glacialShardMat", scene,
            { vertex: "proj", fragment: "proj" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "world", "cameraPos",
                    "sunDir", "sunRadiance", "shR",
                    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
                    "ambientIntensity", "sssStrength", "glintIntensity", "glintGrazing",
                    ...SPELL_LIGHT_UNIFORMS
                ],
                samplers: ["skyLUT"],
                shaderLanguage: ShaderLanguage.WGSL
            }
        );
        this.mat.backFaceCulling = false;
        this.mat.alphaMode = Constants.ALPHA_COMBINE;
        this.mat.needAlphaBlending = () => true;
        this.mat.disableDepthWrite = false;
        this.mat.forceDepthWrite = true;
        this.mat.setTexture("skyLUT", this.ctx.crystals.sky.lut);

        for (let i = 0; i < SHARD_COUNT; i++) {
            const mesh = createCrystalSpikeMesh(scene);
            mesh.name = "glacialShard_" + i;
            mesh.material = this.mat;
            mesh.isVisible = false;
            this.shards.push(mesh);
        }
    }

    trigger() {
        const ch = this.ctx.controller;
        const f = this.ctx.deform;

        // Paint ice glaze on activation for slick locomotion
        f.brush(ch.position.x, ch.position.z, 3.2, 0.08, 0.16, 0.45, 0.9, 0, 1.2, 1.0);

        this.t = 0;
        this.ammo = SHARD_COUNT;
        this.active = true;
        this.prevLmb = input.spellHeld2;
        this.orbitSpeedBoost = 0;
        this.justHit = false;

        for (let i = 0; i < SHARD_COUNT; i++) {
            this.shardStates[i] = STATE_ORBITING;
            this.shards[i].isVisible = true;
            this.shards[i].scaling.set(1, 1, 1);
        }
    }

    /** @param {number} dt */
    update(dt) {
        if (!this.active) return;
        this.t += dt;

        const ch = this.ctx.controller;
        const x = ch.position.x;
        const y = ch.position.y + 0.7; // Waist/chest height
        const z = ch.position.z;

        // Firing inputs edge-detection
        const lmbPressed = input.spellHeld2 && !this.prevLmb;
        this.prevLmb = input.spellHeld2;

        if (lmbPressed && this.ammo > 0) {
            this._fireShard();
        }

        // Orbit speed boost decay (Excites orbiting shards on fire)
        this.orbitSpeedBoost = Math.max(0, this.orbitSpeedBoost - dt * 5.0);
        const orbitSpeed = 4.2 + this.orbitSpeedBoost;
        const angleOffset = (Math.PI * 2) / SHARD_COUNT;
        let anyActive = false;

        for (let i = 0; i < SHARD_COUNT; i++) {
            const mesh = this.shards[i];
            const state = this.shardStates[i];

            if (state === STATE_ORBITING) {
                anyActive = true;
                const angle = this.t * orbitSpeed + i * angleOffset;
                const orbitRadius = 0.8;

                const mx = x + Math.cos(angle) * orbitRadius;
                const mz = z + Math.sin(angle) * orbitRadius;
                const my = y + Math.sin(this.t * 3.5 + i * 2.0) * 0.08;

                mesh.position.set(mx, my, mz);
                // Point straight up during idle/orbit
                mesh.rotation.y = -angle + Math.PI / 2;
                mesh.rotation.x = 0;
                mesh.rotation.z = 0;

            } else if (state === STATE_FLYING) {
                anyActive = true;

                this.flightProgress[i] += dt * this.flightSpeed[i];
                if (this.flightProgress[i] >= 1.0) {
                    // Quietly disappear at max range / sky aim limit
                    this.shardStates[i] = STATE_INACTIVE;
                    mesh.isVisible = false;
                } else {
                    const u = this.flightProgress[i];
                    const mt = 1 - u;
                    const c0 = mt * mt;
                    const c1 = 2 * mt * u;
                    const c2 = u * u;

                    const px = c0 * this.startX[i] + c1 * this.ctrlX[i] + c2 * this.targetX[i];
                    const py = c0 * this.startY[i] + c1 * this.ctrlY[i] + c2 * this.targetY[i];
                    const pz = c0 * this.startZ[i] + c1 * this.ctrlZ[i] + c2 * this.targetZ[i];
                    mesh.position.set(px, py, pz);

                    // Compute tangent velocity vector along Bezier curve
                    const dx = 2 * mt * (this.ctrlX[i] - this.startX[i]) + 2 * u * (this.targetX[i] - this.ctrlX[i]);
                    const dy = 2 * mt * (this.ctrlY[i] - this.startY[i]) + 2 * u * (this.targetY[i] - this.ctrlY[i]);
                    const dz = 2 * mt * (this.ctrlZ[i] - this.startZ[i]) + 2 * u * (this.targetZ[i] - this.ctrlZ[i]);
                    const len = Math.hypot(dx, dy, dz) || 1e-4;
                    const tx = dx / len;
                    const ty = dy / len;
                    const tz = dz / len;

                    // Align cylinder Y-axis to tangent vector heading
                    mesh.rotation.y = Math.atan2(tx, tz);
                    mesh.rotation.x = -Math.asin(ty) + Math.PI / 2;
                    mesh.rotation.z = 0;

                    // Stretch & squash recovery easing (pop effect back to normal size)
                    mesh.scaling.x = Math.min(1.0, mesh.scaling.x + dt * 4.0);
                    mesh.scaling.y = Math.max(1.0, mesh.scaling.y - dt * 8.0);
                    mesh.scaling.z = Math.min(1.0, mesh.scaling.z + dt * 4.0);

                    // Spawn light trail particles
                    if (this.ctx.spray) {
                        this.ctx.spray.emit(
                            mesh.position.x, mesh.position.y, mesh.position.z,
                            (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8,
                            0.015, 0.25, 1, 0.4
                        );
                    }

                    // Check collision with ground
                    const groundY = this.ctx.terrain.heightAt(mesh.position.x, mesh.position.z);
                    if (mesh.position.y <= groundY) {
                        this._triggerImpact(i, groundY);
                    }
                }
            } else {
                mesh.isVisible = false;
            }
        }

        // End spell if all ammo has been launched and has impacted
        if (!anyActive) {
            this._end();
            return;
        }

        // Constant swirling visual details around the character while shards are orbiting
        if (this.ammo > 0 && this.ctx.spray) {
            const rate = 45 * this.ctx.sprayScale;
            const count = Math.ceil(rate * dt);
            for (let k = 0; k < count; k++) {
                const a = Math.random() * Math.PI * 2;
                const r = 0.8;
                const px = x + Math.cos(a) * r;
                const pz = z + Math.sin(a) * r;
                const py = y + (Math.random() - 0.5) * 0.4;

                const speed = 3.5;
                const vx = -Math.sin(a) * speed + (Math.random() - 0.5) * 0.5;
                const vz = Math.cos(a) * speed + (Math.random() - 0.5) * 0.5;

                this.ctx.spray.emit(
                    px, py, pz,
                    vx, 0.4 + Math.random() * 0.6, vz,
                    0.015 + Math.random() * 0.015,
                    0.5 + Math.random() * 0.3,
                    1,
                    0.3
                );
            }
        }

        // Spell light centered on character
        this.ctx.lights.add(x, y, z, 5.5, 0.35, 0.75, 1.0, 3.5 * (0.6 + 0.4 * Math.sin(this.t * 8.0)));

        // Bind environment uniforms
        const mat = this.mat;
        const sky = this.ctx.crystals.sky;

        mat.setVector3("cameraPos", this.ctx.rig.camera.position);
        mat.setVector3("sunDir", sky.sunDir);
        mat.setColor3("sunRadiance", sky.sunRadiance);
        mat.setArray4("shR", sky.sh);

        mat.setFloat("fogDensity", S.fogDensity);
        mat.setFloat("fogHeightFalloff", S.fogHeightFalloff);
        mat.setFloat("fogStart", S.fogStart);
        mat.setFloat("aerialStrength", S.aerialStrength);
        mat.setFloat("ambientIntensity", S.ambientIntensity);
        mat.setFloat("sssStrength", S.sssStrength);
        mat.setFloat("glintIntensity", S.glintIntensity);
        mat.setFloat("glintGrazing", S.glintGrazing);

        this.ctx.lights.apply(mat);
    }

    _fireShard() {
        // Find first orbiting shard
        let targetIdx = -1;
        for (let i = 0; i < SHARD_COUNT; i++) {
            if (this.shardStates[i] === STATE_ORBITING) {
                targetIdx = i;
                break;
            }
        }

        if (targetIdx === -1) return;

        const mesh = this.shards[targetIdx];
        this.shardStates[targetIdx] = STATE_FLYING;
        this.ammo--;

        const f = this.ctx.rig.forward;

        // Apply visual squash and stretch needle shape
        mesh.scaling.set(0.4, 2.2, 0.4);

        // Firing Recoil/Knockback force
        const ch = this.ctx.controller;
        ch.velocity.x -= f.x * 2.8;
        ch.velocity.z -= f.z * 2.8;

        // Shards excitation speed boost
        this.orbitSpeedBoost = 6.0;

        // Camera kick shake (clamped to prevent rapid spam build-up)
        this.ctx.rig.trauma = Math.min(0.22, this.ctx.rig.trauma + 0.05);

        // Set up Bezier path points
        this.startX[targetIdx] = mesh.position.x;
        this.startY[targetIdx] = mesh.position.y;
        this.startZ[targetIdx] = mesh.position.z;

        // Target aiming calculation (support sky aiming without flattening)
        const eye = this.ctx.rig.camera.position;
        const hitT = groundRay(this.ctx.terrain, eye.x, eye.y, eye.z, f.x, f.y, f.z, 55);
        if (hitT > 0) {
            this.targetX[targetIdx] = eye.x + f.x * hitT;
            this.targetY[targetIdx] = eye.y + f.y * hitT;
            this.targetZ[targetIdx] = eye.z + f.z * hitT;
        } else {
            // Fallback for sky: fly 50 meters straight along the camera ray
            this.targetX[targetIdx] = eye.x + f.x * 50.0;
            this.targetY[targetIdx] = eye.y + f.y * 50.0;
            this.targetZ[targetIdx] = eye.z + f.z * 50.0;
        }

        // Control point rises 4.5m straight up for rocket curve
        this.ctrlX[targetIdx] = this.startX[targetIdx];
        this.ctrlY[targetIdx] = this.startY[targetIdx] + 4.5;
        this.ctrlZ[targetIdx] = this.startZ[targetIdx];

        // Total flight duration scales with distance
        const dx = this.targetX[targetIdx] - this.startX[targetIdx];
        const dz = this.targetZ[targetIdx] - this.startZ[targetIdx];
        const dist = Math.hypot(dx, dz);
        const duration = Math.max(0.45, Math.min(1.1, dist / 22.0));
        
        this.flightProgress[targetIdx] = 0;
        this.flightSpeed[targetIdx] = 1.0 / duration;

        // Play procedural launch audio (updated signature name)
        if (this.ctx.spells.audio) {
            this.ctx.spells.audio.playShardWhoosh(mesh.position.x, mesh.position.y, mesh.position.z);
        }
    }

    _triggerImpact(i, groundY) {
        const mesh = this.shards[i];
        this.shardStates[i] = STATE_INACTIVE;
        mesh.isVisible = false;
        this.justHit = true;

        // Camera shake thud (clamped to prevent rapid spam build-up)
        this.ctx.rig.trauma = Math.min(0.35, this.ctx.rig.trauma + 0.12);

        // Dent/deform the ground
        const f = this.ctx.deform;
        f.brush(mesh.position.x, mesh.position.z, 1.0, 0.12, 0.18, 0.5, 0.9, 0, 1.0, 1.0);

        // Particle burst
        if (this.ctx.spray) {
            for (let k = 0; k < 12; k++) {
                this.ctx.spray.emit(
                    mesh.position.x, groundY + 0.05, mesh.position.z,
                    (Math.random() - 0.5) * 3.5, 1.2 + Math.random() * 2.0, (Math.random() - 0.5) * 3.5,
                    0.02 + Math.random() * 0.02,
                    0.4 + Math.random() * 0.3,
                    1,
                    0.4
                );
            }
        }

        // Play procedural impact audio
        if (this.ctx.spells.audio) {
            this.ctx.spells.audio.playShardHit(mesh.position.x, groundY, mesh.position.z);
        }
    }

    _end() {
        this.active = false;
        this.ammo = 0;
        for (let i = 0; i < SHARD_COUNT; i++) {
            this.shardStates[i] = STATE_INACTIVE;
            this.shards[i].isVisible = false;
        }
    }

    cancel() {
        this._end();
    }

    dispose() {
        this._end();
        for (let i = 0; i < SHARD_COUNT; i++) {
            this.shards[i].dispose();
        }
        this.shards = [];
        if (this.mat) {
            this.mat.dispose();
            this.mat = null;
        }
    }
}

/**
 * Builds a custom double-pointed 3D hexagonal crystal spike mesh.
 * Consists of 14 vertices: a bottom apex, a 6-vertex bottom ring,
 * a 6-vertex top ring, and a top apex.
 */
function createCrystalSpikeMesh(scene) {
    const mesh = new Mesh("crystalSpike", scene);
    
    const RING = 6;
    const positions = [];
    const indices = [];

    const H = 0.50; // Total height
    const R = 0.045; // Radius of mid sections

    // 0: Bottom apex
    positions.push(0, -H * 0.5, 0);

    // 1..6: Bottom mid-ring
    for (let i = 0; i < RING; i++) {
        const a = (i / RING) * Math.PI * 2;
        positions.push(Math.cos(a) * R, -H * 0.2, Math.sin(a) * R);
    }

    // 7..12: Top mid-ring
    for (let i = 0; i < RING; i++) {
        const a = (i / RING) * Math.PI * 2;
        positions.push(Math.cos(a) * R, H * 0.2, Math.sin(a) * R);
    }

    // 13: Top apex
    positions.push(0, H * 0.5, 0);

    // Faces / triangles indices CCW:
    // 1. Bottom cone cap
    for (let i = 0; i < RING; i++) {
        const next = (i + 1) % RING;
        indices.push(0, 1 + next, 1 + i);
    }

    // 2. Middle cylinder body quads
    for (let i = 0; i < RING; i++) {
        const next = (i + 1) % RING;
        const b0 = 1 + i;
        const b1 = 1 + next;
        const t0 = 7 + i;
        const t1 = 7 + next;

        indices.push(b0, t0, t1);
        indices.push(b0, t1, b1);
    }

    // 3. Top cone cap
    for (let i = 0; i < RING; i++) {
        const next = (i + 1) % RING;
        indices.push(13, 7 + i, 7 + next);
    }

    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.applyToMesh(mesh, false);

    return mesh;
}
