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
    /**
     * Evaluates continuous surface parameters at world position (x, z).
     * @param {number} x
     * @param {number} z
     * @returns {{
     *   iceFactor: number,
     *   snowFactor: number,
     *   smoothIce: number,
     *   surfaceType: number,
     *   isIce: boolean
     * }}
     */
    static evaluate(x, z) {
        if (!S.enableLake) {
            return {
                iceFactor: 0.0,
                snowFactor: 1.0,
                smoothIce: 0.0,
                surfaceType: SURFACE_SNOW,
                isIce: false
            };
        }

        const dx = x - S.lakeCenterX;
        const dz = z - S.lakeCenterZ;
        const dist = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);

        // Parameterized multi-harmonic shoreline wobble (synchronized with heightBake.fragment.wgsl)
        const freq = S.lakeShapeFreq ?? 3.0;
        const seed = S.lakeSeed ?? 0.0;
        const amp  = S.lakeShapeAmp ?? 0.22;

        const w = (
            Math.sin(angle * freq + seed) +
            0.50 * Math.sin(angle * (freq * 2.0 + 1.0) - seed * 1.3) +
            0.25 * Math.sin(angle * (freq * 3.0 + 2.0) + seed * 2.1)
        ) / 1.75;
        const rWobble = S.lakeRadius * amp * w;
        const effectiveRadius = Math.max(10.0, S.lakeRadius + rWobble);

        const rInner = Math.max(0.0, effectiveRadius - 6.0);
        const rOuter = effectiveRadius + 4.0;

        let rawIce = 0.0;
        if (dist <= rInner) {
            rawIce = 1.0;
        } else if (dist < rOuter) {
            const t = (dist - rInner) / (rOuter - rInner);
            rawIce = 1.0 - t;
        }

        // Hermite smooth S-curve interpolation for ultra-seamless blending
        const smoothIce = rawIce * rawIce * (3.0 - 2.0 * rawIce);
        const snowFactor = 1.0 - smoothIce;

        let surfaceType = SURFACE_SNOW;
        if (smoothIce > 0.5) {
            surfaceType = SURFACE_ICE;
        }

        return {
            iceFactor: rawIce,
            snowFactor,
            smoothIce,
            surfaceType,
            isIce: smoothIce > 0.5
        };
    }
}
