/**
 * @module realmTransition — Atmospheric Realm Transition Overlay.
 *
 * Provides a sleek, zero-emoji, diegetic transition curtain when switching worlds
 * or entering an expedition. Replaces crude page reloads with an instant WebGPU
 * heightfield bake transition.
 */
import { el } from "./elements/dom.js";

export class RealmTransition {
    constructor() {
        this.titleEl = el('div', { class: 'text-[clamp(18px,2.5vw,32px)] font-mono font-light tracking-[0.3em] text-white uppercase' }, 'EXPEDITION REALM');
        this.metaEl = el('div', { class: 'text-[10px] font-mono tracking-[0.25em] text-sky-300/70 uppercase' }, 'SEED :: #1337');
        this.statusEl = el('div', { class: 'text-[9px] font-mono tracking-[0.3em] text-white/30 uppercase mt-4 flex items-center gap-2' },
            el('span', { class: 'inline-block w-1.5 h-1.5 bg-sky-400 animate-pulse' }),
            el('span', {}, 'SYNCHRONIZING GPU HEIGHTFIELD')
        );

        this.progressBar = el('div', { class: 'w-48 h-[1px] bg-white/10 relative overflow-hidden mt-6' },
            el('div', { class: 'absolute inset-0 bg-sky-400/80 animate-[pulse_1s_ease-in-out_infinite]' })
        );

        this.root = el('div', {
            id: 'realm-transition',
            class: 'fixed inset-0 z-[98] bg-[#020407]/95 backdrop-blur-2xl flex flex-col items-center justify-center select-none transition-opacity duration-300 pointer-events-none opacity-0'
        },
            el('div', { class: 'text-[9px] font-mono tracking-[0.4em] text-white/40 uppercase mb-3' }, '// PROTOCOL :: CONVERGENCE'),
            this.titleEl,
            this.metaEl,
            this.progressBar,
            this.statusEl
        );

        document.body.appendChild(this.root);
    }

    /**
     * Display the transition overlay.
     * @param {string} realmName
     * @param {number} seed
     * @returns {Promise<void>}
     */
    show(realmName, seed) {
        this.titleEl.textContent = (realmName || 'EXPEDITION REALM').toUpperCase();
        this.metaEl.textContent = `SEED :: #${seed}`;
        this.root.classList.remove('pointer-events-none', 'opacity-0');
        this.root.classList.add('pointer-events-auto', 'opacity-100');

        return new Promise((resolve) => setTimeout(resolve, 180));
    }

    /**
     * Hide the transition overlay.
     * @returns {Promise<void>}
     */
    hide() {
        this.root.classList.remove('pointer-events-auto', 'opacity-100');
        this.root.classList.add('pointer-events-none', 'opacity-0');

        return new Promise((resolve) => setTimeout(resolve, 320));
    }
}
