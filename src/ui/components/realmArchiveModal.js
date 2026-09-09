/**
 * @module realmArchiveModal — Modal dialog for managing and selecting saved expedition realms.
 *
 * Adheres strictly to game-ui-ux guidelines:
 *   - Monospace typography, hairline borders, and dark glassmorphism.
 *   - Keyboard/Escape dismissal.
 *   - Zero emojis or generic icons.
 */
import { el } from "../elements/dom.js";
import { getWorldSlots, getActiveWorld, setActiveWorld, deleteWorldSlot } from "../../core/progress.js";

/**
 * Open the Realm Archive (Slots) modal dialog.
 * @param {Object} options
 * @param {(world: { id: string, name: string, seed: number }) => void} options.onLaunch
 * @param {() => void} [options.onCancel]
 */
export function openRealmArchiveModal({ onLaunch, onCancel }) {
    const overlay = el('div', {
        class: 'fixed inset-0 z-[96] bg-[#020407]/80 backdrop-blur-xl flex items-center justify-center p-4 transition-all duration-300'
    });

    const closeModal = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        if (onCancel) onCancel();
    };

    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal();
    });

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
