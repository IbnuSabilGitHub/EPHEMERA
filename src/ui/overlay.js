/**
 * Performance & Debug overlay. Hidden by default, toggled with F1 / backtick.
 *
 * This overlay is for technical debugging (FPS, frame graph, camera state)
 * and real-time settings tweaking.
 */

import { stats, systemMs, FrameGraph, spikes, resetSpikes } from "../core/perf.js";
import { S, SCHEMA, set, applyPreset } from "../core/settings.js";
import { getMilestoneStates } from "../core/milestoneTracker.js";
import { el } from "./elements/dom.js";

const RAD = 180 / Math.PI;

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

export class Overlay {
    /**
     * @param {{ rig?: import("../core/camera.js").CameraRig,
     *           character?: import("../character/controller.js").CharacterController }} [refs]
     */
    constructor(refs) {
        this.rig = refs?.rig ?? null;
        this.character = refs?.character ?? null;
        this.visible = false;
        this.readouts = {};
        this.budgetRows = new Map();
        this.widgets = [];
        this.presetBtns = {};
        this._acc = 0;
        this._graphAcc = 0;
        this._camAcc = 0;
        this._pose = "";
        this.activeTab = "debug";

        this._buildUI();
    }

    attach(refs) {
        if (refs.rig) this.rig = refs.rig;
        if (refs.character) this.character = refs.character;
    }

    _mkNum(parent, key, label) {
        const valEl = el('span', {}, '—');
        const row = el('div', { class: 'flex justify-between font-mono text-[10px] tracking-wider py-1 border-b border-white/5' },
            el('span', { class: 'text-white/40' }, label),
            valEl
        );
        parent.appendChild(row);
        this.readouts[key] = valEl;
        this.readouts[key + "_row"] = row;
    }

    _buildUI() {
        // Tab buttons
        const tabBtnDebug = el('button', {
            class: 'flex-1 bg-transparent border-none text-sky-400 font-mono text-[9px] tracking-[0.2em] uppercase py-1 cursor-pointer text-center transition-colors border-b-2 border-sky-400 font-bold',
            onClick: () => this.switchTab("debug")
        }, 'DEBUG');

        const tabBtnMilestones = el('button', {
            class: 'flex-1 bg-transparent border-none text-white/40 font-mono text-[9px] tracking-[0.2em] uppercase py-1 cursor-pointer text-center transition-colors border-b-2 border-transparent outline-none hover:text-white',
            onClick: () => this.switchTab("milestones")
        }, 'MILESTONES');

        this.tabBtns = { debug: tabBtnDebug, milestones: tabBtnMilestones };

        // Debug Panel Elements
        this.graphCanvas = el('canvas', { width: 304, height: 66, class: 'w-full mb-4 opacity-80 bg-black/40 border border-white/10' });
        this.graph = new FrameGraph(this.graphCanvas);

        const statsContainer = el('div', { class: 'flex flex-col mb-6' });
        this._mkNum(statsContainer, "fps", "fps");
        this._mkNum(statsContainer, "fpsLow", "1% low");
        this._mkNum(statsContainer, "median", "median");
        this._mkNum(statsContainer, "p99", "99th");
        this._mkNum(statsContainer, "gpu", "gpu ms");
        this._mkNum(statsContainer, "draws", "draws");
        this._mkNum(statsContainer, "tris", "tris");
        this._mkNum(statsContainer, "spikes", "spikes");
        this._mkNum(statsContainer, "res", "res");

        this.budgetEl = el('div', { class: 'flex flex-col mb-6' });
        
        const camContainer = el('div', { class: 'flex flex-col mb-4' });
        this._mkNum(camContainer, "camPos", "eye");
        this._mkNum(camContainer, "camAng", "yaw / pitch");
        this._mkNum(camContainer, "camArm", "arm / fov");
        this._mkNum(camContainer, "chrPos", "player");
        this._mkNum(camContainer, "chrMot", "speed / facing");

        this.poseEl = el('div', { class: 'font-mono text-[9px] text-white/50 break-all bg-black/40 p-2 rounded border border-white/10 mb-2' }, '—');
        const copyBtn = el('button', {
            class: 'w-full py-1 border border-white/20 text-white/70 text-[9px] uppercase tracking-widest hover:border-sky-400 hover:text-sky-400 transition-colors mb-6',
            onClick: (e) => this._copyPose(e.currentTarget)
        }, 'copy pose');

        // Quality presets buttons
        const presetContainer = el('div', { class: 'flex gap-1.5 mb-6' });
        for (const name of ["ultra", "high", "balanced"]) {
            const b = el('button', {
                class: 'flex-1 bg-white/5 text-white/40 border border-white/10 py-1.5 font-mono text-[9px] uppercase tracking-[0.1em] cursor-pointer transition-colors hover:bg-white/10 hover:text-white',
                onClick: () => {
                    applyPreset(name);
                    this._syncPresets();
                    this._syncWidgets();
                }
            }, name);
            presetContainer.appendChild(b);
            this.presetBtns[name] = b;
        }
        this._syncPresets();

        // Dynamically build settings schemas
        const settingsGroupsContainer = el('div', { class: 'flex flex-col gap-6' });
        for (const group of SCHEMA) {
            const groupEl = this._buildGroup(group);
            settingsGroupsContainer.appendChild(groupEl);
        }

        // Combine into Debug Pane
        this.debugPane = el('div', { class: 'block' },
            this.graphCanvas,
            statsContainer,
            el('h2', { class: 'font-mono text-[10px] text-sky-400 uppercase tracking-[0.2em] mb-2 pb-2 border-b border-white/10' }, 'Frame Budget'),
            this.budgetEl,
            el('h2', { class: 'font-mono text-[10px] text-sky-400 uppercase tracking-[0.2em] mb-2 pb-2 border-b border-white/10' }, 'Camera / Rig'),
            camContainer,
            this.poseEl,
            copyBtn,
            el('h2', { class: 'font-mono text-[10px] text-sky-400 uppercase tracking-[0.2em] mb-2 pb-2 border-b border-white/10' }, 'Quality'),
            presetContainer,
            settingsGroupsContainer
        );

        // Milestones Panel elements
        this.milestoneListEl = el('div', { class: 'flex flex-col gap-3' });
        this.milestonesPane = el('div', { class: 'hidden' },
            el('h2', { class: 'font-mono text-[10px] text-sky-400 uppercase tracking-[0.2em] mb-4 pb-2 border-b border-white/10' }, 'Milestones'),
            this.milestoneListEl
        );

        // Core Wrapper
        this.el = el('div', { 
            id: 'ov',
            class: 'fixed top-0 right-0 w-[340px] h-full bg-[#030508]/90 backdrop-blur-xl border-l border-white/10 text-white p-5 overflow-y-auto z-50 transform translate-x-full transition-transform duration-300 pointer-events-none'
        },
            el('div', { class: 'flex justify-between items-end border-b border-sky-400/50 pb-2 mb-4' },
                el('span', { class: 'font-mono text-[12px] tracking-[0.2em] font-bold' }, 'DEBUG_SYS'),
                el('span', { class: 'font-sans text-[9px] text-white/40 uppercase' }, 'F1 to close')
            ),
            el('div', { class: 'flex gap-2 mb-6 border-b border-white/10 pb-2' }, tabBtnDebug, tabBtnMilestones),
            this.debugPane,
            this.milestonesPane
        );

        document.body.appendChild(this.el);
    }

    _buildGroup(group) {
        const rows = group.items.map(item => {
            const label = el('label', { class: 'flex-none w-[108px] text-white/50 uppercase tracking-[0.1em] text-[9px] cursor-default' }, item.l);
            const row = el('div', { class: 'flex items-center justify-between gap-2 my-1.5' }, label);

            if (item.t === "f") {
                // Slider
                const inputEl = el('input', {
                    type: 'range',
                    min: String(item.min),
                    max: String(item.max),
                    step: String(item.step),
                    value: String(S[item.k]),
                    class: 'flex-1 appearance-none h-[2px] bg-white/10 rounded-none outline-none cursor-pointer focus:bg-white/30',
                    onInput: (e) => {
                        const val = parseFloat(e.target.value);
                        set(item.k, val);
                        valText.textContent = fmtNum(val, item.step);
                    }
                });
                const valText = el('span', { class: 'flex-none w-[46px] text-right font-mono text-[9px] text-white' }, fmtNum(S[item.k], item.step));
                
                row.appendChild(inputEl);
                row.appendChild(valText);

                this.widgets.push({
                    k: item.k,
                    sync: () => {
                        inputEl.value = String(S[item.k]);
                        valText.textContent = fmtNum(S[item.k], item.step);
                    }
                });
            } else if (item.t === "b") {
                // Toggle Button
                const toggleBtn = el('button', {
                    class: `w-8 h-4 relative transition-colors duration-200 border border-transparent rounded-none focus:outline-none ${S[item.k] ? 'bg-sky-400/20 border-sky-400/50' : 'bg-white/10'}`,
                    onClick: () => {
                        const val = !S[item.k];
                        set(item.k, val);
                        syncToggle(toggleBtn, val);
                    }
                },
                    el('span', {
                        class: `absolute top-0 left-0 w-4 h-[14px] bg-white/30 transition-transform duration-200 ${S[item.k] ? 'translate-x-4 bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.5)]' : 'translate-x-0'}`
                    })
                );

                const syncToggle = (btn, val) => {
                    const dot = btn.firstChild;
                    if (val) {
                        btn.className = 'w-8 h-4 relative transition-colors duration-200 border border-sky-400/50 rounded-none focus:outline-none bg-sky-400/20';
                        dot.className = 'absolute top-0 left-0 w-4 h-[14px] bg-sky-400 transition-transform duration-200 translate-x-4 shadow-[0_0_8px_rgba(56,189,248,0.5)]';
                    } else {
                        btn.className = 'w-8 h-4 relative transition-colors duration-200 border border-transparent rounded-none focus:outline-none bg-white/10';
                        dot.className = 'absolute top-0 left-0 w-4 h-[14px] bg-white/30 transition-transform duration-200 translate-x-0';
                    }
                };

                row.appendChild(el('div', { class: 'flex-1 flex items-center justify-end' }, toggleBtn));

                this.widgets.push({
                    k: item.k,
                    sync: () => syncToggle(toggleBtn, !!S[item.k])
                });
            } else if (item.t === "e") {
                // Dropdown
                const selectEl = el('select', {
                    class: 'flex-1 bg-black/40 text-white border border-white/10 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] outline-none cursor-pointer rounded-none hover:border-white/30',
                    onChange: (e) => set(item.k, e.target.value)
                },
                    ...item.opts.map(opt => el('option', { value: opt, selected: S[item.k] === opt }, opt))
                );

                row.appendChild(selectEl);

                this.widgets.push({
                    k: item.k,
                    sync: () => {
                        selectEl.value = String(S[item.k]);
                    }
                });
            }

            return row;
        });

        return el('div', { class: 'flex flex-col' },
            el('h2', { class: 'font-mono text-[10px] text-white/40 mt-6 mb-3 pb-2 border-b border-white/10 uppercase' }, group.group),
            ...rows
        );
    }

    switchTab(tabId) {
        this.activeTab = tabId;
        
        // Update tab buttons style
        Object.keys(this.tabBtns).forEach(k => {
            const btn = this.tabBtns[k];
            if (k === tabId) {
                btn.className = 'flex-1 bg-transparent border-none text-sky-400 font-mono text-[9px] tracking-[0.2em] uppercase py-1 cursor-pointer text-center transition-colors border-b-2 border-sky-400 font-bold';
            } else {
                btn.className = 'flex-1 bg-transparent border-none text-white/40 font-mono text-[9px] tracking-[0.2em] uppercase py-1 cursor-pointer text-center transition-colors border-b-2 border-transparent outline-none hover:text-white';
            }
        });

        // Toggle panel display
        if (tabId === "debug") {
            this.debugPane.classList.remove("hidden");
            this.debugPane.classList.add("block");
            this.milestonesPane.classList.add("hidden");
            this.milestonesPane.classList.remove("block");
        } else {
            this.debugPane.classList.add("hidden");
            this.debugPane.classList.remove("block");
            this.milestonesPane.classList.remove("hidden");
            this.milestonesPane.classList.add("block");
            this._refreshMilestones();
        }
    }

    _syncPresets() {
        for (const k in this.presetBtns) {
            const btn = this.presetBtns[k];
            if (S.preset === k) {
                btn.className = 'flex-1 bg-sky-400/10 text-sky-400 border border-sky-400/50 py-1.5 font-mono text-[9px] uppercase tracking-[0.1em] cursor-pointer transition-colors shadow-[0_0_8px_rgba(56,189,248,0.2)]';
            } else {
                btn.className = 'flex-1 bg-white/5 text-white/40 border border-white/10 py-1.5 font-mono text-[9px] uppercase tracking-[0.1em] cursor-pointer transition-colors hover:bg-white/10 hover:text-white';
            }
        }
    }

    _syncWidgets() {
        for (let i = 0; i < this.widgets.length; i++) this.widgets[i].sync();
    }

    toggle() {
        this.visible = !this.visible;
        if (this.visible) {
            this.el.classList.remove('translate-x-full');
            this.el.classList.remove('pointer-events-none');
            this.el.classList.add('pointer-events-auto');
            if (this.activeTab === "milestones") {
                this._refreshMilestones();
            }
        } else {
            this.el.classList.add('translate-x-full');
            this.el.classList.remove('pointer-events-auto');
            this.el.classList.add('pointer-events-none');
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
        this._txt(r.gpu, stats.gpuMs > 0 ? stats.gpuMs.toFixed(2) : "—");
        this._txt(r.draws, String(stats.drawCalls));
        this._txt(r.tris, fmtK(stats.triangles));
        this._txt(r.spikes, String(spikes.count));
        this._txt(r.res, engine.getRenderWidth() + "x" + engine.getRenderHeight());

        r.fps_row.className = "flex justify-between font-mono text-[10px] tracking-wider py-1 border-b border-white/5 " + (stats.fps < 60 ? "text-red-400" : stats.fps < 88 ? "text-yellow-400" : "text-white");
        r.fpsLow_row.className = "flex justify-between font-mono text-[10px] tracking-wider py-1 border-b border-white/5 " + (stats.fpsLow < 60 ? "text-red-400" : stats.fpsLow < 75 ? "text-yellow-400" : "text-white");
        r.spikes_row.className = "flex justify-between font-mono text-[10px] tracking-wider py-1 border-b border-white/5 " + (spikes.count > 0 ? "text-yellow-400" : "text-white");

        // Per-system costs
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

    _updateCamera() {
        const rig = this.rig;
        const r = this.readouts;
        if (!rig) {
            this._txt(r.camPos, "no rig");
            return;
        }

        const p = rig.camera.position;
        this._txt(r.camPos, fmt2(p.x) + "  " + fmt2(p.y) + "  " + fmt2(p.z));
        this._txt(r.camAng, wrapDeg(rig.yaw * RAD).toFixed(1) + "°  " + signDeg(rig.pitch * RAD));
        this._txt(r.camArm, rig.distance.toFixed(2) + " m  " + (rig.fov * RAD).toFixed(1) + "° v");

        const c = this.character;
        if (c) {
            const q = c.position;
            this._txt(r.chrPos, fmt2(q.x) + "  " + fmt2(q.y) + "  " + fmt2(q.z));
            this._txt(r.chrMot, c.speed.toFixed(2) + " m/s  " + wrapDeg(c.facing * RAD).toFixed(0) + "°" + (c.surf > 0.01 ? "  surf " + c.surf.toFixed(2) : ""));
        } else {
            this._txt(r.chrPos, "—");
            this._txt(r.chrMot, "—");
        }

        this._pose = this._poseScript();
        this._txt(this.poseEl, this._pose);
    }

    _poseScript() {
        const rig = this.rig;
        if (!rig) return "—";
        const c = this.character;
        let s = "const s=SNOWFLOW;";
        if (c) {
            s += "s.character.position.set(" + fmt2(c.position.x) + "," + fmt2(c.position.y) + "," + fmt2(c.position.z) + ");s.character.facing=" + c.facing.toFixed(3) + ";";
        }
        s += "s.rig.yaw=" + rig.yaw.toFixed(3) + ";s.rig.pitch=" + rig.pitch.toFixed(3) + ";s.rig.distance=s.rig.distanceTarget=" + rig.distance.toFixed(2) + ";";
        return s;
    }

    _copyPose(btn) {
        const text = this._pose || this._poseScript();
        const done = (ok) => {
            btn.textContent = ok ? "copied" : "see console";
            if (!ok) console.log(text);
            setTimeout(() => (btn.textContent = "copy pose"), 1200);
        };
        try {
            navigator.clipboard.writeText(text).then(() => done(true), () => done(false));
        } catch {
            done(false);
        }
    }

    _txt(el, s) {
        if (el._v !== s) {
            el._v = s;
            el.textContent = s;
        }
    }

    _refreshMilestones() {
        if (!this.milestoneListEl) return;
        this.milestoneListEl.innerHTML = "";

        const states = getMilestoneStates();

        states.sort((a, b) => {
            if (a.done && !b.done) return -1;
            if (!a.done && b.done) return 1;
            return 0;
        });

        for (let i = 0; i < states.length; i++) {
            const m = states[i];

            const iconClass = m.done ? "text-sky-400" : "text-white/40";
            const icon = m.done ? "✓" : "○";

            const titleRow = el('div', { class: 'flex justify-between items-baseline font-mono tracking-[0.1em] text-[10px] uppercase' },
                el('span', {},
                    el('span', { class: iconClass }, icon),
                    el('span', { class: 'ml-2' }, m.label)
                ),
                el('span', { class: m.done ? 'text-sky-400' : 'text-white/40' }, m.done ? 'Selesai' : '')
            );

            const desc = el('div', { class: 'text-white/40 text-[9px] font-sans leading-relaxed mt-1' }, m.desc);

            const item = el('div', { class: 'flex flex-col gap-1 pb-2.5 border-b border-white/5 last:border-none' },
                titleRow,
                desc
            );

            if (!m.done) {
                const progRow = el('div', { class: 'flex items-center gap-2 mt-1.5 font-mono text-[9px]' },
                    el('span', { class: 'text-sky-400/70 tracking-widest' }, makeProgressBar(m.progress)),
                    el('span', { class: 'text-white min-w-[28px] text-right' }, Math.round(m.progress * 100) + "%")
                );
                item.appendChild(progRow);
            }

            this.milestoneListEl.appendChild(item);
        }
    }

    resetSpikes() {
        resetSpikes();
    }
}
