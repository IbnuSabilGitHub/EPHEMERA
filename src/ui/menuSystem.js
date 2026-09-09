/**
 * @module menuSystem — Main menu and pause menu orchestration layer.
 * Reacts to game state changes to show/hide the correct menu.
 */
import { createMainMenu, createPauseMenu } from "./components/index.js";
import { getGameState, onStateChange, GAME_STATES, getPreviousState } from "../core/gameState.js";

export class MenuSystem {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {Object} [options]
     * @param {(world: { id: string, name: string, seed: number }) => Promise<void>} [options.onEnterWorld]
     */
    constructor(canvas, options = {}) {
        this.canvas = canvas;
        this.options = options;
        this.container = document.createElement("div");
        this.container.id = "ui-menu-root";
        document.body.appendChild(this.container);

        this.render();
        this.syncState(getGameState());

        onStateChange((state) => this.syncState(state));
    }

    render() {
        this.container.innerHTML = "";
        this.container.appendChild(createMainMenu(this.canvas, this.options));
        this.container.appendChild(createPauseMenu(this.options));
    }

    /**
     * @param {import("../core/gameState.js").GameState} state
     */
    syncState(state) {
        const mainMenuEl = this.container.querySelector("#main-menu");
        const pauseModalEl = this.container.querySelector("#pause-modal");
        const aimDot = document.getElementById("aim-dot");

        if (mainMenuEl) {
            if (state === GAME_STATES.MAIN_MENU) {
                mainMenuEl.classList.remove("hidden");
                mainMenuEl.classList.add("flex");
                const continueBtn = mainMenuEl.querySelector('#btn-menu-continue');
                if (continueBtn) {
                    setTimeout(() => continueBtn.focus(), 50);
                }
            } else {
                mainMenuEl.classList.add("hidden");
                mainMenuEl.classList.remove("flex");
            }
        }

        if (pauseModalEl) {
            if (state === GAME_STATES.PAUSED) {
                pauseModalEl.classList.remove("hidden");
                pauseModalEl.classList.add("flex");

                // Update the resume button text depending on previous state
                const resumeBtn = pauseModalEl.querySelector('#btn-resume-game');
                if (resumeBtn) {
                    const prev = getPreviousState();
                    if (prev === GAME_STATES.MAIN_MENU) {
                        resumeBtn.innerHTML = `BACK_TO_MENU <span class="text-white/50 ml-2">[ESC]</span>`;
                    } else {
                        resumeBtn.innerHTML = `RESUME_GAME <span class="text-white/50 ml-2">[ESC]</span>`;
                    }
                    // Auto-focus the button for instant keyboard input
                    setTimeout(() => resumeBtn.focus(), 50);
                }
            } else {
                pauseModalEl.classList.add("hidden");
                pauseModalEl.classList.remove("flex");
            }
        }

        if (aimDot) {
            if (state === GAME_STATES.PLAYING) {
                aimDot.style.display = "block";
            } else {
                aimDot.style.display = "none";
            }
        }
    }
}
