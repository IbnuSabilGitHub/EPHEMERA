/**
 * @module crystallize — Spell 4: large ice formations that permanently alter terrain.
 *
 * Projectile-triggered ice formation.
 * 
 * 5-Stage State Machine:
 *   [STATE_IDLE] -> [STATE_ARMED] -> [STATE_AIMING] -> [STATE_FLYING] -> [STATE_IMPACT]
 */

import { clamp01, smooth01, aimPoint } from "./bending.js";
import { input } from "../core/input.js";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Constants } from "@babylonjs/core/Engines/constants";
import { S } from "../core/settings.js";
import { SPELL_LIGHT_UNIFORMS } from "./spellLights.js";

import projVert from "../shaders/proj.vertex.wgsl?raw";
import projFrag from "../shaders/proj.fragment.wgsl?raw";

// Register custom projectile shaders in the global store
ShaderStore.ShadersStoreWGSL["projVertexShader"] = projVert;
ShaderStore.ShadersStoreWGSL["projPixelShader"] = projFrag;

/** Seconds the whole cast takes to finish planting. */
const PLANT_TIME = 0.85;
/** Crystals in one formation. */
const COUNT = 34;
/** Seconds the formation stands at full size before sublimating. */
const STAND = 34;

export const STATE_IDLE = 0;
export const STATE_ARMED = 1;
export const STATE_AIMING = 2;
export const STATE_FLYING = 3;
export const STATE_IMPACT = 4;

const _hand = new Float32Array(3);
const _aim = new Float32Array(3);

export class Crystallize {
    /** @param {import("./spellSystem.js").SpellContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
        this.active = false;
        this.state = STATE_IDLE;
        
        this.t = 0;
        this.x = 0;
        this.y = 0;
        this.z = 0;
        this._planted = 0;
        this._seed = 0;

        // Projectile states
        this.projX = 0;
        this.projY = 0;
        this.projZ = 0;
        this.projVx = 0;
        this.projVy = 0;
        this.projVz = 0;
        this.targetX = 0;
        this.targetY = 0;
        this.targetZ = 0;
        this.flightT = 0;
        this.aimT = 0;

        // Build projectile 3D assets
        const scene = this.ctx.crystals.scene;
        this.projMat = new ShaderMaterial(
            "projOrbMat", scene,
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
        this.projMat.backFaceCulling = false;
        
        // Match transparency configuration of crystals
        this.projMat.alphaMode = Constants.ALPHA_COMBINE;
        this.projMat.needAlphaBlending = () => true;
        this.projMat.disableDepthWrite = false;
        this.projMat.forceDepthWrite = true;
        this.projMat.setTexture("skyLUT", this.ctx.crystals.sky.lut);

        this.projMesh = MeshBuilder.CreateBox("projBox", {
            size: 0.13
        }, scene);
        this.projMesh.material = this.projMat;
        this.projMesh.isVisible = false;
    }

    isGrowing() {
        return this.active && this.state === STATE_IMPACT;
    }

    trigger() {
        this.state = STATE_ARMED;
        this.active = true;
        this.t = 0;
        this.aimT = 0;
        this.flightT = 0;
        this._planted = 0;
        this._seed = Math.random() * 1000;
        this.armedTimer = 0;

        // Initialize projectile position to hand position
        const ctx = this.ctx;
        ctx.handPosition(1, _hand, 0);
        this.projX = _hand[0];
        this.projY = _hand[1] + 0.15;
        this.projZ = _hand[2];
        this.projVx = 0;
        this.projVy = 0;
        this.projVz = 0;
        this.targetX = this.projX;
        this.targetY = this.projY;
        this.targetZ = this.projZ;

        if (this.projMesh) {
            this.projMesh.isVisible = true;
            this.projMesh.position.set(this.projX, this.projY, this.projZ);
        }
    }

    handleInput() {
        if (this.state === STATE_ARMED) {
            if (input.spellHeld2) {
                this.state = STATE_AIMING;
            }
        } else if (this.state === STATE_AIMING) {
            if (!input.spellHeld2) {
                this.state = STATE_FLYING;
                this.flightT = 0;
                // Start cooldown upon throwing the crystal
                if (this.ctx.spells) {
                    this.ctx.spells.startCooldown(3);
                }
            }
        }
    }

    /** @param {number} dt */
    update(dt) {
        if (!this.active) return;
        const ctx = this.ctx;

        if (this.state === STATE_ARMED || this.state === STATE_AIMING) {
            this.armedTimer += dt;
            // Active Armed State Timeout: If not thrown within 10s, dissolve and cancel active status
            if (this.armedTimer >= 10.0) {
                if (ctx.spray) {
                    for (let k = 0; k < 12; k++) {
                        ctx.spray.emit(
                            this.projX, this.projY, this.projZ,
                            (Math.random() - 0.5) * 0.6, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6,
                            0.015, 0.4, 1, 0.6
                        );
                    }
                }
                this._end();
                if (ctx.spells) ctx.spells.startCooldown(3);
                return;
            }
        }

        if (this.state === STATE_ARMED) {
            // Projectile follows the player's hand dynamically
            ctx.handPosition(1, _hand, 0);
            this.projX = _hand[0];
            this.projY = _hand[1] + 0.15;
            this.projZ = _hand[2];

            // Emits minor ice sparkles
            if (Math.random() < 0.25) {
                ctx.spray.emit(
                    this.projX, this.projY, this.projZ,
                    (Math.random() - 0.5) * 0.5, 0.2 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5,
                    0.015, 0.3, 1, 0.8
                );
            }

            // Draw projectile light
            ctx.lights.add(this.projX, this.projY, this.projZ, 3.5, 0.4, 0.8, 1.0, 3.0);

        } else if (this.state === STATE_AIMING) {
            // Projectile still follows the player's hand dynamically
            ctx.handPosition(1, _hand, 0);
            this.projX = _hand[0];
            this.projY = _hand[1] + 0.15;
            this.projZ = _hand[2];

            // Raycast terrain aiming target
            const eye = ctx.rig.camera.position;
            const f = ctx.rig.forward;
            
            // Dynamic fallback distance based on camera pitch (mouse Y)
            const pitch01 = clamp01((f.y + 0.3) / 1.1);
            const dynamicFallback = 15.0 + pitch01 * 35.0; // Ranges from 15m to 50m

            aimPoint(_aim, ctx.terrain, eye.x, eye.y, eye.z, f.x, f.y, f.z, 55, dynamicFallback);
            this.targetX = _aim[0];
            this.targetY = _aim[1];
            this.targetZ = _aim[2];

            // Compute parabolic trajectory parameters
            const dx = this.targetX - this.projX;
            const dz = this.targetZ - this.projZ;
            const dist = Math.hypot(dx, dz);
            const T = Math.max(0.4, dist / 24.0); // Faster flight speed
            this.aimT = T;

            this.projVx = dx / T;
            this.projVz = dz / T;
            const g = 16.0;
            this.projVy = (this.targetY - this.projY + 0.5 * g * T * T) / T;

            // Draw lights (one at the hand, one at the landing spot)
            ctx.lights.add(this.projX, this.projY, this.projZ, 3.5, 0.4, 0.8, 1.0, 3.0);
            ctx.lights.add(this.targetX, this.targetY + 0.1, this.targetZ, 2.5, 0.1, 0.6, 0.9, 2.5);

            // Trajectory path preview: dotted line of static sparkle particles (dynamic density)
            const steps = Math.min(30, Math.ceil(dist * 0.7));
            for (let i = 1; i <= steps; i++) {
                const t_i = (i / steps) * T;
                const px = this.projX + this.projVx * t_i;
                const pz = this.projZ + this.projVz * t_i;
                const py = this.projY + this.projVy * t_i - 0.5 * g * t_i * t_i;
                if (ctx.spray) {
                    // Larger, more opaque (kind = 1 has higher opacity & harder edges) preview dots
                    ctx.spray.emit(
                        px, py, pz,
                        0, 0, 0,
                        0.075, 0.04, 1, 0
                    );
                }
            }

        } else if (this.state === STATE_FLYING) {
            this.flightT += dt;
            const g = 16.0;
            this.projX += this.projVx * dt;
            this.projZ += this.projVz * dt;
            this.projVy -= g * dt;
            this.projY += this.projVy * dt;

            // Projectile light
            ctx.lights.add(this.projX, this.projY, this.projZ, 4.0, 0.3, 0.7, 1.0, 4.0);

            // Emit trail particles
            if (ctx.spray) {
                const count = Math.ceil(35 * dt);
                for (let k = 0; k < count; k++) {
                    ctx.spray.emit(
                        this.projX + (Math.random() - 0.5) * 0.15,
                        this.projY + (Math.random() - 0.5) * 0.15,
                        this.projZ + (Math.random() - 0.5) * 0.15,
                        -this.projVx * 0.15 + (Math.random() - 0.5) * 0.6,
                        -this.projVy * 0.15 + (Math.random() - 0.5) * 0.6,
                        -this.projVz * 0.15 + (Math.random() - 0.5) * 0.6,
                        0.022 + Math.random() * 0.015,
                        0.3 + Math.random() * 0.2,
                        1,
                        0.4
                    );
                }
            }

            // Impact detection with ground normal height
            const gy = ctx.terrain.heightAt(this.projX, this.projZ);
            if (this.projY <= gy) {
                this.state = STATE_IMPACT;
                this.x = this.projX;
                this.y = gy;
                this.z = this.projZ;
                this.t = 0;
                this._planted = 0;
                this._seed = Math.random() * 1000;

                // Deform ground glaze immediately on impact
                const f = ctx.deform;
                f.brush(this.x, this.z, 1.55, 0.10, 0.16, 0.85, 1.0, Math.random() * Math.PI, 1.2, 0.85);
                for (let i = 0; i < 3; i++) {
                    const a = Math.random() * Math.PI * 2;
                    const d = 1.1 + Math.random() * 1.3;
                    f.brush(
                        this.x + Math.cos(a) * d, this.z + Math.sin(a) * d,
                        0.55 + Math.random() * 0.5,
                        0.04, 0.10, 0.5, 0.75, a, 1.5, 1.0
                    );
                }

                // High density ice splash particles
                if (ctx.spray) {
                    const total = (60 * ctx.sprayScale) | 0;
                    for (let k = 0; k < total; k++) {
                        const a = Math.random() * Math.PI * 2;
                        const r = Math.random() * 0.4;
                        ctx.spray.emit(
                            this.x + Math.cos(a) * r,
                            this.y + 0.05 + Math.random() * 0.15,
                            this.z + Math.sin(a) * r,
                            Math.cos(a) * (1.8 + Math.random() * 2.5),
                            2.0 + Math.random() * 3.5,
                            Math.sin(a) * (1.8 + Math.random() * 2.5),
                            0.015 + Math.random() * 0.025,
                            0.6 + Math.random() * 0.5,
                            Math.random() < 0.4 ? 1 : 0,
                            2.4
                        );
                    }
                }

                // Play camera shake impact feedback
                ctx.rig.addTrauma(0.18);
            }

            // OOB / Fallback behavior (if flies out of bounds or falls into void)
            if (Math.abs(this.projX) > 120 || Math.abs(this.projZ) > 120 || this.projY < -20 || this.flightT > this.aimT + 1.5) {
                this._end();
            }

        } else if (this.state === STATE_IMPACT) {
            this.t += dt;

            // ---- planting ------------------------------------------------------
            // Spread over most of a second rather than all at once, so the formation
            // grows outward from the centre instead of appearing on one frame.
            const want = Math.min(COUNT, Math.ceil((this.t / PLANT_TIME) * COUNT));
            while (this._planted < want) {
                this._plantOne(this._planted);
                this._planted++;
            }

            // ---- light ---------------------------------------------------------
            const form = 1 - smooth01((this.t - PLANT_TIME) / 0.9);
            const ember = 0.10 + 0.06 * Math.sin(this.t * 1.7);
            const k = 0.35 + 12.0 * form;
            ctx.lights.add(this.x, this.y + 0.55, this.z, 7.5, 0.52, 0.80, 1.0, k * (1 + ember));

            // ---- frost spray ---------------------------------------------------
            if (this.t < PLANT_TIME + 0.4) this._frost(dt);

            // Spell ends and resets once last prism is in
            if (this.t > PLANT_TIME + 1.6) {
                this._end();
            }
        }

        // Keep 3D projectile mesh aligned, animated, and correctly visible
        if (this.projMesh) {
            if (this.state === STATE_ARMED || this.state === STATE_AIMING || this.state === STATE_FLYING) {
                this.projMesh.isVisible = true;

                if (this.state === STATE_ARMED || this.state === STATE_AIMING) {
                    // Floating animation (sine wave) + slow rotation
                    const floatOffset = Math.sin(this.ctx.time * 2.5) * 0.04;
                    this.projMesh.position.set(this.projX, this.projY + floatOffset, this.projZ);
                    this.projMesh.rotation.y += dt * 0.45;
                    this.projMesh.rotation.x += dt * 0.22;
                } else if (this.state === STATE_FLYING) {
                    // Direct tracking + slightly faster rotation
                    this.projMesh.position.set(this.projX, this.projY, this.projZ);
                    this.projMesh.rotation.y += dt * 1.5;
                    this.projMesh.rotation.x += dt * 0.8;
                }

                // Push all environmental uniforms for correct crystal shading
                const mat = this.projMat;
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
            } else {
                this.projMesh.isVisible = false;
            }
        }
    }

    _plantOne(i) {
        const ctx = this.ctx;
        const n01 = i / (COUNT - 1);
        const ang = i * 2.39996323 + this._seed;
        const r = 0.18 + Math.sqrt(n01) * 2.05;

        const x = this.x + Math.cos(ang) * r + (Math.random() - 0.5) * 0.16;
        const z = this.z + Math.sin(ang) * r + (Math.random() - 0.5) * 0.16;
        const y = ctx.terrain.heightAt(x, z) - 0.06;

        const scale = (1 - n01 * 0.58) * (0.6 + Math.random() * 0.8);
        const height = 1.75 * scale;
        const radius = 0.15 * scale * (0.7 + Math.random() * 0.7);

        const tilt = 0.10 + n01 * 0.42 * (0.6 + Math.random() * 0.8);
        const ax = Math.cos(ang) * tilt + (Math.random() - 0.5) * 0.12;
        const az = Math.sin(ang) * tilt + (Math.random() - 0.5) * 0.12;

        ctx.crystals.plant(
            x, y, z, ax, 1, az,
            height, radius,
            0.45 + Math.random() * 0.55,
            STAND + Math.random() * 8
        );

        if ((i & 1) === 0) {
            ctx.deform.brush(
                x, z, radius * 3.2,
                0.05, 0.09, 0.4, 0.9, ang, 1.2, 1.0
            );
        }
    }

    _frost(dt) {
        const ctx = this.ctx;
        const sp = ctx.spray;
        if (!sp) return;
        const count = ((60 * ctx.sprayScale) * dt) | 0;
        for (let k = 0; k < count; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * 1.8;
            sp.emit(
                this.x + Math.cos(a) * r,
                this.y + 0.05 + Math.random() * 0.5,
                this.z + Math.sin(a) * r,
                Math.cos(a) * (0.6 + Math.random() * 1.4),
                0.9 + Math.random() * 2.4,
                Math.sin(a) * (0.6 + Math.random() * 1.4),
                0.012 + Math.random() * 0.020,
                0.7 + Math.random() * 0.9,
                Math.random() < 0.4 ? 1 : 0,
                2.4
            );
        }
    }

    _end() {
        this.active = false;
        this.state = STATE_IDLE;
        if (this.projMesh) {
            this.projMesh.isVisible = false;
        }
    }

    cancel() {
        this._end();
    }

    dispose() {
        this._end();
        if (this.projMesh) {
            this.projMesh.dispose();
            this.projMesh = null;
        }
        if (this.projMat) {
            this.projMat.dispose();
            this.projMat = null;
        }
    }
}
