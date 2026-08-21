/**
 * @module Slider — Reusable UI range slider element factory.
 */
import { el } from './dom.js';

/**
 * Create a Slider component bound to a specific state property
 * @param {string} label - Display name
 * @param {Object} stateObj - The state object (e.g. progress.settings)
 * @param {string} stateKey - The key in the state object
 * @param {Object} options - { min, max, step, formatVal }
 * @param {Function} [onChangeCallback] - Optional callback when value changes
 * @returns {HTMLElement}
 */
export function Slider(label, stateObj, stateKey, options = {}, onChangeCallback = null) {
    const { min = 0, max = 1, step = 0.01, formatVal = v => Math.round(v * 100) + '%' } = options;

    const inputId = `slider-${stateKey}`;
    const valDisplay = el('span', { class: 'tabular-nums text-white', id: `val-${stateKey}` }, formatVal(stateObj[stateKey]));
    
    const input = el('input', {
        type: 'range',
        class: 'slider-track',
        id: inputId,
        min: min,
        max: max,
        step: step,
        value: stateObj[stateKey],
        onInput: (e) => {
            const val = parseFloat(e.target.value);
            stateObj[stateKey] = val;
            valDisplay.textContent = formatVal(val);
            if (onChangeCallback) onChangeCallback(val);
        }
    });

    return el('div', { class: 'flex items-center gap-6' },
        el('label', { for: inputId, class: 'w-32 text-[10px] font-mono tracking-[0.2em] text-white/50 uppercase' }, label),
        el('div', { class: 'flex-1 flex items-center gap-4' },
            input,
            el('div', { class: 'w-12 text-right text-[11px] font-mono text-white' }, valDisplay)
        )
    );
}
