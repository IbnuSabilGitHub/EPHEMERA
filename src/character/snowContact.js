/**
 * @module snowContact — Translates locomotion state into terrain deformation brushes.
 *
 * Translates locomotion state into brushes on the terrain state buffer. This is
 * the only thing standing between the physics in `controller.js` and the marks
 * left on the field, and it is deliberately separate from both: the controller
 * should not know a deformation buffer exists, and the buffer should not know
 * what a foot is.
 *
 * Three writers:
 *
 *   footfall   one splat per plant, frame-accurate with the gait event. A boot
 *              is longer than it is wide and oriented with the body, so the
 *              brush is elongated and yawed rather than round.
 *   body drag  a shallow continuous scuff under a walking character, so the
 *              trail is a trail and not a row of disconnected prints.
 *   surf wake  a deep continuous groove with berms thrown to the outside of the
 *              turn. This is the centrepiece's mark on the world.
 *
 * Zero allocation: brushes are pushed straight into the field's staging array.
 */

/**
 * Boot geometry, metres. `WIDTH` is the short-axis radius, so the print is
 * 20 cm across and 34 cm long — a boot plus the collapse of the snow around it,
 * which is what a print in deep snow actually measures. Narrower than this and
 * the print is only six texels wide and the rim detail has nowhere to live.
 */
const BOOT_WIDTH = 0.10;
const BOOT_ELONG = 1.7;

/** Surf groove geometry, metres. */
const SURF_WIDTH = 0.30;
const SURF_ELONG = 2.6;

export class SnowContact {
    /**
     * @param {import("./controller.js").CharacterController} character
     * @param {import("../terrain/deformation.js").DeformationField} field
     * @param {import("./figure.js").Figure} [figure] posed skeleton, if built
     * @param {import("../vfx/particles.js").SprayField} [spray]
     * @param {import("../vfx/particles.js").SublimationEmitter} [sublimation]
     */
    constructor(character, field, figure, spray, sublimation) {
        this.character = character;
        this.field = field;
        this.spray = spray || null;
        this.sublimation = sublimation || null;
        /**
         * The posed figure, when there is one.
         *
         * The controller also produces footfall events, and they are close
         * enough to be tempting. But "close enough" is exactly what a footprint
         * cannot be: the print has to be under the boot, and only the figure
         * knows where the boot actually planted, because it is the thing that
         * decided. Taking the event from the same state machine that freezes the
         * stance foot makes the two agree by construction rather than by
         * matching two sets of constants.
         */
        this.figure = figure || null;

        /** Distance travelled since the last continuous splat, metres. */
        this._sinceSplat = 0;
        this._prevX = character.position.x;
        this._prevZ = character.position.z;
    }

    reset() {
        this._prevX = this.character.position.x;
        this._prevZ = this.character.position.z;
        this._sinceSplat = 0;
    }

    /** @param {number} dt seconds */
    update(dt) {
        const ch = this.character;
        const f = this.field;

        const dx = ch.position.x - this._prevX;
        const dz = ch.position.z - this._prevZ;
        const moved = Math.hypot(dx, dz);
        this._prevX = ch.position.x;
        this._prevZ = ch.position.z;

        const justLanded = ch.landingImpact > 0;
        const justJumped = ch.justJumped;

        // Airborne characters leave no trail in the snow
        if (!ch.grounded && !justJumped && !justLanded) return;

        if (justJumped) {
            f.brush(
                ch.position.x, ch.position.z,
                0.22,   // width (smaller for standard jump)
                0.15,   // depth
                0.10,   // rim
                0.9,    // compression
                0,
                ch.facing,
                1.0,    // elongation
                1.0     // roughness
            );
            this._kick(ch.position.x, ch.position.y, ch.position.z, 0.6, true);
        }
        
        if (justLanded) {
            // landingImpact ranges from ~0.46 (normal jump) to 1.0 (huge fall).
            // squaring it makes the curve steeper so regular jumps aren't massive.
            const impactSq = ch.landingImpact * ch.landingImpact;
            const depth = 0.15 + 0.60 * impactSq;
            
            f.brush(
                ch.position.x, ch.position.z,
                0.20 + 0.35 * impactSq,        // width
                depth,                         // depth
                0.10 + 0.25 * impactSq,        // rim
                0.9,
                0,
                ch.facing,
                1.1 + 0.3 * ch.landingImpact,
                1.0
            );
            this._kick(ch.position.x, ch.position.y, ch.position.z, 0.4 + impactSq * 1.5, true);
            if (this.sublimation) {
                this.sublimation.addTrack(ch.position.x, ch.position.y, ch.position.z, depth);
            }
        }

        if (!ch.grounded) {
            this._lastSurfX = undefined;
            this._lastWalkX = undefined;
            return;
        }


        if (ch.shorelineCrossing && ch.speed > 1.8) {
            this._shorelineBurst(ch.position.x, ch.position.y, ch.position.z, ch.speed, ch.shorelineDirection);
        }

        if (ch.surf > 0.02) this._surf(dt, moved);
        if (ch.surf < 0.98) this._walk(dt, moved);

        // Footfalls fire regardless of mode; the gait suppresses them while
        // surfing because the feet are on the board.
        const fig = this.figure;
        for (let i = 0; i < 2; i++) {
            let px, pz;
            if (fig) {
                if (!fig.touchdown[i] || !ch.stepping) continue;
                px = fig.plant[i * 3];
                pz = fig.plant[i * 3 + 2];
            } else {
                if (!ch.footfall || i !== ch.footIndex) continue;
                px = ch.footPos.x;
                pz = ch.footPos.z;
            }

            // Recomputed here rather than read off the controller, so it cannot
            // be a frame stale relative to the plant it is describing.
            const impact = Math.min(1.3, 0.35 + ch.speed / 5.4);            const iceFactor = ch.iceFactor || 0;
            const depth = (0.17 + 0.14 * impact) * (1.0 - 0.95 * iceFactor);
            const rim = (0.10 + 0.08 * impact) * (1.0 - 0.90 * iceFactor);

            if (iceFactor <= 0.1) {
                f.brush(
                    px, pz,
                    BOOT_WIDTH,
                    depth,                  // shallow scratch on ice vs deep print on snow
                    rim,                    // reduced rim displacement on solid ice
                    0.9,                    // compression
                    0.0,                    // ice channel value
                    ch.facing,
                    BOOT_ELONG,
                    1.0
                );
            } else {
                // On ice: stamp ultra-thin 2cm razor blade cut at exact foot plant position
                f.brush(
                    px, pz,
                    0.020,
                    0.035 * impact,
                    0.0,
                    0.98 * iceFactor,
                    iceFactor,
                    ch.facing,
                    5.0,
                    0.10
                );
            }

            const py = fig ? fig.plant[i * 3 + 1] : ch.position.y;
            this._kick(px, py, pz, impact);

            // --- [11] Footfall glint: 2-3 micro sparks from exact foot plant on ice ---
            // Gives brief visual confirmation that the character is walking on frozen surface.
            if (ch.iceFactor > 0.4 && this.spray && this.spray.emitIceSparks) {
                const glintCount = Math.random() < 0.6 ? 2 : 3;
                this.spray.emitIceSparks(
                    px, py, pz,
                    (Math.random() - 0.5) * 0.3, // near-zero velocity — just a glint
                    0.15 + Math.random() * 0.20,
                    (Math.random() - 0.5) * 0.3,
                    glintCount, 0.7 // slow speed scale
                );
            }
        }
    }

    /**
     * Stamp realistic dendritic ice fracture crack patterns into deformation texture when landing hard on ice.
     * Features:
     * - Central pulverized impact core
     * - Multi-segmented jagged branching radial rays with angle jitter
     * - Secondary fork fractures sprouting from main branches
     * - Transverse concentric stress tension fracture arcs
     * - Ultra-thin, sharp crack brushes with zero snow displacement (ice only)
     */
    stampIceFracture(x, z, impact) {
        if (!this.field) return;

        const f = this.field;
        const normImpact = Math.min(1.0, Math.max(0.2, impact));

        // 1. Central pulverized core: 2-3 compact overlapping micro-crushes
        const coreRad = 0.035 + normImpact * 0.030;
        const coreDepth = 0.015 * normImpact;
        f.brush(x, z, coreRad, coreDepth, 0.0, 0.95, 0.98, Math.random() * Math.PI, 1.2, 0.15);
        f.brush(
            x + (Math.random() - 0.5) * 0.03,
            z + (Math.random() - 0.5) * 0.03,
            coreRad * 0.75,
            coreDepth * 0.8,
            0.0, 0.95, 0.98,
            Math.random() * Math.PI, 1.3, 0.15
        );

        // 2. Radial dendritic rays
        const numRays = 4 + Math.floor(Math.random() * 3); // 4 to 6 main fracture rays
        const baseRadius = 0.40 + normImpact * 0.65;

        for (let i = 0; i < numRays; i++) {
            // Irregular ray spacing & randomized ray length
            let currAngle = (i / numRays) * Math.PI * 2 + (Math.random() - 0.5) * 0.65;
            const rayLen = baseRadius * (0.45 + Math.random() * 0.65);
            const numSegs = 2 + Math.floor(Math.random() * 3); // 2 to 4 segments per ray
            const segLen = rayLen / numSegs;

            let currX = x;
            let currZ = z;

            for (let s = 0; s < numSegs; s++) {
                const t = s / numSegs;
                const midX = currX + Math.cos(currAngle) * (segLen * 0.5);
                const midZ = currZ + Math.sin(currAngle) * (segLen * 0.5);

                const bladeWidth = (0.012 * (1.0 - t * 0.6) + 0.003) * (0.8 + normImpact * 0.4);
                const elong = Math.max(2.5, segLen / (bladeWidth * 1.8));

                f.brush(
                    midX, midZ,
                    bladeWidth,
                    0.012 * normImpact * (1.0 - t * 0.4),
                    0.0,
                    0.96,
                    0.98,
                    currAngle,
                    elong,
                    0.06
                );

                // Secondary fork branching off
                if (s === 1 && Math.random() < 0.45) {
                    const forkAngle = currAngle + (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.4);
                    const forkLen = segLen * (0.6 + Math.random() * 0.5);
                    const forkMidX = currX + Math.cos(forkAngle) * (forkLen * 0.5);
                    const forkMidZ = currZ + Math.sin(forkAngle) * (forkLen * 0.5);
                    const forkWidth = bladeWidth * 0.75;
                    const forkElong = Math.max(2.2, forkLen / (forkWidth * 2.0));

                    f.brush(
                        forkMidX, forkMidZ,
                        forkWidth,
                        0.008 * normImpact,
                        0.0,
                        0.95,
                        0.95,
                        forkAngle,
                        forkElong,
                        0.06
                    );
                }

                // Advance to end of segment and jitter angle for jagged path
                currX += Math.cos(currAngle) * segLen;
                currZ += Math.sin(currAngle) * segLen;
                currAngle += (Math.random() - 0.5) * 0.55;
            }
        }

        // 3. Concentric transverse stress tension arcs (curved fracture rings between rays)
        const numArcs = 2 + Math.floor(Math.random() * 2);
        for (let a = 0; a < numArcs; a++) {
            const arcDist = baseRadius * (0.22 + a * 0.28 + Math.random() * 0.12);
            const arcAngle = Math.random() * Math.PI * 2;
            const arcX = x + Math.cos(arcAngle) * arcDist;
            const arcZ = z + Math.sin(arcAngle) * arcDist;
            const perpAngle = arcAngle + Math.PI * 0.5 + (Math.random() - 0.5) * 0.35;
            const arcWidth = 0.006 + Math.random() * 0.004;

            f.brush(
                arcX, arcZ,
                arcWidth,
                0.008 * normImpact,
                0.0,
                0.95,
                0.94,
                perpAngle,
                3.5 + Math.random() * 2.0,
                0.08
            );
        }
    }

    /**
     * Snow thrown by a boot landing.
     *
     * Fired from the same branch that stamps the print, so the grains leave the
     * ground on the exact frame the foot arrives — one event, rather than two
     * systems agreeing about when it happened.
     *
     * The kick goes up and *backward* relative to travel. A boot in deep snow
     * scoops: it enters forward, compresses, and throws the displaced snow out
     * behind the heel as the weight rolls over it.
     */
    /**
     * Transitional spray burst when crossing the shoreline boundary between snow and ice.
     */
    _shorelineBurst(x, y, z, speed, direction) {
        const sp = this.spray;
        if (!sp) return;
        const ch = this.character;
        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);
        const rx = Math.cos(ch.facing);
        const rz = -Math.sin(ch.facing);
        
        const count = Math.min(24, 8 + Math.floor(speed * 2.5));
        for (let k = 0; k < count; k++) {
            const side = (Math.random() - 0.5) * 1.8;
            const up = 0.8 + Math.random() * 1.6;
            const out = 0.5 + Math.random() * 1.5;
            const isSpark = Math.random() < (direction > 0 ? 0.75 : 0.25);

            sp.emit(
                x + rx * side * 0.4, y + 0.04, z + rz * side * 0.4,
                rx * side * out - fx * 0.5 + ch.velocity.x * 0.2,
                up,
                rz * side * out - fz * 0.5 + ch.velocity.z * 0.2,
                isSpark ? 0.008 + Math.random() * 0.01 : 0.02 + Math.random() * 0.03,
                0.4 + Math.random() * 0.4,
                isSpark ? 1 : 0,
                isSpark ? 0.5 : 2.0
            );
        }
    }

    /**
     * Snow/Ice thrown by a boot or board interaction.
     *
     * Blends snow powder puffs and crystalline ice chips continuously based on iceFactor.
     */
    _kick(x, y, z, impact, force = false) {
        const sp = this.spray;
        if (!sp) return;
        const ch = this.character;
        if (ch.speed < 0.4 && !force) return;

        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);

        const iceVal = (this.terrain && this.terrain.isIceAt) ? this.terrain.isIceAt(x, z) : ((ch.iceFactor || 0));

        // 1. Ice Chips Component (Proportional to iceVal)
        const nIce = Math.round((6 + ((impact * 12) | 0)) * iceVal);
        for (let k = 0; k < nIce; k++) {
            const spread = 0.6;
            const rx = (Math.random() - 0.5) * spread;
            const rz = (Math.random() - 0.5) * spread;
            const up = 0.6 + Math.random() * 1.4;
            const back = 0.3 + Math.random() * 1.2 * impact;
            sp.emit(
                x + rx * 0.08, y + 0.03, z + rz * 0.08,
                -fx * back + rx * 1.4 + ch.velocity.x * 0.25,
                up * 1.6,
                -fz * back + rz * 1.4 + ch.velocity.z * 0.25,
                0.025 + Math.random() * 0.040,
                0.35 + Math.random() * 0.40,
                1,
                0.4
            );
        }

        // 2. Powder Snow Component (Proportional to 1.0 - iceVal)
        const nSnow = Math.round((6 + ((impact * 14) | 0)) * (1.0 - iceVal));
        for (let k = 0; k < nSnow; k++) {
            const spread = 0.9;
            const rx = (Math.random() - 0.5) * spread;
            const rz = (Math.random() - 0.5) * spread;
            const up = 0.9 + Math.random() * 1.9;
            const back = 0.5 + Math.random() * 1.6 * impact;
            const clod = Math.random() < 0.22 ? 1 : 0;

            sp.emit(
                x + rx * 0.09, y + 0.03 + Math.random() * 0.05, z + rz * 0.09,
                -fx * back + rx * 1.3 + ch.velocity.x * 0.25,
                up * (clod ? 1.25 : 1.0),
                -fz * back + rz * 1.3 + ch.velocity.z * 0.25,
                clod ? 0.014 + Math.random() * 0.012 : 0.020 + Math.random() * 0.030,
                clod ? 0.55 + Math.random() * 0.35 : 0.55 + Math.random() * 0.60,
                clod
            );
        }
    }


    /**
     * Walking scuff. Very shallow, and only while actually moving — a standing
     * character should not slowly bore a hole.
     */
    _walk(dt, moved) {
        const ch = this.character;
        if (ch.speed < 0.25) return;

        const w = 1 - ch.surf;
        const k = Math.min(moved, 0.35);

        const iceVal = Math.max(0, ch.iceFactor || 0);

        if (iceVal <= 0.1) {
            this._lastWalkX = undefined;
            // On snow: stamp standard center foot/scuff trail
            this.field.brush(
                ch.position.x, ch.position.z,
                0.22,
                0.20 * k * w,
                0.22 * k * w,
                0.8 * k * w,
                0.0,
                ch.facing,
                1.5,
                0.85
            );
        } else {
            // On ice: sub-step path interpolation so high-speed motion produces 100% solid unbroken lines
            const rx = Math.cos(ch.facing);
            const rz = -Math.sin(ch.facing);

            const currX = ch.position.x;
            const currZ = ch.position.z;
            const prevX = (this._lastWalkX !== undefined) ? this._lastWalkX : currX;
            const prevZ = (this._lastWalkZ !== undefined) ? this._lastWalkZ : currZ;
            this._lastWalkX = currX;
            this._lastWalkZ = currZ;

            const dist = Math.hypot(currX - prevX, currZ - prevZ);
            const subSteps = Math.min(10, Math.max(1, Math.ceil(dist / 0.02)));

            const footSpacing = 0.22; // 22cm stance offset
            const bladeWidth = 0.007; // 7mm ultra-thin razor line
            const depthIce = 0.02 * k * w;

            for (let step = 0; step < subSteps; step++) {
                const t = (step + 1) / subSteps;
                const px = prevX + (currX - prevX) * t;
                const pz = prevZ + (currZ - prevZ) * t;

                // Left Foot (L) razor blade line
                this.field.brush(
                    px - rx * footSpacing, pz - rz * footSpacing,
                    bladeWidth,
                    depthIce,
                    0.0,
                    0.95 * iceVal,
                    iceVal,
                    ch.facing,
                    6.0,
                    0.05
                );

                // Right Foot (R) razor blade line
                this.field.brush(
                    px + rx * footSpacing, pz + rz * footSpacing,
                    bladeWidth,
                    depthIce,
                    0.0,
                    0.95 * iceVal,
                    iceVal,
                    ch.facing,
                    6.0,
                    0.05
                );
            }

            if (this.spray && ch.speed > 0.8) {
                const count = Math.min(6, Math.floor(ch.speed * 2.2 * iceVal));
                if (count > 0) {
                    const fx = Math.sin(ch.facing);
                    const fz = Math.cos(ch.facing);
                    this.spray.emitIceSkateShavings(
                        ch.position.x, ch.position.y, ch.position.z,
                        -fx * ch.speed * 0.4, 0.5, -fz * ch.speed * 0.4,
                        count
                    );
                }
            }
        }
    }


    /**
     * The surf wake.
     *
     * Three brushes: the groove the board cuts, and one berm on each side
     * weighted by the carve. On solid ice, trench depth and thrown berm mass are suppressed.
     */
    _surf(dt, moved) {
        const ch = this.character;
        const f = this.field;
        const s = ch.surf;

        const speedK = Math.min(1, ch.speed / 6);
        if (speedK < 0.05) return;

        const k = Math.min(moved, 0.6) * s * speedK;
        if (k <= 0) return;

        const fast = Math.min(1, Math.max(0, ch.speed - 6) / 12);

        const yaw = ch.facing;
        const rx = Math.cos(yaw);
        const rz = -Math.sin(yaw);

        const iceVal = Math.max(0, ch.iceFactor || 0);
        const depthScale = 1.0 - 0.95 * iceVal;
        const depth = 1.20 * k * depthScale;

        const lean = ch.carve;
        const gx = ch.position.x + rx * lean * 0.12;
        const gz = ch.position.z + rz * lean * 0.12;

        if (iceVal <= 0.1) {
            this._lastSurfX = undefined;
            // On snow: stamp standard center groove
            f.brush(
                gx, gz,
                SURF_WIDTH * (1 + 0.35 * fast),
                depth,      
                0.30 * k * depthScale,
                4.0 * k * depthScale,
                0.0,
                yaw,
                SURF_ELONG,
                0.55
            );
        } else {
            // On ice: sub-step path interpolation so high-speed surfing produces 100% solid unbroken lines
            const currX = ch.position.x;
            const currZ = ch.position.z;
            const prevX = (this._lastSurfX !== undefined) ? this._lastSurfX : currX;
            const prevZ = (this._lastSurfZ !== undefined) ? this._lastSurfZ : currZ;
            this._lastSurfX = currX;
            this._lastSurfZ = currZ;

            const dist = Math.hypot(currX - prevX, currZ - prevZ);
            const subSteps = Math.min(12, Math.max(1, Math.ceil(dist / 0.015)));

            const edgeSpacing = 0.20; // 20cm board stance width
            const bladeWidth = 0.006; // 6mm ultra-thin needle blade
            const depthIce = 0.02 * k;

            for (let step = 0; step < subSteps; step++) {
                const t = (step + 1) / subSteps;
                const px = prevX + (currX - prevX) * t;
                const pz = prevZ + (currZ - prevZ) * t;

                // Left edge blade cut
                f.brush(
                    px - rx * edgeSpacing, pz - rz * edgeSpacing,
                    bladeWidth,
                    depthIce,
                    0.0,
                    0.98 * iceVal,
                    iceVal,
                    yaw,
                    SURF_ELONG * 3.5,
                    0.05
                );

                // Right edge blade cut
                f.brush(
                    px + rx * edgeSpacing, pz + rz * edgeSpacing,
                    bladeWidth,
                    depthIce,
                    0.0,
                    0.98 * iceVal,
                    iceVal,
                    yaw,
                    SURF_ELONG * 3.5,
                    0.05
                );
            }


            if (this.spray && ch.speed > 1.2) {
                const hockeyStop = ch.hockeyStopping;
                const count = Math.min(28, Math.floor((4 + Math.abs(lean) * 12 + (hockeyStop ? 18 : 0)) * iceVal));
                if (count > 0) {
                    const sideX = rx * (lean * 0.3 + (hockeyStop ? (Math.random() - 0.5) * 1.2 : (Math.random() - 0.5) * 0.25));
                    const sideZ = rz * (lean * 0.3 + (hockeyStop ? (Math.random() - 0.5) * 1.2 : (Math.random() - 0.5) * 0.25));
                    const px = ch.position.x + sideX;
                    const py = ch.position.y + 0.02;
                    const pz = ch.position.z + sideZ;
                    const fx = Math.sin(yaw);
                    const fz = Math.cos(yaw);
                    const vx = -fx * ch.speed * (hockeyStop ? 0.1 : 0.3) + sideX * (hockeyStop ? 4.5 : 2.5);
                    const vz = -fz * ch.speed * (hockeyStop ? 0.1 : 0.3) + sideZ * (hockeyStop ? 4.5 : 2.5);

                    this.spray.emitIceSkateShavings(px, py, pz, vx, 0.7, vz, count);
                }
            }

            // --- [2] Hockey stop skid trail: perpendicular brush on ice surface ---
            // Stamps a wide lateral mark pointing 90° across travel direction,
            // like the scraping board scuffing the ice surface sideways.
            if (ch.hockeyStopping && ch.speed > 2.5 && iceVal > 0.3) {
                const perpYaw = yaw + Math.PI * 0.5; // 90° perpendicular
                const skidIntensity = Math.min(1.0, ch.speed / 10.0) * iceVal;
                f.brush(
                    ch.position.x, ch.position.z,
                    0.008,                    // ultra-thin blade width
                    0.015 * skidIntensity,    // shallow — ice doesn't compress much
                    0.0,
                    0.96 * iceVal,
                    iceVal,
                    perpYaw,                  // 90 degrees to travel — the skid mark
                    8.0,                      // very elongated perpendicular mark
                    0.08
                );
                // Second brush slightly offset for twin-edge look
                f.brush(
                    ch.position.x + rx * 0.18, ch.position.z + rz * 0.18,
                    0.006,
                    0.010 * skidIntensity,
                    0.0,
                    0.94 * iceVal,
                    iceVal,
                    perpYaw,
                    6.0,
                    0.08
                );
            }



        }



        if (this.sublimation && depthScale > 0.1) {
            this.sublimation.addTrack(gx, ch.position.y, gz, depth);
        }

        // --- thrown mass -----------------------------------------------------
        const outside = Math.min(1, Math.abs(lean));
        const sideL = 0.5 + lean * 0.5;
        const sideR = 0.5 - lean * 0.5;

        const off = SURF_WIDTH * (1.5 + 0.5 * fast);
        const throwK = 0.75 * k * (0.55 + 0.9 * outside) * (1 + 0.5 * fast) * depthScale;

        if (throwK > 0.001 && iceVal <= 0.1) {
            f.brush(
                ch.position.x - rx * off, ch.position.z - rz * off,
                SURF_WIDTH * 0.95,
                0, throwK * sideL * 2.0, 0, 0.0,
                yaw, SURF_ELONG * 0.8, 1.0
            );
            f.brush(
                ch.position.x + rx * off, ch.position.z + rz * off,
                SURF_WIDTH * 0.95,
                0, throwK * sideR * 2.0, 0, 0.0,
                yaw, SURF_ELONG * 0.8, 1.0
            );
        }
    }


}
