import { setGameState, GAME_STATES } from "../../core/gameState.js";

/**
 * Build the Main Menu Frontpage HTML.
 * @returns {string} HTML string
 */
export function createMainMenuHTML() {
    return `
        <div id="main-menu" class="fixed inset-0 pointer-events-auto bg-[#030508]/60 backdrop-blur-3xl flex items-end justify-start p-[max(4vw,40px)] transition-all duration-700 z-[92] hidden">
            <div class="w-full max-w-[600px] flex flex-col gap-16 mb-4">
                <div class="flex flex-col">
                    <h1 class="text-[clamp(42px,7.5vw,96px)] font-serif font-extralight tracking-[0.18em] text-white drop-shadow-[0_0_40px_rgba(255,255,255,0.15)] m-0 leading-none select-none uppercase">SNOWFLOW</h1>
                    <div class="flex items-center gap-5 mt-8">
                        <div class="w-16 h-[1px] bg-sky-400"></div>
                        <div class="text-[11px] font-mono tracking-[0.4em] uppercase text-sky-200/60">A study in snow & cryo magic</div>
                    </div>
                </div>

                <div class="flex flex-col gap-2 w-fit">
                    <button class="group relative bg-transparent text-white py-3.5 pr-16 text-[13px] font-mono tracking-[0.3em] flex items-center gap-6 cursor-pointer transition-all duration-300 text-left hover:text-sky-300 focus:text-sky-300 focus:outline-none focus:ring-1 focus:ring-sky-400 focus:ring-offset-8 focus:ring-offset-[#030508]" id="btn-start-game">
                        <span class="text-[10px] text-sky-400/50 group-hover:text-sky-300 group-focus:text-sky-300 transition-colors">01</span>
                        <span>INITIALIZE</span>
                        <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-sky-400 transition-all duration-500 group-hover:w-full group-focus:w-full"></div>
                    </button>
                    <button class="group relative bg-transparent text-white/50 py-3.5 pr-16 text-[13px] font-mono tracking-[0.3em] flex items-center gap-6 cursor-pointer transition-all duration-300 text-left hover:text-white focus:text-white focus:outline-none focus:ring-1 focus:ring-white/50 focus:ring-offset-8 focus:ring-offset-[#030508]" id="btn-menu-settings">
                        <span class="text-[10px] text-white/20 group-hover:text-white/70 group-focus:text-white/70 transition-colors">02</span>
                        <span>SYSTEM_CONFIG</span>
                        <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>
                    </button>
                    <button class="group relative bg-transparent text-white/50 py-3.5 pr-16 text-[13px] font-mono tracking-[0.3em] flex items-center gap-6 cursor-pointer transition-all duration-300 text-left hover:text-white focus:text-white focus:outline-none focus:ring-1 focus:ring-white/50 focus:ring-offset-8 focus:ring-offset-[#030508]" id="btn-menu-skills">
                        <span class="text-[10px] text-white/20 group-hover:text-white/70 group-focus:text-white/70 transition-colors">03</span>
                        <span>NEURAL_TREE</span>
                        <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>
                    </button>
                    <button class="group relative bg-transparent text-white/50 py-3.5 pr-16 text-[13px] font-mono tracking-[0.3em] flex items-center gap-6 cursor-pointer transition-all duration-300 text-left hover:text-white focus:text-white focus:outline-none focus:ring-1 focus:ring-white/50 focus:ring-offset-8 focus:ring-offset-[#030508]" id="btn-menu-custom">
                        <span class="text-[10px] text-white/20 group-hover:text-white/70 group-focus:text-white/70 transition-colors">04</span>
                        <span>AESTHETICS</span>
                        <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white transition-all duration-500 group-hover:w-full group-focus:w-full"></div>
                    </button>
                </div>

                <div class="flex flex-col gap-4 mt-6 max-w-[420px]">
                    <div class="flex items-start gap-5 p-4 border border-white/5 bg-white/5 backdrop-blur-sm rounded-none">
                        <span class="text-sky-400 font-mono text-[10px] pt-0.5 animate-pulse">■</span>
                        <div class="flex flex-col">
                            <strong class="block text-[10px] tracking-[0.25em] font-mono text-white/80">TELEMETRY_CONTROLS</strong>
                            <span class="text-[11px] font-sans text-white/40 leading-relaxed block mt-2 font-light">Left click to steer camera. Right click to carve snow. Spells mapped to [1..6]. Press <b class="text-white/70 font-mono">ESC</b> for system override.</span>
                        </div>
                    </div>
                </div>
            </div>
            
            <div class="absolute top-[max(4vw,40px)] right-[max(4vw,40px)] text-right flex flex-col gap-1.5 select-none">
                 <div class="text-[9px] font-mono tracking-[0.3em] text-white/20 uppercase">WebGPU Engine v2.0</div>
                 <div class="text-[9px] font-mono tracking-[0.3em] text-sky-400/40 uppercase">Status: Online</div>
            </div>
        </div>
    `;
}

/**
 * Attach Main Menu buttons events.
 * @param {HTMLElement} root
 * @param {HTMLCanvasElement} canvas
 */
export function initMainMenuEvents(root, canvas) {
    const startBtn = root.querySelector("#btn-start-game");
    if (startBtn) {
        startBtn.addEventListener("click", () => {
            setGameState(GAME_STATES.PLAYING);
            if (canvas) {
                canvas.requestPointerLock();
            }
        });
    }

    const modal = root.querySelector("#pause-modal");

    const openPauseTab = (tabId) => {
        setGameState(GAME_STATES.PAUSED);
        if (modal) {
            const tabBtn = modal.querySelector(`[data-tab="${tabId}"]`);
            if (tabBtn) /** @type {HTMLButtonElement} */ (tabBtn).click();
        }
    };

    const settingsBtn = root.querySelector("#btn-menu-settings");
    if (settingsBtn) settingsBtn.addEventListener("click", () => openPauseTab("tab-settings"));

    const skillsBtn = root.querySelector("#btn-menu-skills");
    if (skillsBtn) skillsBtn.addEventListener("click", () => openPauseTab("tab-skills"));

    const customBtn = root.querySelector("#btn-menu-custom");
    if (customBtn) customBtn.addEventListener("click", () => openPauseTab("tab-customization"));
}
