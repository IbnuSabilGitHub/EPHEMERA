/**
 * @module pauseMenu — Pause menu UI component with settings, customization, and skill tabs.
 */
import { createSettingsTab } from "./settingsTab.js";
import { createSkillTreeTab } from "./skillTreeTab.js";
import { setGameState, GAME_STATES, getPreviousState } from "../../core/gameState.js";
import { el } from "../elements/index.js";
import { getActiveWorld, onWorldChange } from "../../core/progress.js";

/**
 * Build the Pause Menu Modal.
 * @returns {HTMLElement} The root element for pause menu
 */
export function createPauseMenu() {
    // Create tab content containers
    const settingsContent = createSettingsTab();
    settingsContent.classList.add('w-full');

    const skillsContent = createSkillTreeTab();
    skillsContent.classList.add('w-full', 'hidden');

    const panes = [
        { id: 'settings', el: settingsContent },
        { id: 'skills', el: skillsContent }
    ];

    // Sidebar navigation buttons
    const btnData = [
        { id: 'settings', label: 'SETTINGS', num: '01' },
        { id: 'skills', label: 'NEURAL_TREE', num: '02' }
    ];

    const buttons = {};
    const indicators = {};

    const switchTab = (id) => {
        // Toggle panes visibility
        panes.forEach(pane => {
            if (pane.id === id) {
                pane.el.classList.remove('hidden');
            } else {
                pane.el.classList.add('hidden');
            }
        });

        // Update button states
        btnData.forEach(btn => {
            const buttonEl = buttons[btn.id];
            const indicatorEl = indicators[btn.id];
            
            if (btn.id === id) {
                buttonEl.className = 'group relative bg-transparent text-white py-4 pr-8 text-[14px] font-mono tracking-[0.25em] flex items-center justify-between cursor-pointer transition-all duration-300 text-left focus:outline-none';
                indicatorEl.className = 'text-sky-400 opacity-100 transition-opacity tab-indicator';
            } else {
                buttonEl.className = 'group relative bg-transparent text-white/50 py-4 pr-8 text-[14px] font-mono tracking-[0.25em] flex items-center justify-between cursor-pointer transition-all duration-300 text-left focus:outline-none';
                indicatorEl.className = 'text-white/50 opacity-0 transition-opacity tab-indicator';
            }
        });
    };

    const sidebarBtns = btnData.map(btn => {
        const indicator = el('span', { class: 'text-white/50 opacity-0 transition-opacity tab-indicator' }, '■');
        const button = el('button', {
            class: 'group relative bg-transparent text-white/50 py-4 pr-8 text-[14px] font-mono tracking-[0.25em] flex items-center justify-between cursor-pointer transition-all duration-300 text-left focus:outline-none',
            'data-tab': btn.id,
            onClick: () => switchTab(btn.id)
        },
            el('span', { class: 'relative z-10 flex items-center gap-5' },
                el('span', { class: 'text-[10px] text-white/40 transition-colors group-hover:text-white/80' }, btn.num),
                el('span', {}, btn.label)
            ),
            indicator,
            el('div', { class: 'absolute bottom-0 left-0 w-0 h-[1px] bg-white/40 transition-all duration-500 group-focus:w-full group-hover:w-full opacity-50' })
        );

        buttons[btn.id] = button;
        indicators[btn.id] = indicator;
        return button;
    });

    // Set initial active state manually
    switchTab('settings');

    const activeWorld = getActiveWorld();
    const realmNameEl = el('span', { class: 'text-xs font-mono tracking-wider text-white truncate' }, activeWorld.name);
    const realmSeedEl = el('span', { class: 'text-[9px] font-mono tracking-wider text-sky-300/70' }, `SEED: #${activeWorld.seed}`);

    const btnCopySeed = el('button', {
        class: 'text-[8px] font-mono tracking-widest text-white/40 hover:text-sky-300 transition-colors uppercase cursor-pointer focus:outline-none',
        title: 'Copy seed to clipboard',
        onClick: () => {
            const current = getActiveWorld();
            if (navigator.clipboard) {
                navigator.clipboard.writeText(String(current.seed));
                btnCopySeed.textContent = '[COPIED]';
                setTimeout(() => { btnCopySeed.textContent = '[COPY SEED]'; }, 1500);
            }
        }
    }, '[COPY SEED]');

    onWorldChange((w) => {
        realmNameEl.textContent = w.name;
        realmSeedEl.textContent = `SEED: #${w.seed}`;
    });

    const expeditionBanner = el('div', { class: 'p-3 bg-white/[0.03] border border-white/10 flex flex-col gap-1.5 my-4 select-none' },
        el('div', { class: 'flex items-center justify-between' },
            el('div', { class: 'flex items-center gap-1.5' },
                el('span', { class: 'w-1 h-1 bg-sky-400' }),
                el('span', { class: 'text-[8px] font-mono tracking-[0.25em] text-sky-400 uppercase' }, 'ACTIVE EXPEDITION')
            ),
            btnCopySeed
        ),
        el('div', { class: 'flex items-baseline justify-between gap-2' },
            realmNameEl,
            realmSeedEl
        )
    );

    const btnAbort = el('button', {
        class: 'bg-transparent border border-white/10 text-white/60 px-6 py-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-300 hover:bg-white/5 hover:border-white/30 hover:text-white focus:outline-none focus:ring-1 focus:ring-white/50',
        id: 'btn-exit-mainmenu',
        onClick: () => setGameState(GAME_STATES.MAIN_MENU)
    }, 'ABORT_TO_MAIN');

    const btnResume = el('button', {
        class: 'bg-white/10 border border-white/20 text-white px-6 py-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-300 hover:bg-white/20 hover:border-white/50 focus:outline-none focus:ring-1 focus:ring-white/50',
        id: 'btn-resume-game',
        onClick: () => {
            const prev = getPreviousState();
            if (prev === GAME_STATES.MAIN_MENU) {
                setGameState(GAME_STATES.MAIN_MENU);
            } else {
                setGameState(GAME_STATES.PLAYING);
            }
        }
    });
    btnResume.innerHTML = `RESUME_GAME <span class="text-white/50 ml-2">[ESC]</span>`;

    const leftSidebar = el('div', { class: 'w-full md:w-[30%] md:min-w-[320px] md:max-w-[480px] h-auto md:h-full border-b md:border-b-0 md:border-r border-white/10 bg-[#030508]/40 flex flex-col justify-between p-[max(2vw,20px)] md:p-[max(4vw,40px)]' },
        el('div', { class: 'flex flex-col' },
            el('h2', { class: 'text-[clamp(24px,4vw,36px)] font-serif font-extralight tracking-[0.2em] text-white m-0 uppercase leading-none' }, 'SYS_PAUSE'),
            el('div', { class: 'text-[10px] font-mono tracking-[0.4em] uppercase text-sky-400/60 mt-4' }, 'Control Center'),
            el('div', { class: 'w-12 h-[1px] bg-white/20 mt-6 mb-4 md:mb-6' }),
            expeditionBanner,
            el('div', { class: 'flex flex-col gap-2' }, ...sidebarBtns)
        ),
        el('div', { class: 'flex flex-col gap-4 mt-6 md:mt-0' }, btnAbort, btnResume)
    );



    const rightContent = el('div', { class: 'flex-1 h-full overflow-y-auto p-[max(2vw,20px)] md:p-[max(4vw,40px)] relative', id: 'pause-tab-content' },
        settingsContent, skillsContent
    );

    const container = el('div', { id: 'pause-modal', class: 'fixed inset-0 pointer-events-auto bg-[#030508]/80 backdrop-blur-3xl z-[95] transition-opacity duration-500 hidden flex flex-col md:flex-row' },
        leftSidebar, rightContent
    );

    return container;
}

