import { renderSettingsTab, bindSettingsTab } from "./settingsTab.js";
import { renderCustomizationTab, bindCustomizationTab } from "./customizationTab.js";
import { renderSkillTreeTab, bindSkillTreeTab } from "./skillTreeTab.js";
import { setGameState, GAME_STATES } from "../../core/gameState.js";

/**
 * Build the Pause Menu Modal HTML.
 * @returns {string} HTML string
 */
export function createPauseMenuHTML() {
    return `
        <div id="pause-modal" class="fixed inset-0 pointer-events-auto bg-[#030508]/80 backdrop-blur-3xl z-[95] transition-opacity duration-500 hidden flex-row">
            
            <!-- LEFT SIDEBAR: Navigation -->
            <div class="w-[30%] min-w-[320px] max-w-[480px] h-full border-r border-white/10 bg-[#030508]/40 flex flex-col justify-between p-[max(4vw,40px)]">
                <div class="flex flex-col">
                    <h2 class="text-[clamp(24px,4vw,36px)] font-serif font-extralight tracking-[0.2em] text-white m-0 uppercase leading-none">SYS_PAUSE</h2>
                    <div class="text-[10px] font-mono tracking-[0.4em] uppercase text-sky-400/60 mt-4">Control Center</div>
                    <div class="w-12 h-[1px] bg-white/20 mt-6 mb-12"></div>

                    <div class="flex flex-col gap-2">
                        <button class="group relative bg-transparent text-white py-4 pr-8 text-[14px] font-mono tracking-[0.25em] flex items-center justify-between cursor-pointer transition-all duration-300 text-left focus:outline-none" data-tab="tab-settings">
                            <span class="relative z-10 flex items-center gap-5">
                                <span class="text-[10px] text-white/40 transition-colors group-hover:text-white/80">01</span>
                                <span>SETTINGS</span>
                            </span>
                            <span class="text-sky-400 opacity-100 transition-opacity tab-indicator">■</span>
                            <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-sky-400 transition-all duration-500 group-focus:w-full group-hover:w-full opacity-50"></div>
                        </button>
                        <button class="group relative bg-transparent text-white/50 py-4 pr-8 text-[14px] font-mono tracking-[0.25em] flex items-center justify-between cursor-pointer transition-all duration-300 text-left focus:outline-none" data-tab="tab-skills">
                            <span class="relative z-10 flex items-center gap-5">
                                <span class="text-[10px] text-white/40 transition-colors group-hover:text-white/80">02</span>
                                <span>NEURAL_TREE</span>
                            </span>
                            <span class="text-white/50 opacity-0 transition-opacity tab-indicator">■</span>
                            <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white/40 transition-all duration-500 group-focus:w-full group-hover:w-full opacity-50"></div>
                        </button>
                        <button class="group relative bg-transparent text-white/50 py-4 pr-8 text-[14px] font-mono tracking-[0.25em] flex items-center justify-between cursor-pointer transition-all duration-300 text-left focus:outline-none" data-tab="tab-customization">
                            <span class="relative z-10 flex items-center gap-5">
                                <span class="text-[10px] text-white/40 transition-colors group-hover:text-white/80">03</span>
                                <span>AESTHETICS</span>
                            </span>
                            <span class="text-white/50 opacity-0 transition-opacity tab-indicator">■</span>
                            <div class="absolute bottom-0 left-0 w-0 h-[1px] bg-white/40 transition-all duration-500 group-focus:w-full group-hover:w-full opacity-50"></div>
                        </button>
                    </div>
                </div>

                <div class="flex flex-col gap-4">
                     <button class="bg-transparent border border-white/10 text-white/60 px-6 py-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-300 hover:bg-white/5 hover:border-white/30 hover:text-white focus:outline-none focus:ring-1 focus:ring-white/50" id="btn-exit-mainmenu">ABORT_TO_MAIN</button>
                     <button class="bg-white/10 border border-white/20 text-white px-6 py-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-300 hover:bg-white/20 hover:border-white/50 focus:outline-none focus:ring-1 focus:ring-white/50" id="btn-resume-game">RESUME_GAME <span class="text-white/50 ml-2">[ESC]</span></button>
                </div>
            </div>

            <!-- RIGHT CONTENT AREA -->
            <div class="flex-1 h-full overflow-y-auto p-[max(4vw,40px)] relative" id="pause-tab-content">
                ${renderSettingsTab()}
                ${renderSkillTreeTab()}
                ${renderCustomizationTab()}
                
                <button class="absolute top-[max(4vw,40px)] right-[max(4vw,40px)] bg-transparent border-none text-white/30 text-[28px] font-light cursor-pointer hover:text-white transition-colors focus:outline-none z-10" id="btn-pause-close" title="Resume (ESC)">✕</button>
            </div>
        </div>
    `;
}

/**
 * Attach logic & event handlers for the pause menu.
 * @param {HTMLElement} root
 */
export function initPauseMenuEvents(root) {
    const modal = root.querySelector("#pause-modal");
    if (!modal) return;

    // Bind inner tab components
    bindSettingsTab(modal);
    bindSkillTreeTab(modal);
    bindCustomizationTab(modal);

    // Tab switching
    const tabBtns = modal.querySelectorAll("[data-tab]");
    const tabPanes = modal.querySelectorAll(".menu-tab-pane");

    tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.dataset.tab;
            
            // Reset all buttons
            tabBtns.forEach((b) => {
                b.classList.remove("text-white");
                b.classList.add("text-white/50");
                const indicator = b.querySelector(".tab-indicator");
                if (indicator) {
                    indicator.classList.remove("opacity-100", "text-sky-400");
                    indicator.classList.add("opacity-0", "text-white/50");
                }
            });

            // Hide all panes
            tabPanes.forEach((p) => {
                p.classList.add("hidden");
                p.classList.remove("active");
            });

            // Activate clicked button
            btn.classList.add("text-white");
            btn.classList.remove("text-white/50");
            const indicator = btn.querySelector(".tab-indicator");
            if (indicator) {
                indicator.classList.add("opacity-100", "text-sky-400");
                indicator.classList.remove("opacity-0", "text-white/50");
            }
            
            // Show target pane
            const targetPane = modal.querySelector(`#${targetId}`);
            if (targetPane) {
                targetPane.classList.remove("hidden");
                targetPane.classList.add("active");
            }
        });
    });

    // Resume button
    const resumeBtn = modal.querySelector("#btn-resume-game");
    const closeBtn = modal.querySelector("#btn-pause-close");
    const resumeHandler = () => setGameState(GAME_STATES.PLAYING);

    if (resumeBtn) resumeBtn.addEventListener("click", resumeHandler);
    if (closeBtn) closeBtn.addEventListener("click", resumeHandler);

    // Exit to Main Menu button
    const exitBtn = modal.querySelector("#btn-exit-mainmenu");
    if (exitBtn) {
        exitBtn.addEventListener("click", () => {
            setGameState(GAME_STATES.MAIN_MENU);
        });
    }
}

