/**
 * @module camera — Third-person spring-arm camera rig (action-MMO framing).
 *
 * The arm is deliberately *not* rigid: the pivot chases the character through a
 * critically-damped spring, so hard acceleration pulls the camera back and the
 * character drifts forward in frame. FOV widens with speed, the rig banks into
 * carves, and everything eases. Nothing here snaps.
 *
 * Features:
 *   - **Spring pivot**: critically-damped spring chases character position
 *   - **Speed FOV**: FOV widens quadratically with speed01
 *   - **Bank roll**: camera tilts into carve turns via lean parameter
 *   - **Ground avoidance**: ARM_SAMPLES height probes along the spring arm
 *     prevent the camera from dipping into snow drifts
 *   - **Trauma shake**: Squirrel Eiserloh-style shake (shake = trauma²)
 *     for landing impacts and spell hits
 *   - **Over-shoulder offset**: slight rightward offset for framing
 *
 * Open snow field, so there is no obstacle collision solve — only the ground
 * itself pushes the arm up, which buys a rig that never pops through a drift.
 *
 * TODO (Phase 2): `expDamp` and `springDamp` will move to `mathUtils.js`.
 * They are re-exported here for backward compatibility.
 *
 * Allocation per frame: none.
 */

import { Vector3, Matrix, Quaternion } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import { expDamp as _expDamp } from "./mathUtils.js";
import { input } from "./input.js";

// ═══════════════ MODULE-SCOPE SCRATCH (no allocation) ═══════════════

const _pivot = new Vector3();
const _desired = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _up = new Vector3();
const _tmp = new Vector3();

// ═══════════════ TUNING CONSTANTS ═══════════════

/** Number of height probes taken along the spring arm to avoid terrain pop. */
const ARM_SAMPLES = 5;

const PITCH_MIN = -0.62; // radians — looking up (~35°)
const PITCH_MAX = 1.05;  // radians — looking down (~60°)
const DIST_MIN = 2.6;    // metres — closest zoom
const DIST_MAX = 11.0;   // metres — farthest zoom

export class CameraRig {
    /**
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {HTMLCanvasElement} canvas
     */
    constructor(scene, canvas) {
        const cam = new UniversalCamera("cam", new Vector3(0, 3, -6), scene);
        cam.minZ = 0.12;
        cam.maxZ = 4200;
        cam.fov = 1.02; // ~58deg vertical
        cam.inertia = 0;
        cam.rotation.set(0, 0, 0);
        // No attachControl — this rig drives the transform itself.

        this.camera = cam;
        this.scene = scene;

        this.yaw = 2.4;
        this.pitch = 0.17;

        this.distance = 6.2;
        this.distanceTarget = 6.2;

        /** Smoothed pivot position (the thing the spring chases). */
        this.pivot = new Vector3(0, 0, 0);
        this.pivotVel = new Vector3(0, 0, 0);

        /** Over-the-shoulder offset, in camera space. */
        this.shoulder = 0.85;
        this.pivotHeight = 1.62;

        this.baseFov = 1.02;
        this.fov = 1.02;

        this.roll = 0;
        this.rollTarget = 0;

        /**
         * The rig's basis, republished every frame. The spells aim with the
         * same three vectors, so there is only one place the convention for
         * "forward" is written down.
         */
        this.forward = new Vector3(0, 0, 1);
        this.right = new Vector3(1, 0, 0);
        this.up = new Vector3(0, 1, 0);

        // Trauma-based shake (Squirrel Eiserloh style): shake = trauma^2, so it
        // falls off perceptually rather than linearly.
        this.trauma = 0;
        this.shakeTime = 0;

        /**
         * Height sampler, injected once the terrain exists.
         * @type {((x:number, z:number) => number)|null}
         */
        this.groundAt = null;
        /** Metres of snow the camera must keep beneath it. */
        this.groundClearance = 1.35;
        /** Eased lift currently being applied to stay above the surface. */
        this.groundLift = 0;

        this._first = true;
    }

    /** @param {number} amount 0..1 */
    addTrauma(amount) {
        this.trauma = Math.min(1, this.trauma + amount);
    }

    /**
     * @param {number} dt delta time, seconds
     * @param {Vector3} targetPos character world position
     * @param {Vector3} targetVel character world velocity
     * @param {number} lean character signed lean, -1..1
     * @param {number} speed01 normalized character speed
     * @param {number} [turboIntensity=0] 0..1 turbo throttle
     * @param {number} [gForce=0] 0..1 longitudinal acceleration G-force
     * @param {number} [decelGForce=0] 0..1 deceleration drag shock / forward weight transfer
     */
    update(dt, targetPos, targetVel, lean, speed01, turboIntensity = 0, gForce = 0, decelGForce = 0) {
        // ------------------------------------------------------------- look
        this.yaw += input.lookX;
        this.pitch = Scalar.Clamp(this.pitch + input.lookY, PITCH_MIN, PITCH_MAX);

        // ------------------------------------------------------------- zoom
        this.distanceTarget = Scalar.Clamp(
            this.distanceTarget + input.zoomDelta * (this.distanceTarget * 0.35),
            DIST_MIN,
            DIST_MAX
        );
        // Eased zoom — expDamp is framerate-independent.
        this.distance = expDamp(this.distance, this.distanceTarget, 9, dt);

        // ------------------------------------------------------------ pivot
        _pivot.copyFrom(targetPos);
        _pivot.y += this.pivotHeight;

        // Lead the camera slightly into the direction of travel so fast motion
        // shows more of what's ahead.
        const lead = Math.min(1, speed01) * 1.35;
        _pivot.x += targetVel.x * lead * 0.09;
        _pivot.z += targetVel.z * lead * 0.09;

        if (this._first) {
            this.pivot.copyFrom(_pivot);
            this._first = false;
        } else {
            // Softer spring under acceleration = the arm stretches, then recovers.
            springDamp(this.pivot, this.pivotVel, _pivot, 7.5, 1.0, dt);
        }

        // -------------------------------------------------------------- fov
        // Dynamic FOV modulation (Speed Warp) — widens dramatically during high speed and jet turbo
        const speedSq = speed01 * speed01;
        const turboFovBonus = turboIntensity * 0.20;
        const fovWant = this.baseFov * (1 + speedSq * 0.45 + turboFovBonus);
        this.fov = expDamp(this.fov, fovWant, turboIntensity > 0.05 ? 6.5 : 4.0, dt);

        // ------------------------------------------------------------- bank
        this.rollTarget = -lean * 0.085;
        this.roll = expDamp(this.roll, this.rollTarget, 5.0, dt);

        // ------------------------------------------------------------ shake
        this.trauma = Math.max(0, this.trauma - dt * 1.15);
        this.shakeTime += dt;
        const shake = this.trauma * this.trauma;

        // ------------------------------------------------------ compose xform
        const cp = Math.cos(this.pitch);
        _fwd.set(
            Math.sin(this.yaw) * cp,
            -Math.sin(this.pitch),
            Math.cos(this.yaw) * cp
        );
        _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        Vector3.CrossToRef(_right, _fwd, _up);
        _up.normalize();

        this.forward.copyFrom(_fwd);
        this.right.copyFrom(_right);
        this.up.copyFrom(_up);

        // G-Force Arm Lag: arm stretches backward under rocket acceleration,
        // and snaps forward under air braking / throttle release
        const gArmLag = gForce * 1.6 + turboIntensity * 0.75;
        const decelCompress = decelGForce * -0.65;
        const actualDistance = Math.max(DIST_MIN * 0.75, this.distance + gArmLag + decelCompress);

        _desired.copyFrom(this.pivot);
        _desired.addInPlace(_tmp.copyFrom(_fwd).scaleInPlace(-actualDistance));
        _desired.addInPlace(_tmp.copyFrom(_right).scaleInPlace(this.shoulder));
        _desired.addInPlace(_tmp.copyFrom(_up).scaleInPlace(0.22));

        // ---- keep the arm out of the snow --------------------------------
        if (this.groundAt) {
            let need = 0;
            for (let i = 0; i <= ARM_SAMPLES; i++) {
                const t = i / ARM_SAMPLES;
                const x = this.pivot.x + (_desired.x - this.pivot.x) * t;
                const z = this.pivot.z + (_desired.z - this.pivot.z) * t;
                const y = this.pivot.y + (_desired.y - this.pivot.y) * t;
                const gh = this.groundAt(x, z) + this.groundClearance * (0.35 + 0.65 * t);
                const d = gh - y;
                if (d > need) need = d;
            }

            this.groundLift = expDamp(
                this.groundLift, need, need > this.groundLift ? 26 : 4.5, dt
            );
            _desired.y += this.groundLift;
        }

        if (shake > 0.0001) {
            const t = this.shakeTime * 26;
            _desired.x += (noise1(t) * 2 - 1) * shake * 0.16;
            _desired.y += (noise1(t + 31.7) * 2 - 1) * shake * 0.16;
            _desired.z += (noise1(t + 71.3) * 2 - 1) * shake * 0.10;
        }

        // Aerodynamic High-Speed Jet Buffet Shake
        if (turboIntensity > 0.05) {
            const buffT = this.shakeTime * 42.0;
            const buffAmp = turboIntensity * 0.032;
            _desired.x += (noise1(buffT) * 2 - 1) * buffAmp;
            _desired.y += (noise1(buffT + 23.4) * 2 - 1) * buffAmp;
        }

        const cam = this.camera;
        cam.position.copyFrom(_desired);
        cam.fov = this.fov;
        cam.rotation.set(
            this.pitch + (shake > 0.0001 ? (noise1(this.shakeTime * 31 + 11) * 2 - 1) * shake * 0.02 : 0),
            this.yaw + (shake > 0.0001 ? (noise1(this.shakeTime * 29 + 53) * 2 - 1) * shake * 0.02 : 0),
            this.roll + (shake > 0.0001 ? (noise1(this.shakeTime * 23 + 97) * 2 - 1) * shake * 0.05 : 0)
        );
    }

    /** Flat camera-space forward on the XZ plane, for movement. Writes to `out`. */
    getFlatForward(out) {
        out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        return out;
    }

    getFlatRight(out) {
        out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        return out;
    }

    /**
     * Instantly snap the camera rig to a target position (e.g. on spawn or world enter).
     * Eliminates supersonic flying/glitching from previous positions.
     * @param {Vector3} targetPos
     * @param {number} [targetYaw]
     */
    teleport(targetPos, targetYaw = null) {
        if (targetYaw !== null) {
            this.yaw = targetYaw;
        }
        this.pitch = 0.17;
        this.roll = 0;
        this.rollTarget = 0;
        this.trauma = 0;
        this.groundLift = 0;
        this.distance = this.distanceTarget;

        _pivot.copyFrom(targetPos);
        _pivot.y += this.pivotHeight;
        this.pivot.copyFrom(_pivot);
        this.pivotVel.set(0, 0, 0);

        const cp = Math.cos(this.pitch);
        _fwd.set(
            Math.sin(this.yaw) * cp,
            -Math.sin(this.pitch),
            Math.cos(this.yaw) * cp
        );
        _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        Vector3.CrossToRef(_right, _fwd, _up);
        _up.normalize();

        this.forward.copyFrom(_fwd);
        this.right.copyFrom(_right);
        this.up.copyFrom(_up);

        _desired.copyFrom(this.pivot);
        _desired.addInPlace(_tmp.copyFrom(_fwd).scaleInPlace(-this.distance));
        _desired.addInPlace(_tmp.copyFrom(_right).scaleInPlace(this.shoulder));
        _desired.addInPlace(_tmp.copyFrom(_up).scaleInPlace(0.22));

        if (this.groundAt) {
            const gh = this.groundAt(_desired.x, _desired.z) + this.groundClearance;
            if (gh > _desired.y) {
                _desired.y = gh;
            }
        }

        this.camera.position.copyFrom(_desired);
        this.camera.rotation.set(this.pitch, this.yaw, this.roll);
        this._first = false;
    }
}

// ═══════════════ MATH HELPERS ═══════════════
// PERF: Defined in mathUtils.js; re-exported here so existing importers
// (`controller.js`, `spellSystem.js`) don't need path changes.
export { expDamp } from "./mathUtils.js";

// Internal alias (used by CameraRig methods in this file via _expDamp).
const expDamp = _expDamp;

/**
 * Semi-implicit damped spring solver (3D). Mutates `pos` and `vel` in place.
 *
 * Used for the camera pivot: the spring chases the character position with
 * configurable stiffness and damping. `damping = 1` is critically damped
 * (no overshoot), values < 1 are under-damped (bouncy).
 *
 * @param {Vector3} pos      Current position (mutated)
 * @param {Vector3} vel      Current velocity (mutated)
 * @param {Vector3} target   Target position
 * @param {number}  freq     Natural frequency (higher = stiffer spring)
 * @param {number}  damping  Damping ratio (1 = critical, < 1 = bouncy)
 * @param {number}  dt       Delta time in seconds
 */
function springDamp(pos, vel, target, freq, damping, dt) {
    const k = freq * freq;       // spring constant
    const c = 2 * damping * freq; // damping coefficient
    // Clamp dt so a frame hitch can't blow the integrator up.
    const h = Math.min(dt, 1 / 45);
    vel.x += (k * (target.x - pos.x) - c * vel.x) * h;
    vel.y += (k * (target.y - pos.y) - c * vel.y) * h;
    vel.z += (k * (target.z - pos.z) - c * vel.z) * h;
    pos.x += vel.x * h;
    pos.y += vel.y * h;
    pos.z += vel.z * h;
}

/**
 * Cheap smooth 1D value noise for camera shake. Deterministic, no allocation.
 * Uses smoothstep interpolation between two hash values.
 *
 * @param   {number} x  Input value (usually `shakeTime * frequency + offset`)
 * @returns {number}    Pseudo-random value in [0..1]
 */
function noise1(x) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f); // smoothstep
    return hash1(i) * (1 - u) + hash1(i + 1) * u;
}

/**
 * Sin-based pseudo-random hash. Returns a value in [0..1].
 * @param   {number} n  Integer input
 * @returns {number}    Hash value in [0..1]
 */
function hash1(n) {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
}

