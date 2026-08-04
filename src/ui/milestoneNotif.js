/**
 * MilestoneNotif — Minimalist HUD notification system for milestone completion.
 *
 * Displays a subtle, centered notification at the top of the screen:
 * "✦ MILESTONE — [Milestone Name]"
 *
 * Features:
 * - Centered at the top, 60px from the upper edge.
 * - Semi-transparent white thin font with no background block.
 * - Queue-based processing: displays one at a time sequentially.
 * - Pointer-events disabled so it does not block clicks or camera interaction.
 * - Toggleable visibility via setVisible(false) when HUD is hidden.
 */

export class MilestoneNotif {
    constructor() {
        const style = document.createElement("style");
        style.textContent = `
            #milestone-notif-container {
                position: fixed;
                top: 60px;
                left: 50%;
                transform: translateX(-50%);
                z-index: 90;
                pointer-events: none;
                font-family: ui-sans-serif, "Inter", "Segoe UI", system-ui, sans-serif;
                font-size: 13px;
                font-weight: 300;
                letter-spacing: 0.15em;
                color: rgba(255, 255, 255, 0.75);
                text-transform: uppercase;
                text-align: center;
                opacity: 0;
                transition: opacity 0.5s cubic-bezier(0.4, 0, 0.2, 1);
                white-space: nowrap;
                text-shadow: 0 1px 8px rgba(0, 0, 0, 0.6);
            }
            #milestone-notif-container.show {
                opacity: 1;
            }
            #milestone-notif-container.hidden-hud {
                display: none !important;
            }
        `;
        document.head.appendChild(style);

        const el = document.createElement("div");
        el.id = "milestone-notif-container";
        document.body.appendChild(el);
        this.el = el;

        /** @type {string[]} */
        this.queue = [];
        this.active = false;
        this.hudVisible = true;
    }

    /**
     * Enqueue a new milestone notification to be displayed.
     * @param {string} milestoneLabel
     */
    show(milestoneLabel) {
        this.queue.push(milestoneLabel);
        this._processQueue();
    }

    /**
     * Toggle the visibility of the notification HUD.
     * @param {boolean} v
     */
    setVisible(v) {
        this.hudVisible = v;
        if (v) {
            this.el.classList.remove("hidden-hud");
            this._processQueue();
        } else {
            this.el.classList.add("hidden-hud");
        }
    }

    /**
     * Process the queue, displaying the next notification in line.
     * @private
     */
    _processQueue() {
        // If already animating, queue is empty, or HUD is hidden, do nothing.
        if (this.active || this.queue.length === 0 || !this.hudVisible) {
            return;
        }

        this.active = true;
        const nextLabel = this.queue.shift();
        this.el.textContent = `✦ MILESTONE — ${nextLabel}`;

        // Force a browser reflow to reset transition states cleanly
        void this.el.offsetWidth;

        // Step 1: Fade in
        this.el.classList.add("show");

        // Step 2: Hold for 2.5s total (0.5s fade in + 2.0s hold)
        setTimeout(() => {
            // Step 3: Fade out
            this.el.classList.remove("show");

            // Step 4: Wait for 0.5s fade out animation to finish before processing next item
            setTimeout(() => {
                this.active = false;
                this._processQueue();
            }, 500);

        }, 2500);
    }
}
