---
name: snowflow-architecture
description: Comprehensive architecture, coding standards, and lifecycle guidelines for the Snowflow Demo codebase (Babylon.js WebGPU / WGSL). Use this skill whenever adding new gameplay features, spells, enemies, VFX, terrain simulations, procedural audio, custom WGSL shaders, or refactoring existing modules. Enforces Zero-Asset, Zero-Allocation render loop, and pipeline warm-up rules.
---

# Snowflow Architecture & Engineering Skill

Use this skill whenever working on the **Snowflow Demo** codebase to ensure strict adherence to technical constraints, performance optimizations, and design patterns.

---

## 🏛️ Core Technical Axioms

### 1. Zero External Assets (Zero-Asset Architecture)
- **NO external files**: Never load or import `.gltf`, `.obj`, `.fbx`, `.png`, `.jpg`, `.mp3`, `.wav`, or `.ogg`.
- **Procedural Geometry**: All 3D meshes are lofted or calculated analytically via typed arrays (see `src/character/build.js`, `src/terrain/clipmapMesh.js`, `src/spells/crystals.js`).
- **Procedural Audio**: All sounds must be synthesized at runtime via Web Audio API (see `src/audio/`).
- **Procedural Textures & Shading**: Noise, normals, sparkles, and SSS are computed in GPU WGSL shaders.

### 2. Zero-Allocation Render Loop (Anti-GC Spikes)
- **Zero garbage collection during gameplay**: Never allocate objects inside `engine.runRenderLoop`, `update(dt)`, or `tick()`.
- **Module-Scope Scratch Variables**: Pre-allocate scratch vectors, quaternions, and typed arrays at file level:
  ```javascript
  const _scratchVec = new Vector3();
  const _scratchArray = new Float32Array(3);
  ```
- **Object Pools**: For particles, crystals, lights, or audio nodes, pre-allocate pools during construction.

### 3. WebGPU & Pure WGSL
- Target is purely WebGPU (`WebGPUEngine`). No WebGL fallback.
- Shaders are written in WGSL and registered in `src/shaders/registry.js`.
- Shared code is included via `#include<...>`.

### 4. Framerate-Independent Simulation
- Never use naive `lerp` in per-frame updates.
- Always use `expDamp(cur, target, rate, dt)` from `src/core/mathUtils.js`.
- Respect `HitStopTimer` (`hitStop.active`) for visceral impact freeze frames.

---

## 📂 Subsystem Quick Reference

| Subsystem | Key Files | Purpose |
|---|---|---|
| **Boot & Loop** | `src/main.js` | Boot sequence, pipeline warmup, render loop orchestration. |
| **Core & State** | `src/core/gameState.js`, `src/core/settings.js`, `src/core/hitStop.js`, `src/core/mathUtils.js`, `src/core/perf.js` | State machine, flat settings store `S`, micro freeze frames, ring profiler. |
| **Character** | `src/character/build.js`, `src/character/figure.js`, `src/character/cloth.js`, `src/character/controller.js`, `src/character/snowContact.js`, `src/character/character.js` | Procedural mesh, 18-bone skeleton with 2-bone IK & foot planting lock, Verlet cloth, walk/surf physics, snow stamps. |
| **Terrain & Snow** | `src/terrain/clipmapMesh.js`, `src/terrain/terrain.js`, `src/terrain/deformation.js`, `src/terrain/heightfield.js`, `src/terrain/surfaceState.js` | 8-ring nested clipmap, toroidal 2048² RGBA16F GPU snow buffer, macro height baking, ice/snow surface classifier. |
| **Spells** | `src/spells/spellSystem.js`, `src/spells/spellLights.js`, `src/spells/waterBody.js`, `src/spells/crystals.js`, `src/spells/_spellTemplate.js` | Spell dispatcher, dynamic light pool, shared water mesh, crystal field. |
| **Audio** | `src/audio/audioBridge.js`, `src/audio/audioUtils.js`, `src/audio/ambient.js`, `src/audio/footstep.js`, `src/audio/surf.js`, `src/audio/spells/` | Web Audio API procedural synthesis, 3D spatial panner router. |
| **VFX** | `src/vfx/particles.js`, `src/vfx/surfWake.js`, `src/vfx/auroraSilk.js`, `src/vfx/jetBooster.js` | GPU snow spray & sparks, swept wave carving mesh, aurora ribbon, jet thruster plumes. |
| **Render & Post** | `src/render/shadows.js`, `src/render/sky.js`, `src/render/depthPass.js`, `src/post/postChain.js` | 3-cascade CSM with PCSS, Nishita atmosphere, linear depth prepass, TAA, Bloom, Volumetrics, SSR, AgX tonemap. |
| **UI & HUD** | `src/ui/menuSystem.js`, `src/ui/overlay.js`, `src/ui/hudSpellBar.js`, `src/ui/elements/dom.js` | Menu transitions, real-time performance profiler overlay (F1/`), action bar, native DOM `el()`. |

---

## 📋 Standard Workflow for Adding New Features

### 1. Adding a New Action Spell
1. Duplicate `src/spells/_spellTemplate.js` into `src/spells/mySpell.js`.
2. Implement trigger, update loop, snow deformation brushes (`ctx.deform.brush`), particles (`ctx.spray`), and dynamic lights (`ctx.lights.addLight`).
3. If impactful, set `this.justHit = true` to trigger a hit-stop freeze frame.
4. Instantiate in `src/spells/spellSystem.js` constructor and append to `this.spells`.
5. Create audio synthesizer in `src/audio/spells/MySpellAudio.js` using `_audioTemplate.js`, export in `src/audio/spells/index.js`, and route in `src/audio/audioBridge.js`.
6. Add warm-up logic to `warmUp()` in `src/spells/spellSystem.js`.

### 2. Adding a New Visual Effect / Shader Pass
1. Write `.wgsl` shaders in `src/shaders/`.
2. Register in `src/shaders/registry.js` into `ShaderStore.ShadersStoreWGSL`.
3. If casting depth or shadows, register to `DepthPass` (`depthPass.registerCaster(mesh, mat)`).
4. Add warmup in `src/main.js` during the `compiling pipelines` loading phase.

### 3. Adding a Live Settings Parameter
1. Add key & default value to `S` in `src/core/settings.js`.
2. Add widget metadata to `SCHEMA` in `src/core/settings.js`.
3. Access `S.myKey` in render loop or subscribe via `onChange("myKey", fn)`.
