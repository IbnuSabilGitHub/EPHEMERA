/**
 * @module main — SNOWFLOW entry point, boot sequence, and game loop orchestration.
 *
 * WebGPU only, by design. No WebGL path, no feature-detect branches: if the
 * GPU adapter is unavailable we display a message once and stop.
 *
 * Boot sequence:
 *   1. Detect WebGPU
 *   2. Init engine + scene
 *   3. Build all subsystems (terrain, character, spells, audio, VFX, post)
 *   4. Warm up shaders behind the loading screen
 *   5. Transition to MAIN_MENU, start the render loop
 *
 * Render loop (per frame, in order):
 *   pollInput → character.update → milestones → audio → spells.update
 *   → hit-stop triggers → spell audio (audioBridge) → terrain → figure
 *   → VFX → scene.render → post.endFrame → overlay → endFrame
 *
 * God-object mitigation: audio dispatch lives in `audioBridge.js`,
 * hit-stop timing in `hitStop.js`.
 */

import "./index.css";

import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";

// Side-effect import: installs `captureGPUFrameTime` / `getGPUFrameTimeCounter`
// onto the engine prototype, which is what makes the overlay's GPU row a real
// GPU number rather than the presentation cadence.
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.timeQuery";
import { Scene } from "@babylonjs/core/scene";
import { Vector3, Color3, Color4 } from "@babylonjs/core/Maths/math";

import { registerShaders } from "./shaders/registry.js";
import { S, set, onChange } from "./core/settings.js";
import {
    sample, checkSpike, stats, mark, installDrawCounter, endFrameDraws,
} from "./core/perf.js";
import { initInput, pollInput, endFrame, input } from "./core/input.js";
import { CameraRig } from "./core/camera.js";
import { CharacterController } from "./character/controller.js";
import { Character } from "./character/character.js";
import { SnowContact } from "./character/snowContact.js";
import { SprayField, SublimationEmitter } from "./vfx/particles.js";
import { SurfWake } from "./vfx/surfWake.js";
import { AuroraSilkSystem } from "./vfx/auroraSilk.js";
import { JetBoosterSystem } from "./vfx/jetBooster.js";
import { SpellSystem } from "./spells/spellSystem.js";
import { Overlay } from "./ui/overlay.js";
import { Sky } from "./render/sky.js";
import { ShadowSystem } from "./render/shadows.js";
import { Terrain } from "./terrain/terrain.js";
import { DepthPass } from "./render/depthPass.js";
import { PostChain } from "./post/postChain.js";
import { whenReady } from "./core/gpuUtil.js";
import * as loading from "./core/loading.js";
import { initProgress, getProgress, saveAudioSettings, getActiveWorld } from "./core/progress.js";
import { RealmTransition } from "./ui/realmTransition.js";
import { initMilestones, tickMilestones } from "./core/milestoneTracker.js";
import { initAmbient, updateAmbient, silenceAmbient, restoreAmbient } from "./audio/ambient.js";
import { setSFXVolumeCallback, setRebakeLakeCallback, setRebakeWorldCallback } from "./ui/components/index.js";
import { initFootstep, playFootstep, playLanding, playIceCrackImpact, setSFXVolume } from "./audio/footstep.js";
import { SpellAudio } from "./audio/spells.js";
import { SurfAudio } from "./audio/surf.js";
import { TurboAudio } from "./audio/turboAudio.js";
import { MilestoneNotif } from "./ui/milestoneNotif.js";
import { ControlHints } from "./ui/hints.js";
import { HudSpellBar } from "./ui/hudSpellBar.js";
import { HudStaminaArc } from "./ui/hudStaminaArc.js";
import { MenuSystem } from "./ui/menuSystem.js";
import { setGameState, getGameState, GAME_STATES, isPlaying, onStateChange } from "./core/gameState.js";
import { HitStopTimer } from "./core/hitStop.js";
import { tickSpellAudio } from "./audio/audioBridge.js";


// ═══════════════ MODULE-SCOPE SCRATCH ═══════════════

/** Scratch vector reused every frame for `rig.update()` — avoids allocation. */
const _vel = new Vector3();

/** Throttle interval in ms for rendering 3D scene while PAUSED (~10 FPS). */
const PAUSE_RENDER_INTERVAL_MS = 100;
let _lastPauseRenderTime = 0;
let _needForcedRender = false;

async function boot() {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById("view"));

    if (!navigator.gpu) {
        loading.fail("WebGPU is not available in this browser.");
        return;
    }

    await loading.phase("creating device", 0.05);

    const engine = new WebGPUEngine(canvas, {
        antialias: false, // TAA handles edges; MSAA here would just cost bandwidth
        stencil: false,
        powerPreference: "high-performance",
        enableAllFeatures: true,
        setMaximumLimits: true,
    });

    try {
        await engine.initAsync();
    } catch (err) {
        console.error(err);
        loading.fail("WebGPU device initialisation failed.");
        return;
    }

    // The heightfield is R32F and is filtered in the vertex shader, which needs
    // this feature. Every desktop GPU that can run this demo has it.
    const filterable = engine.getCaps().textureFloatLinearFiltering;
    if (!filterable) {
        console.warn("[snowflow] float32-filterable unavailable; height will step");
    }

    const applyScale = () => engine.setHardwareScalingLevel(1 / S.resolutionScale);
    applyScale();
    onChange("resolutionScale", applyScale);
    window.addEventListener("resize", () => engine.resize());

    installDrawCounter(engine);
    // WebGPU timestamp queries. The engine is created with `enableAllFeatures`,
    // so `timestamp-query` is on wherever the adapter has it; if it does not,
    // the counter simply stays at zero and the overlay shows a dash.
    engine.captureGPUFrameTime(true);
    registerShaders();

    await loading.phase("building scene", 0.12);

    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.02, 0.03, 0.05, 1);
    scene.autoClear = true;
    // Do NOT clear depth between rendering groups. Babylon clears depth before
    // every group by default; here group 1 is the opaque scene and group 2 is
    // the alpha-blended water and spray, which must depth-test against it.
    scene.setRenderingAutoClearDepthStencil(1, false);
    scene.setRenderingAutoClearDepthStencil(2, false);
    // No stock lights: every material here computes its own lighting.
    scene.ambientColor = new Color3(0, 0, 0);

    const rig = new CameraRig(scene, canvas);
    scene.activeCamera = rig.camera;

    // ------------------------------------------------------------------ sky
    await loading.phase("integrating atmosphere", 0.2);
    const sky = new Sky(scene);
    sky.mesh.renderingGroupId = 0;
    await sky.solve();

    // -------------------------------------------------------------- shadows
    const shadows = new ShadowSystem(scene);

    // The camera-space depth prepass. It is a custom render target, and the
    // scene renders those in registration order — so creating it here, after
    // the cascades and before anything that draws, is the whole of the
    // scheduling.
    const depthPass = new DepthPass(scene);

    // -------------------------------------------------------------- terrain
    await loading.phase("baking heightfield", 0.34);
    initProgress();
    const progress = getProgress();
    const initialWorld = getActiveWorld();
    if (initialWorld && initialWorld.seed) {
        S.worldSeed = initialWorld.seed;
    }
    const terrain = new Terrain(scene, sky, shadows);
    terrain.mesh.renderingGroupId = 1;
    await terrain.build();
    onChange("showTerrain", (v) => (terrain.mesh.isVisible = v));
    depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial());

    await loading.phase("placing character", 0.62);

    const character = new CharacterController(terrain);
    character.position.set(0, 0, 0);
    character.position.y = terrain.heightAt(0, 0);

    // The figure: skeleton, garment simulation, shell fur.
    const figure = new Character(scene, terrain, sky, shadows, character);
    onChange("showCharacter", (v) => figure.setVisible(v));
    figure.registerPrepass(depthPass);

    // Airborne snow: footfall kick now, the surf plume and spell spray later.
    const spray = new SprayField(scene, terrain, sky, shadows);

    const sublimation = new SublimationEmitter(spray, sky);

    // Feet and the surf groove write into the terrain state buffer through here.
    const contact = new SnowContact(character, terrain.deform, figure.figure, spray, sublimation);

    // The breaking wave, its bow crest and the plume it sheds.
    const wake = new SurfWake(scene, sky, shadows, character, spray, terrain);
    onChange("showWake", (v) => wake.setEnabled(v));
    wake.registerPrepass(depthPass);

    // The five spells, the water body they bend and the ice they leave. Every
    // one of them writes into the same terrain state buffer the feet and the
    // wake do, and lights the snow through the same four-slot pool.
    const spells = new SpellSystem(
        scene, sky, shadows, terrain, character, figure.figure, rig, spray
    );
    // Every surface a spell can light.
    spells.addConsumers(
        terrain.material, figure.bodyMat, figure.clothMat,
        figure.crown.material,
        wake.material, spray.material
    );
    onChange("showCrown", (v) => figure.crown && figure.crown.setVisible(v));
    spells.registerPrepass(depthPass);

    // Aurora Silk booster trail VFX
    const auroraSilk = new AuroraSilkSystem(scene, terrain, spells);

    // Jet Booster 3D thruster VFX (supersonic plumes, shock diamonds, shock rings)
    const jetBooster = new JetBoosterSystem(scene, spells);

    // The rig needs ground heights to keep the spring arm above the snow.
    rig.groundAt = (x, z) => terrain.heightAt(x, z);

    const post = new PostChain(scene, rig.camera, depthPass, sky);

    const overlay = new Overlay({ rig, character });
    const realmTransition = new RealmTransition();

    async function enterWorld(world) {
        if (!world) return;
        await realmTransition.show(world.name, world.seed);

        if (S.worldSeed !== world.seed) {
            S.worldSeed = world.seed;
            await terrain.regenerateWorld(world.seed);
        }

        const groundH = terrain.heightAt(0, 0);
        character.position.set(0, groundH, 0);
        character.groundY = groundH;
        character.velocity.set(0, 0, 0);
        character.facing = 0;
        character.resetLocomotion();

        figure.reset();
        rig.teleport(character.position, character.facing);

        contact.reset();
        wake.reset();
        spray.reset();
        sublimation.reset();
        auroraSilk.reset();
        jetBooster.reset();
        spells.cancelAll();

        // Warm and synchronize scene with camera at spawn position behind the transition
        figure.sync(rig.camera.position);
        scene.render();

        setGameState(GAME_STATES.PLAYING);
        try {
            if (canvas && document.pointerLockElement !== canvas) {
                const req = canvas.requestPointerLock();
                if (req && req.catch) req.catch(() => {});
            }
        } catch {}

        await realmTransition.hide();
    }

    const menuSystem = new MenuSystem(canvas, {
        onEnterWorld: enterWorld
    });
    initInput(canvas, { onToggleOverlay: () => overlay.toggle() });

    // ---------------------------------------------------------- progress/milestones
    const notif = new MilestoneNotif();
    const hints = new ControlHints();
    const hudSpellBar = new HudSpellBar(spells);
    const hudStaminaArc = new HudStaminaArc();
    let hudVisible = true;

    // ----------------------------------------------------------------- hook audio
    setSFXVolumeCallback((val) => {
        setSFXVolume(val);
        if (spellAudio) spellAudio.setVolume(val);
        if (surfAudio) surfAudio.setVolume(val);
        if (turboAudio) turboAudio.setVolume(val);
        progress.settings.volumeSFX = val;
        saveAudioSettings(val);
    });

    setRebakeLakeCallback(async () => {
        await terrain.rebakeLake();
        notif.show("LAKE CONTOUR REBAKED");
    });

    setRebakeWorldCallback(async (newSeed, randomizeLake) => {
        await terrain.regenerateWorld(newSeed, randomizeLake);
        const groundH = terrain.heightAt(character.position.x, character.position.z);
        character.position.y = groundH;
        character.groundY = groundH;
        character.velocity.set(0, 0, 0);
        notif.show(`WORLD GENERATED (SEED: #${newSeed})`);
    });

    initMilestones({
        onComplete: (label, id) => {
            console.log(`[milestone] ${id}: ${label} ✦`);
            notif.show(label);
        },
    });


    // ---------------------------------------------------------- audio
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    
    // Create master gain node
    const masterGain = audioCtx.createGain();
    masterGain.gain.value = typeof S.masterAudio !== 'undefined' ? S.masterAudio : 1.0;

    // Master Pause Muffle Filter (450Hz lowpass on Pause, bypassed 22050Hz on Playing)
    const pauseFilter = audioCtx.createBiquadFilter();
    pauseFilter.type = "lowpass";
    pauseFilter.frequency.value = 22050;
    pauseFilter.Q.value = 0.7;

    // Master Pause Gain (ducks volume down to 35% on Pause, 100% on Playing, 0% on Main Menu)
    const pauseGain = audioCtx.createGain();
    pauseGain.gain.value = 0.0; // Completely muted by default for Main Menu

    masterGain.connect(pauseFilter);
    pauseFilter.connect(pauseGain);
    pauseGain.connect(audioCtx.destination);
    
    // Listen for master volume changes
    onChange('masterAudio', (val) => {
        if (audioCtx) {
            masterGain.gain.setTargetAtTime(val, audioCtx.currentTime, 0.05);
        }
    });

    initAmbient(audioCtx, masterGain);
    silenceAmbient();
    initFootstep(audioCtx, masterGain);
    const spellAudio = new SpellAudio(audioCtx, masterGain);
    spells.audio = spellAudio;
    const surfAudio = new SurfAudio(audioCtx, masterGain);
    const turboAudio = new TurboAudio(audioCtx, masterGain);
    overlay.attach({ spellAudio, surfAudio, turboAudio });
    // NOTE: prevSpellActive, prevRibbonHeld, prevRibbonSplashed, lastWhooshTime
    // moved to audioBridge.js as module-scope state.

    const resumeAudio = () => {
        if (audioCtx.state === "suspended") audioCtx.resume();
    };
    window.addEventListener("click", resumeAudio, { once: true });
    window.addEventListener("keydown", resumeAudio, { once: true });

    // ------------------------------------------------------------- warm-up
    // Everything that can compile, compiles here — behind the loading screen.
    await loading.phase("compiling pipelines", 0.78);
    shadows.update(rig.camera, sky.sunDir);
    sky.render(rig, 0);
    await terrain.warmUp();
    terrain.update(rig.camera.position, character.position, 0);
    figure.update(0);
    figure.sync(rig.camera.position);
    await figure.warmUp();
    spray.update(0, rig.camera.position);
    await spray.warmUp();
    await wake.warmUp();
    await jetBooster.warmUp();
    await spells.warmUp(
        character.position.x + 3, character.position.y, character.position.z + 3
    );
    await whenReady(sky.material, "sky material", [sky.mesh, false]);
    await depthPass.warmUp();
    post.update(0, 0, rig.distance);
    const passes = post.passes;
    for (let i = 0; i < passes.length; i++) {
        await whenReady(passes[i], "post:" + passes[i].name);
    }

    await loading.phase("warming render targets", 0.92);
    // A few real frames so every render target is allocated and every pipeline
    // has actually been bound at least once.
    for (let i = 0; i < 3; i++) {
        scene.render();
        await loading.nextFrame();
    }
    // Only now: the spell meshes had to be standing *through* those frames for
    // their render pipelines to exist. See `WaterBody.warmUp`.
    spells.finishWarmUp();

    // Transition loading screen to Main Menu
    loading.done();
    setGameState(GAME_STATES.MAIN_MENU);


    // ------------------------------------------------------------- run loop
    let prev = performance.now();
    let time = 0;
    
    // Hit-stop timer for game-feel freeze frames.
    // Managed by HitStopTimer; render loop calls hitStop.tick(realDt) and
    // reads hitStop.active to gate dt.
    const hitStop = new HitStopTimer();

    // ------------------------------------------------------------- state & visibility hooks
    onStateChange((state, prevState) => {
        const audioNow = audioCtx ? audioCtx.currentTime : 0;
        if (state === GAME_STATES.PLAYING) {
            hints.start();
            prev = performance.now(); // Reset delta-time on resume to avoid physics spike
            if (audioCtx) {
                // Restore full clear audio spectrum and volume
                pauseFilter.frequency.setTargetAtTime(22050, audioNow, 0.12);
                pauseGain.gain.cancelScheduledValues(audioNow);
                pauseGain.gain.setTargetAtTime(1.0, audioNow, 0.15);
                restoreAmbient();
            }
            if (hudVisible) {
                hudSpellBar.setVisible(true);
                hudStaminaArc.setVisible(true);
            }
        } else if (state === GAME_STATES.PAUSED) {
            _needForcedRender = true; // Immediately render one crisp frozen frame on pause
            _lastPauseRenderTime = 0;
            if (audioCtx) {
                if (prevState === GAME_STATES.MAIN_MENU) {
                    // Remained muted if opened from Main Menu
                    pauseGain.gain.cancelScheduledValues(audioNow);
                    pauseGain.gain.setTargetAtTime(0.0, audioNow, 0.05);
                } else {
                    // In-game pause: warm muffled lowpass filter (450Hz) and duck volume to 35%
                    pauseFilter.frequency.setTargetAtTime(450, audioNow, 0.08);
                    pauseGain.gain.cancelScheduledValues(audioNow);
                    pauseGain.gain.setTargetAtTime(0.35, audioNow, 0.08);
                }

                // Sound freeze: instantly silence continuous SFX
                if (surfAudio) surfAudio.silence();
                if (turboAudio) turboAudio.silence();
                if (spellAudio) spellAudio.silence();
            }
        } else if (state === GAME_STATES.MAIN_MENU) {
            if (document.exitPointerLock) {
                document.exitPointerLock();
            }
            character.resetLocomotion();
            spells.cancelAll();
            hudSpellBar.setVisible(false);
            hudStaminaArc.setVisible(false);

            if (audioCtx) {
                pauseGain.gain.cancelScheduledValues(audioNow);
                pauseGain.gain.setTargetAtTime(0.0, audioNow, 0.05);
                silenceAmbient();
                if (surfAudio) surfAudio.silence();
                if (turboAudio) turboAudio.silence();
                if (spellAudio) spellAudio.silence();
            }

            // Snap character and camera back to world spawn for a serene menu backdrop
            const groundH = terrain.heightAt(0, 0);
            character.position.set(0, groundH, 0);
            character.groundY = groundH;
            character.velocity.set(0, 0, 0);
            character.facing = 0;
            character.resetLocomotion();

            figure.reset();
            rig.teleport(character.position, character.facing);

            contact.reset();
            wake.reset();
            spray.reset();
            sublimation.reset();
            auroraSilk.reset();
            jetBooster.reset();
        }
    });

    // Re-render immediately when any setting is adjusted while paused
    onChange("*", () => {
        if (getGameState() === GAME_STATES.PAUSED) {
            _needForcedRender = true;
        }
    });

    // Handle tab visibility (auto-pause, suspend Web Audio, stop WebGPU render loop)
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            engine.stopRenderLoop(renderLoopFn);
            if (audioCtx && audioCtx.state === "running") {
                audioCtx.suspend().catch(() => {});
            }
            if (getGameState() === GAME_STATES.PLAYING) {
                setGameState(GAME_STATES.PAUSED);
                if (document.exitPointerLock) document.exitPointerLock();
            }
        } else {
            prev = performance.now();
            if (getGameState() === GAME_STATES.PAUSED) {
                _needForcedRender = true;
            }
            if (audioCtx && audioCtx.state === "suspended") {
                audioCtx.resume().catch(() => {});
            }
            engine.resize();
            engine.runRenderLoop(renderLoopFn);
        }
    });

    const renderLoopFn = () => {
        const now = performance.now();
        const currentState = getGameState();
        const isPaused = currentState === GAME_STATES.PAUSED;
        const isGameActive = currentState === GAME_STATES.PLAYING;

        // ── GPU RENDER THROTTLING SAAT PAUSED ─────────────────────────
        // When paused, cap 3D GPU rendering to ~10 FPS (100ms),
        // saving 85-95% GPU power, unless an immediate re-render was forced by settings change.
        if (isPaused) {
            if (!_needForcedRender && (now - _lastPauseRenderTime < PAUSE_RENDER_INTERVAL_MS)) {
                return; // Early exit: completely skip all GPU passes & draw calls
            }
            _lastPauseRenderTime = now;
            _needForcedRender = false;
        }

        let dtMs = now - prev;
        prev = now;
        if (dtMs > 100) dtMs = 100;
        const realDt = dtMs / 1000;
        hitStop.tick(realDt);

        const dt = (!isGameActive || S.freezeTime || hitStop.active) ? 0 : realDt;
        time += dt;


        pollInput();

        if (input.hudPressed) {
            hudVisible = !hudVisible;
            document.body.classList.toggle("hud-hidden", !hudVisible);
            notif.setVisible(hudVisible);
            hints.setVisible(hudVisible);
            hudSpellBar.setVisible(hudVisible);
            hudStaminaArc.setVisible(hudVisible);
            if (!hudVisible && hints.visible) {
                hints.fade();
            }
        }

        if (input.spellPressed >= 1 && input.spellPressed <= 3) {
            if (spells.getSlotCooldown(input.spellPressed) <= 0) {
                hudSpellBar.flashCast(input.spellPressed);
            }
        }




        // Per-system CPU timing. Babylon's WebGPU timestamp queries are
        // whole-frame, so the GPU row is a total and these are not subdivisions
        // of it — the overlay labels them `cpu` for that reason.
        const tFrame = performance.now();
        let tChar = tFrame;
        let tSpells = tFrame;
        let tTerrain = tFrame;
        let tVfx = tFrame;

        if (isGameActive) {
            character.update(dt, rig);
            terrain.heightfield.clampToPlayArea(character.position);

            // Milestone polling — after character.update(), before rig/spells.
            tickMilestones(dt, { character, spells, terrain, time });
            
            // Update ambient and surf audio
            updateAmbient(character.speed01, character.surfActive && character.surf > 0.5, dt, character.iceFactor);
            const isSurfingGround = character.surfActive && character.surf > 0.5 && character.grounded;
            surfAudio.updateSurf(character.speed01, character.carve, isSurfingGround, character.iceFactor, character.hockeyStopping || false);

            // ══════════════════════════════════════════════════════════════════
            // JET TURBO BOOSTER: Audio & VFX Ignition / Venting Dispatch
            // ══════════════════════════════════════════════════════════════════
            if (character.justIgnitedTurbo) {
                hitStop.trigger(0.095); // 95ms (~6 frames) visceral impact freeze frame on rocket ignition!
                turboAudio.playIgnition(1.0);
                if (spray && spray.emitTurboIgnitionBlast) {
                    spray.emitTurboIgnitionBlast(character.position, character.facing, character.iceFactor);
                }
                character.justIgnitedTurbo = false;
            }

            if (character.justVentedTurbo) {
                const ventPressure = character.getTurboPressure ? character.getTurboPressure() : 1.0;
                turboAudio.playBlowOffValve(ventPressure);
                if (spray && spray.emitTurboVentPuff && isSurfingGround) {
                    spray.emitTurboVentPuff(character.position, character.facing, ventPressure);
                }
                character.justVentedTurbo = false;
            }

            if (character.justBrokeSoundBarrier) {
                hitStop.trigger(0.06); // 60ms transonic sonic boom freeze frame!
                turboAudio.playSonicBoom();
                if (spray && spray.emitSonicBoomVaporCone) {
                    spray.emitSonicBoomVaporCone(character.position, character.facing, character.speed);
                }
                character.justBrokeSoundBarrier = false;
            }

            const turboIntensity = character.getTurboIntensity ? character.getTurboIntensity() : 0;
            const turboGForce = character.getTurboGForce ? character.getTurboGForce() : 0;
            turboAudio.update(turboIntensity, character.speed01, turboGForce, character.isBoosting, character.lean);

            // Continuous high-velocity jet exhaust propellant particles & steam sublimation
            if (turboIntensity > 0.05 && spray && isSurfingGround) {
                if (spray.emitTurboExhaust) {
                    spray.emitTurboExhaust(character.position, character.facing, character.speed, turboIntensity, character.iceFactor);
                }
                if (spray.emitTurboSteamSublimation) {
                    spray.emitTurboSteamSublimation(character.position, character.facing, turboIntensity, character.iceFactor > 0.25);
                }
            }

            if (character.shorelineCrossing && character.speed > 1.2) {
                surfAudio.playShorelineTransition(character.speed, character.justEnteredIce);
            }

            // Update 3D Audio Listener to match the camera
            const listener = audioCtx.listener;
            if (listener.positionX) {
                listener.positionX.value = rig.camera.position.x;
                listener.positionY.value = rig.camera.position.y;
                listener.positionZ.value = rig.camera.position.z;
                listener.forwardX.value = rig.forward.x;
                listener.forwardY.value = rig.forward.y;
                listener.forwardZ.value = rig.forward.z;
                listener.upX.value = rig.up.x;
                listener.upY.value = rig.up.y;
                listener.upZ.value = rig.up.z;
            }

            // Landing camera shake: feed the impact back into the camera rig.
            if (character.landingImpact > 0) {
                const impact = character.landingImpact;
                character.landingImpact = 0; // Clear immediately to prevent re-triggering freeze loop

                rig.addTrauma(impact * 0.7);
                
                playLanding(impact, character.iceFactor);

                if (character.iceFactor > 0.25 && contact && contact.stampIceFracture && impact > 0.35) {
                    contact.stampIceFracture(character.position.x, character.position.z, impact * character.iceFactor);
                }

                if (character.iceFactor > 0.15 && spray && spray.emitIceSparks && impact > 0.2) {
                    spray.emitIceSparks(character.position.x, character.position.y, character.position.z, 0, 1.5, 0, Math.round(24 * character.iceFactor), 1.4);
                }

                if (impact > 0.1) {
                    spray.emitLandingDust(character.position, impact, character.iceFactor);
                }
                // Trigger hit-stop (freeze frame) for heavy landings.
                const iceHitThreshold = character.iceFactor > 0.3 ? 0.35 : 0.6;
                if (impact > iceHitThreshold) {
                    hitStop.trigger(0.03 + (impact - iceHitThreshold) * 0.12);
                }
            }

            // Pose and simulate before the contact pass
            figure.update(dt, time, spells.lights);
            if (figure.stepsThisFrame > 0) {
                for (let i = 0; i < figure.stepsThisFrame; i++) {
                    playFootstep(character.speed, character.position.x, character.position.y, character.position.z, character.iceFactor);
                    
                    if (character.speed > 3.0 && character.surf <= 0.1) {
                        spray.emitLandingDust(character.position, 0.15 * (1.0 - character.iceFactor));
                    }
                }
            }

            contact.update(dt);
            tChar = performance.now();

            _vel.copyFrom(character.velocity);
            const decelGForce = character.getDecelGForce ? character.getDecelGForce() : 0;
            rig.update(dt, character.position, _vel, character.lean, character.speed01, turboIntensity, turboGForce, decelGForce);

            post.turboHeat = turboIntensity;
            post.update(dt, character.streak01, rig.distance);
            sky.update();
            sky.render(rig, time);
            shadows.update(rig.camera, sky.sunDir);

            spells.update(dt, rig.camera.position);
            hudSpellBar.tick(dt);
            hudStaminaArc.tick(dt, character, scene, engine);

            if (spells.ribbon.justSplashed) {
                hitStop.trigger(0.05); // 50 ms freeze on ribbon water impact
                spells.ribbon.justSplashed = false;
            }
            if (spells.glacialShards.justHit) {
                hitStop.trigger(0.03); // 30 ms freeze on shard strike
                spells.glacialShards.justHit = false;
            }
            if (spells.iceSpikes.justHit) {
                hitStop.trigger(0.04); // 40 ms freeze on spike burst
                spells.iceSpikes.justHit = false;
            }

            // ── Spell audio dispatch —— all per-spell audio routing lives in audioBridge.js
            tickSpellAudio(time, spells, character, spellAudio, spray);

            // Jet booster queues terrain deformation brushes, particles, and dynamic flame light
            jetBooster.update(dt, character, rig, terrain.deform, spray);
            spells.flushLights();

            tSpells = performance.now();
            terrain.update(rig.camera.position, character.position, dt, time);
            tTerrain = performance.now();

            figure.sync(rig.camera.position);
            wake.update(dt, rig.camera.position);
            auroraSilk.update(dt, character, time, rig);
            sublimation.update(dt, character.position);
            spray.update(dt, rig.camera.position);
            tVfx = performance.now();
        } else if (currentState === GAME_STATES.MAIN_MENU) {
            // ── MAIN MENU BACKGROUND MODE: Serene, peaceful landscape rendering ──
            // Character stands still in idle stance, camera gently rotates.
            // All audio remains silent until an expedition is launched.
            _vel.set(0, 0, 0);
            rig.theta += realDt * 0.12;
            rig.update(realDt, character.position, _vel, 0, 0, 0, 0, 0);

            figure.update(realDt, time, spells.lights);
            figure.sync(rig.camera.position);

            post.turboHeat = 0;
            post.update(realDt, 0, rig.distance);
            sky.update();
            sky.render(rig, time);
            shadows.update(rig.camera, sky.sunDir);

            terrain.update(rig.camera.position, character.position, 0, time);

            tChar = tFrame;
            tSpells = tFrame;
            tTerrain = tFrame;
            tVfx = tFrame;
        } else {
            // ── STATIC PAUSED FRAME (CPU BYPASS) ─────────────────────────
            // When paused, skip all physics, IK, snow stamping, particle emitter, and compute passes.
            // Only update screen-space matrix uniforms and render static state.
            post.turboHeat = 0;
            post.update(0, 0, rig.distance);
            if (_needForcedRender) {
                sky.update();
                sky.render(rig, time);
                shadows.update(rig.camera, sky.sunDir);
                figure.sync(rig.camera.position);
            }
            tChar = tFrame;
            tSpells = tFrame;
            tTerrain = tFrame;
            tVfx = tFrame;
        }

        scene.render();
        post.endFrame();
        const tRender = performance.now();

        mark("cpu character", tChar - tFrame);
        mark("cpu spells", tSpells - tChar);
        mark("cpu terrain", tTerrain - tSpells);
        mark("cpu wake+spray", tVfx - tTerrain);
        mark("cpu submit", tRender - tVfx);
        mark("cpu total", tRender - tFrame);
        stats.gpuMs = engine.getGPUFrameTimeCounter().lastSecAverage / 1e6;

        endFrameDraws();
        stats.triangles =
            (terrain.mesh.metadata ? terrain.mesh.metadata.triangles : 0) +
            (S.showCharacter ? figure.triangles : 0) +
            (wake.mesh.isVisible ? wake.mesh.metadata.triangles : 0) +
            spells.triangles +
            spray.liveCount * 2;

        sample(dtMs);
        checkSpike(dtMs);
        overlay.update(dtMs, engine);

        endFrame();
    };

    engine.runRenderLoop(renderLoopFn);

    await loading.done();
    setTimeout(() => overlay.resetSpikes(), 800);

    globalThis.SNOWFLOW = {
        engine, scene, rig, character, figure, contact, spray, wake, auroraSilk, jetBooster, spells,
        overlay, terrain, sky, shadows, post, depthPass,
        S, input, perfStats: stats, milestoneNotif: notif,
    };
}

boot().catch((err) => {
    console.error(err);
    loading.fail("Startup failed — see console.");
});
