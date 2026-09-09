/**
 * @module controller — Character locomotion + snow-surf physics.
 *
 * This owns motion only — the visual rig, cloth and fur read the state this
 * produces. Two modes share one integrator:
 *
 *  - WALK: camera-relative desired velocity, eased facing, distance-driven gait
 *    phase so footfalls land where the feet actually are (no sliding).
 *  - SURF: momentum-carrying. Thrust along facing, steering from mouse yaw,
 *    strong lateral grip that bleeds into a drift as you push the carve, and
 *    slope-driven acceleration so dropping down a dune face feels like a gain.
 *
 * Blending between them is eased in both directions; there is no snap.
 */

import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scalar } from "@babylonjs/core/Maths/math.scalar";
import { input } from "../core/input.js";
import { expDamp } from "../core/mathUtils.js";
import { S } from "../core/settings.js";

const _wish = new Vector3();
const _fwd = new Vector3();
const _right = new Vector3();
const _tmp = new Vector3();
const _n = new Vector3();

const WALK_SPEED = 2.5;
const RUN_SPEED = 5.4;
const WALK_ACCEL = 18.0;     // Smoother acceleration
const WALK_FRICTION = 7.5;   // Base kinetic friction when sliding to a stop

const SURF_MAX = 19.5;
const SURF_THRUST = 11.0;
const SURF_DRAG = 0.42;
const SURF_TURN = 2.35; // rad/s at full steer
const SURF_GRIP = 7.5;

// -------------------------------------------------------- airborne / launch
/**
 * Gravity acceleration, m/s².
 * Slightly stronger than Earth so short hops feel snappy on a snowy field
 * rather than floaty, but not so strong that the arc looks fake at surf speeds.
 */
const GRAVITY = 16.0;

/**
 * Minimum horizontal speed (m/s) before the incline conversion can trigger
 * a launch. Below this the character just walks over bumps.
 */
const LAUNCH_MIN_SPEED = 3.5;

/**
 * How much of the slope-projected upward impulse actually transfers.
 * 0.75 simulates knees absorbing the shock of the ramp. A value of 1.0 or higher
 * would feel too bouncy/excessive like a rigid physics object.
 */
const LAUNCH_SCALE = 0.75;

/**
 * If the surface normal's vertical component (dot with world-up) is above this
 * threshold the slope is too gentle to matter — skip the launch test.
 * cos(~18°) ≈ 0.95. Slopes steeper than 18° can launch the player.
 */
const LAUNCH_NORMAL_THRESH = 0.95;

/**
 * Minimum vertical velocity (m/s) needed at the crest before the character
 * detaches from the ground. Prevents micro-bouncing over tiny bumps.
 */
const LAUNCH_MIN_VY = 0.5;

/**
 * Hard cap on upward velocity at launch (m/s).
 * Prevents sharp terrain geometry spikes from catapulting the character.
 */
const LAUNCH_MAX_VY = 12.0;

/**
 * After landing, block re-launch for this many seconds so the character
 * doesn't immediately bounce again from the impact depression.
 */
const LAND_LOCKOUT = 0.18;

/** Vertical velocity impulse when manually triggering a jump (m/s). */
const JUMP_IMPULSE = 6.5;

/** Gait: metres of travel per full stride cycle, scaled by speed. */
const STRIDE_BASE = 1.55;

export class CharacterController {
    /**
     * @param {{ heightAt(x:number,z:number):number, normalAt(x:number,z:number,out:Vector3):Vector3 }} terrain
     */
    constructor(terrain) {
        this.terrain = terrain;

        this.position = new Vector3(0, 0, 0);
        this.velocity = new Vector3(0, 0, 0);
        this.prevVelocity = new Vector3(0, 0, 0);
        this.acceleration = new Vector3(0, 0, 0);

        this.facing = 0; // yaw, radians
        this.speed = 0;
        this.speed01 = 0; // normalised against SURF_MAX, for FOV/wind

        /** 0 = walking, 1 = fully surfing. Eased. */
        this.surf = 0;
        this.surfActive = false;

        /** Jet Turbo Booster State & G-Force Dynamics */
        this.boostActive = false;
        this.boostTimer = 0;
        this.turboIntensity = 0; // 0..1 smoothed turbo thrust throttle
        this.turboActive = false;
        this.justIgnitedTurbo = false; // 1-frame trigger for hit-stop, pop sound, and backfire VFX
        this.justVentedTurbo = false; // 1-frame trigger for BOV pneumatic pressure release
        this.turboGForce = 0; // 0..1 longitudinal acceleration G-force
        this.decelGForce = 0; // 0..1 deceleration drag shock / weight transfer
        this.driftFactor = 0; // 0..1 active power-drift slip intensity
        this.recoilKick = 0; // Spring-driven body recoil kick (0..1)
        this.recoilKickVel = 0;
        this.turboPressure = 0; // Accumulated boost pressure for blow-off valve
        this.justBrokeSoundBarrier = false; // 1-frame trigger when crossing Mach speed threshold
        this._machCooldown = 0;
        this._prevSpeed = 0;
        this._prevBoosting = false;

        /** Booster energy / stamina state (Nerfed: smaller pool, slower and longer recharge) */
        this.maxEnergy = 30; // Reduced from 50 (tactical short bursts)
        this.energy = 30;
        this.energyDrainRate = 18; // ~1.65 seconds of continuous high-thrust turbo boost
        this.energyRegenRate = 2.2; // ~13.6 seconds of surfing to fully recharge (much slower)
        this.energyRegenDelay = 1.4; // 1.4s cooldown pause after releasing Shift before recharging begins
        this._energyRegenTimer = 0;
        this.energyExhausted = false; // When 0, locked out until reaching >= 35% (10.5 energy)
        this.isBoosting = false;

        /** Anti-Spam Ignition Cooldown & Feathering System */
        this.energyActivationCost = 4.0; // Instant chunk on cold ignition
        this.ignitionCooldown = 0.45; // Minimum interval (seconds) between explosive shockwaves/hit-stops
        this._ignitionTimer = 0; // Internal timer tracking time since last explosive detonation
        this._boostHoldTimer = 0; // Tracks continuous hold of (Shift + W + LMB) combo to prevent tap-spamming

        /** Ice interaction state */
        this.iceFactor = 0;
        this.prevIceFactor = 0;
        this.onIce = false;
        this.justEnteredIce = false;
        this.justExitedIce = false;
        this.shorelineCrossing = false;
        this.shorelineDirection = 0; // 1 = entering ice, -1 = exiting ice

        /**
         * 0 = not casting, 1 = fully in the bending stance. Written by the spell
         * system, read by the figure.
         *
         * It lives here rather than on the spell system because the figure
         * already reads the controller for everything else it poses from, and a
         * second source of "what is this character doing" is how the arms and the
         * legs end up disagreeing about which frame it is.
         */
        this.cast = 0;
        this.castAimX = 0;
        this.castAimY = 0;
        this.castAimZ = 1;

        /** Signed lean, -1..1 (right positive), from lateral acceleration. */
        this.lean = 0;
        this.leanVel = 0;
        /** Signed carve amount for wake shaping. Positive = turning right. */
        this.carve = 0;
        this.carveVel = 0;
        /**
         * 0..1, how hard the screen-space speed streaks should read. Deadbanded
         * well above walking pace: streaks at a jog make the demo feel cheap.
         */
        this.streak01 = 0;

        // ------------------------------------------------------------- gait
        this.gaitPhase = 0;
        /**
         * True when the legs should be running a gait at all.
         *
         * One flag, read by the figure and by the contact system, because three
         * copies of "is this character walking" is three chances for the feet to
         * disagree with the footprints.
         */
        this.stepping = true;
        /** Set true for exactly one frame when a foot plants. */
        this.footfall = false;
        /** 0 = left foot, 1 = right foot — which foot just planted. */
        this.footIndex = 0;
        /** World position of the foot that just planted. */
        this.footPos = new Vector3();
        /** Impact strength 0..1, scales spray and deformation depth. */
        this.footImpact = 0;

        this.groundY = 0;
        this.groundNormal = new Vector3(0, 1, 0);

        this._prevSpeed = 0;

        // ------------------------------------------------- airborne / launch
        /**
         * True while the character has traction with the ground.
         * Set to false when incline conversion launches the character, or when
         * the terrain drops away beneath them. Reset on landing.
         */
        this.grounded = true;

        /**
         * Vertical velocity component, integrated separately from the XZ plane.
         * Positive = upward. Only meaningful while !grounded, but is kept in
         * sync so the launch impulse can be applied smoothly.
         */
        this.velocityY = 0;

        /**
         * Accumulated airborne time in seconds. Resets on every landing.
         * Read by the figure to blend the in-air pose (tucked legs, spread arms).
         */
        this.airTime = 0;

        /**
         * Peak height above launch terrain, metres. Resets on landing.
         * Useful for camera shake magnitude and landing impact.
         */
        this.airHeight = 0;

        /** 0..1 — how far into the in-air animation the figure should be. */
        this.airBlend = 0;

        /** Whether the character has manually jumped in the current airtime session. */
        this.hasJumped = false;
        
        /** True only for the exact frame the character triggered a jump. */
        this.justJumped = false;


        /**
         * Y position at the moment of launch, used to measure airHeight.
         * @private
         */
        this._launchY = 0;

        /**
         * Lockout timer (seconds). While > 0, the incline test is suppressed
         * so the character cannot bounce immediately after landing.
         * @private
         */
        this._landLockout = 0;

        /** Whether the Ribbon spell is currently being held. */
        this.ribbonHeld = false;

        // ------------------------------------------------- ice transition state
        /** Decaying extra friction timer when re-entering snow from ice (seconds). */
        this._snowReEntryTimer = 0;
        /** Camera chatter interval timer on ice (seconds). */
        this._iceChatterTimer = 0;
    }

    /**
     * Complete locomotion and physics reset (used when entering menus or aborting to title).
     */
    resetLocomotion() {
        this.velocity.set(0, 0, 0);
        this.prevVelocity.set(0, 0, 0);
        this.acceleration.set(0, 0, 0);
        this.velocityY = 0;
        this.speed = 0;
        this.speed01 = 0;
        this._prevSpeed = 0;
        this.surf = 0;
        this.surfActive = false;
        this.boostActive = false;
        this.turboActive = false;
        this.turboIntensity = 0;
        this.isBoosting = false;
        this.carve = 0;
        this.carveVel = 0;
        this.lean = 0;
        this.leanVel = 0;
        this.streak01 = 0;
        this.justIgnitedTurbo = false;
        this.justVentedTurbo = false;
        this.justBrokeSoundBarrier = false;
        this.turboGForce = 0;
        this.decelGForce = 0;
        this.driftFactor = 0;
        this.recoilKick = 0;
        this.recoilKickVel = 0;
        this.grounded = true;
        this.airTime = 0;
        this.airHeight = 0;
        this.airBlend = 0;
        this.hasJumped = false;
        this.justJumped = false;
        this.stepping = false;
        this.footfall = false;
        this.landingImpact = 0;
        this.ribbonHeld = false;
        this.cast = 0;
        this.gaitPhase = 0;
    }

    /**
     * @param {number} dt
     * @param {import("../core/camera.js").CameraRig} rig
     */
    update(dt, rig) {
        const h = Math.min(dt, 1 / 30);

        this.prevVelocity.copyFrom(this.velocity);
        this.surfActive = input.surf;
        
        this.justJumped = false;
        this.justIgnitedTurbo = false;
        this.justVentedTurbo = false;

        // Ease the surf blend — entering and exiting are transitions, not switches.
        this.surf = expDamp(this.surf, this.surfActive ? 1 : 0, this.surfActive ? 2.6 : 3.4, h);

        rig.getFlatForward(_fwd);
        rig.getFlatRight(_right);

        // Sample terrain ice factor at current position
        this.prevIceFactor = this.iceFactor;
        this.iceFactor = this.terrain.isIceAt ? this.terrain.isIceAt(this.position.x, this.position.z) : 0;
        this.onIce = this.iceFactor > 0.3;

        // Detect shoreline crossing (crossing the 0.5 boundary)
        const crossedIntoIce = this.prevIceFactor < 0.5 && this.iceFactor >= 0.5;
        const crossedOutofIce = this.prevIceFactor >= 0.5 && this.iceFactor < 0.5;
        
        this.justEnteredIce = crossedIntoIce;
        this.justExitedIce = crossedOutofIce;
        this.shorelineCrossing = crossedIntoIce || crossedOutofIce;
        this.shorelineDirection = crossedIntoIce ? 1 : (crossedOutofIce ? -1 : 0);

        // --- [1] Ice entry momentum lurch ---
        // When first crossing onto ice at meaningful speed, inject a brief forward push
        // and camera pop — the character feels the surface suddenly go frictionless.
        if (crossedIntoIce && this.speed > 3.5) {
            const lurchK = Math.min(1.0, (this.speed - 3.5) / 8.0);
            const fx = Math.sin(this.facing);
            const fz = Math.cos(this.facing);
            this.velocity.x += fx * lurchK * 1.4;
            this.velocity.z += fz * lurchK * 1.4;
            rig.addTrauma(0.18 + lurchK * 0.20);
        }

        // --- [3] Snow re-entry drag state ---
        if (crossedOutofIce) {
            // Start a short decaying drag period when stepping back onto snow
            this._snowReEntryTimer = 0.45;
        }
        this._snowReEntryTimer = Math.max(0, this._snowReEntryTimer - h);

        // ------------------------------------------------- Booster & Energy Subsystem
        const isSurfing = Boolean(this.surfActive && this.surf > 0.45);
        this._updateBoosterEnergy(h, isSurfing);
        this._updateBoosterIgnitionAndState(h, rig, isSurfing);

        if (this.grounded) {
            if (this.surf > 0.5) this._surfStep(h, rig);
            else this._walkStep(h);
        } else {
            this._airCoastStep(h, rig);
        }

        // --- [3] Apply snow re-entry drag spike ---
        if (this._snowReEntryTimer > 0 && this.iceFactor < 0.3) {
            const dragK = this._snowReEntryTimer / 0.45; // 1.0 → 0.0 decay
            const s = Math.hypot(this.velocity.x, this.velocity.z);
            if (s > 0.001) {
                const extraDrag = 8.0 * dragK * h;
                const k = Math.max(0, s - extraDrag) / s;
                this.velocity.x *= k;
                this.velocity.z *= k;
            }
        }

        // ---------------------------------------------------- integrate + snap
        this.position.x += this.velocity.x * h;
        this.position.z += this.velocity.z * h;

        this.groundY = this.terrain.heightAt(this.position.x, this.position.z);
        this.terrain.normalAt(this.position.x, this.position.z, this.groundNormal);

        this._updateAirborne(h);
        
        // Add landing camera shake
        if (this.landingImpact > 0) {
            rig.addTrauma(0.1 + this.landingImpact * 0.4);
        }

        // --------------------------------------------------------- bookkeeping
        this.speed = Math.hypot(this.velocity.x, this.velocity.z);
        this.speed01 = Scalar.Clamp(this.speed / SURF_MAX, 0, 1);

        if (h > 0) {
            this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h;
            this.acceleration.z = (this.velocity.z - this.prevVelocity.z) / h;
        } else {
            this.acceleration.x = 0;
            this.acceleration.z = 0;
        }

        // --------------------------------------------------------- Booster Dynamics (G-Force, Mach, Spring)
        this._updateBoosterDynamics(h, isSurfing, rig);

        // Lateral acceleration → lean. Project accel onto the character's right.
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const latAcc = this.acceleration.x * rx + this.acceleration.z * rz;
        const leanWant = Scalar.Clamp(latAcc / 26, -1, 1) * (0.35 + 0.65 * this.surf);
        
        // Overshoot / Squash & Stretch logic:
        // Using an under-damped spring (damping < 1) instead of expDamp so the character's 
        // body leans past the target during a hard snap, then settles. 
        
        // Lean spring: freq 12, damping 0.45 (bouncy for squash & stretch visuals)
        let k = 12 * 12;
        let c = 2 * 0.45 * 12;
        this.leanVel += (k * (leanWant - this.lean) - c * this.leanVel) * h;
        this.lean += this.leanVel * h;
        
        // Carve spring: freq 15, damping 0.6 (slightly stiffer, tracks tighter for snow deformation)
        k = 15 * 15;
        c = 2 * 0.6 * 15;
        this.carveVel += (k * (leanWant - this.carve) - c * this.carveVel) * h;
        this.carve += this.carveVel * h;

        // Speed streaks in post-processing: smoothly amplified by speed and turbo load
        const targetStreak = this.surf * Scalar.Clamp((this.speed - 6) / 14 + (this.turboIntensity * 0.35 + this.turboGForce * 0.18), 0, 1);
        this.streak01 = expDamp(this.streak01, targetStreak, 14.0, h);

        this._gait(h);

        // Micro head-bob/trauma on footsteps to give weight to walking and running.
        if (this.footfall && this.speed > 1.0) {
            const bobIntensity = 0.05 + (this.speed / RUN_SPEED) * 0.08;
            rig.addTrauma(bobIntensity);
        }
    }

    _walkStep(h) {
        // ON ICE: Walk and Run are heavily NERFED due to boot slippage on smooth ice.
        // - Top speed drops by up to 45% (hard to run fast on ice without slipping).
        // - Acceleration & turning response drop sharply (foot slippage, skidding inertia).
        // - Kinetic friction when releasing WASD drops (coasting slide on foot).
        const iceSpeedScale = 1.0 - 0.45 * this.iceFactor;
        const isSprinting = Boolean(input.sprint);
        const maxSpeed = (isSprinting ? RUN_SPEED : WALK_SPEED) * iceSpeedScale;

        _wish.set(
            _fwd.x * input.moveZ + _right.x * input.moveX,
            0,
            _fwd.z * input.moveZ + _right.z * input.moveX
        );

        const wishLen = Math.hypot(_wish.x, _wish.z);
        if (wishLen > 0.001) {
            _wish.x = (_wish.x / wishLen) * maxSpeed;
            _wish.z = (_wish.z / wishLen) * maxSpeed;

            // Acceleration drops heavily on ice (boot slippage)
            const baseAccel = isSprinting ? 14 : 11;
            const accelRate = baseAccel * (1.0 - 0.82 * this.iceFactor);
            this.velocity.x = expDamp(this.velocity.x, _wish.x, accelRate, h);
            this.velocity.z = expDamp(this.velocity.z, _wish.z, accelRate, h);

            // Slower turning response on ice (skidding inertia / slipping out)
            const want = Math.atan2(_wish.x, _wish.z);
            const turnRate = 11 * (1.0 - 0.78 * this.iceFactor);
            this.facing = angleDamp(this.facing, want, turnRate, h);

            // Visual feedback: foot-slip stance wobble when turning on ice
            if (this.iceFactor > 0.25) {
                this.leanVel += (Math.random() - 0.5) * 5.0 * this.iceFactor;
            }
        } else {
            // Releasing WASD on ice causes long, slippery coasting slide
            const s = Math.hypot(this.velocity.x, this.velocity.z);
            if (s > 0.0001) {
                const baseFriction = WALK_FRICTION * (1.0 - 0.90 * this.iceFactor);
                const dragCoeff = 0.12 * (1.0 - 0.70 * this.iceFactor);
                const decel = baseFriction + (s * s * dragCoeff);
                const drop = decel * h;
                const k = Math.max(0, s - drop) / s;
                this.velocity.x *= k;
                this.velocity.z *= k;
            }
        }
    }

    _airCoastStep(h, rig) {
        // Airborne: no WASD steering, no slope thrust, no lateral grip.
        // Pure ballistic coasting with slight aerodynamic drag.
        // Jet Turbo booster in mid-air provides continuous aerial thrust & aerodynamic flight yaw control!
        if (this.turboIntensity > 0.01) {
            if (rig) {
                const airYawRate = 1.6 * this.turboIntensity;
                this.facing += angleDelta(this.facing, rig.yaw) * airYawRate * h;
            }
            const fx = Math.sin(this.facing);
            const fz = Math.cos(this.facing);
            const airThrustPower = Math.pow(this.turboIntensity, 1.35) * 42.0;
            const airThrust = (SURF_THRUST + airThrustPower) * (1.0 + 0.45 * this.iceFactor);
            this.velocity.x += fx * airThrust * h;
            this.velocity.z += fz * airThrust * h;
        }

        const boostMult = 1.0 + 0.75 * this.turboIntensity;
        const maxSurfSpeed = (SURF_MAX * boostMult) * (1.0 + 0.42 * this.iceFactor);

        const s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const drag = SURF_DRAG * s * s * 0.008; // much lower drag in the air
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
        if (s > maxSurfSpeed) {
            const k = maxSurfSpeed / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
    }

    _surfStep(h, rig) {
        // ON ICE: Surfing & Gliding are heavily BUFFED!
        // - Top surf speed increases up to +40% (high-speed ice gliding).
        // - Thrust is snappier & friction/drag drop by up to 80% (infinite momentum slide).
        // - Steer & carve response are enhanced for high-speed ice carving.
        const turnRateScale = (1.0 + 0.35 * this.iceFactor) * (1.0 + 0.22 * this.turboIntensity);
        const steer = Scalar.Clamp(
            input.moveX * 0.85 + angleDelta(this.facing, rig.yaw) * 1.25,
            -1,
            1
        );
        this.facing += steer * SURF_TURN * turnRateScale * h;

        // Blistering top speed multiplier: reaches 1.75x on snow (~34 m/s) and ~48 m/s on ice!
        const boostMult = 1.0 + 0.75 * this.turboIntensity;
        const maxSurfSpeed = (SURF_MAX * boostMult) * (1.0 + 0.42 * this.iceFactor);

        // Camera shake: combination of edge carving (load), jet buffetting, and pure speed (chatter).
        const load = Math.abs(steer) * (this.speed / maxSurfSpeed);
        if (load > 0.25) rig.addTrauma((load - 0.25) * 1.35 * h);
        if (this.turboIntensity > 0.05) rig.addTrauma(0.32 * this.turboIntensity * h);

        // --- [10] Camera behavior on ice: smoother ride but with random micro-chatter ---
        const speedTraumaBase = this.speed01 > 0.4 ? (this.speed01 - 0.4) * 0.45 * h : 0;
        if (this.iceFactor < 0.3) {
            if (speedTraumaBase > 0) rig.addTrauma(speedTraumaBase);
        } else {
            if (speedTraumaBase > 0) rig.addTrauma(speedTraumaBase * 0.55 * (1.0 - this.iceFactor * 0.4));
            this._iceChatTimer -= h;
            if (this._iceChatTimer <= 0 && this.speed > 6.0) {
                const chatIntensity = this.iceFactor * (this.speed01 - 0.3) * 0.28;
                if (chatIntensity > 0) rig.addTrauma(chatIntensity);
                this._iceChatTimer = 0.30 + Math.random() * 0.50;
            }
        }

        const fx = Math.sin(this.facing);
        const fz = Math.cos(this.facing);

        // Slope assist & Uphill rocket climbing assist
        const slopeAssist = (_n.x * fx + _n.z * fz) * (26 * (1.0 + 0.40 * this.iceFactor));
        const uphillDot = -(_n.x * fx + _n.z * fz); // positive when pointing uphill against gravity
        const uphillAssist = uphillDot > 0.05 ? (uphillDot * 22.0 * this.turboIntensity) : 0;

        // S-Curve Combustion Thrust: explosive power surge ramping into sustained hypersonic roar
        const turboThrustPower = Math.pow(this.turboIntensity, 1.35) * 48.0;

        let thrust = slopeAssist;
        if (this.turboIntensity > 0.01) {
            thrust += (SURF_THRUST + turboThrustPower + uphillAssist) * (1.0 + 0.45 * this.iceFactor);
            this.hockeyStopping = false;
        } else if (input.moveZ > 0) {
            thrust += SURF_THRUST * (1.0 + 0.50 * this.iceFactor);
            this.hockeyStopping = false;
        } else if (input.moveZ < 0) {
            thrust -= 16.0 * (1.0 - 0.50 * this.iceFactor);
            if (this.iceFactor > 0.3 && this.speed > 2.5) {
                rig.addTrauma(0.35 * h);
                this.hockeyStopping = true;
            } else {
                this.hockeyStopping = false;
            }
        } else {
            this.hockeyStopping = false;
        }

        this.velocity.x += fx * thrust * h;
        this.velocity.z += fz * thrust * h;

        // ── Centrifugal Rocket Power-Drift & Grip Matrix ──
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        const lat = this.velocity.x * rx + this.velocity.z * rz;

        // Slip angle / Power drift: at high speed and steer, grip transitions into a controlled power slide
        this.driftFactor = Math.abs(steer) * (this.speed / SURF_MAX) * this.turboIntensity;
        const surfGripVal = SURF_GRIP * (1.0 - 0.50 * this.turboIntensity - 0.28 * this.driftFactor) * (1.0 - 0.65 * this.iceFactor);
        const grip = Math.min(1, Math.max(0.08, surfGripVal) * h);
        this.velocity.x -= rx * lat * grip;
        this.velocity.z -= rz * lat * grip;

        // Thrust vectoring oversteer: jet exhaust pushes tail out during hard power slides
        if (this.turboIntensity > 0.08 && Math.abs(steer) > 0.08) {
            const tailKick = -steer * this.turboIntensity * this.speed * 0.14 * h;
            this.velocity.x += rx * tailKick;
            this.velocity.z += rz * tailKick;
        }

        // Friction & Aerodynamic Drag System
        const s = Math.hypot(this.velocity.x, this.velocity.z);
        if (s > 0.0001) {
            const lubricated = (this.ribbonHeld || this.glacialShardsActive) && this.surfActive;
            const baseFriction = (input.moveZ > 0 || this.boostActive)
                ? (lubricated ? 0.12 : 0.28 * (1.0 - 0.75 * this.iceFactor))
                : (lubricated ? 0.80 : 1.20 * (1.0 - 0.70 * this.iceFactor));
            const dragCoeff = (lubricated ? SURF_DRAG * 0.35 : SURF_DRAG * (1.0 - 0.75 * this.iceFactor)) * (1.0 - 0.55 * this.turboIntensity);

            const drag = dragCoeff * s * s * 0.018 + baseFriction;
            const k = Math.max(0, s - drag * h) / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
        if (s > maxSurfSpeed) {
            const k = maxSurfSpeed / s;
            this.velocity.x *= k;
            this.velocity.z *= k;
        }
    }


    // --------------------------------------------------------- airborne system

    /**
     * Incline Conversion + Projectile Motion integrator.
     *
     * While grounded:
     *   - Sample the terrain normal under the character.
     *   - Compute how much of the horizontal velocity points "into" the slope
     *     (i.e. in the direction the slope faces upward).
     *   - If that component is large enough, redirect it into vertical velocity
     *     and detach the character from the ground (grounded = false).
     *
     * While airborne:
     *   - Apply gravity to velocityY each frame.
     *   - Integrate position.y from velocityY.
     *   - If position.y drops back to groundY (or below), land.
     *
     * @param {number} h — clamped delta time
     * @private
     */
    _updateAirborne(h) {
        this._landLockout = Math.max(0, this._landLockout - h);

        if (this.grounded) {
            // Clear landing impact so camera shake only fires on touchdown frame.
            this.landingImpact = 0;

            // Manual Jump Trigger via Space Key
            if (this._landLockout <= 0 && input.jumpPressed) {
                this.velocityY = JUMP_IMPULSE;
                this.position.y += this.velocityY * h;
                this._launchY = this.position.y;
                this.grounded = false;
                this.hasJumped = true;
                this.justJumped = true;
                return;
            }

            const nx = this.groundNormal.x;
            const ny = this.groundNormal.y;
            const nz = this.groundNormal.z;

            // Rate of terrain height increase along the current velocity vector.
            // Derived from the constraint: a point on the terrain surface satisfies
            // h(x,z) = const, so dh/dt = (dh/dx)*vx + (dh/dz)*vz. The normal
            // n = (-dh/dx, 1, -dh/dz)/|n|, so vRise = -(nx*vx + nz*vz) / ny.
            let vRise = 0;
            if (ny > 0.1) {
                vRise = -(this.velocity.x * nx + this.velocity.z * nz) / ny;
            }

            // Track upward momentum while surfing fast enough to launch.
            if (this.surf > 0.3 && this.speed >= LAUNCH_MIN_SPEED) {
                if (vRise > this.velocityY) {
                    // Ramp pushes character up. LAUNCH_SCALE < 1 simulates knees
                    // absorbing the shock; LAUNCH_MAX_VY prevents terrain spikes
                    // from catapulting the character into orbit.
                    this.velocityY = Math.min(LAUNCH_MAX_VY, vRise * LAUNCH_SCALE);
                } else {
                    // Past the crest: terrain is falling away, gravity takes over.
                    this.velocityY -= GRAVITY * h;
                }
            } else {
                this.velocityY = 0;
            }

            // Predict next-frame position in free flight.
            const nextFreeY = this.position.y + this.velocityY * h;

            // Nozzle Downforce: 14 deg downward jet angle pushes the character firmly into the terrain
            // Prevents unwanted micro-hops while boosting at 30-48 m/s on bumpy snow
            const nozzleDownforce = this.turboIntensity * (this.grounded ? 0.35 : 0.15);
            const launchReqVy = LAUNCH_MIN_VY * (1.0 + nozzleDownforce * 0.85);

            // Lift-off: detach when the free-flight trajectory clears the terrain
            // and the character has meaningful upward velocity.
            if (this._landLockout <= 0 && this.surf > 0.3
                && this.velocityY > launchReqVy
                && nextFreeY > this.groundY + 0.02) {
                this.position.y = nextFreeY;
                this._launchY = this.position.y;
                this.grounded = false;
            } else {
                // Enhanced ground-hugging snap under rocket downforce
                const snapRate = 26 + this.turboIntensity * 16;
                this.position.y = expDamp(this.position.y, this.groundY, snapRate, h);
                if (this.velocityY < 0) this.velocityY = 0;
                this.airTime = 0;
                this.airHeight = 0;
                this.airBlend = expDamp(this.airBlend, 0, 8, h);
            }

        } else {
            // ---- Projectile (parabolic) motion ----

            // Coyote/Late Jump Trigger via Space Key:
            // Allow manual jump if close to the ground (within 1.5 meters) and has not jumped yet in this airtime.
            if (this._landLockout <= 0 && !this.hasJumped && input.jumpPressed && (this.position.y - this.groundY) < 1.5) {
                this.velocityY = JUMP_IMPULSE;
                this.position.y += this.velocityY * h;
                this._launchY = this.position.y;
                this.hasJumped = true;
                this.justJumped = true;
            }

            // Gravity pulls velocityY down.
            this.velocityY -= GRAVITY * h;

            // Integrate vertical position freely (no terrain snap).
            this.position.y += this.velocityY * h;

            // Track stats.
            this.airTime += h;
            const heightAboveLaunch = this.position.y - this._launchY;
            if (heightAboveLaunch > this.airHeight) {
                this.airHeight = heightAboveLaunch;
            }

            // Ease the in-air pose blend in.
            this.airBlend = expDamp(this.airBlend, 1, 6, h);

            // ---- Landing detection ----
            // Land when the character's Y has dropped back to terrain level.
            if (this.position.y <= this.groundY) {
                this.position.y = this.groundY;

                // Landing impact — proportional to downward speed.
                const impactStrength = Math.min(1, (-this.velocityY) / 14);
                this.landingImpact = impactStrength;

                this.velocityY = 0;
                this.grounded = true;
                this._landLockout = LAND_LOCKOUT;
                this.hasJumped = false;
            } else {
                this.landingImpact = 0;
            }
        }
    }

    /**
     * Distance-driven gait. Phase advances with ground travelled, not with time,
     * which is what keeps feet planted instead of sliding.
     */
    _gait(h) {
        this.footfall = false;

        // Feet stay on the board while surfing — and for the run-out afterwards.
        // Suppress gait stepping when sliding on ice without input (gliding stance)
        const noInputOnIce = this.iceFactor > 0.5 && Math.hypot(input.moveX, input.moveZ) < 0.01;
        this.stepping = this.surf <= 0.5 && this.speed <= RUN_SPEED * 1.2 && this.grounded && this.speed > 0.15 && !noInputOnIce;
        if (!this.stepping) {
            this.gaitPhase = 0;
            return;
        }

        const dist = this.speed * h;
        const stride = STRIDE_BASE * (0.72 + 0.28 * Math.min(1, this.speed / RUN_SPEED));
        const prev = this.gaitPhase;
        this.gaitPhase = (this.gaitPhase + dist / stride) % 1;

        if (this.speed < 0.15) return;

        // Two plants per cycle, at phase 0.0 and 0.5.
        const crossed =
            (prev < 0.5 && this.gaitPhase >= 0.5) || this.gaitPhase < prev;
        if (!crossed) return;

        this.footfall = true;
        this.footIndex = this.gaitPhase < 0.5 ? 0 : 1;
        this.footImpact = Scalar.Clamp(0.35 + this.speed / RUN_SPEED, 0, 1.3);

        // Offset the plant to the correct side of the body.
        const side = this.footIndex === 0 ? -0.17 : 0.17;
        const rx = Math.cos(this.facing);
        const rz = -Math.sin(this.facing);
        this.footPos.set(
            this.position.x + rx * side,
            this.position.y,
            this.position.z + rz * side
        );
    }

    // ══════════════════════════════════════════════════════════════════
    // Booster Subsystem: Lifecycle, Energy & Dynamics Solvers
    // ══════════════════════════════════════════════════════════════════

    /**
     * Update booster energy drain, recharge delay, exhaustion lockout, and drift refunds.
     * @param {number} h delta time in seconds
     * @param {boolean} isSurfing whether character is in surf mode
     * @private
     */
    _updateBoosterEnergy(h, isSurfing) {
        this._ignitionTimer = Math.max(0, this._ignitionTimer - h);

        const hasShift = Boolean(input.boost || input.sprint || S.auroraAlwaysOn);
        const hasForward = input.moveZ > 0.2;
        const hasLmb = Boolean(input.surf || input.spellHeld2);

        // Strict combo verification: ALL 3 conditions (Shift + W + LMB) while Surfing
        const comboHeld = isSurfing && hasShift && hasForward && hasLmb;
        this._boostHoldTimer = comboHeld ? (this._boostHoldTimer + h) : 0;

        // Must be held continuously for at least ~5 frames (0.08s) before firing booster
        const wantsSurfBoost = comboHeld && (this._boostHoldTimer >= 0.08);

        if (isSurfing) {
            // Apex Power-Drift Momentum Return: high-skill carving at speed refunds energy
            const isApexDrifting = (this.driftFactor > 0.20 || Math.abs(this.carve) > 0.50) && this.speed > 15.0;
            if (isApexDrifting) {
                const driftRegen = 3.5 * Math.max(this.driftFactor, Math.abs(this.carve) * 0.6) * (this.speed / SURF_MAX) * h;
                this.energy = Math.min(this.maxEnergy, this.energy + driftRegen);
                if (this.energyExhausted && this.energy >= this.maxEnergy * 0.35) {
                    this.energyExhausted = false;
                }
            }

            if (S.unlimitedBooster) {
                // Unlimited Booster Mode: Infinite energy, zero lockout, continuous full power
                this.energy = this.maxEnergy;
                this.energyExhausted = false;
                this.isBoosting = wantsSurfBoost;
                this._energyRegenTimer = 0;
            } else if (wantsSurfBoost && !this.energyExhausted && this.energy > 0) {
                // If starting from cold boost, require at least energyActivationCost
                const isColdStart = !this._prevBoosting && this._ignitionTimer <= 0;
                if (isColdStart && this.energy < this.energyActivationCost) {
                    this.isBoosting = false;
                    this.energyExhausted = true;
                } else {
                    this.isBoosting = true;
                    this.energy = Math.max(0, this.energy - this.energyDrainRate * h);
                    this._energyRegenTimer = this.energyRegenDelay;
                    if (this.energy <= 0) {
                        this.energyExhausted = true;
                        this.isBoosting = false;
                    }
                }
            } else {
                this.isBoosting = false;
                // Energy regenerates only while surfing when not boosting
                if (this._energyRegenTimer > 0) {
                    this._energyRegenTimer -= h;
                } else {
                    this.energy = Math.min(this.maxEnergy, this.energy + this.energyRegenRate * h);
                    if (this.energyExhausted && this.energy >= this.maxEnergy * 0.35) {
                        this.energyExhausted = false;
                    }
                }
            }
        } else {
            // On foot (Walk / Run): Shift is unlimited sprint, completely isolated from booster
            this.isBoosting = false;
            this._boostHoldTimer = 0;
            this._energyRegenTimer = this.energyRegenDelay;
            if (S.unlimitedBooster) {
                this.energy = this.maxEnergy;
                this.energyExhausted = false;
            }
        }
    }

    /**
     * Process ignition impulse detonation, blow-off valve release, and throttle dampening.
     * @param {number} h delta time
     * @param {import("../core/camera.js").CameraRig} rig
     * @param {boolean} isSurfing
     * @private
     */
    _updateBoosterIgnitionAndState(h, rig, isSurfing) {
        const wantsBoostNow = this.isBoosting && isSurfing;
        const justStartedBoost = wantsBoostNow && !this._prevBoosting;
        const justStoppedBoost = !wantsBoostNow && this._prevBoosting;

        if (justStartedBoost) {
            // Cold-Start Ignition Detonation: only fires if ignition cooldown has expired
            if (this._ignitionTimer <= 0) {
                if (!S.unlimitedBooster) {
                    this.energy = Math.max(0, this.energy - this.energyActivationCost);
                }
                this.justIgnitedTurbo = true;
                this.recoilKick = 1.0;
                this.recoilKickVel = -12.0;

                const fx = Math.sin(this.facing);
                const fz = Math.cos(this.facing);
                const speedHeadroom = Math.max(0.25, 1.0 - (this.speed / (SURF_MAX * 1.6)));
                this.velocity.x += fx * (6.5 * speedHeadroom);
                this.velocity.z += fz * (6.5 * speedHeadroom);

                rig.addTrauma(0.40);
                this._ignitionTimer = this.ignitionCooldown;
            } else {
                // Warm throttle re-engagement (feathering)
                this.justIgnitedTurbo = false;
            }
        }

        if (justStoppedBoost) {
            if (this.turboPressure >= 0.28) {
                this.justVentedTurbo = true;
            }
        }

        this.boostActive = wantsBoostNow;
        this.turboIntensity = expDamp(this.turboIntensity, this.boostActive ? 1.0 : 0.0, this.boostActive ? 10.0 : 6.0, h);
        if (this.turboIntensity < 0.001 || !isSurfing) {
            this.turboIntensity = 0;
        }

        this._prevBoosting = wantsBoostNow;
    }

    /**
     * Update booster G-forces, transonic Mach speed detection, and recoil spring.
     * @param {number} h delta time
     * @param {boolean} isSurfing
     * @param {import("../core/camera.js").CameraRig} rig
     * @private
     */
    _updateBoosterDynamics(h, isSurfing, rig) {
        // G-Force calculation: ONLY active when genuinely boosting in surf mode!
        if (this.boostActive && this.turboIntensity > 0.05 && isSurfing) {
            const charFx = Math.sin(this.facing);
            const charFz = Math.cos(this.facing);
            const longAccel = this.acceleration.x * charFx + this.acceleration.z * charFz;
            this.turboGForce = Scalar.Clamp(longAccel / 42.0, 0, 1);
            const longDecel = Math.max(0, -longAccel);
            this.decelGForce = Scalar.Clamp(longDecel / 28.0, 0, 1);
        } else {
            this.turboGForce = expDamp(this.turboGForce, 0, 14.0, h);
            this.decelGForce = expDamp(this.decelGForce, 0, 14.0, h);
            if (this.turboGForce < 0.001) this.turboGForce = 0;
            if (this.decelGForce < 0.001) this.decelGForce = 0;
        }

        // Transonic Mach Speed Threshold (Sonic Boom Pop)
        if (this._machCooldown > 0) this._machCooldown -= h;
        if (this.speed >= 27.5 && this._prevSpeed < 27.5 && this._machCooldown <= 0 && this.turboIntensity > 0.3 && isSurfing) {
            this.justBrokeSoundBarrier = true;
            this._machCooldown = 2.5;
            rig.addTrauma(0.42);
        }
        this._prevSpeed = this.speed;

        // Recoil Kick spring solver (damped spring with overshoot on rocket ignition)
        const rkFreq = 14;
        const rkDamp = 0.52;
        const rkK = rkFreq * rkFreq;
        const rkC = 2 * rkDamp * rkFreq;
        this.recoilKickVel += (rkK * (0 - this.recoilKick) - rkC * this.recoilKickVel) * h;
        this.recoilKick += this.recoilKickVel * h;

        // Turbo pressure accumulation (used for blow-off valve release)
        if (this.boostActive) {
            this.turboPressure = Math.min(1.0, this.turboPressure + h * 2.2);
        } else {
            this.turboPressure = Math.max(0.0, this.turboPressure - h * 3.5);
        }
    }

    /** Get current booster energy level (0..maxEnergy). */
    getEnergy() {
        if (S.unlimitedBooster) return this.maxEnergy;
        return this.energy;
    }

    /** Get max booster energy level. */
    getMaxEnergy() {
        return this.maxEnergy;
    }

    /** Get normalized booster energy fraction (0..1). */
    getEnergyFraction() {
        if (S.unlimitedBooster) return 1.0;
        return this.energy / this.maxEnergy;
    }

    /** Add booster energy/stamina chunk (e.g. from crystal shatter or combo). */
    addEnergy(amount) {
        this.energy = Math.min(this.maxEnergy, this.energy + amount);
        if (this.energyExhausted && this.energy >= this.maxEnergy * 0.35) {
            this.energyExhausted = false;
        }
    }

    /** Check if booster is currently exhausted/locked out. */
    isEnergyExhausted() {
        if (S.unlimitedBooster) return false;
        return this.energyExhausted;
    }

    /** Get smoothed Jet Turbo thrust intensity (0..1). */
    getTurboIntensity() {
        return this.turboIntensity;
    }

    /** Get longitudinal acceleration G-Force load (0..1). */
    getTurboGForce() {
        return this.turboGForce;
    }

    /** Get deceleration drag shock / weight transfer (0..1). */
    getDecelGForce() {
        return this.decelGForce;
    }

    /** Get active rocket power-drift intensity (0..1). */
    getDriftFactor() {
        return this.driftFactor;
    }

    /** Get body recoil kickback spring displacement (-1..1). */
    getRecoilKick() {
        return this.recoilKick;
    }

    /** Get accumulated turbo boost pressure (0..1). */
    getTurboPressure() {
        return this.turboPressure;
    }
}

// ------------------------------------------------------------------ helpers

/** Shortest signed delta from a to b, wrapped to [-PI, PI]. */
export function angleDelta(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
}

/** Framerate-independent easing across the shortest arc. */
export function angleDamp(cur, target, rate, dt) {
    return cur + angleDelta(cur, target) * (1 - Math.exp(-rate * dt));
}
