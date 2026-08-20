/**
 * @module Toggle — Reusable UI toggle/checkbox element factory.
 */
import { el } from './dom.js';

/**
 * Create a Toggle (switch) component bound to a boolean state
 * @param {string} label - Display name
 * @param {Object} stateObj - The state object
 * @param {string} stateKey - The boolean key in the state object
 * @param {Function} [onChangeCallback] - Optional callback
 * @returns {HTMLElement}
 */
export function Toggle(label, stateObj, stateKey, onChangeCallback = null) {
    const isChecked = !!stateObj[stateKey];
    const labelId = `label-${stateKey}`;
    
    const toggleBox = el('div', {
        class: `toggle-base ${isChecked ? 'on' : ''}`,
        role: 'switch',
        tabindex: '0',
        'aria-checked': isChecked.toString(),
        'aria-labelledby': labelId,
    });

    const toggleHandler = () => {
        const newVal = !stateObj[stateKey];
        stateObj[stateKey] = newVal;
        if (newVal) {
            toggleBox.classList.add('on');
        } else {
            toggleBox.classList.remove('on');
        }
        toggleBox.setAttribute('aria-checked', newVal.toString());
        if (onChangeCallback) onChangeCallback(newVal);
    };

    toggleBox.addEventListener('click', toggleHandler);
    toggleBox.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleHandler();
        }
    });

    return el('div', { class: 'flex items-center gap-6 justify-between' },
        el('label', { id: labelId, class: 'text-[10px] font-mono tracking-[0.2em] text-white/50 uppercase' }, label),
        toggleBox
    );
}
