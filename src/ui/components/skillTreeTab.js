/**
 * @module skillTreeTab — Action Mage Skill Tree & 3-Slot Loadout Management.
 * Follows game-ui-ux principles: clear visual hierarchy, vector icons,
 * cooldown timers, responsive container layout, event-driven state syncing, and high accessibility.
 */
import { el } from "../elements/index.js";
import { getProgress, addUnlock, getEquippedSlots, setEquippedSlot, onEquippedSlotsChange } from "../../core/progress.js";
import { getSpellSvgIcon } from "../hudSpellBar.js";

export const ALL_SPELLS = [
    { index: 0, key: "sweep", sys: "01", name: "Frost Sweep", type: "Radial Shockwave", cooldown: 3.0, level: 3, maxLevel: 3, desc: "Sweeps away surface snow and launches an expanding cryogenic shockwave trench." },
    { index: 1, key: "glacialShards", sys: "02", name: "Glacial Shards", type: "Homing Projectiles", cooldown: 5.0, level: 2, maxLevel: 3, desc: "Summons orbiting refractive ice shards that launch at extreme velocity." },
    { index: 2, key: "bloom", sys: "03", name: "Frost Bloom", type: "Domain Expansion", cooldown: 7.0, level: 2, maxLevel: 3, desc: "Freezes surrounding terrain into a frictionless, reflective ice sheet." },
    { index: 3, key: "crystallize", sys: "04", name: "Crystallize", type: "Cryo Monolith", cooldown: 6.0, level: 1, maxLevel: 3, desc: "Raises towering crystalline prism pillars directly from the permafrost." },
    { index: 4, key: "vortex", sys: "05", name: "Vortex", type: "Snow Whirlwind", cooldown: 8.0, level: 1, maxLevel: 3, desc: "Pulls airborne snow particles into a localized vortex cyclone field." },
    { index: 5, key: "iceSpikes", sys: "06", name: "Ice Spikes", type: "Frost Eruption", cooldown: 4.5, level: 1, maxLevel: 3, desc: "Erupts sharp piercing needle-ice clusters bursting forward along aim." },
];

/**
 * Render the Skill Tree & Upgrades Tab Content.
 * @returns {HTMLElement} The skill tree tab element
 */
export function createSkillTreeTab() {
    const progress = getProgress();
    const completedCount = progress.milestones.completed.length;
    const upgradedSpells = progress.unlocks.filter(u => u.startsWith('spell_upgrade_'));
    const sp = 4 + completedCount - upgradedSpells.length;

    const container = el('div', { class: 'flex flex-col gap-10 max-w-4xl pb-8 select-none' });

    // ── 1. NEURAL SP BANNER ─────────────────────────────────────────────
    const spBanner = el('div', { class: 'flex justify-between items-end border-b border-sky-400/40 pb-4' },
        el('div', { class: 'flex flex-col' },
            el('span', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/50 uppercase' }, 'Neural Connection // Memory Core'),
            el('span', { id: 'sp-count-display', class: 'text-[34px] font-serif font-light tracking-[0.1em] text-sky-400 mt-1 leading-none' }, `${sp} SP`)
        ),
        el('div', { class: 'text-[9px] font-mono tracking-[0.15em] text-white/40 uppercase max-w-[240px] text-right leading-relaxed' },
            'Assign 3 active spells to slots [1-3]. Explore & complete milestones to earn SP.'
        )
    );
    container.appendChild(spBanner);

    // ── 2. ACTIVE LOADOUT PREVIEW (TRIANGULAR FORMATION) ─────────────────
    const loadoutPreviewContainer = el('div', { class: 'bg-[#030508]/80 border border-white/10 p-6 flex flex-col md:flex-row items-center justify-between gap-6' });

    const renderActiveLoadout = () => {
        loadoutPreviewContainer.innerHTML = '';
        const equipped = getEquippedSlots();

        // Left info
        const infoCol = el('div', { class: 'flex flex-col gap-1 max-w-[260px]' },
            el('span', { class: 'text-[10px] font-mono tracking-[0.25em] text-sky-400 uppercase font-semibold' }, 'Active Loadout Matrix'),
            el('span', { class: 'text-[11px] font-sans text-white/50 leading-relaxed' },
                'Spells mapped to quick-cast keys [1], [2], and [3]. Change assignment below.'
            )
        );

        // Triangular HUD Preview Mockup
        const topSlotIdx = equipped[0];
        const leftSlotIdx = equipped[1];
        const rightSlotIdx = equipped[2];

        const makeSlotPedestal = (slotNum, spellIdx) => {
            const spellObj = ALL_SPELLS[spellIdx] || ALL_SPELLS[0];
            const iconSvg = getSpellSvgIcon(spellIdx);

            const circle = el('div', { class: 'relative w-14 h-14 rounded-full bg-black/40 border border-white/60 flex items-center justify-center' });
            circle.innerHTML = `<span class="absolute -top-1.5 -left-1.5 bg-white text-black font-mono font-extrabold text-[9px] w-4.5 h-4.5 flex items-center justify-center rounded-full border border-black/40 z-10">${slotNum}</span>` + iconSvg;

            return el('div', { class: 'flex flex-col items-center gap-1.5 min-w-[90px]' },
                circle,
                el('span', { class: 'text-[10px] font-mono tracking-[0.1em] text-white uppercase font-medium text-center truncate max-w-[100px]' }, spellObj.name.replace("Frost ", "").replace("Glacial ", "")),
                el('div', { class: 'flex items-center gap-1.5' },
                    el('span', { class: 'text-[8px] font-mono tracking-[0.05em] text-sky-300/60 uppercase' }, `KEY [${slotNum}]`),
                    el('span', { class: 'text-[8px] font-mono text-white/40 border border-white/10 px-1 rounded-xs' }, `${spellObj.cooldown}s`)
                )
            );
        };

        const triangleDisplay = el('div', { class: 'flex flex-col items-center gap-3' },
            makeSlotPedestal(1, topSlotIdx),
            el('div', { class: 'flex items-center gap-8' },
                makeSlotPedestal(2, leftSlotIdx),
                makeSlotPedestal(3, rightSlotIdx)
            )
        );

        loadoutPreviewContainer.appendChild(infoCol);
        loadoutPreviewContainer.appendChild(triangleDisplay);
    };

    renderActiveLoadout();

    const loadoutSection = el('div', { class: 'flex flex-col gap-3' },
        el('div', { class: 'flex justify-between items-center border-b border-white/10 pb-2' },
            el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/50 uppercase m-0' }, '01. Active Loadout Configuration'),
            el('span', { class: 'text-[9px] font-mono text-sky-400/80 tracking-[0.1em] uppercase' }, 'Keys 1 - 3')
        ),
        loadoutPreviewContainer
    );
    container.appendChild(loadoutSection);

    // ── 3. SPELL GRIMOIRE (6 SPELLS) ─────────────────────────────────────
    const spellGrid = el('div', { class: 'grid grid-cols-1 md:grid-cols-2 gap-3' });
    const spellCardElements = [];

    const updateAllSpellCards = () => {
        const equipped = getEquippedSlots();
        spellCardElements.forEach(({ spellObj, slotBadgeEl, slotButtons, cardEl }) => {
            const equippedSlotIdx = equipped.indexOf(spellObj.index);
            const isEquipped = equippedSlotIdx !== -1;

            if (isEquipped) {
                slotBadgeEl.textContent = `EQUIPPED [KEY ${equippedSlotIdx + 1}]`;
                slotBadgeEl.className = 'text-[9px] font-mono tracking-[0.15em] text-black bg-sky-400 px-2 py-0.5 rounded-sm font-extrabold uppercase';
                cardEl.className = 'bg-[#030508] border border-sky-400/50 p-5 flex flex-col justify-between transition-all duration-200';
            } else {
                slotBadgeEl.textContent = 'STANDBY';
                slotBadgeEl.className = 'text-[9px] font-mono tracking-[0.15em] text-white/40 bg-white/5 px-2 py-0.5 rounded-sm border border-white/10 uppercase';
                cardEl.className = 'bg-[#030508] border border-white/10 p-5 flex flex-col justify-between transition-all duration-200 hover:border-white/30';
            }

            slotButtons.forEach((btn, idx) => {
                if (equippedSlotIdx === idx) {
                    btn.className = 'flex-1 bg-white text-black font-extrabold py-1.5 text-[9px] font-mono tracking-[0.15em] rounded-sm border border-white uppercase cursor-pointer';
                } else {
                    btn.className = 'flex-1 bg-white/5 hover:bg-white/15 text-white/70 hover:text-white py-1.5 text-[9px] font-mono tracking-[0.15em] rounded-sm border border-white/15 hover:border-white/40 uppercase cursor-pointer transition-colors';
                }
            });
        });
        renderActiveLoadout();
    };

    ALL_SPELLS.forEach(spObj => {
        const isUpgraded = progress.unlocks.includes(`spell_upgrade_${spObj.sys}`);

        const upgradeBtn = el('button', {
            class: isUpgraded
                ? 'w-full bg-sky-400/10 border border-sky-400/40 text-sky-300 py-2.5 text-[9px] font-mono tracking-[0.2em] rounded-sm uppercase cursor-default'
                : 'w-full bg-transparent border border-white/20 text-white/80 py-2.5 text-[9px] font-mono tracking-[0.2em] rounded-sm cursor-pointer transition-all hover:border-sky-400 hover:text-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400 uppercase',
            disabled: isUpgraded,
            onClick: (e) => {
                const currentProgress = getProgress();
                const completed = currentProgress.milestones.completed.length;
                const upgradedCount = currentProgress.unlocks.filter(u => u.startsWith('spell_upgrade_')).length;
                const currentSp = 4 + completed - upgradedCount;

                if (currentSp >= 1) {
                    addUnlock(`spell_upgrade_${spObj.sys}`);

                    const btn = e.currentTarget;
                    btn.textContent = "UPGRADED (MAX)";
                    btn.className = 'w-full bg-sky-400/10 border border-sky-400/40 text-sky-300 py-2.5 text-[9px] font-mono tracking-[0.2em] rounded-sm uppercase cursor-default';
                    btn.disabled = true;

                    const spText = document.getElementById('sp-count-display');
                    if (spText) spText.textContent = `${currentSp - 1} SP`;
                }
            }
        }, isUpgraded ? 'UPGRADED (MAX)' : 'Upgrade / 1 SP');

        const slotBadgeEl = el('span', { class: 'text-[9px] font-mono tracking-[0.15em] text-white/40 uppercase' }, 'STANDBY');

        const slotButtons = [0, 1, 2].map(slotIdx => {
            return el('button', {
                class: 'flex-1 bg-white/5 text-white/70 py-1.5 text-[9px] font-mono tracking-[0.15em] rounded-sm border border-white/20 uppercase cursor-pointer transition-colors',
                title: `Assign ${spObj.name} to Key [${slotIdx + 1}]`,
                onClick: () => {
                    setEquippedSlot(slotIdx, spObj.index);
                    updateAllSpellCards();
                }
            }, `KEY [${slotIdx + 1}]`);
        });

        const iconBox = el('div', { class: 'w-10 h-10 rounded-full bg-black/40 border border-white/40 flex items-center justify-center shrink-0' });
        iconBox.innerHTML = getSpellSvgIcon(spObj.index);

        const cardEl = el('div', { class: 'bg-[#030508] border border-white/10 p-5 flex flex-col justify-between transition-all duration-200 hover:border-white/30' },
            // Top status
            el('div', { class: 'flex justify-between items-center mb-4' },
                el('div', { class: 'flex items-center gap-2' },
                    el('span', { class: 'text-[10px] font-mono tracking-[0.2em] text-sky-400 uppercase font-semibold' }, `SYS.${spObj.sys}`),
                    el('span', { class: 'text-[8px] font-mono text-white/50 bg-white/5 border border-white/10 px-1.5 py-0.2 rounded-xs' }, `CD: ${spObj.cooldown}s`)
                ),
                slotBadgeEl
            ),
            // Header with SVG Icon & Titles
            el('div', { class: 'flex items-center gap-3.5 mb-3' },
                iconBox,
                el('div', { class: 'flex flex-col' },
                    el('span', { class: 'text-[13px] font-mono tracking-[0.15em] text-white uppercase font-bold' }, spObj.name),
                    el('span', { class: 'text-[9px] font-sans tracking-[0.1em] text-sky-300/70 uppercase' }, spObj.type)
                )
            ),
            // Description
            el('p', { class: 'text-[11px] font-sans text-white/55 leading-relaxed min-h-[38px] mb-4 m-0' }, spObj.desc),
            // Assignment & Upgrade actions
            el('div', { class: 'flex flex-col gap-2.5 pt-3 border-t border-white/5' },
                el('div', { class: 'flex items-center justify-between' },
                    el('span', { class: 'text-[8px] font-mono tracking-[0.15em] text-white/40 uppercase' }, 'Equip to slot:'),
                    el('div', { class: 'flex gap-1.5 w-[180px]' }, ...slotButtons)
                ),
                upgradeBtn
            )
        );

        spellGrid.appendChild(cardEl);
        spellCardElements.push({ spellObj: spObj, slotBadgeEl, slotButtons, cardEl });
    });

    updateAllSpellCards();
    onEquippedSlotsChange(() => updateAllSpellCards());

    const grimoireSection = el('div', { class: 'flex flex-col gap-3' },
        el('div', { class: 'flex justify-between items-center border-b border-white/10 pb-2' },
            el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/50 uppercase m-0' }, '02. Cryomancy Grimoire (6 Elemental Spells)'),
            el('span', { class: 'text-[9px] font-mono text-white/30 tracking-[0.1em] uppercase' }, 'Select Key to Equip')
        ),
        spellGrid
    );
    container.appendChild(grimoireSection);

    // ── 4. PASSIVE AFFINITY SECTION ─────────────────────────────────────
    const passives = [
        { name: "Deep Carving", desc: "+25% snow displacement & carving depth on dunes", rank: "3 / 3 (MAX)", pips: "■■■", maxed: true, active: true },
        { name: "Sublimation Velocity", desc: "+15% top speed sprint momentum on powder", rank: "2 / 3", pips: "■■□", maxed: false, active: true },
        { name: "Permafrost Armor", desc: "Reduces impact shock and stagger from extreme drops", rank: "0 / 3 (LOCKED)", pips: "□□□", maxed: false, active: false },
    ];

    const passiveList = el('div', { class: 'flex flex-col divide-y divide-white/5 border border-white/10 bg-[#030508]/60' });
    passives.forEach(p => {
        const row = el('div', { class: `flex justify-between items-center p-4 ${p.active ? '' : 'opacity-40'}` },
            el('div', { class: 'flex flex-col gap-0.5' },
                el('div', { class: 'text-[12px] font-mono tracking-[0.15em] text-white uppercase font-medium' }, p.name),
                el('div', { class: 'text-[11px] font-sans text-white/45' }, p.desc)
            ),
            el('div', { class: 'flex items-center gap-3' },
                el('span', { class: 'font-mono text-[10px] tracking-[0.2em] text-sky-400' }, p.pips),
                el('span', { class: `text-[9px] font-mono tracking-[0.15em] px-2 py-1 rounded-sm border ${p.maxed ? 'text-sky-300 border-sky-400/40 bg-sky-400/10' : p.active ? 'text-white/80 border-white/20' : 'text-white/30 border-white/10'}` }, p.rank)
            )
        );
        passiveList.appendChild(row);
    });

    const passivesSection = el('div', { class: 'flex flex-col gap-3' },
        el('div', { class: 'flex justify-between items-center border-b border-white/10 pb-2' },
            el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/50 uppercase m-0' }, '03. Passive Affinity Matrix'),
            el('span', { class: 'text-[9px] font-mono text-white/30 tracking-[0.1em] uppercase' }, 'Permanent Modifiers')
        ),
        passiveList
    );
    container.appendChild(passivesSection);

    return container;
}
