/**
 * ControlHints — Minimalist HUD hints shown during the first 10 seconds.
 *
 * Persisted in progress.js via hintsShown flag. Supports early toggle off using
 * the H key.
 */

import { getProgress, setHintsShown } from "../core/progress.js";

const CSS = `
#control-hints {
    position: fixed;
    bottom: 40px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 50;
    pointer-events: none;
    font-family: ui-sans-serif, "Inter", "Segoe UI", system-ui, sans-serif;
    font-size: 11px;
    color: rgba(255, 255, 255, 0.65);
    background: rgba(8, 12, 19, 0.5);
    border: 1px solid rgba(143, 196, 232, 0.1);
    backdrop-filter: blur(12px);
    border-radius: 6px;
    padding: 10px 16px;
    display: flex;
    gap: 16px;
    opacity: 0;
    transition: opacity 1s cubic-bezier(0.4, 0, 0.2, 1);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
}
#control-hints.show {
    opacity: 1;
}
#control-hints.hidden-hud {
    display: none !important;
}
.hint-item {
    display: flex;
    gap: 6px;
    align-items: baseline;
}
.hint-key {
    font-family: ui-monospace, monospace;
    color: #8fc4e8;
    font-weight: 600;
}
.hint-desc {
    color: rgba(219, 230, 242, 0.7);
}
`;

export class ControlHints {
    constructor() {
        const style = document.createElement("style");
        style.textContent = CSS;
        document.head.appendChild(style);

        const el = document.createElement("div");
        el.id = "control-hints";
        el.innerHTML = `
            <div class="hint-item"><span class="hint-key">WASD</span><span class="hint-desc">Bergerak</span></div>
            <div class="hint-item"><span class="hint-key">RMB</span><span class="hint-desc">Surf</span></div>
            <div class="hint-item"><span class="hint-key">Space</span><span class="hint-desc">Lompat</span></div>
            <div class="hint-item"><span class="hint-key">1-6</span><span class="hint-desc">Spell</span></div>
            <div class="hint-item"><span class="hint-key">K</span><span class="hint-desc">Ganti Skin</span></div>
            <div class="hint-item"><span class="hint-key">L</span><span class="hint-desc">Ganti Pakaian</span></div>
            <div class="hint-item"><span class="hint-key">H</span><span class="hint-desc">Sembunyikan HUD</span></div>
        `;
        document.body.appendChild(el);
        this.el = el;
        this.visible = false;
        this.hudVisible = true;
        this.timeoutId = null;

        this._init();
    }

    _init() {
        const progress = getProgress();
        if (progress.hintsShown) {
            this.el.style.display = "none";
            return;
        }

        // Show hints
        this.visible = true;
        // Trigger browser reflow before adding class for transition
        void this.el.offsetWidth;
        this.el.classList.add("show");

        // Set automatic fade-out after 10 seconds
        this.timeoutId = setTimeout(() => {
            this.fade();
        }, 10000);
    }

    fade() {
        if (!this.visible) return;
        this.visible = false;
        this.el.classList.remove("show");
        setHintsShown(true);

        // Remove element from DOM after transition completes
        setTimeout(() => {
            if (this.el.parentNode) {
                this.el.parentNode.removeChild(this.el);
            }
        }, 1000);
    }

    /**
     * Toggle HUD visibility. If HUD is disabled, hide hints immediately.
     * @param {boolean} v
     */
    setVisible(v) {
        this.hudVisible = v;
        if (v) {
            this.el.classList.remove("hidden-hud");
        } else {
            this.el.classList.add("hidden-hud");
        }
    }
}
