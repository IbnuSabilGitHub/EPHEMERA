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
        <div id="pause-modal" class="modal-overlay hidden">
            <div class="modal-window">
                <div class="modal-header">
                    <div class="modal-title-group">
                        <h2 class="modal-title">GAME PAUSED</h2>
                        <span class="modal-subtitle">SNOWFLOW CONTROL CENTER</span>
                    </div>
                    <button class="btn-close-modal" id="btn-pause-close" title="Resume (ESC)">✕</button>
                </div>

                <div class="modal-nav-tabs">
                    <button class="tab-btn active" data-tab="tab-settings">⚙️ Settings</button>
                    <button class="tab-btn" data-tab="tab-skills">⚡ Skill Tree</button>
                    <button class="tab-btn" data-tab="tab-customization">🥋 Character & Cloth</button>
                </div>

                <div class="modal-body" id="pause-tab-content">
                    ${renderSettingsTab()}
                    ${renderSkillTreeTab()}
                    ${renderCustomizationTab()}
                </div>

                <div class="modal-footer">
                    <button class="btn-action btn-secondary" id="btn-exit-mainmenu">🚪 Main Menu</button>
                    <button class="btn-action btn-primary" id="btn-resume-game">▶ Resume Game (ESC)</button>
                </div>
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
    const tabBtns = modal.querySelectorAll(".tab-btn");
    const tabPanes = modal.querySelectorAll(".menu-tab-pane");

    tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            const targetId = btn.dataset.tab;
            tabBtns.forEach((b) => b.classList.remove("active"));
            tabPanes.forEach((p) => p.classList.remove("active"));

            btn.classList.add("active");
            const targetPane = modal.querySelector(`#${targetId}`);
            if (targetPane) targetPane.classList.add("active");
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
