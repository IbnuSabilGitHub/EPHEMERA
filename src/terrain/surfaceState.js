/**
 * @module surfaceState — Surface context mediator: ice/snow classification per point.
 *
 * Evaluates the terrain material state at any world position (x, z), returning
 * continuous blend factors (iceFactor, snowFactor, smoothIce) for seamless cross-fading
 * across Physics, VFX Emitters, Procedural Audio, and Terrain Deformation.
 */

import { S } from "../core/settings.js";

export const SURFACE_SNOW = 0;
export const SURFACE_ICE = 1;
export const SURFACE_ROCK = 2;

export class SurfaceState {
    static _stateResult = {
        iceFactor: 0.0,
        snowFactor: 1.0,
        smoothIce: 0.0,
        surfaceType: SURFACE_SNOW,
        isIce: false
    };

    /**
     * Returns 0.0 .. 1.0 representing ice factor at (x, z) with ZERO memory allocation
     * and fast bounding box early-exit.
     * @param {number} x
     * @param {number} z
     * @returns {number}
     */
    static getIceFactor(x, z) {
        if (!S.enableLake) return 0.0;

        const dx = x - S.lakeCenterX;
        const dz = z - S.lakeCenterZ;

        // Fast bounding-box pre-cull (avoids hypot & trig for 95% of terrain)
        const amp = S.lakeShapeAmp ?? 0.22;
        const maxR = S.lakeRadius * (1.0 + amp) + 5.0;
        if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) return 0.0;

        const dist = Math.hypot(dx, dz);
        if (dist >= maxR) return 0.0;

        const freq = S.lakeShapeFreq ?? 3.0;
        const seed = S.lakeSeed ?? 0.0;
        const angle = Math.atan2(dz, dx);

        const w = (
            Math.sin(angle * freq + seed) +
            0.50 * Math.sin(angle * (freq * 2.0 + 1.0) - seed * 1.3) +
            0.25 * Math.sin(angle * (freq * 3.0 + 2.0) + seed * 2.1)
        ) / 1.75;
        const rWobble = S.lakeRadius * amp * w;
        const effectiveRadius = Math.max(10.0, S.lakeRadius + rWobble);

        const rInner = Math.max(0.0, effectiveRadius - 4.5);
        if (dist <= rInner) return 1.0;

        const rOuter = effectiveRadius + 2.5;
        if (dist >= rOuter) return 0.0;

        const rawIce = 1.0 - (dist - rInner) / (rOuter - rInner);
        return rawIce * rawIce * (3.0 - 2.0 * rawIce);
    }

    /**
     * Evaluates continuous surface parameters at world position (x, z).
     * Reuses static scratch object to prevent GC thrashing in per-frame loops.
     * @param {number} x
     * @param {number} z
     * @param {Object} [out] Optional result target
     * @returns {{
     *   iceFactor: number,
     *   snowFactor: number,
     *   smoothIce: number,
     *   surfaceType: number,
     *   isIce: boolean
     * }}
     */
    static evaluate(x, z, out = SurfaceState._stateResult) {
        if (!S.enableLake) {
            out.iceFactor = 0.0;
            out.snowFactor = 1.0;
            out.smoothIce = 0.0;
            out.surfaceType = SURFACE_SNOW;
            out.isIce = false;
            return out;
        }

        const smoothIce = SurfaceState.getIceFactor(x, z);
        out.smoothIce = smoothIce;
        out.snowFactor = 1.0 - smoothIce;
        out.iceFactor = smoothIce;
        out.surfaceType = smoothIce > 0.5 ? SURFACE_ICE : SURFACE_SNOW;
        out.isIce = smoothIce > 0.5;
        return out;
    }
}
