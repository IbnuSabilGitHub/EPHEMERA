/**
 * @module settingsTab — Settings tab: quality presets, audio volume, and graphics controls.
 */
import { S, set, applyPreset, onChange } from "../../core/settings.js";
import { el, Slider, Toggle, ButtonPreset, ButtonMenu } from "../elements/index.js";

let _onSFXVolumeChange = null;
let _onRebakeLake = null;

export function setSFXVolumeCallback(cb) {
    _onSFXVolumeChange = cb;
}

export function setRebakeLakeCallback(cb) {
    _onRebakeLake = cb;
}

/**
 * Render the Graphics & Audio Settings Tab Content.
 * @returns {HTMLElement} The settings tab element
 */
export function createSettingsTab() {
    const container = el('div', { class: 'flex flex-col gap-10' });

    // --- Presets ---
    const presetContainer = el('div', { class: 'flex border border-white/10 bg-black/20' });
    const presets = ['ultra', 'high', 'balanced'];
    const presetBtns = {};

    const updatePresets = (activePreset) => {
        Object.keys(presetBtns).forEach(p => {
            const btn = presetBtns[p];
            if (p === activePreset) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });
    };

    presets.forEach(p => {
        const btn = ButtonPreset(p.toUpperCase(), S.preset === p, () => {
            applyPreset(p);
            updatePresets(p);
        });
        presetBtns[p] = btn;
        presetContainer.appendChild(btn);
    });

    const presetSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '01. Config Presets'),
        presetContainer
    );
    container.appendChild(presetSection);

    // --- Display ---
    const resSlider = Slider('RESOLUTION_SCALE', S, 'resolutionScale', {
        min: 0.5, max: 1.5, step: 0.05,
        formatVal: v => `[${Math.round(v * 100)}%]`
    }, (val) => set('resolutionScale', val));

    const taaToggle = Toggle('TEMPORAL_AA', S, 'taa', (val) => set('taa', val));
    const dofToggle = Toggle('DEPTH_OF_FIELD', S, 'dof', (val) => set('dof', val));
    const bloomToggle = Toggle('BLOOM_GLINT', S, 'bloom', (val) => set('bloom', val));

    const displaySection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '02. Rendering Pipeline'),
        el('div', { class: 'py-2 border-b border-white/5 pb-6' }, resSlider),
        taaToggle, dofToggle, bloomToggle
    );
    container.appendChild(displaySection);

    // --- Audio ---
    if (typeof S.masterAudio === 'undefined') S.masterAudio = 1.0;
    if (typeof S.windAudio === 'undefined') S.windAudio = 0.8;
    if (typeof S.sfxAudio === 'undefined') S.sfxAudio = 1.0;

    const masterSlider = Slider('MASTER_VOL', S, 'masterAudio', {
        min: 0, max: 1, step: 0.05,
        formatVal: v => `[${Math.round(v * 100)}%]`
    }, (val) => set('masterAudio', val));
    
    const windSlider = Slider('AMBIENT_WIND', S, 'windAudio', {
        min: 0, max: 1, step: 0.05,
        formatVal: v => `[${Math.round(v * 100)}%]`
    }, (val) => set('windAudio', val));

    const sfxSlider = Slider('SPELL_SFX', S, 'sfxAudio', {
        min: 0, max: 1, step: 0.05,
        formatVal: v => `[${Math.round(v * 100)}%]`
    }, (val) => {
        set('sfxAudio', val);
        if (_onSFXVolumeChange) _onSFXVolumeChange(val);
    });

    const audioSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '03. Audio Volumes'),
        el('div', { class: 'py-2' }, masterSlider),
        el('div', { class: 'py-2' }, windSlider),
        el('div', { class: 'py-2' }, sfxSlider)
    );
    container.appendChild(audioSection);

    // --- Aurora Silk (Booster VFX) ---
    const auroraAlwaysToggle = Toggle('AURORA_ALWAYS_ON', S, 'auroraAlwaysOn', (val) => set('auroraAlwaysOn', val));
    
    // Palette Selector Buttons
    const palContainer = el('div', { class: 'flex border border-white/10 bg-black/20 my-2' });
    const palettes = ['Borealis', 'Twilight', 'Ember', 'Spectrum'];
    const palBtns = {};
    const updatePalettes = (activePal) => {
        Object.keys(palBtns).forEach(p => {
            if (p.toLowerCase() === (activePal || '').toLowerCase()) {
                palBtns[p].classList.add('active');
            } else {
                palBtns[p].classList.remove('active');
            }
        });
    };

    palettes.forEach(p => {
        const btn = ButtonPreset(p.toUpperCase(), (S.auroraPalette || 'Borealis').toLowerCase() === p.toLowerCase(), () => {
            set('auroraPalette', p);
            updatePalettes(p);
        });
        palBtns[p] = btn;
        palContainer.appendChild(btn);
    });

    const heightSlider = Slider('CURTAIN_HEIGHT', S, 'auroraHeight', {
        min: 0.2, max: 3.0, step: 0.05,
        formatVal: v => `[${v.toFixed(2)}m]`
    }, (val) => set('auroraHeight', val));

    const waveSlider = Slider('BILLOW_WAVE', S, 'auroraWave', {
        min: 0.0, max: 1.5, step: 0.05,
        formatVal: v => `[${v.toFixed(2)}]`
    }, (val) => set('auroraWave', val));

    const flowSlider = Slider('FLOW_SPEED', S, 'auroraFlow', {
        min: 0.0, max: 3.0, step: 0.05,
        formatVal: v => `[${v.toFixed(2)}]`
    }, (val) => set('auroraFlow', val));

    const raysSlider = Slider('RAY_STREAKS', S, 'auroraRays', {
        min: 0.0, max: 1.0, step: 0.01,
        formatVal: v => `[${v.toFixed(2)}]`
    }, (val) => set('auroraRays', val));

    const brightSlider = Slider('BRIGHTNESS', S, 'auroraBrightness', {
        min: 0.2, max: 3.5, step: 0.05,
        formatVal: v => `[${v.toFixed(2)}]`
    }, (val) => set('auroraBrightness', val));

    const motesSlider = Slider('STAR_MOTES', S, 'auroraSparkles', {
        min: 0, max: 240, step: 10,
        formatVal: v => `[${Math.round(v)}]`
    }, (val) => set('auroraSparkles', val));

    const spillSlider = Slider('LIGHT_SPILL', S, 'auroraLightSpill', {
        min: 0.0, max: 8.0, step: 0.05,
        formatVal: v => `[${v.toFixed(2)}]`
    }, (val) => set('auroraLightSpill', val));

    const durSlider = Slider('TRAIL_DURATION', S, 'auroraTrailDuration', {
        min: 2.0, max: 20.0, step: 0.5,
        formatVal: v => `[${v.toFixed(1)}s]`
    }, (val) => set('auroraTrailDuration', val));

    const auroraSection = el('div', { class: 'flex flex-col gap-3' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '04. Aurora Silk (Booster VFX)'),
        auroraAlwaysToggle,
        el('div', { class: 'flex flex-col gap-1 my-1' },
            el('span', { class: 'text-[9px] font-mono text-white/40 uppercase tracking-widest' }, 'COLOR_PALETTE'),
            palContainer
        ),
        el('div', { class: 'py-1' }, heightSlider),
        el('div', { class: 'py-1' }, waveSlider),
        el('div', { class: 'py-1' }, flowSlider),
        el('div', { class: 'py-1' }, raysSlider),
        el('div', { class: 'py-1' }, brightSlider),
        el('div', { class: 'py-1' }, motesSlider),
        el('div', { class: 'py-1' }, spillSlider),
        el('div', { class: 'py-1' }, durSlider)
    );
    container.appendChild(auroraSection);

    // --- Frozen Lake Topography ---
    let _lakeRebakeTimer = null;
    const debouncedRebakeLake = () => {
        if (_lakeRebakeTimer) clearTimeout(_lakeRebakeTimer);
        _lakeRebakeTimer = setTimeout(async () => {
            _lakeRebakeTimer = null;
            if (_onRebakeLake) await _onRebakeLake();
        }, 160);
    };

    const lakeToggle = Toggle('LAKE_ENABLED', S, 'enableLake', async (val) => {
        set('enableLake', val);
        if (_lakeRebakeTimer) clearTimeout(_lakeRebakeTimer);
        if (_onRebakeLake) await _onRebakeLake();
    });

    const lakeRadiusSlider = Slider('LAKE_RADIUS', S, 'lakeRadius', {
        min: 25.0, max: 120.0, step: 2.5,
        formatVal: v => `[${Math.round(v)}m]`
    }, (val) => {
        set('lakeRadius', val);
        debouncedRebakeLake();
    });

    const lobesSlider = Slider('LOBES_COUNT', S, 'lakeShapeFreq', {
        min: 1.0, max: 8.0, step: 1.0,
        formatVal: v => `[${Math.round(v)}]`
    }, (val) => {
        set('lakeShapeFreq', val);
        debouncedRebakeLake();
    });

    const irregularitySlider = Slider('IRREGULARITY', S, 'lakeShapeAmp', {
        min: 0.0, max: 0.45, step: 0.01,
        formatVal: v => `[${(v * 100).toFixed(0)}%]`
    }, (val) => {
        set('lakeShapeAmp', val);
        debouncedRebakeLake();
    });

    const btnRandomizeLake = ButtonMenu('🎲 RANDOMIZE LAKE SHAPE', async () => {
        set('lakeSeed', Math.random() * 20.0);
        if (_lakeRebakeTimer) clearTimeout(_lakeRebakeTimer);
        if (_onRebakeLake) await _onRebakeLake();
    }, 'w-full text-xs py-2 mt-2 bg-sky-500/20 border border-sky-400/30 hover:bg-sky-500/40 text-sky-200');

    const lakeSection = el('div', { class: 'flex flex-col gap-3' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '05. Frozen Lake Topography'),
        lakeToggle,
        el('div', { class: 'py-1' }, lakeRadiusSlider),
        el('div', { class: 'py-1' }, lobesSlider),
        el('div', { class: 'py-1' }, irregularitySlider),
        btnRandomizeLake
    );
    container.appendChild(lakeSection);

    // --- Controls ---
    const controlsList = [
        { key: 'W A S D', desc: 'Bergerak (Shift = Lari Cepat)' },
        { key: 'RMB / LMB', desc: 'Snow Surf' },
        { key: 'Hold (Shift + W + LMB)', desc: 'Jet Turbo Booster (Saat Surf)' },
        { key: '1, 3 – 6', desc: 'Spell (Radial/Domain)' },
        { key: '2', desc: 'Mode Glacial Shards' },
        { key: 'LMB', desc: 'Pancar Ribbon / Tembak Shards' },
        { key: 'Space', desc: 'Lompat' },
        { key: 'H', desc: 'Toggle HUD' },
        { key: 'F1 / `', desc: 'Overlay Debug' }
    ];

    const controlRows = controlsList.map(c => 
        el('div', { class: 'flex justify-between py-1.5 border-b border-white/5' },
            el('span', { class: 'text-sky-400 font-mono tracking-[0.1em] uppercase' }, c.key),
            el('span', { class: 'text-white/70 font-sans text-[10px] uppercase tracking-[0.1em] text-right' }, c.desc)
        )
    );

    const controlsSection = el('div', { class: 'flex flex-col gap-4' },
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '06. Game Controls'),
        el('div', { class: 'flex flex-col gap-1 py-2' }, ...controlRows)
    );
    container.appendChild(controlsSection);

    onChange('preset', (preset) => {
        updatePresets(preset);
    });

    onChange('resolutionScale', (val) => {
        const input = resSlider.querySelector('input');
        if (input) input.value = val;
        const valDisp = resSlider.querySelector(`#val-resolutionScale`);
        if (valDisp) valDisp.textContent = `[${Math.round(val * 100)}%]`;
    });

    onChange('taa', (val) => {
        const box = taaToggle.querySelector('.toggle-base');
        if (box) {
            if (val) box.classList.add('on');
            else box.classList.remove('on');
            box.setAttribute('aria-checked', val.toString());
        }
    });

    onChange('dof', (val) => {
        const box = dofToggle.querySelector('.toggle-base');
        if (box) {
            if (val) box.classList.add('on');
            else box.classList.remove('on');
            box.setAttribute('aria-checked', val.toString());
        }
    });

    onChange('bloom', (val) => {
        const box = bloomToggle.querySelector('.toggle-base');
        if (box) {
            if (val) box.classList.add('on');
            else box.classList.remove('on');
            box.setAttribute('aria-checked', val.toString());
        }
    });

    onChange('masterAudio', (val) => {
        const input = masterSlider.querySelector('input');
        if (input) input.value = val;
        const valDisp = masterSlider.querySelector(`#val-masterAudio`);
        if (valDisp) valDisp.textContent = `[${Math.round(val * 100)}%]`;
    });

    onChange('windAudio', (val) => {
        const input = windSlider.querySelector('input');
        if (input) input.value = val;
        const valDisp = windSlider.querySelector(`#val-windAudio`);
        if (valDisp) valDisp.textContent = `[${Math.round(val * 100)}%]`;
    });

    onChange('sfxAudio', (val) => {
        const input = sfxSlider.querySelector('input');
        if (input) input.value = val;
        const valDisp = sfxSlider.querySelector(`#val-sfxAudio`);
        if (valDisp) valDisp.textContent = `[${Math.round(val * 100)}%]`;
    });

    return container;
}
