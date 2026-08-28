/**
 * @module hints — ControlHints: minimalist control hints shown at game start.
 *
 * Persisted in progress.js via hintsShown flag. Supports early toggle off using
 * the H key.
 */

import { getProgress, setHintsShown } from "../core/progress.js";
import { el } from "./elements/index.js";

export class ControlHints {
    constructor() {
        const hintItems = [
            { key: "WASD", desc: "Bergerak" },
            { key: "RMB / LMB", desc: "Surf" },
            { key: "Hold Shift+W+LMB", desc: "Jet Turbo Booster" },
            { key: "Space", desc: "Lompat" },
            { key: "1-3", desc: "Spell Slots" },
            { key: "Esc", desc: "Menu / Settings" },
            { key: "H", desc: "Sembunyikan HUD" }
        ];

        this.el = el('div', { 
            id: 'control-hints',
            class: 'fixed bottom-10 left-1/2 -translate-x-1/2 z-50 pointer-events-none font-sans text-[11px] text-white/65 bg-[#080c13]/50 border border-sky-400/10 backdrop-blur-md rounded-md px-4 py-2.5 flex flex-wrap justify-center gap-4 max-w-[90vw] text-center opacity-0 transition-opacity duration-1000 shadow-[0_4px_20px_rgba(0,0,0,0.3)]'
        },
            ...hintItems.map(h => el('div', { class: 'flex gap-1.5 items-baseline' },
                el('span', { class: 'font-mono text-sky-400 font-semibold' }, h.key),
                el('span', { class: 'text-white/70' }, h.desc)
            ))
        );

        document.body.appendChild(this.el);
        this.visible = false;
        this.hudVisible = true;
        this.timeoutId = null;
        this.started = false;
    }

    start() {
        if (this.started) return;
        this.started = true;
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
        this.el.classList.add("opacity-100");
        this.el.classList.remove("opacity-0");

        // Set automatic fade-out after 10 seconds
        this.timeoutId = setTimeout(() => {
            this.fade();
        }, 10000);
    }

    fade() {
        if (!this.visible) return;
        this.visible = false;
        if (this.timeoutId) {
            clearTimeout(this.timeoutId);
            this.timeoutId = null;
        }
        this.el.classList.remove("opacity-100");
        this.el.classList.add("opacity-0");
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
            this.el.classList.remove("!hidden");
        } else {
            this.el.classList.add("!hidden");
        }
    }
}
