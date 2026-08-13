/**
 * Where the character meets the snow.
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

        if (!ch.grounded) return;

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
            const impact = Math.min(1.3, 0.35 + ch.speed / 5.4);
            const iceFactor = ch.iceFactor || 0;
            const depth = (0.17 + 0.14 * impact) * (1.0 - 0.95 * iceFactor);
            const rim = (0.10 + 0.08 * impact) * (1.0 - 0.90 * iceFactor);
            f.brush(
                px, pz,
                BOOT_WIDTH,
                depth,                  // shallow scratch on ice vs deep print on snow
                rim,                    // reduced rim displacement on solid ice
                0.9,                    // compression
                iceFactor,              // ice channel value
                ch.facing,
                BOOT_ELONG,
                1.0 - 0.7 * iceFactor  // smoother rim on ice
            );

            const py = fig ? fig.plant[i * 3 + 1] : ch.position.y;
            this._kick(px, py, pz, impact);
        }
    }

    /**
     * Stamp radial ice fracture crack patterns into deformation texture when landing hard on ice.
     */
    stampIceFracture(x, z, impact) {
        if (!this.field) return;
        const radius = 0.45 + impact * 0.75;
        const cracks = 6;
        for (let i = 0; i < cracks; i++) {
            const angle = (i / cracks) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
            const dist = radius * (0.5 + Math.random() * 0.5);
            const cx = x + Math.cos(angle) * dist * 0.5;
            const cz = z + Math.sin(angle) * dist * 0.5;
            this.field.brush(
                cx, cz,
                0.12 + impact * 0.1,
                0.0,
                0.0,
                0.95,
                1.0,
                angle,
                2.5,
                0.2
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
    _kick(x, y, z, impact, force = false) {
        const sp = this.spray;
        if (!sp) return;
        const ch = this.character;
        if (ch.speed < 0.4 && !force) return;

        const fx = Math.sin(ch.facing);
        const fz = Math.cos(ch.facing);

        const isIce = (ch.iceFactor || 0) > 0.3;
        if (isIce) {
            // On ice: emit small, fast crystalline ice chips instead of powder clouds
            const n = 3 + ((impact * 6) | 0);
            for (let k = 0; k < n; k++) {
                const spread = 0.6;
                const rx = (Math.random() - 0.5) * spread;
                const rz = (Math.random() - 0.5) * spread;
                const up = 0.6 + Math.random() * 1.2;
                const back = 0.3 + Math.random() * 1.0 * impact;
                sp.emit(
                    x + rx * 0.06, y + 0.02, z + rz * 0.06,
                    -fx * back + rx * 1.1 + ch.velocity.x * 0.2,
                    up * 1.4,
                    -fz * back + rz * 1.1 + ch.velocity.z * 0.2,
                    0.008 + Math.random() * 0.008,
                    0.3 + Math.random() * 0.3,
                    1
                );
            }
            return;
        }

        // Many small grains rather than a few large ones. The size at which a
        // puff stops reading as powder and starts reading as a cotton ball is
        // somewhere around five centimetres, and it is a hard threshold.
        const n = 6 + ((impact * 14) | 0);

        for (let k = 0; k < n; k++) {
            const spread = 0.9;
            const rx = (Math.random() - 0.5) * spread;
            const rz = (Math.random() - 0.5) * spread;
            const up = 0.9 + Math.random() * 1.9;
            const back = 0.5 + Math.random() * 1.6 * impact;
            // A fifth of it is heavier stuff that flies further and falls faster.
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
        const depthScale = 1.0 - 0.95 * iceVal;

        this.field.brush(
            ch.position.x, ch.position.z,
            0.22,
            0.20 * k * w * depthScale,
            0.22 * k * w * depthScale,
            0.8 * k * w * depthScale,
            iceVal,
            ch.facing,
            1.5,
            0.85
        );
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

        // --- the groove ------------------------------------------------------
        const lean = ch.carve;
        const gx = ch.position.x + rx * lean * 0.12;
        const gz = ch.position.z + rz * lean * 0.12;
        const depth = 1.20 * k * depthScale;

        f.brush(
            gx, gz,
            SURF_WIDTH * (1 + 0.35 * fast),
            depth,      
            0.30 * k * depthScale,
            4.0 * k * depthScale,
            iceVal,
            yaw,
            SURF_ELONG,
            0.55
        );

        if (this.sublimation && depthScale > 0.1) {
            this.sublimation.addTrack(gx, ch.position.y, gz, depth);
        }

        // --- thrown mass -----------------------------------------------------
        const outside = Math.min(1, Math.abs(lean));
        const sideL = 0.5 + lean * 0.5;
        const sideR = 0.5 - lean * 0.5;

        const off = SURF_WIDTH * (1.5 + 0.5 * fast);
        const throwK = 0.75 * k * (0.55 + 0.9 * outside) * (1 + 0.5 * fast) * depthScale;

        if (throwK > 0.001) {
            f.brush(
                ch.position.x - rx * off, ch.position.z - rz * off,
                SURF_WIDTH * 0.95,
                0, throwK * sideL * 2.0, 0, iceVal,
                yaw, SURF_ELONG * 0.8, 1.0
            );
            f.brush(
                ch.position.x + rx * off, ch.position.z + rz * off,
                SURF_WIDTH * 0.95,
                0, throwK * sideR * 2.0, 0, iceVal,
                yaw, SURF_ELONG * 0.8, 1.0
            );
        }
    }
}
