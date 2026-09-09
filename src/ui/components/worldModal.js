/**
 * @module worldModal — Bespoke, zero-emoji, diegetic modals for World & Profile management.
 *
 * Adheres strictly to game-ui-ux guidelines:
 *   - Monospace typography, hairline borders, and dark glassmorphism.
 *   - Keyboard/Escape dismissal and tab navigation.
 *   - Zero emojis or generic AI icons.
 */
import { el } from "../elements/dom.js";
import { getProfile, setProfileName, getWorldSlots, getActiveWorld, setActiveWorld, createWorldSlot, deleteWorldSlot } from "../../core/progress.js";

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

function createModalOverlay() {
    const overlay = el('div', {
        class: 'fixed inset-0 z-[96] bg-[#020407]/80 backdrop-blur-xl flex items-center justify-center p-4 transition-all duration-300'
    });
    return overlay;
}

/**
 * Open the Create Realm modal dialog.
 * @param {{ onEnter: (world: { id: string, name: string, seed: number }) => void, onCancel?: () => void }} handlers
 */
export function openCreateRealmModal({ onEnter, onCancel }) {
    const overlay = createModalOverlay();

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

    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onCancel) onCancel();
    };

    const submit = () => {
        const nameVal = nameInput.value.trim() || getRandomRealmName();
        const seedVal = parseInt(seedInput.value, 10) || Math.floor(Math.random() * 900000) + 100000;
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
 * Open the Realm Archive (Slots) modal dialog.
 * @param {{ onLaunch: (world: { id: string, name: string, seed: number }) => void, onCancel?: () => void }} handlers
 */
export function openRealmArchiveModal({ onLaunch, onCancel }) {
    const overlay = createModalOverlay();

    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onCancel) onCancel();
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeModal();
        }
    };

    const slotsContainer = el('div', { class: 'flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1' });

    const renderSlots = () => {
        slotsContainer.innerHTML = '';
        const worlds = getWorldSlots();
        const active = getActiveWorld();

        worlds.forEach((world) => {
            const isActive = world.id === active.id;
            const dateStr = new Date(world.lastPlayed || world.createdAt).toLocaleDateString(undefined, {
                year: 'numeric', month: 'short', day: 'numeric'
            });

            const card = el('div', {
                class: `flex items-center justify-between p-3.5 border transition-all ${
                    isActive ? 'bg-sky-950/20 border-sky-400/40' : 'bg-black/30 border-white/10 hover:border-white/25'
                }`
            },
                el('div', { class: 'flex flex-col gap-1' },
                    el('div', { class: 'flex items-center gap-2.5' },
                        el('span', { class: `text-[8px] font-mono tracking-widest ${isActive ? 'text-sky-400 font-bold' : 'text-white/30'}` },
                            isActive ? '■ ACTIVE' : ':: ARCHIVE'
                        ),
                        el('span', { class: 'text-xs font-mono tracking-wider text-white' }, world.name)
                    ),
                    el('div', { class: 'text-[9px] font-mono tracking-wider text-white/40' },
                        `SEED: #${world.seed} // ACCESSED: ${dateStr}`
                    )
                ),
                el('div', { class: 'flex items-center gap-2' },
                    el('button', {
                        class: 'px-3.5 py-1.5 bg-sky-500/10 border border-sky-400/30 hover:bg-sky-500/25 text-[9px] font-mono tracking-widest text-sky-200 hover:text-white uppercase transition-colors cursor-pointer',
                        onClick: () => {
                            setActiveWorld(world.id);
                            closeModal();
                            if (onLaunch) onLaunch(world);
                        }
                    }, isActive ? '[RESUME]' : '[LAUNCH]'),
                    worlds.length > 1 ? el('button', {
                        class: 'px-2.5 py-1.5 bg-transparent border border-white/10 hover:bg-red-500/10 hover:border-red-400/30 text-[9px] font-mono tracking-widest text-white/40 hover:text-red-300 uppercase transition-colors cursor-pointer',
                        title: 'Delete slot',
                        onClick: () => {
                            deleteWorldSlot(world.id);
                            renderSlots();
                        }
                    }, '[DEL]') : null
                )
            );

            slotsContainer.appendChild(card);
        });
    };

    renderSlots();

    const modalBox = el('div', {
        class: 'w-full max-w-[560px] bg-[#05080e] border border-white/10 p-6 sm:p-8 flex flex-col gap-6 shadow-2xl shadow-black/80 relative select-none'
    },
        el('div', { class: 'flex flex-col gap-1 border-b border-white/10 pb-4' },
            el('div', { class: 'text-[9px] font-mono tracking-[0.35em] text-sky-400 uppercase' }, '// ARCHIVE :: EXPEDITION REALMS'),
            el('h2', { class: 'text-base font-mono font-light tracking-[0.2em] text-white uppercase m-0' }, 'SAVED EXPEDITIONS')
        ),

        slotsContainer,

        el('div', { class: 'flex items-center justify-end pt-4 border-t border-white/10' },
            el('button', {
                class: 'px-6 py-2 bg-transparent border border-white/10 hover:bg-white/5 text-[10px] font-mono tracking-[0.2em] text-white/50 hover:text-white uppercase transition-colors cursor-pointer focus:outline-none',
                onClick: closeModal
            }, '[CLOSE ARCHIVE]')
        )
    );

    overlay.appendChild(modalBox);
    document.body.appendChild(overlay);
    document.addEventListener('keydown', onKeyDown);
}

/**
 * Open the Edit Profile modal dialog.
 * @param {{ onSave?: (profile: { name: string }) => void, onCancel?: () => void }} handlers
 */
export function openEditProfileModal({ onSave, onCancel }) {
    const overlay = createModalOverlay();
    const profile = getProfile();

    const nameInput = el('input', {
        type: 'text',
        value: profile.name,
        maxlength: '24',
        class: 'w-full bg-black/40 border border-white/15 focus:border-sky-400 text-white font-mono text-xs px-3.5 py-2.5 outline-none tracking-wider'
    });

    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onCancel) onCancel();
    };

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
