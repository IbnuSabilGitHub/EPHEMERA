/**
 * Settings + performance overlay. Hidden by default, toggled with F1 / backtick.
 *
 * This is the only UI in the demo. It is built once from `SCHEMA`; the readouts
 * refresh on a 4 Hz timer rather than per frame, because formatting numbers into
 * strings 90 times a second is steady garbage for no benefit. The frame graph
 * redraws at 20 Hz — fast enough to watch a hitch appear, cheap enough to
 * ignore.
 */

import { S, SCHEMA, set, applyPreset } from "../core/settings.js";
import { stats, systemMs, FrameGraph, spikes, resetSpikes } from "../core/perf.js";
import { getMilestoneStates } from "../core/milestoneTracker.js";
import { setMusicVolume } from "../audio/music.js";
import { setSFXVolume } from "../audio/footstep.js";
import { setWindVolume } from "../audio/wind.js";
import { getProgress, saveAudioSettings } from "../core/progress.js";

const CSS = `
#ov {
  position: fixed; top: 0; right: 0; bottom: 0; z-index: 80;
  width: 336px; display: none;
  font: 400 11px/1.5 ui-monospace, "SF Mono", "Cascadia Mono", Menlo, monospace;
  color: #cddaea;
  background: rgba(8, 12, 19, 0.86);
  backdrop-filter: blur(18px) saturate(1.2);
  border-left: 1px solid rgba(143, 196, 232, 0.14);
  overflow-y: auto; overscroll-behavior: contain;
  padding: 14px 16px 40px;
}
#ov.show { display: block; }
#ov::-webkit-scrollbar { width: 8px; }
#ov::-webkit-scrollbar-thumb { background: rgba(143,196,232,0.16); border-radius: 4px; }

#ov h2 {
  font-size: 10px; font-weight: 500; letter-spacing: 0.22em; text-transform: uppercase;
  color: #6f8296; margin: 20px 0 8px; padding-bottom: 6px;
  border-bottom: 1px solid rgba(143, 196, 232, 0.10);
}
#ov h2:first-child { margin-top: 0; }

#ov .hdr {
  display: flex; align-items: baseline; justify-content: space-between;
  margin-bottom: 12px;
}
#ov .hdr b { font-size: 11px; font-weight: 600; letter-spacing: 0.3em; color: #e6eff8; }
#ov .hdr i { font-style: normal; font-size: 9px; letter-spacing: 0.14em; color: #55677a; }

#ov canvas { width: 100%; height: 66px; display: block;
  background: rgba(0,0,0,0.32); border: 1px solid rgba(143,196,232,0.10); border-radius: 3px; }

#ov .nums { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 10px; margin-top: 8px; }
#ov .num { display: flex; justify-content: space-between; }
#ov .num span:first-child { color: #6f8296; }
#ov .num span:last-child { font-variant-numeric: tabular-nums; color: #dbe6f2; }
#ov .num.warn span:last-child { color: #e8b04f; }
#ov .num.bad  span:last-child { color: #e8734f; }

#ov .row { display: flex; align-items: center; gap: 8px; margin: 5px 0; }
#ov .row > label { flex: 0 0 108px; color: #8fa3b8; cursor: default; }
#ov .row > .val { flex: 0 0 46px; text-align: right; font-variant-numeric: tabular-nums; color: #dbe6f2; }

#ov input[type=range] { flex: 1; -webkit-appearance: none; appearance: none;
  height: 2px; background: rgba(143,196,232,0.18); border-radius: 2px; outline: none; }
#ov input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none;
  width: 10px; height: 10px; border-radius: 50%; background: #8fc4e8; cursor: grab;
  box-shadow: 0 0 8px rgba(143,196,232,0.5); }
#ov input[type=range]::-webkit-slider-thumb:active { cursor: grabbing; background: #eaf4ff; }

#ov .tog { flex: 1; display: flex; align-items: center; justify-content: flex-end; }
#ov .sw { width: 26px; height: 14px; border-radius: 7px; background: rgba(143,196,232,0.16);
  position: relative; cursor: pointer; transition: background 140ms ease; }
#ov .sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px;
  border-radius: 50%; background: #7d8ea3; transition: transform 140ms cubic-bezier(0.4,0,0.2,1), background 140ms ease; }
#ov .sw.on { background: rgba(143,196,232,0.34); }
#ov .sw.on::after { transform: translateX(12px); background: #eaf4ff; }

#ov select { flex: 1; background: rgba(0,0,0,0.35); color: #dbe6f2;
  border: 1px solid rgba(143,196,232,0.16); border-radius: 3px; padding: 2px 5px;
  font: inherit; outline: none; cursor: pointer; }

#ov .presets { display: flex; gap: 6px; margin-top: 4px; }
#ov .presets button { flex: 1; background: rgba(143,196,232,0.07); color: #8fa3b8;
  border: 1px solid rgba(143,196,232,0.14); border-radius: 3px; padding: 5px 0;
  font: inherit; letter-spacing: 0.08em; cursor: pointer; transition: all 140ms ease; }
#ov .presets button:hover { background: rgba(143,196,232,0.14); color: #dbe6f2; }
#ov .presets button.on { background: rgba(143,196,232,0.22); color: #eaf4ff; border-color: rgba(143,196,232,0.4); }

#ov .budget { margin-top: 4px; }
#ov .budget .num span:last-child { color: #9fb4c8; }

#ov .nums.one { grid-template-columns: 1fr; gap: 1px; }
/* white-space: pre so the sign-padding in fmt2 survives — without it the
   columns shift by a character every time a coordinate crosses zero. */
#ov .cam .num span:last-child { color: #a9d3ef; letter-spacing: 0.02em; white-space: pre; }
#ov .pose { margin-top: 7px; padding: 6px 7px; border-radius: 3px;
  background: rgba(0,0,0,0.34); border: 1px solid rgba(143, 196, 232, 0.10);
  color: #7f93a8; font-size: 10px; line-height: 1.45; word-break: break-all;
  user-select: text; cursor: text; }

#ov .tabs {
  display: flex; gap: 8px; margin-bottom: 12px;
  border-bottom: 1px solid rgba(143, 196, 232, 0.14); padding-bottom: 8px;
}
#ov .tab-btn {
  flex: 1; background: none; border: none; color: #6f8296;
  font: inherit; font-size: 10px; letter-spacing: 0.15em; padding: 6px 0;
  cursor: pointer; text-align: center; transition: color 140ms ease, border-bottom 140ms ease;
  border-bottom: 2px solid transparent; outline: none;
}
#ov .tab-btn:hover { color: #dbe6f2; }
#ov .tab-btn.active { color: #8fc4e8; border-bottom: 2px solid #8fc4e8; font-weight: 600; }
#ov .tab-content { display: none; }
#ov .tab-content.active { display: block; }

#ov .milestone-list { display: flex; flex-direction: column; gap: 14px; }
#ov .milestone-item { display: flex; flex-direction: column; gap: 4px; padding-bottom: 10px; border-bottom: 1px solid rgba(143, 196, 232, 0.08); }
#ov .milestone-item:last-child { border-bottom: none; }
#ov .milestone-title-row { display: flex; justify-content: space-between; align-items: baseline; font-weight: 500; font-size: 11px; }
#ov .milestone-title-row .status-done { color: #8fc4e8; }
#ov .milestone-title-row .status-todo { color: #6f8296; }
#ov .milestone-desc { color: #8fa3b8; font-size: 10px; line-height: 1.45; }
#ov .milestone-progress-row { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-family: ui-monospace, "SF Mono", monospace; font-size: 10px; }
#ov .milestone-bar { color: #a9d3ef; letter-spacing: 0.05em; }
#ov .milestone-pct { color: #dbe6f2; min-width: 28px; text-align: right; }
#ov .controls-list { display: flex; flex-direction: column; gap: 4px; }
#ov .control-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid rgba(143, 196, 232, 0.08); }
#ov .control-key { color: #8fc4e8; font-weight: 600; }
#ov .control-desc { color: #cddaea; text-align: right; }
`;

export class Overlay {
    /**
     * @param {{ rig?: import("../core/camera.js").CameraRig,
     *           character?: import("../character/controller.js").CharacterController }} [refs]
     *   Live systems the debug readouts sample. Optional so the overlay can be
     *   constructed before they exist; see `attach()`.
     */
    constructor(refs) {
        const style = document.createElement("style");
        style.textContent = CSS;
        document.head.appendChild(style);

        const el = document.createElement("div");
        el.id = "ov";
        document.body.appendChild(el);
        this.el = el;

        this.visible = false;

        // --------------------------------------------------------- header
        const hdr = document.createElement("div");
        hdr.className = "hdr";
        hdr.innerHTML = "<b>SNOWFLOW</b><i>F1 to close</i>";
        el.appendChild(hdr);

        // --------------------------------------------------------- tabs
        const tabs = document.createElement("div");
        tabs.className = "tabs";
        el.appendChild(tabs);

        const btnSettings = document.createElement("button");
        btnSettings.className = "tab-btn active";
        btnSettings.textContent = "SETTINGS";
        tabs.appendChild(btnSettings);

        const btnMilestones = document.createElement("button");
        btnMilestones.className = "tab-btn";
        btnMilestones.textContent = "MILESTONES";
        tabs.appendChild(btnMilestones);

        const btnControls = document.createElement("button");
        btnControls.className = "tab-btn";
        btnControls.textContent = "CONTROLS";
        tabs.appendChild(btnControls);

        // Create Tab contents
        const settingsTab = document.createElement("div");
        settingsTab.className = "tab-content active";
        el.appendChild(settingsTab);
        this.settingsTabEl = settingsTab;

        const milestonesTab = document.createElement("div");
        milestonesTab.className = "tab-content";
        el.appendChild(milestonesTab);
        this.milestonesTabEl = milestonesTab;

        const controlsTab = document.createElement("div");
        controlsTab.className = "tab-content";
        el.appendChild(controlsTab);
        this.controlsTabEl = controlsTab;

        // Initialize Controls Tab UI
        const ch2 = document.createElement("h2");
        ch2.textContent = "Controls";
        controlsTab.appendChild(ch2);

        const ctrlList = document.createElement("div");
        ctrlList.className = "controls-list";
        ctrlList.innerHTML = `
            <div class="control-row"><span class="control-key">W A S D</span><span class="control-desc">Bergerak</span></div>
            <div class="control-row"><span class="control-key">Shift</span><span class="control-desc">Sprint</span></div>
            <div class="control-row"><span class="control-key">1 – 5</span><span class="control-desc">Spell</span></div>
            <div class="control-row"><span class="control-key">Space</span><span class="control-desc">Lompat</span></div>
            <div class="control-row"><span class="control-key">RMB</span><span class="control-desc">Snow Surf</span></div>
            <div class="control-row"><span class="control-key">P</span><span class="control-desc">Toggle Cuaca Badai</span></div>
            <div class="control-row"><span class="control-key">H</span><span class="control-desc">Toggle HUD</span></div>
            <div class="control-row"><span class="control-key">F1 / \`</span><span class="control-desc">Overlay ini</span></div>
        `;
        controlsTab.appendChild(ctrlList);

        btnSettings.onclick = () => {
            btnSettings.classList.add("active");
            btnMilestones.classList.remove("active");
            btnControls.classList.remove("active");
            settingsTab.classList.add("active");
            milestonesTab.classList.remove("active");
            controlsTab.classList.remove("active");
        };

        btnMilestones.onclick = () => {
            btnMilestones.classList.add("active");
            btnSettings.classList.remove("active");
            btnControls.classList.remove("active");
            milestonesTab.classList.add("active");
            settingsTab.classList.remove("active");
            controlsTab.classList.remove("active");
            this._refreshMilestones();
        };

        btnControls.onclick = () => {
            btnControls.classList.add("active");
            btnSettings.classList.remove("active");
            btnMilestones.classList.remove("active");
            controlsTab.classList.add("active");
            settingsTab.classList.remove("active");
            milestonesTab.classList.remove("active");
        };

        // ----------------------------------------------------- frame graph
        const cv = document.createElement("canvas");
        cv.width = 304;
        cv.height = 66;
        settingsTab.appendChild(cv);
        this.graph = new FrameGraph(cv);

        // --------------------------------------------------------- numbers
        const nums = document.createElement("div");
        nums.className = "nums";
        settingsTab.appendChild(nums);

        /** @type {Record<string, HTMLElement>} */
        this.readouts = {};
        this._mkNum(nums, "fps", "fps");
        this._mkNum(nums, "fpsLow", "1% low");
        this._mkNum(nums, "median", "median");
        this._mkNum(nums, "p99", "99th");
        this._mkNum(nums, "gpu", "gpu ms");
        this._mkNum(nums, "draws", "draws");
        this._mkNum(nums, "tris", "tris");
        this._mkNum(nums, "spikes", "spikes");
        this._mkNum(nums, "res", "res");

        // ---------------------------------------------------- frame budget
        const bh = document.createElement("h2");
        bh.textContent = "Frame budget";
        settingsTab.appendChild(bh);
        const budget = document.createElement("div");
        budget.className = "nums budget";
        settingsTab.appendChild(budget);
        this.budgetEl = budget;
        /** @type {Map<string, HTMLElement>} */
        this.budgetRows = new Map();

        // --------------------------------------------------------- camera
        // Debug readout for framing a view and reproducing it later: everything
        // the pose line below needs, in the units the rig actually stores.
        this.rig = refs?.rig ?? null;
        this.character = refs?.character ?? null;
        this.spellAudio = refs?.spellAudio ?? null;
        this.surfAudio = refs?.surfAudio ?? null;

        const ch = document.createElement("h2");
        ch.textContent = "Camera";
        settingsTab.appendChild(ch);
        const cam = document.createElement("div");
        cam.className = "nums one cam";
        settingsTab.appendChild(cam);
        this._mkNum(cam, "camPos", "eye");
        this._mkNum(cam, "camAng", "yaw / pitch");
        this._mkNum(cam, "camArm", "arm / fov");
        this._mkNum(cam, "chrPos", "player");
        this._mkNum(cam, "chrMot", "speed / facing");

        const pose = document.createElement("div");
        pose.className = "pose";
        pose.textContent = "—";
        settingsTab.appendChild(pose);
        this.poseEl = pose;

        const pb = document.createElement("div");
        pb.className = "presets";
        settingsTab.appendChild(pb);
        const copy = document.createElement("button");
        copy.textContent = "copy pose";
        copy.onclick = () => this._copyPose(copy);
        pb.appendChild(copy);

        // -------------------------------------------------------- presets
        const ph = document.createElement("h2");
        ph.textContent = "Quality";
        settingsTab.appendChild(ph);
        const pr = document.createElement("div");
        pr.className = "presets";
        settingsTab.appendChild(pr);
        this.presetBtns = {};
        for (const name of ["ultra", "high", "balanced"]) {
            const b = document.createElement("button");
            b.textContent = name;
            b.onclick = () => {
                applyPreset(name);
                this._syncPresets();
                this._syncWidgets();
            };
            pr.appendChild(b);
            this.presetBtns[name] = b;
        }
        this._syncPresets();

        // ------------------------------------------------------- controls
        /** @type {Array<{k:string, sync:() => void}>} */
        this.widgets = [];
        for (let g = 0; g < SCHEMA.length; g++) this._mkGroup(SCHEMA[g]);

        // ------------------------------------------------------- audio controls
        this._mkAudioSection();

        // ---------------------------------------------------- milestones tab
        const mh = document.createElement("h2");
        mh.textContent = "Milestones";
        milestonesTab.appendChild(mh);

        const mList = document.createElement("div");
        mList.className = "milestone-list";
        milestonesTab.appendChild(mList);
        this.mListEl = mList;

        // Cached number formatting so the 4 Hz refresh reuses one buffer path.
        this._lastText = Object.create(null);
        this._acc = 0;
        this._graphAcc = 0;
        this._camAcc = 0;
        this._pose = "";
    }

    /**
     * Late-bind the systems the camera readout samples.
     * @param {{ rig?: any, character?: any }} refs
     */
    attach(refs) {
        if (refs.rig) this.rig = refs.rig;
        if (refs.character) this.character = refs.character;
        if (refs.spellAudio) this.spellAudio = refs.spellAudio;
        if (refs.surfAudio) this.surfAudio = refs.surfAudio;
    }

    _mkAudioSection() {
        const h = document.createElement("h2");
        h.textContent = "Audio";
        this.settingsTabEl.appendChild(h);

        const progress = getProgress();
        const settings = progress.settings;

        const makeAudioRow = (label, initialVal, onInput) => {
            const row = document.createElement("div");
            row.className = "row";
            const lab = document.createElement("label");
            lab.textContent = label;
            row.appendChild(lab);

            const r = document.createElement("input");
            r.type = "range";
            r.min = "0";
            r.max = "1";
            r.step = "0.05";
            r.value = String(initialVal);

            const v = document.createElement("span");
            v.className = "val";
            v.textContent = Math.round(initialVal * 100) + "%";

            r.oninput = () => {
                const val = parseFloat(r.value);
                v.textContent = Math.round(val * 100) + "%";
                onInput(val);
            };

            row.appendChild(r);
            row.appendChild(v);
            this.settingsTabEl.appendChild(row);
        };

        // Music Slider
        makeAudioRow("Music", settings.volumeMusic, (val) => {
            setMusicVolume(val);
            settings.volumeMusic = val;
            saveAudioSettings(settings.volumeMusic, settings.volumeSFX, settings.volumeWind);
        });

        // SFX Slider
        makeAudioRow("SFX", settings.volumeSFX, (val) => {
            setSFXVolume(val);
            if (this.spellAudio) this.spellAudio.setVolume(val);
            if (this.surfAudio) this.surfAudio.setVolume(val);
            settings.volumeSFX = val;
            saveAudioSettings(settings.volumeMusic, settings.volumeSFX, settings.volumeWind);
        });

        // Wind Slider
        makeAudioRow("Wind", settings.volumeWind, (val) => {
            setWindVolume(val);
            settings.volumeWind = val;
            saveAudioSettings(settings.volumeMusic, settings.volumeSFX, settings.volumeWind);
        });
    }

    _mkNum(parent, key, label) {
        const d = document.createElement("div");
        d.className = "num";
        const a = document.createElement("span");
        a.textContent = label;
        const b = document.createElement("span");
        b.textContent = "—";
        d.appendChild(a);
        d.appendChild(b);
        parent.appendChild(d);
        this.readouts[key] = b;
        this.readouts[key + "_row"] = d;
    }

    _mkGroup(group) {
        const h = document.createElement("h2");
        h.textContent = group.group;
        this.settingsTabEl.appendChild(h);

        for (let i = 0; i < group.items.length; i++) {
            const it = group.items[i];
            const row = document.createElement("div");
            row.className = "row";
            const lab = document.createElement("label");
            lab.textContent = it.l;
            row.appendChild(lab);

            if (it.t === "f") {
                const r = document.createElement("input");
                r.type = "range";
                r.min = String(it.min);
                r.max = String(it.max);
                r.step = String(it.step);
                r.value = String(S[it.k]);
                const v = document.createElement("span");
                v.className = "val";
                v.textContent = fmtNum(S[it.k], it.step);
                r.oninput = () => {
                    const n = parseFloat(r.value);
                    set(it.k, n);
                    v.textContent = fmtNum(n, it.step);
                };
                row.appendChild(r);
                row.appendChild(v);
                this.widgets.push({
                    k: it.k,
                    sync: () => {
                        r.value = String(S[it.k]);
                        v.textContent = fmtNum(S[it.k], it.step);
                    },
                });
            } else if (it.t === "b") {
                const wrap = document.createElement("div");
                wrap.className = "tog";
                const sw = document.createElement("div");
                sw.className = "sw" + (S[it.k] ? " on" : "");
                sw.onclick = () => {
                    const n = !S[it.k];
                    set(it.k, n);
                    sw.classList.toggle("on", n);
                };
                wrap.appendChild(sw);
                row.appendChild(wrap);
                row.appendChild(sw);
                this.widgets.push({
                    k: it.k,
                    sync: () => sw.classList.toggle("on", !!S[it.k]),
                });
            } else if (it.t === "e") {
                const sel = document.createElement("select");
                for (let o = 0; o < it.opts.length; o++) {
                    const op = document.createElement("option");
                    op.value = it.opts[o];
                    op.textContent = it.opts[o];
                    sel.appendChild(op);
                }
                sel.value = String(S[it.k]);
                sel.onchange = () => set(it.k, sel.value);
                row.appendChild(sel);
                this.widgets.push({ k: it.k, sync: () => (sel.value = String(S[it.k])) });
            }

            this.settingsTabEl.appendChild(row);
        }
    }

    _syncPresets() {
        for (const k in this.presetBtns) {
            this.presetBtns[k].classList.toggle("on", S.preset === k);
        }
    }

    _syncWidgets() {
        for (let i = 0; i < this.widgets.length; i++) this.widgets[i].sync();
    }

    toggle() {
        this.visible = !this.visible;
        this.el.classList.toggle("show", this.visible);
        if (this.visible) {
            this._syncWidgets();
            this._refreshMilestones();
        }
    }

    /**
     * @param {number} dtMs
     * @param {import("@babylonjs/core/Engines/engine").Engine} engine
     */
    update(dtMs, engine) {
        if (!this.visible) return;

        this._graphAcc += dtMs;
        if (this._graphAcc >= 50) {
            this._graphAcc = 0;
            this.graph.draw();
        }

        // Camera refreshes faster than the perf numbers — at 4 Hz you can't tell
        // which way you nudged the rig.
        this._camAcc += dtMs;
        if (this._camAcc >= 100) {
            this._camAcc = 0;
            this._updateCamera();
        }

        this._acc += dtMs;
        if (this._acc < 250) return;
        this._acc = 0;

        const r = this.readouts;
        this._txt(r.fps, stats.fps.toFixed(0));
        this._txt(r.fpsLow, stats.fpsLow.toFixed(0));
        this._txt(r.median, stats.median.toFixed(2));
        this._txt(r.p99, stats.p99.toFixed(2));
        // A dash rather than 0.00 when the adapter has no timestamp query: an
        // unavailable number and a zero one are not the same claim.
        this._txt(r.gpu, stats.gpuMs > 0 ? stats.gpuMs.toFixed(2) : "—");
        this._txt(r.draws, String(stats.drawCalls));
        this._txt(r.tris, fmtK(stats.triangles));
        this._txt(r.spikes, String(spikes.count));
        this._txt(r.res, engine.getRenderWidth() + "x" + engine.getRenderHeight());

        r.fps_row.className = "num" + (stats.fps < 60 ? " bad" : stats.fps < 88 ? " warn" : "");
        r.fpsLow_row.className = "num" + (stats.fpsLow < 60 ? " bad" : stats.fpsLow < 75 ? " warn" : "");
        r.spikes_row.className = "num" + (spikes.count > 0 ? " warn" : "");

        // Per-system costs — rows are created lazily and then only mutated.
        for (const name in systemMs) {
            let row = this.budgetRows.get(name);
            if (!row) {
                this._mkNum(this.budgetEl, "sys_" + name, name);
                row = this.readouts["sys_" + name];
                this.budgetRows.set(name, row);
            }
            this._txt(row, systemMs[name].toFixed(2));
        }
    }

    // ------------------------------------------------------------- camera
    _updateCamera() {
        const rig = this.rig;
        const r = this.readouts;
        if (!rig) {
            this._txt(r.camPos, "no rig");
            return;
        }

        const p = rig.camera.position;
        this._txt(r.camPos, fmt2(p.x) + "  " + fmt2(p.y) + "  " + fmt2(p.z));
        // Yaw wrapped to a compass reading; pitch signed, positive = looking
        // down, which is the rig's own convention.
        this._txt(
            r.camAng,
            wrapDeg(rig.yaw * RAD).toFixed(1) + "°  " + signDeg(rig.pitch * RAD)
        );
        this._txt(
            r.camArm,
            rig.distance.toFixed(2) + " m  " + (rig.fov * RAD).toFixed(1) + "° v"
        );

        const c = this.character;
        if (c) {
            const q = c.position;
            this._txt(r.chrPos, fmt2(q.x) + "  " + fmt2(q.y) + "  " + fmt2(q.z));
            this._txt(
                r.chrMot,
                c.speed.toFixed(2) + " m/s  " + wrapDeg(c.facing * RAD).toFixed(0) + "°" +
                (c.surf > 0.01 ? "  surf " + c.surf.toFixed(2) : "")
            );
        } else {
            this._txt(r.chrPos, "—");
            this._txt(r.chrMot, "—");
        }

        this._pose = this._poseScript();
        this._txt(this.poseEl, this._pose);
    }

    /** A one-liner that reproduces the current pose. Paste it into the console. */
    _poseScript() {
        const rig = this.rig;
        if (!rig) return "—";
        const c = this.character;
        let s = "const s=SNOWFLOW;";
        if (c) {
            s +=
                "s.character.position.set(" +
                fmt2(c.position.x) + "," + fmt2(c.position.y) + "," + fmt2(c.position.z) +
                ");s.character.facing=" + c.facing.toFixed(3) + ";";
        }
        s +=
            "s.rig.yaw=" + rig.yaw.toFixed(3) +
            ";s.rig.pitch=" + rig.pitch.toFixed(3) +
            ";s.rig.distance=s.rig.distanceTarget=" + rig.distance.toFixed(2) + ";";
        return s;
    }

    _copyPose(btn) {
        const text = this._pose || this._poseScript();
        const done = (ok) => {
            btn.textContent = ok ? "copied" : "see console";
            if (!ok) console.log(text);
            setTimeout(() => (btn.textContent = "copy pose"), 1200);
        };
        // Clipboard access can be refused (no focus, insecure context); the
        // console fallback still gets the pose out.
        try {
            navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
        } catch {
            done(false);
        }
    }

    /** Only touch the DOM when the string actually changed. */
    _txt(el, s) {
        if (el._v !== s) {
            el._v = s;
            el.textContent = s;
        }
    }

    resetSpikes() {
        resetSpikes();
    }

    _refreshMilestones() {
        if (!this.mListEl) return;
        this.mListEl.innerHTML = "";

        const states = getMilestoneStates();

        // Sort: completed (done) milestones first, then in-progress.
        states.sort((a, b) => {
            if (a.done && !b.done) return -1;
            if (!a.done && b.done) return 1;
            return 0;
        });

        for (let i = 0; i < states.length; i++) {
            const m = states[i];

            const item = document.createElement("div");
            item.className = "milestone-item";

            // Title row
            const titleRow = document.createElement("div");
            titleRow.className = "milestone-title-row";

            const titleLeft = document.createElement("span");
            const icon = m.done ? "✓" : "○";
            const iconClass = m.done ? "status-done" : "status-todo";
            titleLeft.innerHTML = `<span class="${iconClass}">${icon}</span>&nbsp;&nbsp;${m.label}`;
            titleRow.appendChild(titleLeft);

            const titleRight = document.createElement("span");
            if (m.done) {
                titleRight.className = "status-done";
                titleRight.textContent = "Selesai";
            } else {
                titleRight.className = "status-todo";
                titleRight.textContent = "";
            }
            titleRow.appendChild(titleRight);
            item.appendChild(titleRow);

            // Description
            const desc = document.createElement("div");
            desc.className = "milestone-desc";
            desc.textContent = m.desc;
            item.appendChild(desc);

            // Progress bar & percentage (if not done)
            if (!m.done) {
                const progRow = document.createElement("div");
                progRow.className = "milestone-progress-row";

                const barSpan = document.createElement("span");
                barSpan.className = "milestone-bar";
                barSpan.textContent = makeProgressBar(m.progress);
                progRow.appendChild(barSpan);

                const pctSpan = document.createElement("span");
                pctSpan.className = "milestone-pct";
                pctSpan.textContent = Math.round(m.progress * 100) + "%";
                progRow.appendChild(pctSpan);

                item.appendChild(progRow);
            }

            this.mListEl.appendChild(item);
        }
    }
}

/** Generate a text-based progress bar using block characters. */
function makeProgressBar(p) {
    const len = 10;
    let s = "";
    for (let i = 0; i < len; i++) {
        const threshold = (i + 0.5) / len;
        const fullThreshold = (i + 1) / len;
        if (p >= fullThreshold) {
            s += "▓";
        } else if (p >= threshold) {
            s += "▒";
        } else {
            s += "░";
        }
    }
    return "[" + s + "]";
}

const RAD = 180 / Math.PI;

/** Fixed-width two-decimal metres, sign-padded so columns don't jitter. */
function fmt2(v) {
    const s = v.toFixed(2);
    return v < 0 ? s : " " + s;
}

function wrapDeg(d) {
    d %= 360;
    return d < 0 ? d + 360 : d;
}

function signDeg(d) {
    return (d >= 0 ? "+" : "") + d.toFixed(1) + "°";
}

function fmtNum(v, step) {
    if (step >= 1) return v.toFixed(0);
    if (step >= 0.01) return v.toFixed(2);
    if (step >= 0.001) return v.toFixed(3);
    return v.toFixed(4);
}

function fmtK(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(0) + "k";
    return String(n);
}
