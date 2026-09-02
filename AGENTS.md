# ❄️ SNOWFLOW DEMO: ARCHITECTURE & CODING STANDARDS (MANDATORY)

> **MANDATORY INSTRUCTION FOR ALL AI AGENTS (Antigravity, Cursor, Claude Code, Windsurf, Copilot):**
> Read and follow this document STRICTLY before adding, refactoring, or modifying any code in this repository.

---

## 🚫 1. CORE PILLARS & NON-NEGOTIABLE CONSTRAINTS

### A. Zero External 3D/Audio/Texture Assets
* **NO external assets**: Never import, load, or reference `.gltf`, `.obj`, `.fbx`, `.png`, `.jpg`, `.mp3`, `.wav`, or `.ogg`.
* **100% Procedural Geometry**: All 3D meshes are lofted/constructed mathematically (see `src/character/build.js`, `src/terrain/clipmapMesh.js`, `src/spells/crystals.js`).
* **100% Procedural Audio**: All sound effects (footsteps, surf carving, wind ambience, spell impacts) are synthesized via Web Audio API oscillators, noise nodes, and biquad filters (see `src/audio/`).
* **100% Procedural Shading**: Textures, normal details, and noise are computed directly in WGSL shaders on the GPU.

### B. Zero-Allocation Render Loop (Anti-GC Spike)
* **NEVER allocate memory in the per-frame loop (`engine.runRenderLoop`) or in any `update(dt)` / `tick()` method.**
* ❌ Forbidden in render loop: `new Vector3()`, `new Array()`, `new Object()`, `{ ... }`, `.map()`, `.filter()`, closures in loops.
* ✅ Allocate module-scope scratch variables once at file scope:
  ```javascript
  // File-level scratch objects (reused every frame)
  const _scratchVec = new Vector3();
  const _scratchArray = new Float32Array(3);
  ```
* ✅ Use static TypedArrays (`Float32Array`, `Uint16Array`), pre-allocated object pools, and GPU `RawTexture` buffers.

### C. WebGPU First & Native WGSL Shaders
* The project uses pure WebGPU via `@babylonjs/core`. There is **NO WebGL fallback**.
* All custom shaders must be written in **WGSL** and registered in `src/shaders/registry.js` into Babylon's `ShaderStore`.
* Shared WGSL code belongs in `src/shaders/lib/` and is included via `#include<...>`.

### D. Framerate-Independent Physics & Easing
* ❌ Do NOT use standard `lerp(cur, target, factor)` inside per-frame updates (framerate dependent).
* ✅ Use exponential decay: `expDamp(cur, target, rate, dt)` from `src/core/mathUtils.js`.
* Cap dt at 100ms and respect `HitStopTimer` (`hitStop.active`) for game-feel freeze frames.

---

## 📂 2. DIRECTORY STRUCTURE & RESPONSIBILITIES

```
snowflow_demo/
├── src/
│   ├── main.js                  # Boot sequence, pipeline warmup, render loop orchestrator
│   ├── core/                    # Engine state, settings, camera rig, input, mathUtils, perf
│   │   ├── camera.js            # Spring-damper orbit camera rig with camera shake / trauma
│   │   ├── gameState.js         # State machine (LOADING, MAIN_MENU, PLAYING, PAUSED)
│   │   ├── hitStop.js           # Micro freeze-frame juice on hits & landings
│   │   ├── input.js             # Input polling and key mappings
│   │   ├── mathUtils.js         # expDamp and pure math helpers
│   │   ├── perf.js              # Ring-buffer CPU/GPU timing & spike detection
│   │   ├── progress.js          # LocalStorage persistence for loadouts, volume, unlocks
│   │   └── settings.js          # Central flat plain-object store (S) + SCHEMA + onChange()
│   ├── character/               # Character procedural geometry, skeleton IK, cloth, locomotion
│   │   ├── build.js             # Procedural body, fur, and cloth mesh vertices
│   │   ├── character.js         # Transforms & bone matrix upload to GPU RawTexture
│   │   ├── cloth.js             # Verlet cloth garment simulation
│   │   ├── controller.js        # Locomotion kinematics (Walk & Surf physics)
│   │   ├── figure.js            # 18-bone skeleton with 2-bone IK foot-planting
│   │   └── snowContact.js       # Translates footsteps and carving to snow deformation
│   ├── terrain/                 # Continuous terrain clipmap & GPU snow simulation
│   │   ├── clipmapMesh.js       # 8-ring nested clipmap geometry
│   │   ├── deformation.js       # 2048² RGBA16F toroidal GPU snow state buffer
│   │   ├── heightfield.js       # Macro height baking (R32F) and CPU height queries
│   │   ├── surfaceState.js      # Surface classification (snow factor vs ice factor)
│   │   └── terrain.js           # Terrain mesh and material orchestration
│   ├── spells/                  # Action Mage spell system & dynamic light pool
│   │   ├── spellSystem.js       # Central spell dispatcher, casting blend, and light pool
│   │   ├── spellLights.js       # Dynamic 4-point light pool
│   │   ├── waterBody.js         # Single-draw-call procedural water mesh
│   │   ├── crystals.js          # 96-instance hexagonal ice crystal pool
│   │   ├── _spellTemplate.js    # Standard boilerplate template for new spells
│   │   └── [spellName].js       # Individual spell logic (Sweep, Bloom, IceSpikes, etc.)
│   ├── render/ & post/          # Cascaded shadows, Nishita atmosphere, depth pass, post-chain
│   ├── vfx/                     # Procedural particle fields, surf wake, jet booster, aurora
│   ├── audio/                   # Web Audio API synthesizers
│   │   ├── audioBridge.js       # Mediator routing spell world positions to 3D spatial panners
│   │   ├── audioUtils.js        # Synthesizer utilities, noise buffers, reverbs
│   │   └── spells/              # Individual spell audio synths (_audioTemplate.js)
│   ├── shaders/                 # WGSL source files, shared libraries, and registry.js
│   └── ui/                      # HUD, MenuSystem, Settings overlay, DOM helpers (el)
```

---

## 🛠️ 3. STEP-BY-STEP RECIPES FOR COMMON TASKS

### A. Adding a New Action Spell
1. **Create Spell Logic**: Copy `src/spells/_spellTemplate.js` to `src/spells/yourSpell.js`.
2. **Implement**:
   - Write deformation brushes to `this.ctx.deform.brush(...)`.
   - Emit spray particles via `this.ctx.spray`.
   - Register dynamic lighting via `this.ctx.lights.addLight(...)`.
   - Trigger micro freeze frames via `this.justHit = true` if high-impact.
3. **Register in Dispatcher**: Add to `src/spells/spellSystem.js` inside constructor and `this.spells` array.
4. **Create Audio Synthesizer**: Create `src/audio/spells/YourSpellAudio.js` (using `_audioTemplate.js`), export from `src/audio/spells/index.js`, and connect in `src/audio/spells.js` and `src/audio/audioBridge.js`.
5. **Warm-Up**: If allocating new meshes or materials, register warm-up in `warmUp()` in `src/spells/spellSystem.js`.

### B. Adding a New Live Setting / Tuning Parameter
1. Add default value to `S` in `src/core/settings.js`.
2. Add metadata (min, max, step, category) to `SCHEMA` in `settings.js`.
3. In your subsystem, read `S.yourSetting` in the update loop or listen via `onChange("yourSetting", (val) => { ... })`.

### C. Adding a New Shader / Material Pass
1. Create `.vertex.wgsl` and/or `.fragment.wgsl` in `src/shaders/`.
2. Register in `src/shaders/registry.js` into `ShaderStore.ShadersStoreWGSL`.
3. Add a warm-up call in `src/main.js` (under `loading.phase("compiling pipelines", ...)`) before `loading.done()`.

---

## ⚠️ 4. CRITICAL PITFALLS TO AVOID

1. **DO NOT modify `src/main.js` render loop with inline complex logic**: Extract sub-logic into dedicated controller/bridge files (e.g. `audioBridge.js`, `snowContact.js`).
2. **DO NOT rely on garbage collection**: Pre-allocate arrays and buffers during `init`/`constructor`.
3. **DO NOT introduce external UI frameworks**: Use native DOM with the `el()` helper in `src/ui/elements/dom.js` and Tailwind CSS classes.
4. **DO NOT break shadow cascade or depth prepass registration**: If a new 3D mesh is created, call `depthPass.registerCaster(mesh, prepassMaterial)` if it needs to cast depth/shadows.
