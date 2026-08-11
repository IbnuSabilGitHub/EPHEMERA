/**
 * Performance & Debug overlay. Hidden by default, toggled with F1 / backtick.
 *
 * This overlay is exclusively for technical debugging (FPS, frame graph, camera state).
 * Game settings and milestones have been moved to the ESC Pause Menu.
 */

import { stats, systemMs, FrameGraph, spikes, resetSpikes } from "../core/perf.js";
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

function fmtK(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(0) + "k";
    return String(n);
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
        this._acc = 0;
        this._graphAcc = 0;
        this._camAcc = 0;
        this._pose = "";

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
        this.graphCanvas = el('canvas', { width: 304, height: 66, class: 'w-full mb-4 opacity-80' });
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
            class: 'w-full py-1 border border-white/20 text-white/70 text-[9px] uppercase tracking-widest hover:border-sky-400 hover:text-sky-400 transition-colors',
            onClick: (e) => this._copyPose(e.currentTarget)
        }, 'copy pose');

        this.el = el('div', { 
            id: 'ov',
            class: 'fixed top-0 right-0 w-[340px] h-full bg-[#030508]/90 backdrop-blur-xl border-l border-white/10 text-white p-5 overflow-y-auto z-50 transform translate-x-full transition-transform duration-300 pointer-events-none'
        },
            el('div', { class: 'flex justify-between items-end border-b border-sky-400/50 pb-2 mb-6' },
                el('span', { class: 'font-mono text-[12px] tracking-[0.2em] font-bold' }, 'DEBUG_SYS'),
                el('span', { class: 'font-sans text-[9px] text-white/40 uppercase' }, 'F1 to close')
            ),
            this.graphCanvas,
            statsContainer,
            el('h2', { class: 'font-mono text-[10px] text-sky-400 uppercase tracking-[0.2em] mb-2' }, 'Frame Budget'),
            this.budgetEl,
            el('h2', { class: 'font-mono text-[10px] text-sky-400 uppercase tracking-[0.2em] mb-2' }, 'Camera / Rig'),
            camContainer,
            this.poseEl,
            copyBtn
        );

        document.body.appendChild(this.el);
    }

    toggle() {
        this.visible = !this.visible;
        if (this.visible) {
            this.el.classList.remove('translate-x-full');
            this.el.classList.add('pointer-events-auto');
        } else {
            this.el.classList.add('translate-x-full');
            this.el.classList.remove('pointer-events-auto');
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

    resetSpikes() {
        resetSpikes();
    }
}
