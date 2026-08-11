import { setGameState, GAME_STATES } from "../../core/gameState.js";

/**
 * Build the Main Menu Frontpage HTML.
 * @returns {string} HTML string
 */
export function createMainMenuHTML() {
    return `
        <div id="main-menu" class="menu-overlay hidden">
            <div class="main-menu-content">
                <div class="brand-container">
                    <h1 class="brand-title">SNOWFLOW</h1>
                    <div class="brand-tagline">a study in snow & cryo magic</div>
                    <div class="brand-line"></div>
                </div>

                <div class="menu-action-list">
                    <button class="btn-main-action btn-play" id="btn-start-game">
                        <span class="btn-icon">▶</span>
                        <span class="btn-text">START GAME</span>
                    </button>
                    <button class="btn-main-action" id="btn-menu-settings">
                        <span class="btn-icon">⚙️</span>
                        <span class="btn-text">SETTINGS & GRAPHICS</span>
                    </button>
                    <button class="btn-main-action" id="btn-menu-skills">
                        <span class="btn-icon">⚡</span>
                        <span class="btn-text">SKILLS & SPELLS</span>
                    </button>
                    <button class="btn-main-action" id="btn-menu-custom">
                        <span class="btn-icon">🥋</span>
                        <span class="btn-text">CHARACTER & CLOTH</span>
                    </button>
                </div>

                <div class="menu-info-panel">
                    <div class="info-card">
                        <span class="info-icon">🖱️</span>
                        <div class="info-text">
                            <strong>MOUSE LOOK</strong>
                            <span>Left click to look around & steer</span>
                        </div>
                    </div>
                    <div class="info-card">
                        <span class="info-icon">🏄‍♂️</span>
                        <div class="info-text">
                            <strong>SNOW SURF</strong>
                            <span>Hold RMB to carve & deform powder</span>
                        </div>
                    </div>
                    <div class="info-card">
                        <span class="info-icon">🔮</span>
                        <div class="info-text">
                            <strong>SPELLS [1..6]</strong>
                            <span>Cast cryo magic to shape terrain</span>
                        </div>
                    </div>
                </div>

                <div class="menu-footer-credits">
                    SNOWFLOW WebGPU Engine v2.0 • Press <b>ESC</b> anytime to pause
                </div>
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
