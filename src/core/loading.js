/**
 * @module loading — Boot loading-screen driver.
 *
 * Drives the `#boot` overlay defined in `index.html`. The progress model is
 * **phase-weighted**: each call to `phase(label, fraction)` sets the bar to at
 * least `fraction` (0..1) and yields to the browser so the DOM repaints between
 * heavy synchronous init steps.
 *
 * The bar only ever moves **forward** — calling `phase("x", 0.3)` after
 * `phase("y", 0.5)` keeps the bar at 50%.
 *
 * Lifecycle (called from main.js boot()):
 *   1. phase("creating device", 0.05)
 *   2. phase("building scene", 0.12)
 *   3. ...more phases...
 *   4. done()  → fills bar to 100%, fades out, removes DOM after 6s
 *
 * If WebGPU is unavailable, `fail()` swaps the boot overlay for the `#nogpu`
 * fallback panel.
 *
 * NOTE: `done()` is safe to call more than once — `root?.remove()` is a no-op
 * after the first call removes the element. This matters because `main.js`
 * calls `done()` at L289 (pre-render-loop) and awaits it again at L615
 * (post-render-loop-start).
 */

// ═══════════════ DOM REFERENCES ═══════════════

const bar   = /** @type {HTMLElement} */ (document.getElementById("boot-bar"));
const label = /** @type {HTMLElement} */ (document.getElementById("boot-phase"));
const root  = /** @type {HTMLElement} */ (document.getElementById("boot"));

/** Current progress value, 0..1. Only moves forward. */
let progress = 0;

// ═══════════════ PUBLIC API ═══════════════

/**
 * Yield to the compositor so the loading screen repaints.
 *
 * Double-rAF: the first rAF fires at the start of the *next* frame, the
 * second at the start of the frame *after that* — guaranteeing at least one
 * paint cycle between heavy synchronous work.
 *
 * @returns {Promise<void>}
 */
export function nextFrame() {
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

/**
 * Advance the loading bar to at least `to` and display `text`.
 *
 * @param {string} text  Label shown under the bar (e.g. "compiling pipelines")
 * @param {number} to    Target progress fraction, 0..1 — bar only ever moves forward
 */
export async function phase(text, to) {
    if (label) label.textContent = text;
    progress = Math.max(progress, to);
    if (bar) bar.style.width = (progress * 100).toFixed(1) + "%";
    await nextFrame();
}

/**
 * Complete the loading sequence: fill bar to 100%, wait 360 ms for the user to
 * see the full bar, then fade the overlay out via the `.gone` CSS class.
 *
 * The overlay DOM is removed entirely after 6 seconds (long enough for the
 * 900 ms CSS fade-out transition plus margin).
 *
 * Safe to call multiple times — subsequent calls are effectively no-ops.
 */
export async function done() {
    await phase("ready", 1);
    // Let the bar visibly land before the fade starts.
    await new Promise((r) => setTimeout(r, 360));
    root?.classList.add("gone");
    setTimeout(() => {
        root?.remove();
    }, 6000);
}

/**
 * Fatal error path: remove the boot overlay and show the `#nogpu` fallback.
 *
 * @param {string} message  Error text to display (replaces the default message
 *                          inside the fallback panel's `<b>` tag)
 */
export function fail(message) {
    root?.remove();
    const el = document.getElementById("nogpu");
    if (el) {
        el.classList.add("show");
        const b = el.querySelector("b");
        if (b && message) b.textContent = message;
    }
}
