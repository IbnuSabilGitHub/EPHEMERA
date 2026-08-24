/**
 * @module hudSpellBar — Action Game Triangular HUD display for active spell slots [1..3].
 *
 * Triangular layout: Slot 1 on top, Slot 2 & 3 on bottom row.
 * Features real-time radial cooldown sweep and numeric countdown timers.
 * Uses clean inline vector SVG icons for each spell with high contrast.
 */
import { el } from "./elements/index.js";
import { getEquippedSlots, onEquippedSlotsChange } from "../core/progress.js";
import { ALL_SPELLS } from "./components/skillTreeTab.js";

/**
 * Returns a sleek vector SVG icon string for a given spell index (0..5).
 * @param {number} idx 0..5
 * @returns {string} SVG HTML string
 */
export function getSpellSvgIcon(idx) {
    switch (idx) {
        case 0: // Frost Sweep — Crescent blade / wave
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12c5-7 13-8 18-5-7 5-8 13-5 18-4-6-6-8-13-13z"/></svg>`;
        case 1: // Glacial Shards — Orbiting crystal shards
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15 9 12 13 9 9"/><polygon points="6 10 9 15 6 21 3 15"/><polygon points="18 10 21 15 18 21 15 15"/></svg>`;
        case 2: // Frost Bloom — Blooming star / crater
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20M5.5 5.5l13 13M5.5 18.5l13-13"/><circle cx="12" cy="12" r="3"/></svg>`;
        case 3: // Crystallize — Hexagonal crystal monolith
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L4 9v10l8 3 8-3V9l-8-7z"/><path d="M12 2v20M4 9l8 3 8-3"/></svg>`;
        case 4: // Vortex — Snow whirlwind cyclone
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 0 1 10 10c0 5.5-4.5 10-10 10S2 17.5 2 12"/><path d="M12 6a6 6 0 0 1 6 6c0 3.3-2.7 6-6 6s-6-2.7-6-6"/><path d="M12 10a2 2 0 0 1 2 2"/></svg>`;
        case 5: // Ice Spikes — Erupting sharp spikes
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l4.5 13h-9L12 2zM5 10l3.5 11h-7L5 10zM19 10l3.5 11h-7L19 10z"/></svg>`;
        default:
            return `<svg viewBox="0 0 24 24" class="w-6 h-6 stroke-sky-200 fill-none" stroke="currentColor" stroke-width="1.3"><polygon points="12 2 22 12 12 22 2 12"/></svg>`;
    }
}

export class HudSpellBar {
    /**
     * @param {import("../spells/spellSystem.js").SpellSystem} [spells]
     */
    constructor(spells = null) {
        this.spells = spells;
        this.visible = true;

        this.el = el('div', {
            id: 'hud-spell-bar',
            class: 'fixed bottom-6 right-8 z-40 flex flex-col items-center gap-2 pointer-events-none select-none font-sans transition-opacity duration-300'
        });

        this.slotElements = [];
        this._buildUI();

        // Subscribe to loadout updates
        onEquippedSlotsChange(() => this.refreshIcons());

        document.body.appendChild(this.el);
    }

    _buildUI() {
        this.el.innerHTML = '';
        this.slotElements = [];

        const equipped = getEquippedSlots();

        // Top Row: Slot 1 (Key 1)
        const topRow = el('div', { class: 'flex justify-center relative' });
        
        // Bottom Row: Slot 2 (Key 2) & Slot 3 (Key 3)
        const bottomRow = el('div', { class: 'flex items-center gap-3.5' });

        for (let i = 0; i < 3; i++) {
            const spellIdx = equipped[i];
            const svgMarkup = getSpellSvgIcon(spellIdx);

            const keyBadge = el('span', {
                class: 'absolute -top-1.5 -left-1.5 bg-white/95 text-black font-mono font-extrabold text-[9px] w-4.5 h-4.5 flex items-center justify-center rounded-full border border-black/40 z-30 shadow-sm'
            }, `${i + 1}`);

            const iconContainer = el('div', {
                class: 'w-7 h-7 flex items-center justify-center transition-all duration-150'
            });
            iconContainer.innerHTML = svgMarkup;

            // Radial cooldown overlay with timer text
            const cooldownText = el('span', {
                class: 'font-mono font-extrabold text-[11px] text-white tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,1)]'
            });

            const cooldownOverlay = el('div', {
                class: 'absolute inset-0 rounded-full flex items-center justify-center pointer-events-none opacity-0 transition-opacity z-20 overflow-hidden'
            }, cooldownText);

            const slotFrame = el('div', {
                class: 'relative w-13 h-13 rounded-full bg-black/25 border border-white/60 backdrop-blur-md flex items-center justify-center p-1 transition-all duration-200 group'
            },
                keyBadge,
                iconContainer,
                cooldownOverlay
            );

            this.slotElements.push({
                slotFrame,
                iconContainer,
                keyBadge,
                cooldownOverlay,
                cooldownText,
                spellIdx,
                prevCooldown: 0
            });

            if (i === 0) {
                topRow.appendChild(slotFrame);
            } else {
                bottomRow.appendChild(slotFrame);
            }
        }

        this.el.appendChild(topRow);
        this.el.appendChild(bottomRow);
    }

    /**
     * Refresh slot icons when equipped skills change.
     */
    refreshIcons() {
        const equipped = getEquippedSlots();

        for (let i = 0; i < 3; i++) {
            const spellIdx = equipped[i];
            const slot = this.slotElements[i];

            if (slot) {
                slot.iconContainer.innerHTML = getSpellSvgIcon(spellIdx);
                slot.spellIdx = spellIdx;
            }
        }
    }

    /**
     * Advance HUD frame ticks for spell cooldowns and armed states.
     * @param {number} [dt]
     */
    tick(dt = 0) {
        if (!this.visible || !this.spells) return;

        for (let i = 0; i < 3; i++) {
            const slot = this.slotElements[i];
            if (!slot) continue;

            const remaining = this.spells.getSlotCooldown(i + 1);
            const fraction = this.spells.getSlotCooldownFraction(i + 1);

            if (remaining > 0.05) {
                slot.cooldownOverlay.style.opacity = '1';
                slot.cooldownOverlay.style.background = `conic-gradient(rgba(0,0,0,0.80) ${fraction * 360}deg, rgba(0,0,0,0.2) 0deg)`;
                slot.cooldownText.textContent = remaining >= 10 ? Math.ceil(remaining) : remaining.toFixed(1);
                slot.iconContainer.style.opacity = '0.3';
                slot.iconContainer.style.transform = '';
                slot.slotFrame.style.borderColor = 'rgba(255, 255, 255, 0.25)';
                slot.slotFrame.style.backgroundColor = '';
                slot.prevCooldown = remaining;
            } else {
                if (slot.prevCooldown > 0) {
                    // Flash when cooldown completes
                    slot.slotFrame.classList.add('!border-sky-300', '!scale-105');
                    setTimeout(() => {
                        slot.slotFrame.classList.remove('!border-sky-300', '!scale-105');
                    }, 180);
                    slot.prevCooldown = 0;
                }
                slot.cooldownOverlay.style.opacity = '0';
                slot.iconContainer.style.opacity = '1.0';

                // Check if this slot's spell is currently armed (e.g. Shards orbiting or Crystallize aiming)
                const isArmed = (slot.spellIdx === 1 && this.spells.glacialShards.active) ||
                                (slot.spellIdx === 3 && this.spells.crystallize.active && (this.spells.crystallize.state === 1 || this.spells.crystallize.state === 2));

                if (isArmed) {
                    slot.slotFrame.style.borderColor = 'rgba(56, 189, 248, 0.95)';
                    slot.slotFrame.style.backgroundColor = 'rgba(56, 189, 248, 0.18)';
                    slot.iconContainer.style.transform = 'scale(1.1)';
                } else {
                    slot.slotFrame.style.borderColor = 'rgba(255, 255, 255, 0.6)';
                    slot.slotFrame.style.backgroundColor = '';
                    slot.iconContainer.style.transform = '';
                }
            }
        }
    }

    /**
     * Backward compatible update alias.
     */
    update() {
        this.refreshIcons();
    }

    /**
     * Flash a slot card to give visual feedback when a skill is cast.
     * @param {number} slotNum 1..3
     */
    flashCast(slotNum) {
        const slot = this.slotElements[slotNum - 1];
        if (slot) {
            slot.slotFrame.classList.add('!border-sky-300', '!bg-white/35', '!scale-110');
            setTimeout(() => {
                slot.slotFrame.classList.remove('!border-sky-300', '!bg-white/35', '!scale-110');
            }, 180);
        }
    }

    /**
     * Toggle HUD visibility.
     * @param {boolean} v
     */
    setVisible(v) {
        this.visible = v;
        if (v) {
            this.el.classList.remove("!hidden");
        } else {
            this.el.classList.add("!hidden");
        }
    }
}
