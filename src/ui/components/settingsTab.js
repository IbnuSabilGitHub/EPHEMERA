import { S, set, applyPreset, onChange } from "../../core/settings.js";
import { el } from "../elements/dom.js";
import { Slider } from "../elements/Slider.js";
import { Toggle } from "../elements/Toggle.js";
import { ButtonPreset } from "../elements/Button.js";

let _onSFXVolumeChange = null;

export function setSFXVolumeCallback(cb) {
    _onSFXVolumeChange = cb;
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

    // --- Controls ---
    const controlsList = [
        { key: 'W A S D', desc: 'Bergerak' },
        { key: 'Shift', desc: 'Sprint' },
        { key: '1, 3 – 6', desc: 'Spell (Radial/Domain)' },
        { key: '2', desc: 'Mode Glacial Shards' },
        { key: 'LMB', desc: 'Pancar Ribbon / Tembak Shards' },
        { key: 'Space', desc: 'Lompat' },
        { key: 'RMB', desc: 'Snow Surf' },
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
        el('h3', { class: 'text-[10px] font-mono tracking-[0.3em] text-white/40 uppercase border-b border-white/10 pb-2' }, '04. Game Controls'),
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
