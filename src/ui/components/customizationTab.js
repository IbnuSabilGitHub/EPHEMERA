import { S, set } from "../../core/settings.js";

const SKINS = [
    { id: "ice", name: "Glacial Frost", color: "#8fc4e8", icon: "❄️", desc: "Crystalline elemental blue radiance" },
    { id: "fire", name: "Volcanic Ash", color: "#ff6b4a", icon: "🔥", desc: "Molten core glow with intense heat" },
    { id: "void", name: "Abyssal Shadow", color: "#a855f7", icon: "🌌", desc: "Deep dark spectral essence" },
    { id: "nature", name: "Aurora Blossom", color: "#4ade80", icon: "🍃", desc: "Lush northern lights hue" },
    { id: "gold", name: "Solar Apex", color: "#facc15", icon: "👑", desc: "Radiant golden sunfire brilliance" },
];

const OUTFITS = [
    { id: "archmage", name: "Archmage Robe", icon: "🧙‍♂️", desc: "Heavy woven silk with high collar" },
    { id: "battlemage", name: "Battlemage Plate", icon: "🛡️", desc: "Armored shoulder plates & snow tunic" },
    { id: "wanderer", name: "Wanderer Cloak", icon: "🧥", desc: "Weathered traveling fur cloak" },
    { id: "scholar", name: "Scholar Vestment", icon: "📜", desc: "Trim lightweight ceremonial attire" },
    { id: "minimal", name: "Minimalist Shroud", icon: "✨", desc: "Streamlined lightweight snow gear" },
];

/**
 * Render Character & Cloth Customization Tab Content.
 * @returns {string} HTML content
 */
export function renderCustomizationTab() {
    const activeSkin = S.characterSkin || "ice";
    const activeOutfit = S.characterOutfit || "archmage";

    return `
        <div class="menu-tab-pane" id="tab-customization">
            <div class="customization-container">
                <div class="custom-group">
                    <h3 class="section-title"><span class="title-icon">👕</span> Character Outfit</h3>
                    <div class="card-grid">
                        ${OUTFITS.map(
                            (o) => `
                            <div class="card-option ${o.id === activeOutfit ? 'active' : ''}" data-outfit="${o.id}">
                                <div class="card-icon">${o.icon}</div>
                                <div class="card-title">${o.name}</div>
                                <div class="card-desc">${o.desc}</div>
                                <div class="card-badge">${o.id === activeOutfit ? 'EQUIPPED' : 'SELECT'}</div>
                            </div>
                        `
                        ).join("")}
                    </div>
                </div>

                <div class="custom-group" style="margin-top: 1.8rem;">
                    <h3 class="section-title"><span class="title-icon">✨</span> Elemental Skin Aura</h3>
                    <div class="card-grid">
                        ${SKINS.map(
                            (s) => `
                            <div class="card-option ${s.id === activeSkin ? 'active' : ''}" data-skin="${s.id}">
                                <div class="card-icon" style="text-shadow: 0 0 12px ${s.color};">${s.icon}</div>
                                <div class="card-title" style="color: ${s.color};">${s.name}</div>
                                <div class="card-desc">${s.desc}</div>
                                <div class="card-badge">${s.id === activeSkin ? 'EQUIPPED' : 'SELECT'}</div>
                            </div>
                        `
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
                    c.classList.remove("active");
                    const badge = c.querySelector(".card-badge");
                    if (badge) badge.textContent = "SELECT";
                });
                card.classList.add("active");
                const badge = card.querySelector(".card-badge");
                if (badge) badge.textContent = "EQUIPPED";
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
                    c.classList.remove("active");
                    const badge = c.querySelector(".card-badge");
                    if (badge) badge.textContent = "SELECT";
                });
                card.classList.add("active");
                const badge = card.querySelector(".card-badge");
                if (badge) badge.textContent = "EQUIPPED";
            }
        });
    });
}
