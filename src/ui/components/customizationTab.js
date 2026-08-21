/**
 * @module customizationTab — Character skin and outfit selection tab.
 */
import { S, set } from "../../core/settings.js";
import { el } from "../elements/index.js";

const SKINS = [
    { id: "ice", name: "Glacial Frost", color: "#38bdf8", borderCls: "border-sky-400", bgCls: "bg-sky-400/10", textCls: "text-sky-400", desc: "Crystalline elemental blue radiance" },
    { id: "fire", name: "Volcanic Ash", color: "#f97316", borderCls: "border-orange-500", bgCls: "bg-orange-500/10", textCls: "text-orange-500", desc: "Molten core glow with intense heat" },
    { id: "void", name: "Abyssal Shadow", color: "#a855f7", borderCls: "border-purple-500", bgCls: "bg-purple-500/10", textCls: "text-purple-500", desc: "Deep dark spectral essence" },
    { id: "nature", name: "Aurora Blossom", color: "#10b981", borderCls: "border-emerald-500", bgCls: "bg-emerald-500/10", textCls: "text-emerald-500", desc: "Lush northern lights hue" },
    { id: "gold", name: "Solar Apex", color: "#eab308", borderCls: "border-yellow-500", bgCls: "bg-yellow-500/10", textCls: "text-yellow-500", desc: "Radiant golden sunfire brilliance" },
];

const OUTFITS = [
    { id: "archmage", name: "Archmage", tag: "SYS.01", desc: "Heavy woven silk with high collar" },
    { id: "battlemage", name: "Battlemage", tag: "SYS.02", desc: "Armored shoulder plates & snow tunic" },
    { id: "wanderer", name: "Wanderer", tag: "SYS.03", desc: "Weathered traveling fur cloak" },
    { id: "scholar", name: "Scholar", tag: "SYS.04", desc: "Trim lightweight ceremonial attire" },
    { id: "minimal", name: "Minimalist", tag: "SYS.05", desc: "Streamlined lightweight snow gear" },
];

/**
 * Render Character & Cloth Customization Tab Content.
 * @returns {HTMLElement} The customization tab element
 */
export function createCustomizationTab() {
    const container = el('div', { class: 'flex flex-col gap-10' });

    // --- Outfits ---
    const outfitGrid = el('div', { class: 'grid grid-cols-1 sm:grid-cols-5 gap-px bg-white/10 border border-white/10' });
    const outfitCards = {};

    const updateOutfits = () => {
        const activeId = S.characterOutfit || "archmage";
        Object.keys(outfitCards).forEach(id => {
            const { btn, badge } = outfitCards[id];
            const isActive = (id === activeId);
            
            btn.className = `group bg-[#030508] p-5 flex flex-col items-start justify-between cursor-pointer transition-all focus:outline-none focus:ring-1 focus:ring-inset focus:ring-sky-400 hover:bg-white/[0.02] border border-transparent ${isActive ? 'border-sky-400 bg-sky-400/5' : ''}`;
            badge.className = `text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border ${isActive ? 'text-sky-400 border-sky-400/30 bg-sky-400/10' : 'text-white/20 border-white/10'}`;
            badge.textContent = isActive ? 'EQUIPPED' : 'SELECT';
        });
    };

    OUTFITS.forEach(o => {
        const badge = el('div', { 'data-badge': '' });
        const btn = el('button', {
            onClick: () => {
                set('characterOutfit', o.id);
                updateOutfits();
            }
        },
            el('div', { class: 'flex flex-col items-start text-left mb-6' },
                el('span', { class: 'text-[9px] font-mono tracking-[0.2em] text-white/30 mb-4 group-hover:text-white/60 transition-colors uppercase' }, o.tag),
                el('span', { class: 'text-[12px] font-mono tracking-[0.1em] text-white mb-2 uppercase' }, o.name),
                el('span', { class: 'text-[9px] font-sans text-white/40 leading-relaxed line-clamp-2 h-[26px]' }, o.desc)
            ),
            badge
        );
        outfitCards[o.id] = { btn, badge };
        outfitGrid.appendChild(btn);
    });
    updateOutfits();

    const outfitSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '01. Character Outfit'),
        outfitGrid
    );
    container.appendChild(outfitSection);

    // --- Skins ---
    const skinGrid = el('div', { class: 'grid grid-cols-1 sm:grid-cols-5 gap-px bg-white/10 border border-white/10' });
    const skinCards = {};

    const updateSkins = () => {
        const activeId = S.characterSkin || "ice";
        Object.keys(skinCards).forEach(id => {
            const { btn, badge, nameEl, def } = skinCards[id];
            const isActive = (id === activeId);

            btn.className = `group bg-[#030508] p-5 flex flex-col items-start justify-between cursor-pointer transition-all focus:outline-none focus:ring-1 focus:ring-inset focus:ring-white/50 hover:bg-white/[0.02] border border-transparent ${isActive ? def.borderCls + ' ' + def.bgCls : ''}`;
            nameEl.className = `text-[12px] font-mono tracking-[0.1em] mb-2 uppercase ${isActive ? def.textCls : 'text-white'}`;
            badge.className = `text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border ${isActive ? def.textCls + ' ' + def.borderCls : 'text-white/20 border-white/10'}`;
            badge.textContent = isActive ? 'EQUIPPED' : 'SELECT';
        });
    };

    SKINS.forEach(s => {
        const badge = el('div', { 'data-badge': '' });
        const nameEl = el('span', {}, s.name);
        const colorBar = el('div', { class: 'w-full h-1 mb-4 opacity-50 group-hover:opacity-100 transition-opacity' });
        colorBar.style.backgroundColor = s.color;

        const btn = el('button', {
            onClick: () => {
                set('characterSkin', s.id);
                updateSkins();
            }
        },
            el('div', { class: 'flex flex-col items-start text-left mb-6' },
                colorBar,
                nameEl,
                el('span', { class: 'text-[9px] font-sans text-white/40 leading-relaxed line-clamp-2 h-[26px]' }, s.desc)
            ),
            badge
        );
        skinCards[s.id] = { btn, badge, nameEl, def: s };
        skinGrid.appendChild(btn);
    });
    updateSkins();

    const skinSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '02. Elemental Aura'),
        skinGrid
    );
    container.appendChild(skinSection);

    return container;
}
