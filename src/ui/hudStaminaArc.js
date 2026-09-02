/**
 * @module hudStaminaArc — 3D World-Anchored diegetic character stamina arc HUD.
 *
 * Projects a 3D world-space point offset from the character's right flank to screen coordinates.
 * Stays physically consistent, stable, and perfectly proportioned across all camera angles and zoom levels.
 *
 * Features:
 * - 3D Camera-Right Offset: Positioned in world-space (0.42m to the right of waist) for true perspective anchoring.
 * - Always Visible: Never disappears — elegant translucent resting state when idle (75% opacity),
 *   surges to 100% bright ice-cyan when boosting (Shift), and flashes red when low (<20%).
 * - Perspective Scale: Scales naturally with distance so it never obstructs or clips into the character model.
 * - Flat SNOWFLOW Theme: Clean Sky-400 (#38bdf8) color, dark casing, strictly NO GLOW.
 * - Damped Motion: expDamp smoothing removes subpixel jitter.
 */
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { el } from "./elements/index.js";
import { expDamp } from "../core/mathUtils.js";

const _charPos = new Vector3();
const _ndc = new Vector3();

// Arc geometry parameters:
// Center (20, 45), Radius 36, Shortened sweep angle -25° to +25° (50° span — shorter vertical length)
// Total Arc length L = 36 * (50 * Math.PI / 180) = 31.42
const ARC_LENGTH = 31.42;
const ARC_D_PATH = "M 52.63 29.79 A 36 36 0 0 1 52.63 60.21";

const BASE_CAMERA_DIST = 5.0;

export class HudStaminaArc {
    constructor() {
        this.visible = true;

        // Damped tracking state for smooth jitter-free positioning
        this.posX = 0;
        this.posY = 0;
        this.scale = 1.0;
        this.hasInitializedPos = false;

        // SVG Track (Background dark casing — bold, clean, no glow)
        this.trackPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        this.trackPath.setAttribute("d", ARC_D_PATH);
        this.trackPath.setAttribute("fill", "none");
        this.trackPath.setAttribute("stroke", "rgba(0, 0, 0, 0.55)");
        this.trackPath.setAttribute("stroke-width", "4.5");
        this.trackPath.setAttribute("stroke-linecap", "round");

        // SVG Fill Arc (Snowflow Theme Sky Blue — bold, crisp, no glow)
        this.fillPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        this.fillPath.setAttribute("d", ARC_D_PATH);
        this.fillPath.setAttribute("fill", "none");
        this.fillPath.setAttribute("stroke", "#38bdf8"); // theme sky-400
        this.fillPath.setAttribute("stroke-width", "3.2");
        this.fillPath.setAttribute("stroke-linecap", "round");
        this.fillPath.setAttribute("stroke-dasharray", `${ARC_LENGTH}`);
        this.fillPath.setAttribute("stroke-dashoffset", "0");
        this.fillPath.style.transition = "stroke-dashoffset 40ms linear, stroke 150ms ease";

        // SVG Container
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("width", "80");
        svg.setAttribute("height", "90");
        svg.setAttribute("viewBox", "0 0 80 90");
        svg.classList.add("overflow-visible");
        svg.style.transformOrigin = "40px 45px";
        svg.appendChild(this.trackPath);
        svg.appendChild(this.fillPath);

        this.el = el('div', {
            id: 'hud-stamina-arc',
            class: 'fixed top-0 left-0 pointer-events-none z-40 opacity-75 transition-opacity duration-150'
        }, svg);

        document.body.appendChild(this.el);
    }

    /**
     * Advance frame update for stamina arc positioning, perspective scaling, and drain/fill animation.
     * @param {number} dt delta time in seconds
     * @param {import("../character/controller.js").CharacterController} character
     * @param {import("@babylonjs/core/scene").Scene} scene
     * @param {import("@babylonjs/core/Engines/engine").Engine} engine
     */
    tick(dt, character, scene, engine) {
        if (!this.visible || !character || !scene) {
            this.el.style.display = 'none';
            return;
        }

        const camera = scene.activeCamera;
        if (!camera) {
            this.el.style.display = 'none';
            return;
        }

        const viewMatrix = camera.getViewMatrix();
        const transformMatrix = scene.getTransformMatrix();
        if (!viewMatrix || !transformMatrix) {
            this.el.style.display = 'none';
            return;
        }

        // Camera right direction vector in world space from view matrix (row 0)
        const vm = viewMatrix.m;
        const rightX = vm[0];
        const rightY = vm[4];
        const rightZ = vm[8];

        // ── 1. Calculate 3D World Position Offset to Character Right Side ──
        const wx = character.position.x + rightX * 0.44;
        const wy = character.position.y + 0.85 + rightY * 0.44; // Waist height
        const wz = character.position.z + rightZ * 0.44;
        _charPos.set(wx, wy, wz);

        // Project world position to NDC clip space
        Vector3.TransformCoordinatesToRef(_charPos, transformMatrix, _ndc);

        // Discard if point is behind camera
        if (_ndc.z < 0 || _ndc.z > 1.0) {
            this.el.style.display = 'none';
            return;
        }

        this.el.style.display = 'block';

        const targetScreenX = (_ndc.x * 0.5 + 0.5) * window.innerWidth;
        const targetScreenY = (-_ndc.y * 0.5 + 0.5) * window.innerHeight;

        // Calculate distance from camera to character for perspective scale
        const camPos = camera.position;
        const dx = wx - camPos.x;
        const dy = wy - camPos.y;
        const dz = wz - camPos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        const targetScale = Math.max(0.40, Math.min(1.80, BASE_CAMERA_DIST / Math.max(1.0, dist)));

        // Smoothly damp position and scale to eliminate subpixel jitter
        if (!this.hasInitializedPos) {
            this.posX = targetScreenX;
            this.posY = targetScreenY;
            this.scale = targetScale;
            this.hasInitializedPos = true;
        } else {
            this.posX = expDamp(this.posX, targetScreenX, 35.0, dt);
            this.posY = expDamp(this.posY, targetScreenY, 35.0, dt);
            this.scale = expDamp(this.scale, targetScale, 28.0, dt);
        }

        this.el.style.transform = `translate3d(${Math.round(this.posX - 40)}px, ${Math.round(this.posY - 45)}px, 0) scale(${this.scale.toFixed(3)})`;

        // ── 2. Stamina / Turbo Fill & State Visuals ──
        const frac = character.getEnergyFraction ? character.getEnergyFraction() : 1.0;
        const isExhausted = character.isEnergyExhausted ? character.isEnergyExhausted() : false;
        const isBoosting = (character.isBoosting || (character.getTurboIntensity && character.getTurboIntensity() > 0.05)) || false;
        const turboIntensity = character.getTurboIntensity ? character.getTurboIntensity() : 0;

        const dashOffset = ARC_LENGTH * (1.0 - Math.max(0, Math.min(1, frac)));
        this.fillPath.setAttribute("stroke-dashoffset", dashOffset.toFixed(2));

        if (isExhausted || frac < 0.20) {
            // Overheat warning coral/red
            this.fillPath.setAttribute("stroke", "#f87171");
            this.fillPath.setAttribute("stroke-width", "4.2");
            this.fillPath.style.filter = "drop-shadow(0 0 6px rgba(248, 113, 113, 0.8))";
            this.fillPath.classList.add("animate-pulse");
            this.el.style.opacity = '1.0';
        } else if (isBoosting) {
            // High-power Jet Turbo: energetic bright cyan with dynamic stroke surge & neon plasma glow
            const strokeW = (3.4 + turboIntensity * 2.2).toFixed(1);
            const glowPx = (4 + turboIntensity * 10).toFixed(1);
            this.fillPath.setAttribute("stroke", "#7dd3fc");
            this.fillPath.setAttribute("stroke-width", strokeW);
            this.fillPath.style.filter = `drop-shadow(0 0 ${glowPx}px rgba(125, 211, 252, 0.9))`;
            this.fillPath.classList.remove("animate-pulse");
            this.el.style.opacity = '1.0';
        } else {
            // Theme Sky Blue (clean & flat resting state)
            this.fillPath.setAttribute("stroke", "#38bdf8");
            this.fillPath.setAttribute("stroke-width", "3.2");
            this.fillPath.style.filter = "none";
            this.fillPath.classList.remove("animate-pulse");
            this.el.style.opacity = frac >= 0.999 ? '0.75' : '0.95';
        }
    }

    /**
     * Toggle HUD visibility.
     * @param {boolean} v
     */
    setVisible(v) {
        this.visible = v;
        if (!v) {
            this.el.style.display = 'none';
        }
    }
}
