import { S, set, applyPreset } from "../../core/settings.js";

let _onSFXVolumeChange = null;

export function setSFXVolumeCallback(cb) {
    _onSFXVolumeChange = cb;
}

/**
 * Render the Graphics & Audio Settings Tab Content.
 * @returns {string} HTML content string
 */
export function renderSettingsTab() {
    const isPreset = (p) => S.preset === p;
    const activePresetClass = 'bg-white/10 text-white font-semibold';
    const inactivePresetClass = 'bg-transparent text-white/40 hover:bg-white/5 hover:text-white/80';

    const renderToggle = (id, label, desc, isActive) => `
        <button class="group flex justify-between items-center py-4 border-b border-white/5 cursor-pointer text-left focus:outline-none" id="${id}">
            <div class="flex flex-col">
                <span class="text-[11px] font-mono tracking-[0.2em] text-white transition-colors group-hover:text-sky-300 group-focus:text-sky-300">${label}</span>
                <span class="text-[10px] font-sans text-white/40 mt-1.5">${desc}</span>
            </div>
            <div class="w-4 h-4 border flex items-center justify-center transition-all ${isActive ? 'bg-sky-400 border-sky-400' : 'bg-transparent border-white/30'} toggle-box">
                <span class="text-[#030508] text-[8px] ${isActive ? 'opacity-100' : 'opacity-0'} toggle-mark">■</span>
            </div>
        </button>
    `;

    return `
        <div class="menu-tab-pane active" id="tab-settings">
            <div class="flex flex-col gap-10">
                
                <!-- Presets -->
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">01. Config Presets</h3>
                    <div class="flex border border-white/10 bg-black/20">
                        <button class="flex-1 py-4 px-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-200 border-r border-white/10 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-white/50 ${isPreset('ultra') ? activePresetClass : inactivePresetClass}" data-preset="ultra">ULTRA</button>
                        <button class="flex-1 py-4 px-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-200 border-r border-white/10 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-white/50 ${isPreset('high') ? activePresetClass : inactivePresetClass}" data-preset="high">HIGH</button>
                        <button class="flex-1 py-4 px-4 text-[11px] font-mono tracking-[0.2em] cursor-pointer transition-all duration-200 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-white/50 ${isPreset('balanced') ? activePresetClass : inactivePresetClass}" data-preset="balanced">BALANCED</button>
                    </div>
                </div>

                <!-- Display -->
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">02. Rendering Pipeline</h3>
                    
                    <div class="flex flex-col gap-4 py-2 border-b border-white/5 pb-6">
                        <label class="flex justify-between items-center text-[11px] font-mono tracking-[0.2em] text-white/80 select-none">
                            <span>RESOLUTION_SCALE</span>
                            <span class="text-sky-400 font-semibold" id="res-val-label">[${Math.round(S.resolutionScale * 100)}%]</span>
                        </label>
                        <input type="range" class="w-full h-[1px] bg-white/20 appearance-none outline-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-1.5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:bg-sky-400 [&::-webkit-slider-thumb]:cursor-pointer focus:ring-2 focus:ring-sky-400/50" id="setting-resScale" min="0.5" max="1.5" step="0.05" value="${S.resolutionScale}">
                    </div>

                    ${renderToggle("setting-taa", "TEMPORAL_AA", "Smooths geometric edges across frames", S.taa)}
                    ${renderToggle("setting-dof", "DEPTH_OF_FIELD", "Cinematic focal blurring for distant landscape", S.dof)}
                    ${renderToggle("setting-bloom", "BLOOM_GLINT", "High dynamic range lighting glow on snow", S.bloom)}
                </div>

                <!-- Audio -->
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">03. Audio Volumes</h3>
                    
                    <div class="flex flex-col gap-4 py-2">
                        <label class="flex justify-between items-center text-[11px] font-mono tracking-[0.2em] text-white/80 select-none">
                            <span>MASTER_VOL</span>
                            <span class="text-sky-400 font-semibold" id="audio-master-label">[100%]</span>
                        </label>
                        <input type="range" class="w-full h-[1px] bg-white/20 appearance-none outline-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-1.5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:bg-sky-400 [&::-webkit-slider-thumb]:cursor-pointer focus:ring-2 focus:ring-sky-400/50" id="setting-masterAudio" min="0" max="1" step="0.05" value="1.0">
                    </div>
                    <div class="flex flex-col gap-4 py-2">
                        <label class="flex justify-between items-center text-[11px] font-mono tracking-[0.2em] text-white/80 select-none">
                            <span>AMBIENT_WIND</span>
                            <span class="text-sky-400 font-semibold" id="audio-wind-label">[80%]</span>
                        </label>
                        <input type="range" class="w-full h-[1px] bg-white/20 appearance-none outline-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-1.5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:bg-sky-400 [&::-webkit-slider-thumb]:cursor-pointer focus:ring-2 focus:ring-sky-400/50" id="setting-windAudio" min="0" max="1" step="0.05" value="0.8">
                    </div>
                    <div class="flex flex-col gap-4 py-2">
                        <label class="flex justify-between items-center text-[11px] font-mono tracking-[0.2em] text-white/80 select-none">
                            <span>SPELL_SFX</span>
                            <span class="text-sky-400 font-semibold" id="audio-sfx-label">[100%]</span>
                        </label>
                        <input type="range" class="w-full h-[1px] bg-white/20 appearance-none outline-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-1.5 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:bg-sky-400 [&::-webkit-slider-thumb]:cursor-pointer focus:ring-2 focus:ring-sky-400/50" id="setting-sfxAudio" min="0" max="1" step="0.05" value="1.0">
                    </div>
                </div>

                <!-- Controls -->
                <div class="flex flex-col gap-4">
                    <h3 class="text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2">04. Game Controls</h3>
                    
                    <div class="flex flex-col gap-1 py-2">
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">W A S D</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Bergerak</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">Shift</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Sprint</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">1, 3 – 6</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Spell</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">LMB</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Ribbon</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">Space</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Lompat</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">RMB</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Snow Surf</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">H</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Toggle HUD</span></div>
                        <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-sky-400 font-mono tracking-[0.1em] uppercase">F1 / \`</span><span class="text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right">Overlay Debug</span></div>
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
    const presetBtns = container.querySelectorAll("[data-preset]");
    presetBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
            const presetName = btn.dataset.preset;
            if (presetName) {
                applyPreset(presetName);
                
                presetBtns.forEach((b) => {
                    b.classList.remove("bg-white/10", "text-white", "font-semibold");
                    b.classList.add("bg-transparent", "text-white/40");
                });

                btn.classList.add("bg-white/10", "text-white", "font-semibold");
                btn.classList.remove("bg-transparent", "text-white/40");

                // Update slider state
                const resInput = /** @type {HTMLInputElement} */ (container.querySelector("#setting-resScale"));
                if (resInput) {
                    resInput.value = String(S.resolutionScale);
                    const label = container.querySelector("#res-val-label");
                    if (label) label.textContent = `[${Math.round(S.resolutionScale * 100)}%]`;
                }

                // Update toggles state
                updateToggleUI("setting-taa", S.taa);
                updateToggleUI("setting-dof", S.dof);
                updateToggleUI("setting-bloom", S.bloom);
            }
        });
    });

    const updateToggleUI = (id, isActive) => {
        const btn = container.querySelector(`#${id}`);
        if (!btn) return;
        const box = btn.querySelector(".toggle-box");
        const mark = btn.querySelector(".toggle-mark");
        if (isActive) {
            box.classList.add("bg-sky-400", "border-sky-400");
            box.classList.remove("bg-transparent", "border-white/30");
            mark.classList.add("opacity-100");
            mark.classList.remove("opacity-0");
        } else {
            box.classList.add("bg-transparent", "border-white/30");
            box.classList.remove("bg-sky-400", "border-sky-400");
            mark.classList.add("opacity-0");
            mark.classList.remove("opacity-100");
        }
    };

    // Slider resolution scale
    const resSlider = /** @type {HTMLInputElement} */ (container.querySelector("#setting-resScale"));
    if (resSlider) {
        resSlider.addEventListener("input", (e) => {
            const val = parseFloat(/** @type {HTMLInputElement} */ (e.target).value);
            set("resolutionScale", val);
            const label = container.querySelector("#res-val-label");
            if (label) label.textContent = `[${Math.round(val * 100)}%]`;
        });
    }

    const bindAudioSlider = (id, labelId, onChange) => {
        const slider = /** @type {HTMLInputElement} */ (container.querySelector(`#${id}`));
        if (slider) {
            slider.addEventListener("input", (e) => {
                const val = parseFloat(/** @type {HTMLInputElement} */ (e.target).value);
                const label = container.querySelector(`#${labelId}`);
                if (label) label.textContent = `[${Math.round(val * 100)}%]`;
                if (onChange) onChange(val);
            });
        }
    };
    bindAudioSlider("setting-masterAudio", "audio-master-label");
    bindAudioSlider("setting-windAudio", "audio-wind-label");
    bindAudioSlider("setting-sfxAudio", "audio-sfx-label", (val) => {
        if (_onSFXVolumeChange) _onSFXVolumeChange(val);
    });

    // Toggles
    const bindToggle = (id, key) => {
        const btn = container.querySelector(`#${id}`);
        if (!btn) return;
        btn.addEventListener("click", () => {
            const newVal = !S[key];
            set(key, newVal);
            updateToggleUI(id, newVal);
        });
    };

    bindToggle("setting-taa", "taa");
    bindToggle("setting-dof", "dof");
    bindToggle("setting-bloom", "bloom");
}

