/**
 * @module gpuUtil — WebGPU readiness and shader compilation helpers.
 *
 * Babylon.js compiles WGSL shaders asynchronously: a `ProceduralTexture` or
 * `ShaderMaterial` constructed on one line is **not usable on the next**.
 * Rendering before compilation completes throws "Invalid call to enableEffect",
 * and a WGSL syntax error surfaces identically — the texture simply never
 * becomes ready, with no clear error message.
 *
 * This module provides two patterns:
 *
 *   1. **`whenReady(obj, label)`** — Poll `obj.isReady()` via rAF until it
 *      returns true, with a 25-second timeout that produces a clear diagnostic.
 *      Used during boot to compile *all* shaders behind the loading screen.
 *
 *   2. **`bakeOnce(pt, label)`** — Compile a ProceduralTexture, then render
 *      it exactly once. Used for heightfield bakes and sky LUTs.
 *
 *   3. **`bindMatrixArray(material, name, data)`** — Zero-allocation path
 *      for uploading shadow cascade matrices every frame.
 *
 * Allocation per call: `whenReady` creates one Promise; `bindMatrixArray`
 * allocates nothing.
 */

// ═══════════════ READINESS POLLING ═══════════════

/**
 * Wait for an object exposing `isReady()`.
 * @param {{isReady: (...a:any[]) => boolean}} obj
 * @param {string} label used in the timeout message
 * @param {any[]} [args] forwarded to isReady (materials want a mesh)
 */
export function whenReady(obj, label, args) {
    return new Promise((resolve, reject) => {
        const t0 = performance.now();
        const a = args || [];
        const tick = () => {
            let ok = false;
            try {
                ok = obj.isReady.apply(obj, a);
            } catch (e) {
                reject(new Error(label + " isReady() threw: " + e.message));
                return;
            }
            if (ok) {
                resolve();
                return;
            }
            if (performance.now() - t0 > 25000) {
                reject(
                    new Error(
                        label + " never became ready after 25s — " +
                        "almost always a WGSL compile error; check the console."
                    )
                );
                return;
            }
            requestAnimationFrame(tick);
        };
        tick();
    });
}

/**
 * Compile a procedural texture's effect, then render it once.
 * @param {import("@babylonjs/core/Materials/Textures/Procedurals/proceduralTexture").ProceduralTexture} pt
 */
export async function bakeOnce(pt, label) {
    await whenReady(pt, label || pt.name);
    pt.render();
}

// ═══════════════ ZERO-ALLOC MATRIX UPLOAD ═══════════════

/**
 * Bind a pre-flattened matrix array to a `ShaderMaterial` without allocating.
 *
 * `ShaderMaterial.setMatrices` builds a fresh `Float32Array` on every call and
 * copies each matrix into it. Six materials upload the three shadow cascades
 * that way every frame, which is about a kilobyte of garbage per frame.
 *
 * Writing the caller's array into the same slot is safe rather than clever:
 * `ShaderMaterial.bind` does `effect.setMatrices(name, this._matrixArrays[name])`,
 * so the array takes the byte-identical path `setMatrices` would have produced.
 * The only thing skipped is the copy. The uniform's declared type, the slot and
 * the effect call are all unchanged.
 *
 * HACK: Accesses Babylon internals `_matrixArrays` and `_checkUniform`.
 * Verified against @babylonjs/core ^9.18.0. If Babylon changes the internal
 * storage layout, this will silently stop working (no crash, just stale data).
 *
 * @param {import("@babylonjs/core/Materials/shaderMaterial").ShaderMaterial} material
 * @param {string} name   Uniform name as declared in the shader
 * @param {Float32Array} data  16 floats per matrix, tightly packed
 */
export function bindMatrixArray(material, name, data) {
    const arrays = /** @type {any} */ (material)._matrixArrays;
    if (arrays[name] !== data) {
        /** @type {any} */ (material)._checkUniform(name);
        arrays[name] = data;
    }
}
