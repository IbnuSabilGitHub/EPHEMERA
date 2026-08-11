/**
 * Render the Skill Tree & Upgrades Tab Content.
 * Demonstrates spell tree progression, skill points, and upgrade slots.
 * @returns {string} HTML content
 */
export function renderSkillTreeTab() {
    const SPELLS = [
        { key: "1", name: "Frost Sweep", type: "Radial Shockwave", level: "Lv. 3", desc: "Sweeps away surface snow and creates an expanding shockwave." },
        { key: "2", name: "Glacial Shards", type: "Homing Projectiles", level: "Lv. 2", desc: "Launches sharp ice fragments that pierce and impact terrain." },
        { key: "3", name: "Frost Bloom", type: "Domain Expansion", level: "Lv. 2", desc: "Freezes surrounding ground into smooth, reflective ice rink." },
        { key: "4", name: "Crystallize", type: "Cryo Monolith", level: "Lv. 1", desc: "Raises towering crystalline ice pillars directly from the permafrost." },
        { key: "5", name: "Vortex", type: "Snow Whirlwind", level: "Lv. 1", desc: "Pulls airborne snow particles into a localized vortex field." },
        { key: "6", name: "Glacial Ribbon", type: "Stream Channel", level: "Lv. 4", desc: "Channels a continuous high-speed stream of melted ice water." },
    ];

    return `
        <div class="menu-tab-pane hidden" id="tab-skills">
            <div class="flex flex-col gap-10">
                
                <!-- SP Banner -->
                <div class="flex justify-between items-end border-b border-sky-400 pb-3">
                    <div class="flex flex-col">
                        <span class="text-[10px] font-mono tracking-[0.3em] text-white/50 uppercase">Neural Connection</span>
                        <span class="text-[32px] font-serif font-light tracking-[0.1em] text-sky-400 mt-1 leading-none drop-shadow-[0_0_15px_rgba(56,189,248,0.4)]">4 SP</span>
                    </div>
                    <div class="text-[9px] font-mono tracking-[0.1em] text-white/30 uppercase max-w-[200px] text-right leading-relaxed">Earn SP by exploring the cryo environment</div>
                </div>

                <!-- Spells -->
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">01. Elemental Spells</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-px bg-white/10 border border-white/10">
                        ${SPELLS.map(sp => `
                        <div class="bg-[#030508] p-6 flex flex-col justify-between group hover:bg-white/[0.02] transition-colors">
                            <div class="flex justify-between text-[9px] font-mono tracking-[0.2em] text-sky-400 mb-8 uppercase">
                                <span>SYS.${sp.key}</span>
                                <span>[${sp.level}]</span>
                            </div>
                            <div class="flex flex-col mb-8">
                                <div class="text-[14px] font-mono tracking-[0.15em] text-white mb-1 uppercase">${sp.name}</div>
                                <div class="text-[9px] font-sans tracking-[0.1em] text-white/40 mb-4 uppercase">${sp.type}</div>
                                <div class="text-[11px] font-sans text-white/50 leading-relaxed min-h-[36px]">${sp.desc}</div>
                            </div>
                            <button class="w-full bg-transparent border border-white/20 text-white/70 py-3.5 text-[10px] font-mono tracking-[0.2em] cursor-pointer transition-all hover:border-sky-400 hover:text-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400 btn-upgrade-spell uppercase" data-spell="${sp.key}">
                                Upgrade / 1 SP
                            </button>
                        </div>
                        `).join("")}
                    </div>
                </div>

                <!-- Passives -->
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">02. Passive Affinity</h3>
                    <div class="flex flex-col">
                        <div class="flex justify-between items-center py-5 border-b border-white/5 group">
                            <div class="flex flex-col">
                                <div class="text-[12px] font-mono tracking-[0.15em] text-white uppercase">Deep Carving</div>
                                <div class="text-[11px] font-sans text-white/40 mt-1.5">+25% snow displacement & carving depth</div>
                            </div>
                            <div class="text-[9px] font-mono tracking-[0.2em] text-sky-400 border border-sky-400/40 bg-sky-400/5 px-3 py-1.5 uppercase">MAX</div>
                        </div>
                        <div class="flex justify-between items-center py-5 border-b border-white/5 group">
                            <div class="flex flex-col">
                                <div class="text-[12px] font-mono tracking-[0.15em] text-white uppercase">Sublimation Velocity</div>
                                <div class="text-[11px] font-sans text-white/40 mt-1.5">+15% top speed sprint momentum on powder</div>
                            </div>
                            <div class="text-[9px] font-mono tracking-[0.2em] text-white/70 border border-white/20 px-3 py-1.5 uppercase">RANK 2/3</div>
                        </div>
                        <div class="flex justify-between items-center py-5 border-b border-white/5 opacity-40">
                            <div class="flex flex-col">
                                <div class="text-[12px] font-mono tracking-[0.15em] text-white uppercase">Permafrost Armor</div>
                                <div class="text-[11px] font-sans text-white/40 mt-1.5">Reduces impact shock from extreme drops</div>
                            </div>
                            <div class="text-[9px] font-mono tracking-[0.2em] text-white/40 border border-white/10 px-3 py-1.5 uppercase">LOCKED</div>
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
            btn.textContent = "UPGRADED";
            btn.classList.remove("border-white/20", "text-white/70", "hover:border-sky-400", "hover:text-sky-400");
            btn.classList.add("border-sky-400", "text-sky-400", "bg-sky-400/10");
            btn.disabled = true;
        });
    });
}

