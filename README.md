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
| **Left Click** | Capture pointer / Cast primary shard / Steer camera |
| `W` `A` `S` `D` | Move relative to camera |
| **Mouse** | Look around · **Scroll Wheel** Zoom in / out |
| `Shift` (hold) | **Sprint / Surf Booster** — run on foot (unlimited) · Rocket-Glide boost during snow-surf (consumes stamina energy) |
| **Right Mouse (hold)** | **Snow-surf** — carve across dunes, recharge booster stamina, and throw dynamic wake |
| `1` – `3` | Cast Active Spell Slots [1..3] (customizable in Neural Tree) |
| `Escape` | Open **Pause Menu** (Settings, Customization, Neural Tree loadout) |
| `H` | Toggle **HUD & Control Hints** |
| `F1` or `` ` `` | Toggle **Performance & Art Debug Overlay** |

---

## Key Features & Technical Highlights

### 1. 3-Slot Customizable Loadout & 6 Procedural Spells
The active spell bar has 3 dedicated slots mapped to keys `[1]`, `[2]`, and `[3]`, which can be freely assigned from the 6 available elemental spells via the **Neural Tree** menu (Glacial Ribbon is an attack controlled via RMB). Each spell features dynamic cooldowns with HUD radial sweep feedback and numeric timers:

1. **Sweep** (`3.0s CD`) — A crescent wave of slush rises from the snow and plows a trench outward, throwing heavy lateral berms.
2. **Glacial Shards** (`5.0s CD`) — Summons 3 orbiting refractive ice shards that act as projectile ammo, fired individually at high velocity.
3. **Bloom** (`7.0s CD`) — A radial eruption that blasts a crater in the snow, freezing the area with glittering crystalline fallout.
4. **Crystallise** (`6.0s CD`) — Grows permanent hexagonal ice prism clusters along a golden-angle spiral directly from the terrain.
5. **Vortex** (`8.0s CD`) — An upward spiral of wind and lifted powder snow that strips terrain snow and suspends it aloft.
6. **Ice Spikes** (`4.5s CD`) — A traveling wave of sharp needle-ice clusters erupting progressively from beneath the snow.

### 2. Locomotion, Surfing Booster & Snow-Surf Physics
- **Surfing Rocket-Glide Booster (Shift)**: Booster energy is exclusively dedicated to snow-surfing! Holding `Shift` during surf accelerates into high-speed rocket-glide carving (~3.3s continuous boost).
- **Surf-Powered Energy Recharge**: Booster energy only recharges while actively snow-surfing (releasing `Shift` while gliding). On-foot sprint is unlimited and does not consume nor recharge booster energy.
- **Diegetic 3D Stamina Arc**: 3D world-anchored stamina arc floating beside the character with perspective scaling, flat Sky-400 theme, and real-time state feedback.
- **Procedural IK Gait**: 18-bone skeleton with 2-bone Inverse Kinematics and **Foot-Planting Lock** (feet lock to the world on touchdown, preventing any sliding).
- **Verlet Cloth Garment**: Coarse particle grid (24×14) simulated on CPU and reconstructed into a smooth 72×32 surface with Catmull-Rom in the vertex shader.
- **Dynamic Snow-Surf**: Momentum-driven carving with slope acceleration, edge drift, hockey-stop braking, and a swept wave mesh wake.
- **Hit-Stop Feedback**: 30–120 ms micro freeze-frames on hard ice landings and spell impacts for punchy, tactile game feel.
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
