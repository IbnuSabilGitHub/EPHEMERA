/**
 * Render the Skill Tree & Upgrades Tab Content.
 * Demonstrates spell tree progression, skill points, and upgrade slots.
 * @returns {string} HTML content
 */
export function renderSkillTreeTab() {
    const SPELLS = [
        { key: "1", name: "Frost Sweep", type: "Radial Shockwave", level: "Lv. 3", status: "unlocked", icon: "❄️", desc: "Sweeps away surface snow and creates an expanding shockwave." },
        { key: "2", name: "Glacial Shards", type: "Homing Projectiles", level: "Lv. 2", status: "unlocked", icon: "💎", desc: "Launches sharp ice fragments that pierce and impact terrain." },
        { key: "3", name: "Frost Bloom", type: "Domain Expansion", level: "Lv. 2", status: "unlocked", icon: "🌸", desc: "Freezes surrounding ground into smooth, reflective ice rink." },
        { key: "4", name: "Crystallize", type: "Cryo Monolith", level: "Lv. 1", status: "unlocked", icon: "🏰", desc: "Raises towering crystalline ice pillars directly from the permafrost." },
        { key: "5", name: "Vortex", type: "Snow Whirlwind", level: "Lv. 1", status: "unlocked", icon: "🌪️", desc: "Pulls airborne snow particles into a localized vortex field." },
        { key: "6", name: "Glacial Ribbon", type: "Stream Channel", level: "Lv. 4", status: "unlocked", icon: "🌊", desc: "Channels a continuous high-speed stream of melted ice water." },
    ];

    return `
        <div class="menu-tab-pane" id="tab-skills">
            <div class="skills-overview">
                <div class="skill-points-banner">
                    <div class="sp-info">
                        <span class="sp-label">AVAILABLE SKILL POINTS</span>
                        <span class="sp-value">4 SP</span>
                    </div>
                    <div class="sp-hint">Earn SP by reaching speed milestones and exploring the snow mountain</div>
                </div>

                <h3 class="section-title" style="margin-top: 1.5rem;"><span class="title-icon">⚡</span> Elemental Spell Mastery</h3>
                <div class="spell-grid">
                    ${SPELLS.map(
                        (sp) => `
                        <div class="spell-card ${sp.status}">
                            <div class="spell-header">
                                <span class="spell-key">KEY [ ${sp.key} ]</span>
                                <span class="spell-level">${sp.level}</span>
                            </div>
                            <div class="spell-body">
                                <div class="spell-icon">${sp.icon}</div>
                                <div class="spell-title">${sp.name}</div>
                                <div class="spell-type">${sp.type}</div>
                                <div class="spell-desc">${sp.desc}</div>
                            </div>
                            <div class="spell-footer">
                                <button class="btn-upgrade-spell" data-spell="${sp.key}">UPGRADE (1 SP)</button>
                            </div>
                        </div>
                    `
                    ).join("")}
                </div>

                <div class="passive-nodes-section" style="margin-top: 2rem;">
                    <h3 class="section-title"><span class="title-icon">📜</span> Passive Perks & Affinity</h3>
                    <div class="passive-grid">
                        <div class="passive-card active">
                            <div class="passive-icon">🛹</div>
                            <div class="passive-info">
                                <div class="passive-title">Deep Carving</div>
                                <div class="passive-desc">+25% snow displacement & carving depth while surfing</div>
                            </div>
                            <div class="passive-status">MAX</div>
                        </div>
                        <div class="passive-card active">
                            <div class="passive-icon">💨</div>
                            <div class="passive-info">
                                <div class="passive-title">Sublimation Velocity</div>
                                <div class="passive-desc">+15% top speed sprint momentum on powder snow</div>
                            </div>
                            <div class="passive-status">RANK 2/3</div>
                        </div>
                        <div class="passive-card locked">
                            <div class="passive-icon">🔒</div>
                            <div class="passive-info">
                                <div class="passive-title">Permafrost Armor</div>
                                <div class="passive-desc">Reduces impact shock when landing from extreme drops</div>
                            </div>
                            <div class="passive-status">LOCKED (Req. Lv 5)</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

/**
 * Bind spell upgrade buttons.
 * @param {HTMLElement} container
 */
export function bindSkillTreeTab(container) {
    const btns = container.querySelectorAll(".btn-upgrade-spell");
    btns.forEach((btn) => {
        btn.addEventListener("click", () => {
            btn.textContent = "UPGRADED!";
            btn.classList.add("upgraded");
            btn.disabled = true;
        });
    });
}
