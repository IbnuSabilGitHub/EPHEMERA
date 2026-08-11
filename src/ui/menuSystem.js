import { createMainMenuHTML, initMainMenuEvents } from "./components/mainMenu.js";
import { createPauseMenuHTML, initPauseMenuEvents } from "./components/pauseMenu.js";
import { getGameState, onStateChange, GAME_STATES } from "../core/gameState.js";

export class MenuSystem {
    /**
     * @param {HTMLCanvasElement} canvas
     */
    constructor(canvas) {
        this.canvas = canvas;
        this.container = document.createElement("div");
        this.container.id = "ui-menu-root";
        document.body.appendChild(this.container);

        this.render();
        this.initEvents();
        this.syncState(getGameState());

        onStateChange((state) => this.syncState(state));
    }

    render() {
        this.container.innerHTML = `
            ${createMainMenuHTML()}
            ${createPauseMenuHTML()}
        `;
    }

    initEvents() {
        initMainMenuEvents(this.container, this.canvas);
        initPauseMenuEvents(this.container);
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
            } else {
                mainMenuEl.classList.add("hidden");
                mainMenuEl.classList.remove("flex");
            }
        }

        if (pauseModalEl) {
            if (state === GAME_STATES.PAUSED) {
                pauseModalEl.classList.remove("hidden");
                pauseModalEl.classList.add("flex");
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
