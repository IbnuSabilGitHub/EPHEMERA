/**
 * @module mainMenu — Main menu UI: play button, customization, and settings access.
 */
import { setGameState, GAME_STATES } from "../../core/gameState.js";
import { el, ButtonMenu } from "../elements/index.js";

/**
 * Build the Main Menu Frontpage.
 * @param {HTMLCanvasElement} canvas
 * @returns {HTMLElement} The root element for main menu
 */
export function createMainMenu(canvas) {
    const startBtn = ButtonMenu('INITIALIZE', () => {
        setGameState(GAME_STATES.PLAYING);
        if (canvas) canvas.requestPointerLock();
    });
    // Add prefix numbers inside the button
    startBtn.innerHTML = `<span class="text-[10px] text-sky-400/50 mr-2 group-hover:text-sky-300 group-focus:text-sky-300 transition-colors">01</span><span>INITIALIZE</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-sky-400 transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;
    startBtn.classList.replace('text-white/50', 'text-white');
    startBtn.classList.replace('hover:text-white', 'hover:text-sky-300');
    startBtn.classList.replace('focus:text-white', 'focus:text-sky-300');
    startBtn.classList.replace('focus:ring-white/50', 'focus:ring-sky-400');

    const openPauseTab = (tabId) => {
        setGameState(GAME_STATES.PAUSED);
        const modal = document.getElementById('pause-modal');
        if (modal) {
            const tabBtn = modal.querySelector(`[data-tab="${tabId}"]`);
            if (tabBtn) tabBtn.click();
        }
    };

    const sysConfigBtn = ButtonMenu('SYSTEM_CONFIG', () => openPauseTab("settings"));
    sysConfigBtn.innerHTML = `<span class="text-[10px] text-white/20 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors">02</span><span>SYSTEM_CONFIG</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    const neuralTreeBtn = ButtonMenu('NEURAL_TREE', () => openPauseTab("skills"));
    neuralTreeBtn.innerHTML = `<span class="text-[10px] text-white/20 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors">03</span><span>NEURAL_TREE</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    const aestheticBtn = ButtonMenu('AESTHETICS', () => openPauseTab("custom"));
    aestheticBtn.innerHTML = `<span class="text-[10px] text-white/20 mr-2 group-hover:text-white/70 group-focus:text-white/70 transition-colors">04</span><span>AESTHETICS</span><div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>`;

    const telemetryCard = el('div', { class: 'flex flex-col gap-4 mt-6 max-w-[420px]' },
        el('div', { class: 'flex items-start gap-5 p-4 border border-white/5 bg-white/5 backdrop-blur-sm rounded-none' },
            el('span', { class: 'text-sky-400 font-mono text-[10px] pt-0.5 animate-pulse' }, '■'),
            el('div', { class: 'flex flex-col' },
                el('strong', { class: 'block text-[10px] tracking-[0.25em] font-mono text-white/80' }, 'TELEMETRY_CONTROLS'),
                el('span', { class: 'text-[11px] font-sans text-white/40 leading-relaxed block mt-2 font-light' }, 
                    'Left click to steer camera. Right click to carve snow. Spells mapped to [1..3] slots. Press ',
                    el('b', { class: 'text-white/70 font-mono' }, 'ESC'),
                    ' for system override.'
                )
            )
        )
    );

    const leftCol = el('div', { class: 'w-full max-w-[600px] flex flex-col gap-16 mb-4' },
        el('div', { class: 'flex flex-col' },
            el('h1', { class: 'text-[clamp(42px,7.5vw,96px)] font-serif font-extralight tracking-[0.18em] text-white drop-shadow-[0_0_40px_rgba(255,255,255,0.15)] m-0 leading-none select-none uppercase' }, 'SNOWFLOW'),
            el('div', { class: 'flex items-center gap-5 mt-8' },
                el('div', { class: 'w-16 h-[1px] bg-sky-400' }),
                el('div', { class: 'text-[11px] font-mono tracking-[0.4em] uppercase text-sky-200/60' }, 'A study in snow & cryo magic')
            )
        ),
        el('div', { class: 'flex flex-col gap-2 w-fit' }, startBtn, sysConfigBtn, neuralTreeBtn, aestheticBtn),
        telemetryCard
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
