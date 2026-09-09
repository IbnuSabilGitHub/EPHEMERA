/**
 * @module worldModal — Bespoke, zero-emoji, diegetic modals for World & Profile management.
 *
 * Adheres strictly to game-ui-ux guidelines:
 *   - Monospace typography, hairline borders, and dark glassmorphism.
 *   - Keyboard/Escape dismissal and tab navigation.
 *   - Zero emojis or generic AI icons.
 */
import { el } from "../elements/dom.js";
import { getProfile, setProfileName, createWorldSlot } from "../../core/progress.js";
export { openRealmArchiveModal } from "./realmArchiveModal.js";

const DEFAULT_REALM_NAMES = [
    "Glacial Veil",
    "Boreal Ridge",
    "Permafrost Hollow",
    "Astral Fjord",
    "Cryo Basin",
    "Whispering Spire",
    "Solitude Saddle",
    "Obsidian Drift"
];

function getRandomRealmName() {
    return DEFAULT_REALM_NAMES[Math.floor(Math.random() * DEFAULT_REALM_NAMES.length)];
}

function createModalOverlay(onClose) {
    const overlay = el('div', {
        class: 'fixed inset-0 z-[96] bg-[#020407]/80 backdrop-blur-xl flex items-center justify-center p-4 transition-all duration-300'
    });
    if (typeof onClose === 'function') {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) onClose();
        });
    }
    return overlay;
}

/**
 * Open the Create Realm modal dialog.
 * @param {{ onEnter: (world: { id: string, name: string, seed: number }) => void, onCancel?: () => void }} handlers
 */
export function openCreateRealmModal({ onEnter, onCancel }) {
    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onCancel) onCancel();
    };

    const overlay = createModalOverlay(closeModal);

    let currentSeed = Math.floor(Math.random() * 900000) + 100000;
    const defaultName = getRandomRealmName();

    const nameInput = el('input', {
        type: 'text',
        value: defaultName,
        maxlength: '28',
        class: 'w-full bg-black/40 border border-white/15 focus:border-sky-400 text-white font-mono text-xs px-3.5 py-2.5 outline-none tracking-wider'
    });

    const seedInput = el('input', {
        type: 'number',
        value: String(currentSeed),
        min: '1',
        max: '999999999',
        class: 'w-full bg-black/40 border border-white/15 focus:border-sky-400 text-sky-200 font-mono text-xs px-3.5 py-2.5 outline-none tracking-wider'
    });

    const btnRandomSeed = el('button', {
        type: 'button',
        class: 'px-4 py-2.5 bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20 text-[10px] font-mono tracking-[0.2em] text-white/70 hover:text-white uppercase transition-colors cursor-pointer select-none focus:outline-none focus:ring-1 focus:ring-sky-400',
        onClick: () => {
            currentSeed = Math.floor(Math.random() * 900000) + 100000;
            seedInput.value = String(currentSeed);
        }
    }, '[RANDOMIZE]');

    const submit = () => {
        const nameVal = nameInput.value.trim() || getRandomRealmName();
        let seedVal = parseInt(seedInput.value, 10);
        if (isNaN(seedVal) || seedVal <= 0) {
            seedVal = Math.floor(Math.random() * 900000) + 100000;
        } else {
            seedVal = Math.min(999999999, Math.abs(seedVal));
        }
        const newWorld = createWorldSlot(nameVal, seedVal);
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onEnter) onEnter(newWorld);
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeModal();
        } else if (e.key === 'Enter' && e.target !== btnRandomSeed) {
            e.preventDefault();
            submit();
        }
    };

    const modalBox = el('div', {
        class: 'w-full max-w-[480px] bg-[#05080e] border border-white/10 p-6 sm:p-8 flex flex-col gap-6 shadow-2xl shadow-black/80 relative select-none'
    },
        // Header
        el('div', { class: 'flex flex-col gap-1 border-b border-white/10 pb-4' },
            el('div', { class: 'text-[9px] font-mono tracking-[0.35em] text-sky-400 uppercase' }, '// PROTOCOL :: NEW EXPEDITION'),
            el('h2', { class: 'text-base font-mono font-light tracking-[0.2em] text-white uppercase m-0' }, 'INITIALIZE EXPEDITION REALM')
        ),

        // Fields
        el('div', { class: 'flex flex-col gap-4' },
            el('div', { class: 'flex flex-col gap-1.5' },
                el('label', { class: 'text-[9px] font-mono tracking-[0.25em] text-white/50 uppercase' }, 'REALM DESIGNATION'),
                nameInput
            ),
            el('div', { class: 'flex flex-col gap-1.5' },
                el('label', { class: 'text-[9px] font-mono tracking-[0.25em] text-white/50 uppercase' }, 'TOPOGRAPHIC SEED'),
                el('div', { class: 'flex gap-2' },
                    seedInput,
                    btnRandomSeed
                )
            ),
            el('div', { class: 'text-[9px] font-mono text-white/30 tracking-wider leading-relaxed pt-1' },
                ':: PROCEDURAL ANCHOR: The world topography, dunes, and frozen basin will be baked immutably to this seed.'
            )
        ),

        // Actions
        el('div', { class: 'flex items-center justify-end gap-3 pt-4 border-t border-white/10' },
            el('button', {
                class: 'px-5 py-2.5 bg-transparent border border-white/10 hover:bg-white/5 text-[10px] font-mono tracking-[0.2em] text-white/50 hover:text-white uppercase transition-colors cursor-pointer focus:outline-none',
                onClick: closeModal
            }, '[ABORT]'),
            el('button', {
                class: 'px-6 py-2.5 bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 hover:border-sky-400/70 text-[10px] font-mono font-bold tracking-[0.25em] text-sky-200 hover:text-white uppercase transition-all cursor-pointer focus:outline-none focus:ring-1 focus:ring-sky-400',
                onClick: submit
            }, '[INITIALIZE REALM]')
        )
    );

    overlay.appendChild(modalBox);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKeyDown);
    setTimeout(() => nameInput.focus(), 50);
}

/**
 * Open the Edit Profile modal dialog.
 * @param {{ onSave?: (profile: { name: string }) => void, onCancel?: () => void }} handlers
 */
export function openEditProfileModal({ onSave, onCancel }) {
    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onCancel) onCancel();
    };

    const overlay = createModalOverlay(closeModal);
    const profile = getProfile();

    const nameInput = el('input', {
        type: 'text',
        value: profile.name,
        maxlength: '24',
        class: 'w-full bg-black/40 border border-white/15 focus:border-sky-400 text-white font-mono text-xs px-3.5 py-2.5 outline-none tracking-wider'
    });

    const save = () => {
        const clean = nameInput.value.trim() || 'Frost Wanderer';
        setProfileName(clean);
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onSave) onSave({ name: clean });
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeModal();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            save();
        }
    };

    const modalBox = el('div', {
        class: 'w-full max-w-[420px] bg-[#05080e] border border-white/10 p-6 flex flex-col gap-5 shadow-2xl shadow-black/80 relative select-none'
    },
        el('div', { class: 'flex flex-col gap-1 border-b border-white/10 pb-3' },
            el('div', { class: 'text-[9px] font-mono tracking-[0.35em] text-sky-400 uppercase' }, '// IDENTITY :: PROFILE'),
            el('h2', { class: 'text-sm font-mono font-light tracking-[0.2em] text-white uppercase m-0' }, 'MAGE CODENAME')
        ),

        el('div', { class: 'flex flex-col gap-1.5' },
            el('label', { class: 'text-[9px] font-mono tracking-[0.25em] text-white/50 uppercase' }, 'CODENAME DESIGNATION'),
            nameInput
        ),

        el('div', { class: 'flex items-center justify-end gap-3 pt-3 border-t border-white/10' },
            el('button', {
                class: 'px-4 py-2 bg-transparent border border-white/10 hover:bg-white/5 text-[10px] font-mono tracking-[0.2em] text-white/50 hover:text-white uppercase transition-colors cursor-pointer',
                onClick: closeModal
            }, '[CANCEL]'),
            el('button', {
                class: 'px-5 py-2 bg-sky-500/20 border border-sky-400/40 hover:bg-sky-500/30 text-[10px] font-mono font-bold tracking-[0.2em] text-sky-200 uppercase transition-colors cursor-pointer',
                onClick: save
            }, '[CONFIRM]')
        )
    );

    overlay.appendChild(modalBox);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKeyDown);
    setTimeout(() => nameInput.focus(), 50);
}
