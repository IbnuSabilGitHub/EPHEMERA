/**
 * SNOWFLOW — entry point and frame orchestration.
 *
 * WebGPU only, by design. No WebGL path, no feature-detect branches: if the
 * adapter isn't there we say so once and stop.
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
import { SpellSystem } from "./spells/spellSystem.js";
import { Overlay } from "./ui/overlay.js";
import { Sky } from "./render/sky.js";
import { ShadowSystem } from "./render/shadows.js";
import { Terrain } from "./terrain/terrain.js";
import { DepthPass } from "./render/depthPass.js";
import { PostChain } from "./post/postChain.js";
import { whenReady } from "./core/gpuUtil.js";
import * as loading from "./core/loading.js";
import { initProgress, getProgress, saveAudioSettings } from "./core/progress.js";
import { initMilestones, tickMilestones } from "./core/milestoneTracker.js";
import { initAmbient, updateAmbient } from "./audio/ambient.js";
import { setSFXVolumeCallback } from "./ui/components/settingsTab.js";
import { initFootstep, playFootstep, playLanding, playIceCrackImpact, setSFXVolume } from "./audio/footstep.js";
import { SpellAudio } from "./audio/spells.js";
import { SurfAudio } from "./audio/surf.js";
import { MilestoneNotif } from "./ui/milestoneNotif.js";
import { ControlHints } from "./ui/hints.js";
import { MenuSystem } from "./ui/menuSystem.js";
import { setGameState, getGameState, GAME_STATES, isPlaying, onStateChange } from "./core/gameState.js";



// ------------------------------------------------------- module-scope scratch
const _vel = new Vector3();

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
        wake.material, spray.material
    );
    spells.registerPrepass(depthPass);

    // Aurora Silk booster trail VFX
    const auroraSilk = new AuroraSilkSystem(scene, terrain, spells);

    // The rig needs ground heights to keep the spring arm above the snow.
    rig.groundAt = (x, z) => terrain.heightAt(x, z);

    const post = new PostChain(scene, rig.camera, depthPass, sky);

    const overlay = new Overlay({ rig, character });
    const menuSystem = new MenuSystem(canvas);
    initInput(canvas, { onToggleOverlay: () => overlay.toggle() });

    // ---------------------------------------------------------- progress/milestones
    const notif = new MilestoneNotif();
    const hints = new ControlHints();
    let hudVisible = true;

    onStateChange((state) => {
        if (state === GAME_STATES.PLAYING) {
            hints.start();
        }
    });
    initProgress();
    const progress = getProgress();

    // ----------------------------------------------------------------- hook audio
    setSFXVolumeCallback((val) => {
        setSFXVolume(val);
        if (spellAudio) spellAudio.setVolume(val);
        if (surfAudio) surfAudio.setVolume(val);
        progress.settings.volumeSFX = val;
        saveAudioSettings(val);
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
    masterGain.connect(audioCtx.destination);
    
    // Listen for master volume changes
    onChange('masterAudio', (val) => {
        if (audioCtx) {
            masterGain.gain.setTargetAtTime(val, audioCtx.currentTime, 0.05);
        }
    });

    initAmbient(audioCtx, masterGain);
    initFootstep(audioCtx, masterGain);
    const spellAudio = new SpellAudio(audioCtx, masterGain);
    spells.audio = spellAudio;
    const surfAudio = new SurfAudio(audioCtx, masterGain);
    overlay.attach({ spellAudio, surfAudio });
    const prevSpellActive = [false, false, false, false, false, false, false];
    let prevRibbonHeld = false;
    let prevRibbonSplashed = false;
    let lastWhooshTime = 0;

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
    
    // Hit-stop timer for game-feel freeze frames (in seconds)
    let hitStopTimer = 0;

    engine.runRenderLoop(() => {
        const now = performance.now();
        let dtMs = now - prev;
        prev = now;
        if (dtMs > 100) dtMs = 100;
        
        const realDt = dtMs / 1000;
        if (hitStopTimer > 0) {
            hitStopTimer -= realDt;
        }
        
        const currentState = getGameState();
        const isGameActive = currentState === GAME_STATES.PLAYING;

        if (currentState === GAME_STATES.MAIN_MENU) {
            rig.theta += realDt * 0.12;
        }

        const dt = (!isGameActive || S.freezeTime || hitStopTimer > 0) ? 0 : realDt;
        time += dt;


        pollInput();

        if (input.hudPressed) {
            hudVisible = !hudVisible;
            document.body.classList.toggle("hud-hidden", !hudVisible);
            notif.setVisible(hudVisible);
            hints.setVisible(hudVisible);
            if (!hudVisible && hints.visible) {
                hints.fade();
            }
        }

        if (input.skinPressed) {
            const skinList = ["ice", "fire", "void", "nature", "gold"];
            const idx = skinList.indexOf(S.characterSkin);
            const nextSkin = skinList[(idx + 1) % skinList.length];
            set("characterSkin", nextSkin);
            notif.show("Skin Equipped: " + nextSkin.toUpperCase());
        }

        if (input.outfitPressed) {
            const outfitList = ["archmage", "battlemage", "wanderer", "scholar", "minimal"];
            const idx = outfitList.indexOf(S.characterOutfit);
            const nextOutfit = outfitList[(idx + 1) % outfitList.length];
            set("characterOutfit", nextOutfit);
            notif.show("Outfit Equipped: " + nextOutfit.toUpperCase());
        }


        // Per-system CPU timing. Babylon's WebGPU timestamp queries are
        // whole-frame, so the GPU row is a total and these are not subdivisions
        // of it — the overlay labels them `cpu` for that reason.
        const tFrame = performance.now();

        character.update(dt, rig);
        terrain.heightfield.clampToPlayArea(character.position);

        // Milestone polling — after character.update(), before rig/spells.
        tickMilestones(dt, { character, spells, terrain, time });
        
        // Update ambient and surf audio
        updateAmbient(character.speed01, character.surfActive && character.surf > 0.5, dt, character.iceFactor);
        const isSurfingGround = character.surfActive && character.surf > 0.5 && character.grounded;
        surfAudio.updateSurf(character.speed01, character.carve, isSurfingGround, character.iceFactor, character.hockeyStopping || false);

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
        // landingImpact is 0 on all frames except the one where the character
        // touches down; on that frame it is 0..1 proportional to drop speed.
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
            // Trigger Hit-Stop (freeze frame) for heavy landings (crisper threshold on ice)
            const iceHitThreshold = character.iceFactor > 0.3 ? 0.35 : 0.6;
            if (impact > iceHitThreshold) {
                hitStopTimer = 0.03 + (impact - iceHitThreshold) * 0.12;
            }
        }


        // Pose and simulate before the contact pass: the footprints are stamped
        // at the boot's actual planted position, which only exists once the
        // figure has been solved.
        figure.update(dt);
        if (figure.stepsThisFrame > 0) {
            for (let i = 0; i < figure.stepsThisFrame; i++) {
                playFootstep(character.speed, character.position.x, character.position.y, character.position.z, character.iceFactor);
                
                // Snow kicks: kick up a small powder spray on running strides
                if (character.speed > 3.0 && character.surf <= 0.1) {
                    spray.emitLandingDust(character.position, 0.15 * (1.0 - character.iceFactor));
                }
            }
        }


        contact.update(dt);
        const tChar = performance.now();

        _vel.copyFrom(character.velocity);
        rig.update(dt, character.position, _vel, character.lean, character.speed01);

        // Jitters the projection and republishes everything the screen-space
        // passes derive from the camera. Must be after the rig has moved and
        // before anything reads `scene.getTransformMatrix()` — which the depth
        // prepass and the beauty pass both do.
        post.update(dt, character.streak01, rig.distance);
        sky.update();
        sky.render(rig, time);
        shadows.update(rig.camera, sky.sunDir);
        // After the shadow refit, so the water and the ice carry this frame's
        // cascade matrices; before the terrain, so the brushes every spell
        // writes are in the staging array when the simulation pass runs.
        spells.update(dt, rig.camera.position);

        if (spells.ribbon.justSplashed) {
            hitStopTimer = 0.05; // 50ms freeze frame for satisfying ribbon impact
            spells.ribbon.justSplashed = false;
        }
        if (spells.glacialShards.justHit) {
            hitStopTimer = 0.03; // 30ms freeze frame for satisfying shard impact
            spells.glacialShards.justHit = false;
        }
        if (spells.iceSpikes.justHit) {
            hitStopTimer = 0.04; // 40ms freeze frame for satisfying ice spike impact
            spells.iceSpikes.justHit = false;
        }

        for (let i = 0; i < spells.spells.length; i++) {
            let isActive = spells.spells[i].active;
            if (i === 3) {
                isActive = spells.crystallize.isGrowing();
            }
            const spell = spells.spells[i];
            
            // Extract position for 3D Panner
            let px = 0, py = 0, pz = 0;
            if (i === 0) { // Sweep
                px = spell.ox + spell.dx * spell.reach;
                py = character.position.y;
                pz = spell.oz + spell.dz * spell.reach;
            } else if (i === 1) { // GlacialShards
                px = character.position.x;
                py = character.position.y;
                pz = character.position.z;
            } else if (i === 2 || i === 3) { // Bloom & Crystallize
                px = spell.x;
                py = spell.y;
                pz = spell.z;
            } else if (i === 4) { // Vortex
                px = spell.x;
                py = character.position.y + 2.0;
                pz = spell.z;
            } else if (i === 5) { // Ribbon
                px = spell.tipX;
                py = spell.tipY;
                pz = spell.tipZ;
            } else if (i === 6) { // IceSpikes
                px = spell.x;
                py = spell.y;
                pz = spell.z;
            }

            if (isActive && !prevSpellActive[i]) {
                spellAudio.startSpell(i, px, py, pz);
                prevSpellActive[i] = true;
                if (i === 5) {
                    prevRibbonHeld = true;
                    prevRibbonSplashed = false;
                }
            } else if (!isActive && prevSpellActive[i]) {
                spellAudio.stopSpell(i, px, py, pz);
                prevSpellActive[i] = false;
                if (i === 5) {
                    prevRibbonHeld = false;
                    prevRibbonSplashed = false;
                }
            }

            if (isActive && i === 5) {
                if (spell.held && !prevRibbonHeld) {
                    prevRibbonHeld = true;
                    spellAudio.startSpell(5, px, py, pz);
                } else if (!spell.held && prevRibbonHeld) {
                    spellAudio.throwRibbon(px, py, pz);
                    prevRibbonHeld = false;
                }

                if (spell.held && character.surfActive && character.grounded) {
                    // Emit extra water/snow spray at the character's feet to represent water lubrication
                    const sp = spells.ctx.spray;
                    if (sp) {
                        const px = character.position.x;
                        const py = character.position.y;
                        const pz = character.position.z;
                        const fx = Math.sin(character.facing);
                        const fz = Math.cos(character.facing);
                        // Emit behind the player
                        const total = Math.random() < 0.4 ? 2 : 1;
                        for (let k = 0; k < total; k++) {
                            const isDrop = Math.random() < 0.6;
                            sp.emit(
                                px - fx * 0.4 + (Math.random() - 0.5) * 0.3,
                                py + 0.05,
                                pz - fz * 0.4 + (Math.random() - 0.5) * 0.3,
                                -fx * character.speed * 0.2 + (Math.random() - 0.5) * 1.5,
                                1.5 + Math.random() * 2.0,
                                -fz * character.speed * 0.2 + (Math.random() - 0.5) * 1.5,
                                isDrop ? 0.020 + Math.random() * 0.034 : 0.055 + Math.random() * 0.095,
                                0.4 + Math.random() * 0.4,
                                isDrop ? 1 : 0, // 1 = droplet, 0 = powder/mist
                                isDrop ? 0.6 : 2.2
                            );
                        }
                    }
                }

                if (spell._splashed && !prevRibbonSplashed) {
                    spellAudio.hitRibbon(px, py, pz);
                    prevRibbonSplashed = true;
                }
                
                const dx = px - character.position.x;
                const dy = py - (character.position.y + 1.0);
                const dz = pz - character.position.z;
                const distSq = dx * dx + dy * dy + dz * dz;
                const speedSq = spell._vx * spell._vx + spell._vy * spell._vy + spell._vz * spell._vz;
                
                if (distSq < 20.0 && speedSq > 144.0 && (time - lastWhooshTime) > 0.5) {
                    spellAudio.playWhoosh(px, py, pz);
                    lastWhooshTime = time;
                }
            }

            if (isActive) {
                spellAudio.updatePosition(i, px, py, pz, character.speed, spells.glacialShards.ammo);
            }
        }

        const tSpells = performance.now();
        terrain.update(rig.camera.position, character.position, dt, time);
        const tTerrain = performance.now();
        // After the shadow refit, so the figure's uniforms carry this frame's
        // cascade matrices rather than last frame's.
        figure.sync(rig.camera.position);
        // Before the spray: the wake decides where its own lip is, and the
        // grains it sheds have to be in the pool before the pool is uploaded.
        wake.update(dt, rig.camera.position);
        auroraSilk.update(dt, character, time, rig);
        sublimation.update(dt, character.position);
        spray.update(dt, rig.camera.position);
        const tVfx = performance.now();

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
    });

    await loading.done();
    setTimeout(() => overlay.resetSpikes(), 800);

    globalThis.SNOWFLOW = {
        engine, scene, rig, character, figure, contact, spray, wake, auroraSilk, spells,
        overlay, terrain, sky, shadows, post, depthPass,
        S, input, perfStats: stats, milestoneNotif: notif,
    };
}

boot().catch((err) => {
    console.error(err);
    loading.fail("Startup failed — see console.");
});
