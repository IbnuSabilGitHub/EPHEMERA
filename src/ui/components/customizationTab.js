import { S, set } from "../../core/settings.js";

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
 * @returns {string} HTML content
 */
export function renderCustomizationTab() {
    const activeSkinId = S.characterSkin || "ice";
    const activeOutfitId = S.characterOutfit || "archmage";

    return `
        <div class="menu-tab-pane hidden" id="tab-customization">
            <div class="flex flex-col gap-10">
                
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">01. Character Outfit</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-5 gap-px bg-white/10 border border-white/10">
                        ${OUTFITS.map(
                            (o) => {
                                const isActive = o.id === activeOutfitId;
                                return `
                                    <button class="group bg-[#030508] p-5 flex flex-col items-start justify-between cursor-pointer transition-all focus:outline-none focus:ring-1 focus:ring-inset focus:ring-sky-400 hover:bg-white/[0.02] border border-transparent ${
                                        isActive ? 'border-sky-400 bg-sky-400/5' : ''
                                    }" data-outfit="${o.id}">
                                        <div class="flex flex-col items-start text-left mb-6">
                                            <span class="text-[9px] font-mono tracking-[0.2em] text-white/30 mb-4 group-hover:text-white/60 transition-colors uppercase">${o.tag}</span>
                                            <span class="text-[12px] font-mono tracking-[0.1em] text-white mb-2 uppercase">${o.name}</span>
                                            <span class="text-[9px] font-sans text-white/40 leading-relaxed line-clamp-2 h-[26px]">${o.desc}</span>
                                        </div>
                                        <div class="text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border ${
                                            isActive ? 'text-sky-400 border-sky-400/30 bg-sky-400/10' : 'text-white/20 border-white/10'
                                        }" data-badge>${isActive ? 'EQUIPPED' : 'SELECT'}</div>
                                    </button>
                                `;
                            }
                        ).join("")}
                    </div>
                </div>

                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">02. Elemental Aura</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-5 gap-px bg-white/10 border border-white/10">
                        ${SKINS.map(
                            (s) => {
                                const isActive = s.id === activeSkinId;
                                return `
                                    <button class="group bg-[#030508] p-5 flex flex-col items-start justify-between cursor-pointer transition-all focus:outline-none focus:ring-1 focus:ring-inset focus:ring-white/50 hover:bg-white/[0.02] border border-transparent ${
                                        isActive ? s.borderCls + ' ' + s.bgCls : ''
                                    }" data-skin="${s.id}">
                                        <div class="flex flex-col items-start text-left mb-6">
                                            <div class="w-full h-1 mb-4 opacity-50 group-hover:opacity-100 transition-opacity" style="background-color: ${s.color};"></div>
                                            <span class="text-[12px] font-mono tracking-[0.1em] mb-2 uppercase ${isActive ? s.textCls : 'text-white'}">${s.name}</span>
                                            <span class="text-[9px] font-sans text-white/40 leading-relaxed line-clamp-2 h-[26px]">${s.desc}</span>
                                        </div>
                                        <div class="text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border ${
                                            isActive ? s.textCls + ' ' + s.borderCls : 'text-white/20 border-white/10'
                                        }" data-badge>${isActive ? 'EQUIPPED' : 'SELECT'}</div>
                                    </button>
                                `;
                            }
                        ).join("")}
                    </div>
                </div>
            </div>
        </div>
    `;
}

/**
 * Bind click events for outfit and skin cards.
 * @param {HTMLElement} container
 */
export function bindCustomizationTab(container) {
    const outfitCards = container.querySelectorAll("[data-outfit]");
    outfitCards.forEach((card) => {
        card.addEventListener("click", () => {
            const outfitId = card.dataset.outfit;
            if (outfitId) {
                set("characterOutfit", outfitId);
                outfitCards.forEach((c) => {
                    c.classList.remove("border-sky-400", "bg-sky-400/5");
                    const badge = c.querySelector("[data-badge]");
                    if (badge) {
                        badge.textContent = "SELECT";
                        badge.className = "text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border text-white/20 border-white/10";
                    }
                });
                card.classList.add("border-sky-400", "bg-sky-400/5");
                const badge = card.querySelector("[data-badge]");
                if (badge) {
                    badge.textContent = "EQUIPPED";
                    badge.className = "text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border text-sky-400 border-sky-400/30 bg-sky-400/10";
                }
            }
        });
    });

    const skinCards = container.querySelectorAll("[data-skin]");
    skinCards.forEach((card) => {
        card.addEventListener("click", () => {
            const skinId = card.dataset.skin;
            if (skinId) {
                set("characterSkin", skinId);
                
                skinCards.forEach((c) => {
                    const id = c.dataset.skin;
                    const sk = SKINS.find(s => s.id === id);
                    if (sk) {
                        c.classList.remove(sk.borderCls, sk.bgCls);
                        const title = c.querySelector("span:nth-of-type(1)");
                        if (title) {
                            title.classList.remove(sk.textCls);
                            title.classList.add("text-white");
                        }
                    }
                    const badge = c.querySelector("[data-badge]");
                    if (badge) {
                        badge.textContent = "SELECT";
                        badge.className = "text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border text-white/20 border-white/10";
                    }
                });

                const activeSkin = SKINS.find(s => s.id === skinId);
                if (activeSkin) {
                    card.classList.add(activeSkin.borderCls, activeSkin.bgCls);
                    const title = card.querySelector("span:nth-of-type(1)");
                    if (title) {
                        title.classList.add(activeSkin.textCls);
                        title.classList.remove("text-white");
                    }
                    const badge = card.querySelector("[data-badge]");
                    if (badge) {
                        badge.textContent = "EQUIPPED";
                        badge.className = `text-[9px] font-mono tracking-[0.2em] px-2 py-1 uppercase transition-colors border ${activeSkin.textCls} ${activeSkin.borderCls}`;
                    }
                }
            }
        });
    });
}

