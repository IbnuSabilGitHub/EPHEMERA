# Instructions for Claude Code

See `AGENTS.md` for full architectural guidelines and hard constraints:
- Zero External 3D/Audio/Texture Assets (100% procedural WebGPU & Web Audio API).
- Zero memory allocation in render loop (use module-scope scratch variables).
- Framerate-independent math (`expDamp`).
- Central settings in `src/core/settings.js`.
- Shaders in WGSL registered in `src/shaders/registry.js`.
- Strict warm-up pass before transition from LOADING to MAIN_MENU.

Please read `AGENTS.md` before executing any coding tasks.
