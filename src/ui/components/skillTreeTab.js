/**
 * @module skillTreeTab — Skill tree display: milestone unlocks and progress indicators.
 */
import { el } from "../elements/index.js";
import { getProgress, addUnlock } from "../../core/progress.js";

/**
 * Render the Skill Tree & Upgrades Tab Content.
 * Demonstrates spell tree progression, skill points, and upgrade slots.
 * @returns {HTMLElement} The skill tree tab element
 */
export function createSkillTreeTab() {
    const SPELLS = [
        { key: "1", name: "Frost Sweep", type: "Radial Shockwave", level: "Lv. 3", desc: "Sweeps away surface snow and creates an expanding shockwave." },
        { key: "2", name: "Glacial Shards", type: "Homing Projectiles", level: "Lv. 2", desc: "Launches sharp ice fragments that pierce and impact terrain." },
        { key: "3", name: "Frost Bloom", type: "Domain Expansion", level: "Lv. 2", desc: "Freezes surrounding ground into smooth, reflective ice rink." },
        { key: "4", name: "Crystallize", type: "Cryo Monolith", level: "Lv. 1", desc: "Raises towering crystalline ice pillars directly from the permafrost." },
        { key: "5", name: "Vortex", type: "Snow Whirlwind", level: "Lv. 1", desc: "Pulls airborne snow particles into a localized vortex field." },
        { key: "6", name: "Glacial Ribbon", type: "Stream Channel", level: "Lv. 4", desc: "Channels a continuous high-speed stream of melted ice water." },
    ];

    const progress = getProgress();
    const completedCount = progress.milestones.completed.length;
    const upgradedSpells = progress.unlocks.filter(u => u.startsWith('spell_upgrade_'));
    const sp = 4 + completedCount - upgradedSpells.length;

    const container = el('div', { class: 'flex flex-col gap-10' });

    // --- SP Banner ---
    const spBanner = el('div', { class: 'flex justify-between items-end border-b border-sky-400 pb-3' },
        el('div', { class: 'flex flex-col' },
            el('span', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/50 uppercase' }, 'Neural Connection'),
            el('span', { id: 'sp-count-display', class: 'text-[32px] font-serif font-light tracking-[0.1em] text-sky-400 mt-1 leading-none drop-shadow-[0_0_15px_rgba(56,189,248,0.4)]' }, `${sp} SP`)
        ),
        el('div', { class: 'text-[9px] font-mono tracking-[0.1em] text-white/30 uppercase max-w-[200px] text-right leading-relaxed' }, 'Earn SP by exploring the cryo environment')
    );
    container.appendChild(spBanner);

    // --- Spells ---
    const spellGrid = el('div', { class: 'grid grid-cols-1 sm:grid-cols-2 gap-px bg-white/10 border border-white/10' });
    
    SPELLS.forEach(spObj => {
        const isUpgraded = progress.unlocks.includes(`spell_upgrade_${spObj.key}`);
        
        const upgradeBtn = el('button', {
            class: isUpgraded 
                ? 'w-full bg-sky-400/10 border border-sky-400 text-sky-400 py-3.5 text-[10px] font-mono tracking-[0.2em] focus:outline-none uppercase'
                : 'w-full bg-transparent border border-white/20 text-white/70 py-3.5 text-[10px] font-mono tracking-[0.2em] cursor-pointer transition-all hover:border-sky-400 hover:text-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400 uppercase',
            disabled: isUpgraded,
            onClick: (e) => {
                const currentProgress = getProgress();
                const completed = currentProgress.milestones.completed.length;
                const upgradedCount = currentProgress.unlocks.filter(u => u.startsWith('spell_upgrade_')).length;
                const currentSp = 4 + completed - upgradedCount;
                
                if (currentSp >= 1) {
                    addUnlock(`spell_upgrade_${spObj.key}`);
                    
                    const btn = e.currentTarget;
                    btn.textContent = "UPGRADED";
                    btn.className = 'w-full bg-sky-400/10 border border-sky-400 text-sky-400 py-3.5 text-[10px] font-mono tracking-[0.2em] focus:outline-none uppercase';
                    btn.disabled = true;
                    
                    const spText = document.getElementById('sp-count-display');
                    if (spText) spText.textContent = `${currentSp - 1} SP`;
                }
            }
        }, isUpgraded ? 'UPGRADED' : 'Upgrade / 1 SP');

        const card = el('div', { class: 'bg-[#030508] p-6 flex flex-col justify-between group hover:bg-white/[0.02] transition-colors' },
            el('div', { class: 'flex justify-between text-[9px] font-mono tracking-[0.2em] text-sky-400 mb-8 uppercase' },
                el('span', {}, `SYS.${spObj.key}`),
                el('span', {}, `[${spObj.level}]`)
            ),
            el('div', { class: 'flex flex-col mb-8' },
                el('div', { class: 'text-[14px] font-mono tracking-[0.15em] text-white mb-1 uppercase' }, spObj.name),
                el('div', { class: 'text-[9px] font-sans tracking-[0.1em] text-white/40 mb-4 uppercase' }, spObj.type),
                el('div', { class: 'text-[11px] font-sans text-white/50 leading-relaxed min-h-[36px]' }, spObj.desc)
            ),
            upgradeBtn
        );
        spellGrid.appendChild(card);
    });

    const spellsSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '01. Elemental Spells'),
        spellGrid
    );
    container.appendChild(spellsSection);

    // --- Passives ---
    const passives = [
        { name: "Deep Carving", desc: "+25% snow displacement & carving depth", rank: "MAX", active: true, maxed: true },
        { name: "Sublimation Velocity", desc: "+15% top speed sprint momentum on powder", rank: "RANK 2/3", active: true, maxed: false },
        { name: "Permafrost Armor", desc: "Reduces impact shock from extreme drops", rank: "LOCKED", active: false, maxed: false },
    ];

    const passiveList = el('div', { class: 'flex flex-col' });
    passives.forEach(p => {
        let rankClass = "text-white/40 border-white/10";
        if (p.maxed) rankClass = "text-sky-400 border-sky-400/40 bg-sky-400/5";
        else if (p.active) rankClass = "text-white/70 border-white/20";

        const row = el('div', { class: `flex justify-between items-center py-5 border-b border-white/5 ${p.active ? 'group' : 'opacity-40'}` },
            el('div', { class: 'flex flex-col' },
                el('div', { class: 'text-[12px] font-mono tracking-[0.15em] text-white uppercase' }, p.name),
                el('div', { class: 'text-[11px] font-sans text-white/40 mt-1.5' }, p.desc)
            ),
            el('div', { class: `text-[9px] font-mono tracking-[0.2em] border px-3 py-1.5 uppercase ${rankClass}` }, p.rank)
        );
        passiveList.appendChild(row);
    });

    const passivesSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '02. Passive Affinity'),
        passiveList
    );
    container.appendChild(passivesSection);

    return container;
}

