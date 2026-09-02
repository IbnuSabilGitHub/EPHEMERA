# Skills Registry

This registry serves as a quick reference guide for AI Agents to determine which skill to use based on the user's prompt or problem statement.

## 🧠 Flow Instructions for AI Agents
1. **Understand the User's Problem**: Read the prompt and understand the core issue or request.
2. **Consult this Registry**: Check the table below to see if there is an installed skill that matches the domain or problem.
3. **Load the Skill**: If a match is found, use the `view_file` tool to read the corresponding `SKILL.md` file *before* executing code or making changes.
4. **Implement**: Apply the guidelines and instructions from the `SKILL.md` to solve the user's problem.
5. **No Match?**: If no skill matches the problem, proceed normally without loading any specific skill.

---

## 🛠️ Available Skills

| Skill Name | Path | Use this skill if the user... |
| :--- | :--- | :--- |
| **Snowflow Architecture** | `C:\Users\ibnu\Coding\Procedural\snowflow_demo\.agents\skills\snowflow-architecture\SKILL.md` | Wants to add a new feature (spell, VFX, audio, enemy, terrain, shader), refactor, understand architecture, or write/modify any code in the Snowflow Demo project. |
| **Antigravity Guide** | `C:\Users\ibnu\.gemini\antigravity-cli\builtin\skills\antigravity_guide\SKILL.md` | Asks questions about how to use, configure, or customize the Antigravity agent, CLI, IDE, or how to use MCPs, skills, or rules. |
| **Find Skills** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\find-skills\SKILL.md` | Wants to discover new skills, asks "how do I do X" (and no current skill exists), or explicitly asks to search for new capabilities to install. |
| **Game Feel** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\game-feel\SKILL.md` | Wants to improve the "game feel", polish physics, refine controls, add screen shake, tweak momentum, or make the gameplay "satisfying" and responsive. |
| **Babylon.js Engine** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\babylonjs-engine\SKILL.md` | Needs help with Babylon.js specific features, WebGL/WebGPU rendering, shaders, scene graph manipulation, or 3D engine optimization. |
| **WebGPU** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\webgpu\SKILL.md` | Needs help with WebGPU concepts, WGSL shaders, rendering pipelines, compute shaders, or high-performance graphics optimizations. |
| **Procedural Generation** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\procedural-gen\SKILL.md` | Wants to generate procedural environments, terrain, nature elements, or dynamic content using algorithms. |
| **Web Audio API** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\web-audio-api\SKILL.md` | Needs help with Web Audio API, synthesizer generation, sound effects, HUD audio feedback, audio context configurations, or general web audio processing. |
| **Frontend Design** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\frontend-design\SKILL.md` | Wants to build a new UI or reshape an existing one, needs guidance for distinctive, intentional visual design, layout, or typography. |
| **Game Designer** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\game-designer\SKILL.md` | Wants to design game feel, feedback systems, or animations that enhance gameplay and player satisfaction. |
| **Game Engine** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\game-engine\SKILL.md` | Wants to build web-based game engines, handle physics, collision detection, game loops, sprites, or general 2D/3D graphics rendering using WebGL/Canvas. |
| **Game UI/UX** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\game-ui-ux\SKILL.md` | Wants to design/build HUDs, health bars, main/pause menus, UI scaling, responsive anchor layouts, gamepad/keyboard focus navigation, or wire UI to game state. |
| **Ponytail** | `C:\Users\ibnu\Coding\snowflow_demo\.agents\skills\ponytail\SKILL.md` | Wants to find the simplest, shortest, most minimal solution (YAGNI), complains about bloat/over-engineering, or mentions keywords like "be lazy", "lazy mode", or "do less". |

*(Note: The global path `C:\Users\ibnu\.agents\skills\...` or the local project path `.agents\skills\...` should be used depending on where the skill was installed.)*

---

> **Note for Agents:** 
> Do not ask the user for permission to use a skill if it matches the registry. Just load it, read it, and apply it silently to solve their problem efficiently!
