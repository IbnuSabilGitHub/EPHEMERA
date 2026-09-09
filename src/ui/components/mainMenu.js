/**
 * @module mainMenu — Main menu UI: expedition launch, profile codename, realm slots, and system config.
 *
 * Adheres strictly to game-ui-ux guidelines:
 *   - Monospace typography, hairline borders, and dark glassmorphism.
 *   - Zero emojis or generic AI icons.
 *   - Event-driven state updates (onProfileChange, onWorldChange).
 *   - Keyboard accessibility and explicit focus order.
 */
import { setGameState, GAME_STATES } from "../../core/gameState.js";
import { el, ButtonMenu } from "../elements/index.js";
import { getProfile, getActiveWorld, onProfileChange, onWorldChange } from "../../core/progress.js";
import { openCreateRealmModal, openRealmArchiveModal, openEditProfileModal } from "./worldModal.js";

/**
 * Build the Main Menu Frontpage.
 * @param {HTMLCanvasElement} canvas
 * @param {Object} [options]
 * @param {(world: { id: string, name: string, seed: number }) => Promise<void>} [options.onEnterWorld]
 * @returns {HTMLElement} The root element for main menu
 */
export function createMainMenu(canvas, options = {}) {
    const handleLaunch = async (world) => {
        if (options && typeof options.onEnterWorld === 'function') {
            await options.onEnterWorld(world);
        } else {
            setGameState(GAME_STATES.PLAYING);
            if (canvas) canvas.requestPointerLock();
        }
    };

    const openPauseTab = (tabId) => {
        setGameState(GAME_STATES.PAUSED);
        const modal = document.getElementById('pause-modal');
        if (modal) {
            const tabBtn = modal.querySelector(`[data-tab="${tabId}"]`);
            if (tabBtn) tabBtn.click();
        }
    };

    // ------------------------------------------------------------- 01 CONTINUE
    const startBtn = ButtonMenu('CONTINUE EXPEDITION', () => {
        const world = getActiveWorld();
        handleLaunch(world);
    });
    startBtn.id = 'btn-menu-continue';
    startBtn.innerHTML = `<span class="text-[10px] text-sky-400/60 mr-2 group-hover:text-sky-300 group-focus:text-sky-300 transition-colors font-mono">01</span><span>CONTINUE EXPEDITION</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-sky-400 transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;
    startBtn.classList.replace('text-white/50', 'text-white');
    startBtn.classList.replace('hover:text-white', 'hover:text-sky-300');
    startBtn.classList.replace('focus:text-white', 'focus:text-sky-300');
    startBtn.classList.replace('focus:ring-white/50', 'focus:ring-sky-400');

    // ------------------------------------------------------------- 02 NEW REALM
    const newRealmBtn = ButtonMenu('NEW REALM', () => {
        openCreateRealmModal({
            onEnter: (newWorld) => handleLaunch(newWorld)
        });
    });
    newRealmBtn.innerHTML = `<span class="text-[10px] text-white/30 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors font-mono">02</span><span>NEW REALM</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    // -------------------------------------------------------- 03 REALM ARCHIVE
    const archiveBtn = ButtonMenu('REALM ARCHIVE', () => {
        openRealmArchiveModal({
            onLaunch: (selectedWorld) => handleLaunch(selectedWorld)
        });
    });
    archiveBtn.innerHTML = `<span class="text-[10px] text-white/30 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors font-mono">03</span><span>REALM ARCHIVE</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    // -------------------------------------------------------- 04 SYSTEM CONFIG
    const sysConfigBtn = ButtonMenu('SYSTEM_CONFIG', () => openPauseTab("settings"));
    sysConfigBtn.innerHTML = `<span class="text-[10px] text-white/20 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors font-mono">04</span><span>SYSTEM_CONFIG</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    // ---------------------------------------------------------- 05 NEURAL TREE
    const neuralTreeBtn = ButtonMenu('NEURAL_TREE', () => openPauseTab("skills"));
    neuralTreeBtn.innerHTML = `<span class="text-[10px] text-white/20 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors font-mono">05</span><span>NEURAL_TREE</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    // ------------------------------------------------- Telemetry / Profile Box
    const profile = getProfile();
    const activeWorld = getActiveWorld();

    const profileNameEl = el('span', { class: 'text-xs font-mono tracking-wider text-white' }, profile.name);
    const realmNameEl = el('span', { class: 'text-xs font-mono tracking-wider text-sky-200 font-bold' }, activeWorld.name);
    const realmSeedEl = el('span', { class: 'text-[9px] font-mono tracking-wider text-white/40' }, `SEED: #${activeWorld.seed}`);

    onProfileChange((p) => {
        profileNameEl.textContent = p.name;
    });

    onWorldChange((w) => {
        realmNameEl.textContent = w.name;
        realmSeedEl.textContent = `SEED: #${w.seed}`;
    });

    const btnEditProfile = el('button', {
        type: 'button',
        class: 'px-2 py-0.5 bg-white/5 border border-white/10 hover:bg-white/15 hover:border-white/25 text-[8px] font-mono tracking-widest text-white/50 hover:text-white uppercase transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-sky-400',
        onClick: () => {
            openEditProfileModal({
                onSave: (p) => {
                    profileNameEl.textContent = p.name;
                }
            });
        }
    }, '[RENAME]');

    const telemetryCard = el('div', { class: 'p-4 bg-black/40 border border-white/10 backdrop-blur-sm flex flex-col gap-2.5 max-w-[440px] select-none mt-2' },
        el('div', { class: 'flex items-center justify-between border-b border-white/5 pb-2' },
            el('div', { class: 'flex items-center gap-2' },
                el('span', { class: 'w-1.5 h-1.5 bg-sky-400 animate-pulse' }),
                el('span', { class: 'text-[9px] font-mono tracking-[0.25em] text-sky-300 uppercase' }, '// EXPEDITION TELEMETRY')
            ),
            btnEditProfile
        ),
        el('div', { class: 'flex items-center justify-between' },
            el('span', { class: 'text-[9px] font-mono tracking-wider text-white/40 uppercase' }, 'ARCHMAGE'),
            profileNameEl
        ),
        el('div', { class: 'flex items-center justify-between' },
            el('span', { class: 'text-[9px] font-mono tracking-wider text-white/40 uppercase' }, 'ACTIVE REALM'),
            el('div', { class: 'flex items-center gap-2 text-right' },
                realmNameEl,
                realmSeedEl
            )
        )
    );

    const controlsHint = el('div', { class: 'flex items-start gap-4 p-3.5 border border-white/5 bg-white/[0.02] backdrop-blur-sm max-w-[440px]' },
        el('span', { class: 'text-sky-400 font-mono text-[10px] pt-0.5' }, '::'),
        el('div', { class: 'flex flex-col' },
            el('strong', { class: 'block text-[9px] tracking-[0.25em] font-mono text-white/70 uppercase' }, 'EXPEDITION PROTOCOLS'),
            el('span', { class: 'text-[10px] font-mono text-white/40 leading-relaxed block mt-1' },
                'Steer: Mouse. Surf: RMB / LMB. Turbo: Shift + W + LMB. Spells: [1..3]. Pause: [ESC].'
            )
        )
    );

    const leftCol = el('div', { class: 'w-full max-w-[600px] flex flex-col gap-8 mb-4' },
        el('div', { class: 'flex flex-col' },
            el('h1', { class: 'text-[clamp(42px,7.5vw,96px)] font-serif font-extralight tracking-[0.18em] text-white drop-shadow-[0_0_40px_rgba(255,255,255,0.15)] m-0 leading-none select-none uppercase' }, 'SNOWFLOW'),
            el('div', { class: 'flex items-center gap-5 mt-6' },
                el('div', { class: 'w-16 h-[1px] bg-sky-400' }),
                el('div', { class: 'text-[11px] font-mono tracking-[0.4em] uppercase text-sky-200/60' }, 'A study in snow & cryo magic')
            )
        ),
        telemetryCard,
        el('div', { class: 'flex flex-col gap-2 w-fit' }, startBtn, newRealmBtn, archiveBtn, sysConfigBtn, neuralTreeBtn),
        controlsHint
    );

    const rightCol = el('div', { class: 'absolute top-[max(4vw,40px)] right-[max(4vw,40px)] text-right flex flex-col gap-1.5 select-none' },
        el('div', { class: 'text-[9px] font-mono tracking-[0.3em] text-white/20 uppercase' }, 'WebGPU Engine v2.0'),
        el('div', { class: 'text-[9px] font-mono tracking-[0.3em] text-sky-400/40 uppercase' }, 'Status: Online')
    );

    const container = el('div', { id: 'main-menu', class: 'fixed inset-0 pointer-events-auto bg-[#030508]/60 backdrop-blur-3xl items-end justify-start p-[max(4vw,40px)] transition-all duration-700 z-[92] hidden' },
        leftCol, rightCol
    );

    return container;
}
