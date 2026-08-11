import { S, set, applyPreset } from "../../core/settings.js";

/**
 * Render the Graphics & Audio Settings Tab Content.
 * @returns {string} HTML content string
 */
export function renderSettingsTab() {
    return `
        <div class="menu-tab-pane active" id="tab-settings">
            <div class="settings-grid">
                <div class="settings-section">
                    <h3 class="section-title"><span class="title-icon">⚡</span> Quality Presets</h3>
                    <div class="preset-buttons">
                        <button class="btn-preset ${S.preset === 'ultra' ? 'active' : ''}" data-preset="ultra">ULTRA</button>
                        <button class="btn-preset ${S.preset === 'high' ? 'active' : ''}" data-preset="high">HIGH</button>
                        <button class="btn-preset ${S.preset === 'balanced' ? 'active' : ''}" data-preset="balanced">BALANCED</button>
                    </div>
                </div>

                <div class="settings-section">
                    <h3 class="section-title"><span class="title-icon">🖥️</span> Display & Rendering</h3>
                    <div class="setting-row">
                        <label>Resolution Scale <span>(${Math.round(S.resolutionScale * 100)}%)</span></label>
                        <input type="range" class="slider-input" id="setting-resScale" min="0.5" max="1.5" step="0.05" value="${S.resolutionScale}">
                    </div>

                    <div class="setting-row-toggle">
                        <div class="toggle-info">
                            <span class="toggle-label">Temporal Anti-Aliasing (TAA)</span>
                            <span class="toggle-desc">Smooths geometric edges across frames</span>
                        </div>
                        <input type="checkbox" class="toggle-checkbox" id="setting-taa" ${S.taa ? 'checked' : ''}>
                    </div>

                    <div class="setting-row-toggle">
                        <div class="toggle-info">
                            <span class="toggle-label">Depth of Field (DOF)</span>
                            <span class="toggle-desc">Cinematic focal blurring for distant landscape</span>
                        </div>
                        <input type="checkbox" class="toggle-checkbox" id="setting-dof" ${S.dof ? 'checked' : ''}>
                    </div>

                    <div class="setting-row-toggle">
                        <div class="toggle-info">
                            <span class="toggle-label">Bloom & Glint</span>
                            <span class="toggle-desc">High dynamic range lighting glow on snow</span>
                        </div>
                        <input type="checkbox" class="toggle-checkbox" id="setting-bloom" ${S.bloom ? 'checked' : ''}>
                    </div>
                </div>

                <div class="settings-section">
                    <h3 class="section-title"><span class="title-icon">🔊</span> Audio Volumes</h3>
                    <div class="setting-row">
                        <label>Master Volume <span>(100%)</span></label>
                        <input type="range" class="slider-input" id="setting-masterAudio" min="0" max="1" step="0.05" value="1.0">
                    </div>
                    <div class="setting-row">
                        <label>Ambient Snow Wind <span>(80%)</span></label>
                        <input type="range" class="slider-input" id="setting-windAudio" min="0" max="1" step="0.05" value="0.8">
                    </div>
                    <div class="setting-row">
                        <label>Spell & SFX Effects <span>(100%)</span></label>
                        <input type="range" class="slider-input" id="setting-sfxAudio" min="0" max="1" step="0.05" value="1.0">
                    </div>
                </div>
            </div>
        </div>
    `;
}

/**
 * Bind event handlers for the settings tab.
 * @param {HTMLElement} container
 */
export function bindSettingsTab(container) {
    // Preset buttons
    const presetBtns = container.querySelectorAll(".btn-preset");
    presetBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            const presetName = btn.dataset.preset;
            if (presetName) {
                applyPreset(presetName);
                presetBtns.forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                // Update slider state
                const resInput = /** @type {HTMLInputElement} */ (container.querySelector("#setting-resScale"));
                if (resInput) resInput.value = String(S.resolutionScale);
            }
        });
    });

    // Slider resolution scale
    const resSlider = /** @type {HTMLInputElement} */ (container.querySelector("#setting-resScale"));
    if (resSlider) {
        resSlider.addEventListener("input", (e) => {
            const val = parseFloat(/** @type {HTMLInputElement} */ (e.target).value);
            set("resolutionScale", val);
            const label = resSlider.parentElement?.querySelector("span");
            if (label) label.textContent = `(${Math.round(val * 100)}%)`;
        });
    }

    // Toggles
    const taaToggle = /** @type {HTMLInputElement} */ (container.querySelector("#setting-taa"));
    if (taaToggle) taaToggle.addEventListener("change", (e) => set("taa", e.target.checked));

    const dofToggle = /** @type {HTMLInputElement} */ (container.querySelector("#setting-dof"));
    if (dofToggle) dofToggle.addEventListener("change", (e) => set("dof", e.target.checked));

    const bloomToggle = /** @type {HTMLInputElement} */ (container.querySelector("#setting-bloom"));
    if (bloomToggle) bloomToggle.addEventListener("change", (e) => set("bloom", e.target.checked));
}
