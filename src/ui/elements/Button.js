/**
 * @module Button — Reusable UI button element factory.
 */
import { el } from './dom.js';

/**
 * Create a standard menu button
 * @param {string} text - Button text
 * @param {Function} onClick - Click handler
 * @param {string} [extraClass=''] - Additional Tailwind classes
 * @returns {HTMLElement}
 */
export function ButtonMenu(text, onClick, extraClass = '') {
    return el('button', {
        class: `group btn-menu ${extraClass}`.trim(),
        onClick: onClick
    }, text);
}

/**
 * Create a preset button (used in settings)
 * @param {string} text - Button text
 * @param {boolean} active - Is currently selected
 * @param {Function} onClick - Click handler
 * @returns {HTMLElement}
 */
export function ButtonPreset(text, active, onClick) {
    return el('button', {
        class: `btn-preset ${active ? 'active' : ''}`.trim(),
        onClick: onClick
    }, text);
}
