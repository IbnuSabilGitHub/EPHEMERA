# SNOWFLOW — Action Mage & Procedural Engine

[![WebGPU](https://img.shields.io/badge/Render%20API-WebGPU%20%2F%20WGSL-blue.svg)](https://developer.chrome.com/docs/web-platform/webgpu)
[![Babylon.js](https://img.shields.io/badge/Framework-Babylon.js-orange.svg)](https://www.babylonjs.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A real-time procedural snow rendering, action magic, and locomotion sandbox engine built with **Babylon.js**, **WebGPU**, and hand-written **WGSL**. 

Developed from an open-source WebGPU snow rendering tech demo baseline, this project extends the concept into a rich **Action Mage Game Engine** adhering to a strict **Zero-Asset Architecture**: every 3D mesh, character skeleton, IK locomotion step, physical snow deformation, visual effect, and sound effect is generated and synthesized 100% procedurally in real-time.

> **Requirement**: A WebGPU-capable desktop browser (Chrome/Edge 113+, Firefox 141+, Safari 26+) and a discrete or modern integrated GPU. No WebGL fallback by design.

---

## Controls & Actions

| Input | Action |
|---|---|
| **Left Click** | Capture pointer / Cast primary shard |
| `W` `A` `S` `D` | Move relative to camera |
| **Mouse** | Look around · **Scroll Wheel** Zoom in / out |
| `Shift` (hold) | Sprint |
| **Right Mouse (hold)** | **Snow-surf** — carve across dunes and throw dynamic wake |
| `1` – `7` | Cast the 7 Action Spells |
| `Escape` | Open **Pause Menu** (Settings, Customization, Skill Tree) |
| `H` | Toggle **Control Hints HUD** |
| `F1` or `` ` `` | Toggle **Performance & Art Debug Overlay** |

---

## Key Features & Technical Highlights

### 1. 7 Procedural Action Spells
All magic spells run through a unified bent-water and crystal renderer sharing GPU draw calls and dynamic light pools:

1. **Sweep (`1`)** — A crescent wave of slush rises from the snow and plows a trench outward, throwing heavy lateral berms.
2. **Glacial Shards (`2`)** — Summons 3 orbiting refractive ice shards that act as projectile ammo, fired individually at high velocity.
3. **Bloom (`3`)** — A radial eruption that blasts a crater in the snow, freezing the area with glittering crystalline fallout.
4. **Crystallise (`4`)** — Grows permanent hexagonal ice prism clusters along a golden-angle spiral directly from the terrain.
5. **Vortex (`5`)** — An upward spiral of wind and lifted powder snow that strips terrain snow and suspends it aloft.
6. **Ribbon (`6`)** — A continuous stream of water tracking the player's aim; throw it to fling an arcing water whip that splashes into the snow.
7. **Ice Spikes / Glacial Crest (`7`)** — A traveling wave of sharp needle-ice clusters erupting progressively from beneath the snow.

### 2. Locomotion & Snow-Surf Physics
- **Procedural IK Gait**: 18-bone skeleton with 2-bone Inverse Kinematics and **Foot-Planting Lock** (feet lock to the world on touchdown, preventing any sliding).
- **Verlet Cloth Garment**: Coarse particle grid (24×14) simulated on CPU and reconstructed into a smooth 72×32 surface with Catmull-Rom in the vertex shader.
- **Dynamic Snow-Surf**: Momentum-driven carving with slope acceleration, edge drift, hockey-stop braking, and a swept wave mesh wake.
- **Hit-Stop Feedback**: 30–120 ms micro freeze-frames on hard ice landings and spell impacts for punchy, tactile game feel.

### 3. Real-time Snow Terrain & GPU Deformation
- **Geometry Clipmap**: 8-ring static mesh (333k triangles) rendered in a **single static draw call**; world placement, CDLOD morphing, and displacement occur purely in WGSL.
- **Persistent State Buffer**: 2048² RGBA16F toroidal buffer recording depression depth, displaced mass, compression, and ice glaze.
- **Anisotropic Infill**: Loose berms slump into trenches, and wind infills tracks over time (~71% depth survives 1 minute).

### 4. Aurora Silk VFX & Atmospheric Pipeline
- **Aurora Silk**: Flowing celestial ribbon lights dancing across the night sky with procedural WGSL noise and spring physics.
- **Physical Atmospheric Sky**: Nishita single/multiple scattering model with snow bounce irradiance LUT.
- **Raymarched Far Range**: Distant mountain peaks raymarched on the skybox with self-shadowing.
- **3-Cascade CSM**: Cascaded Shadow Maps with world-space PCSS (variable penumbra soft shadows).

### 5. Pure Procedural Web Audio Engine
No audio files exist in the project — all audio is synthesized at runtime via the Web Audio API:
- **Atmospheric Ambient**: Procedural howling wind and cold snowfield tone generator.
- **Snow Crunch Footsteps**: Procedural footstep crunches synced to foot-plant IK events.
- **Dynamic Surf Sound**: Continuous board-on-snow scraping, carve frequency shifting, and sharp hockey-stop braking audio.
- **7 Spell Audio Synthesizers**: Individual procedural sound generators for each spell (whooshes, crystal hums, ice cracks, splashes, and wind columns).
- **3D Spatial Panning**: Automated audio bridge that routes live projectile positions to 3D spatial panners.

### 6. Game State, Progression & UI
- **State Machine**: Clean flow across `LOADING` → `MAIN_MENU` → `PLAYING` → `PAUSED`.
- **Milestone Achievements**: Tracks exploration distance, surf time, air time, and spell usage with in-game toast notifications.
- **Interactive Pause Modal**: Access Settings (presets, graphics, volumes), Character Customization (skins & palette), and Skill Tree.
- **Performance Overlay (`F1`)**: Live sliders for every art uniform, draw call counters, and a ring-buffer frame time graph.

---

## Architecture & Project Layout

```
src/
├── main.js                 # Boot sequence & zero-allocation render loop
├── core/                   # Game state, input, camera rig, progress, hit-stop, math utils
├── character/              # Procedural geometry, skeleton IK, Verlet cloth, snow contact
├── spells/                 # 7 action spells, shared water body, crystals, dynamic lights
├── terrain/                # Clipmap mesh, heightfield, toroidal GPU deformation buffer
├── render/                 # Sky atmosphere, 3-cascade CSM shadows, depth prepass
├── post/                   # Post-processing chain (TAA, SSR, Bloom, DOF, AgX tonemap)
├── vfx/                    # Snow spray particles, surf wake mesh, Aurora Silk
├── audio/                  # Procedural audio engine, ambient, footstep, surf, 7 spell synths
│   └── spells/             # Individual spell audio synthesizers + barrel export
├── ui/                     # Menu system, pause menu, customization, skill tree, debug overlay
│   ├── components/         # Modular UI tabs & views
│   └── elements/           # Reusable DOM elements (Button, Slider, Toggle)
└── shaders/                # 60+ hand-written WGSL shaders & includes
```

---

## Performance

Measured via WebGPU timestamp queries at 2560×1440 on Chrome / Windows 11 / discrete GPU:

| Component | GPU Frame Time |
|---|---|
| **Base Scene** (Clipmap, Snow, 3-Cascade Shadows, Sky, Character, Deform) | ~1.64 ms |
| **Post-Processing Chain** (TAA, SSR, Bloom, DOF, AgX) | ~1.10 ms |
| **Far Range Skybox Raymarch** | ~1.20 ms |
| **Character Physics & Geometry** | < 0.02 ms |
| **Total GPU Frame** | **~3.22 ms** |
| **Draw Calls** | 15–20 |
| **Total Triangles** | ~353,000 |
| **Headroom against 90 FPS budget** | **~7.9 ms** |

---

## Getting Started

### Prerequisites
- Node.js (v18+)
- A WebGPU-compatible desktop browser (Chrome 113+, Edge 113+, Firefox Nightly, Safari TP)

### Installation & Run

```bash
# Clone the repository
git clone https://github.com/IbnuSabilGitHub/EPHEMERA.git
cd EPHEMERA

# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build locally
npm run preview
```

---

## Attribution & License

- **Baseline Foundation**: Built upon and adapted from the original open-source [Snowflow](https://github.com/bmaran/snowflow) real-time WebGPU snow tech demo.
- **Runtime Dependencies**: `@babylonjs/core` and `@babylonjs/materials` (Apache-2.0).
- **License**: Released under the [MIT License](LICENSE).
