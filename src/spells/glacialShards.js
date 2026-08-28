/**
 * @module glacialShards — Spell 2: projectile ice shards that fracture on impact.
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
        this.justHit = false;
        this.cooldown = 0;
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
        this.hasGroundTarget = new Uint8Array(SHARD_COUNT);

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

        // Paint ice glaze on activation for slick locomotion (pure glaze, no deformation)
        f.brush(ch.position.x, ch.position.z, 3.2, 0.0, 0.0, 0.0, 0.9, 0, 1.2, 1.0);

        this.t = 0;
        this.ammo = SHARD_COUNT;
        this.active = true;
        this.prevLmb = input.spellHeld2;
        this.orbitSpeedBoost = 0;
        this.justHit = false;
        this.cooldown = 0;
        this.orbitTimer = 0;

        for (let i = 0; i < SHARD_COUNT; i++) {
            this.shardStates[i] = STATE_ORBITING;
            this.shards[i].isVisible = true;
            this.shards[i].scaling.set(1, 1, 1);
            this.hasGroundTarget[i] = 0;
        }
    }

    /** @param {number} dt */
    update(dt) {
        let anyFlyingOrOrbiting = false;
        for (let i = 0; i < SHARD_COUNT; i++) {
            if (this.shardStates[i] === STATE_ORBITING || this.shardStates[i] === STATE_FLYING) {
                anyFlyingOrOrbiting = true;
                break;
            }
        }
        if (!this.active && !anyFlyingOrOrbiting) return;
        this.t += dt;

        const ch = this.ctx.controller;
        const x = ch.position.x;
        const y = ch.position.y + 0.7; // Waist/chest height
        const z = ch.position.z;

        if (this.cooldown > 0) {
            this.cooldown -= dt;
        }

        // Active Armed State Timeout: If not fired within 10s, dissolve and cancel active status
        if (this.ammo > 0) {
            this.orbitTimer += dt;
            if (this.orbitTimer >= 10.0) {
                // Emit dissolve frost particles for all orbiting shards
                if (this.ctx.spray) {
                    for (let i = 0; i < SHARD_COUNT; i++) {
                        if (this.shardStates[i] === STATE_ORBITING) {
                            const p = this.shards[i].position;
                            for (let k = 0; k < 6; k++) {
                                this.ctx.spray.emit(
                                    p.x, p.y, p.z,
                                    (Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4,
                                    0.015, 0.4, 1, 0.6
                                );
                            }
                            this.shardStates[i] = STATE_INACTIVE;
                            this.shards[i].isVisible = false;
                        }
                    }
                }
                this._end();
                if (this.ctx.spells) this.ctx.spells.startCooldown(1);
                return;
            }
        }

        // Paint ice glaze continuously under the character while shards are active for slick locomotion (pure glaze, no deformation)
        this.ctx.deform.brush(x, z, 3.2, 0.0, 0.0, 0.0, 0.9, 0, 1.2, 1.0);

        // Firing inputs edge-detection
        const lmbPressed = input.spellHeld2 && !this.prevLmb;
        this.prevLmb = input.spellHeld2;

        if (lmbPressed && this.ammo > 0 && this.cooldown <= 0) {
            this._fireShard();
            this.cooldown = 0.25; // 250ms fire cooldown to prevent spamming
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
                    if (this.hasGroundTarget[i]) {
                        // Explicitly trigger impact at target position
                        mesh.position.set(this.targetX[i], this.targetY[i], this.targetZ[i]);
                        this._triggerImpact(i, this.targetY[i]);
                    } else {
                        // Quietly disappear at max range / sky aim limit
                        this.shardStates[i] = STATE_INACTIVE;
                        mesh.isVisible = false;
                    }
                } else {
                    const u = this.flightProgress[i];
                    const mt = 1 - u;
                    const c0 = mt * mt;
                    const c1 = 2 * mt * u;
                    const c2 = u * u;

                    const oldPx = mesh.position.x;
                    const oldPz = mesh.position.z;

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

                    // Spawn dense sparkling trail particles
                    if (this.ctx.spray) {
                        for (let k = 0; k < 3; k++) {
                            this.ctx.spray.emit(
                                mesh.position.x + (Math.random() - 0.5) * 0.15,
                                mesh.position.y + (Math.random() - 0.5) * 0.15,
                                mesh.position.z + (Math.random() - 0.5) * 0.15,
                                (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4,
                                0.025 + Math.random() * 0.02,
                                0.45 + Math.random() * 0.3,
                                1, // ice/crystal texture
                                0.85 // opacity
                            );
                        }
                    }

                    // Attach bright glowing light to the flying projectile for path illumination and high visibility
                    this.ctx.lights.add(mesh.position.x, mesh.position.y, mesh.position.z, 4.5, 0.45, 0.85, 1.0, 2.5);

                    // Check collision with ground
                    const groundY = this.ctx.terrain.heightAt(mesh.position.x, mesh.position.z);
                    
                    // Apply dynamic ground trail/carving when skimming the surface
                    const distToGround = mesh.position.y - groundY;
                    if (distToGround < 2.0 && distToGround > -0.5) {
                        const closeness = 1.0 - Math.max(0, distToGround / 2.0);
                        const radius = 0.5 + closeness * 0.5;
                        const depth = 0.02 + closeness * 0.05;
                        
                        const dx = mesh.position.x - oldPx;
                        const dz = mesh.position.z - oldPz;
                        const dist = Math.hypot(dx, dz);
                        
                        // Interpolate stamps to ensure a continuous trail
                        const step = radius * 0.5;
                        const steps = Math.max(1, Math.ceil(dist / step));
                        
                        for (let s = 1; s <= steps; s++) {
                            const f = s / steps;
                            const sx = oldPx + dx * f;
                            const sz = oldPz + dz * f;
                            this.ctx.deform.brush(
                                sx, sz,
                                radius, depth, 0.12, 0.45,
                                0.9 * closeness, 0, 0.8 * closeness, 0.5 * closeness
                            );
                        }
                    }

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

        // Trigger cooldown and end active status only when all 3 ammo are depleted
        if (this.ammo === 0) {
            this.active = false;
            if (this.ctx.spells) {
                this.ctx.spells.startCooldown(1);
            }
        }

        const f = this.ctx.rig.forward;

        const ch = this.ctx.controller;
        const turboK = ch.getTurboIntensity ? ch.getTurboIntensity() : 0;

        // Apply visual squash and stretch needle shape (elongates during supersonic booster boost)
        const stretchY = 2.0 + turboK * 2.5;
        const needleW = 0.5 - turboK * 0.15;
        mesh.scaling.set(needleW, stretchY, needleW);

        // Firing Recoil/Knockback force (damped slightly while boosting forward)
        const recoilScale = 1.0 - turboK * 0.5;
        ch.velocity.x -= f.x * 2.8 * recoilScale;
        ch.velocity.z -= f.z * 2.8 * recoilScale;
        
        // Recoil vertical lift if airborne (rocket jump / vertical stall)
        if (!ch.grounded) {
            const upwardBoost = -f.y * (3.5 + turboK * 2.5) + 1.0;
            if (upwardBoost > 0) {
                ch.velocityY = Math.max(ch.velocityY, Math.min(8.5, ch.velocityY + upwardBoost));
            }
        }

        // Shards excitation speed boost
        this.orbitSpeedBoost = 6.0;

        // Camera kick shake (clamped to prevent rapid spam build-up)
        this.ctx.rig.trauma = Math.min(0.25, this.ctx.rig.trauma + 0.05 + turboK * 0.04);

        // Set up Bezier path points
        this.startX[targetIdx] = mesh.position.x;
        this.startY[targetIdx] = mesh.position.y;
        this.startZ[targetIdx] = mesh.position.z;

        // Target aiming calculation (increased max distance to 110m for longer range)
        const eye = this.ctx.rig.camera.position;
        const hitT = groundRay(this.ctx.terrain, eye.x, eye.y, eye.z, f.x, f.y, f.z, 110);
        if (hitT > 0) {
            this.targetX[targetIdx] = eye.x + f.x * hitT;
            this.targetY[targetIdx] = eye.y + f.y * hitT;
            this.targetZ[targetIdx] = eye.z + f.z * hitT;
            this.hasGroundTarget[targetIdx] = 1;
        } else {
            // Fallback for sky: fly 100 meters straight along the camera ray
            this.targetX[targetIdx] = eye.x + f.x * 100.0;
            this.targetY[targetIdx] = eye.y + f.y * 100.0;
            this.targetZ[targetIdx] = eye.z + f.z * 100.0;
            this.hasGroundTarget[targetIdx] = 0;
        }

        // Swarm arcing logic using right-vector offsets
        const right = this.ctx.rig.right;
        const midX = (this.startX[targetIdx] + this.targetX[targetIdx]) * 0.5;
        const midY = (this.startY[targetIdx] + this.targetY[targetIdx]) * 0.5;
        const midZ = (this.startZ[targetIdx] + this.targetZ[targetIdx]) * 0.5;

        let sideOffset = 0;
        if (targetIdx === 0) sideOffset = -1.5;
        else if (targetIdx === 2) sideOffset = 1.5;

        this.ctrlX[targetIdx] = midX + right.x * sideOffset;
        this.ctrlY[targetIdx] = midY + 3.0 + (targetIdx === 1 ? 1.5 : 0.0);
        this.ctrlZ[targetIdx] = midZ + right.z * sideOffset;

        // Total flight duration scales with distance (hypersonic railgun speed under turbo boost)
        const dx = this.targetX[targetIdx] - this.startX[targetIdx];
        const dz = this.targetZ[targetIdx] - this.startZ[targetIdx];
        const dist = Math.hypot(dx, dz);
        const flightVelocity = 45.0 + turboK * 65.0; // 45 m/s -> 110 m/s railgun!
        const duration = Math.max(0.08, Math.min(0.85, dist / flightVelocity));
        
        this.flightProgress[targetIdx] = 0;
        this.flightSpeed[targetIdx] = 1.0 / duration;

        // Muzzle blast/mist particles on launch
        if (this.ctx.spray) {
            const blastCount = turboK > 0.1 ? 16 : 8;
            for (let k = 0; k < blastCount; k++) {
                const vx = f.x * (4.0 + turboK * 6.0) + (Math.random() - 0.5) * 1.5;
                const vy = f.y * (4.0 + turboK * 4.0) + (Math.random() - 0.5) * 1.5;
                const vz = f.z * (4.0 + turboK * 6.0) + (Math.random() - 0.5) * 1.5;
                this.ctx.spray.emit(
                    mesh.position.x, mesh.position.y, mesh.position.z,
                    vx, vy, vz,
                    0.01 + Math.random() * 0.02,
                    0.3 + Math.random() * 0.3,
                    0, // mist texture
                    0.6 // opacity
                );
            }
        }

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

        const ch = this.ctx.controller;
        const turboK = ch.getTurboIntensity ? ch.getTurboIntensity() : 0;

        // Camera shake thud (clamped to prevent rapid spam build-up)
        this.ctx.rig.trauma = Math.min(0.48, this.ctx.rig.trauma + 0.12 + turboK * 0.15);

        // Dent/deform the ground (amplified railgun impact crater when boosting)
        const f = this.ctx.deform;
        const blastRadius = 1.8 + turboK * 1.2;
        const blastDepth = 0.25 + turboK * 0.20;
        const blastBerm = 0.35 + turboK * 0.25;
        f.brush(mesh.position.x, mesh.position.z, blastRadius, blastDepth, blastBerm, 0.8, 0.95, 0, 1.5, 1.0);

        // Richer particle burst
        if (this.ctx.spray) {
            for (let k = 0; k < 24; k++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = 1.5 + Math.random() * 3.5;
                const vx = Math.cos(angle) * speed + (Math.random() - 0.5) * 0.5;
                const vy = 2.0 + Math.random() * 4.0;
                const vz = Math.sin(angle) * speed + (Math.random() - 0.5) * 0.5;
                const size = 0.02 + Math.random() * 0.045;
                const life = 0.5 + Math.random() * 0.6;
                this.ctx.spray.emit(
                    mesh.position.x, groundY + 0.05, mesh.position.z,
                    vx, vy, vz,
                    size,
                    life,
                    1, // ice/crystal texture
                    0.6 // opacity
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

    const H = 0.65; // Total height (reduced to prevent snow clipping)
    const R = 0.06; // Radius of mid sections (reduced to prevent snow clipping)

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
