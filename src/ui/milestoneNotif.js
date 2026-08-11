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

import { el } from "./elements/dom.js";

export class MilestoneNotif {
    constructor() {
        this.el = el('div', { 
            id: 'milestone-notif-container',
            class: 'fixed top-[60px] left-1/2 -translate-x-1/2 z-[90] pointer-events-none font-sans text-[13px] font-light tracking-[0.15em] text-white/75 uppercase text-center opacity-0 transition-opacity duration-500 whitespace-normal max-w-[90vw] drop-shadow-[0_1px_8px_rgba(0,0,0,0.6)]'
        });
        document.body.appendChild(this.el);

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
            this.el.classList.remove("!hidden");
            this._processQueue();
        } else {
            this.el.classList.add("!hidden");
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
        this.el.classList.add("opacity-100");
        this.el.classList.remove("opacity-0");

        // Step 2: Hold for 2.5s total (0.5s fade in + 2.0s hold)
        setTimeout(() => {
            // Step 3: Fade out
            this.el.classList.remove("opacity-100");
            this.el.classList.add("opacity-0");

            // Step 4: Wait for 0.5s fade out animation to finish before processing next item
            setTimeout(() => {
                this.active = false;
                this._processQueue();
            }, 500);

        }, 2500);
    }
}
