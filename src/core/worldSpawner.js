/**
 * @module worldSpawner — Central entity spawning and lifecycle reset coordinator.
 *
 * Encapsulates the multi-system entity reset protocol when transitioning into
 * an expedition realm, respawning, or returning to the main menu. Guarantees that:
 *  - Locomotion physics and velocity are completely neutralized.
 *  - IK skeleton feet plant precisely on the local terrain heightfield.
 *  - Verlet cloth garments drape onto the posed skeleton with zero initial velocity.
 *  - Third-person spring-arm camera snaps directly behind character without supersonic interpolation.
 *  - Particle pools (snow spray, sublimation mist, surf wake ribbons, jet plumes) are cleared.
 *
 * Allocation: None per call.
 */

export class WorldSpawner {
    /**
     * @param {Object} ctx
     * @param {import("../character/controller.js").CharacterController} ctx.character
     * @param {import("../character/character.js").Character} ctx.figure
     * @param {import("./camera.js").CameraRig} ctx.rig
     * @param {import("../terrain/terrain.js").Terrain} ctx.terrain
     * @param {import("../character/snowContact.js").SnowContact} ctx.contact
     * @param {import("../vfx/surfWake.js").SurfWake} ctx.wake
     * @param {import("../vfx/particles.js").SprayField} ctx.spray
     * @param {import("../vfx/particles.js").SublimationEmitter} ctx.sublimation
     * @param {import("../vfx/auroraSilk.js").AuroraSilkSystem} ctx.auroraSilk
     * @param {import("../vfx/jetBooster.js").JetBoosterSystem} ctx.jetBooster
     * @param {import("../spells/spellSystem.js").SpellSystem} ctx.spells
     * @param {import("@babylonjs/core/scene").Scene} ctx.scene
     */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /**
     * Instantly position character, camera, and all auxiliary systems at the target coordinates.
     * @param {number} [x=0] World X position
     * @param {number} [z=0] World Z position
     * @param {number} [facing=0] Heading angle in radians
     */
    spawnAt(x = 0, z = 0, facing = 0) {
        const {
            character, figure, rig, terrain, contact, wake,
            spray, sublimation, auroraSilk, jetBooster, spells, scene
        } = this.ctx;

        const groundH = terrain.heightAt(x, z);

        // 1. Neutralize character locomotion and set world coordinates
        character.position.set(x, groundH, z);
        character.groundY = groundH;
        character.velocity.set(0, 0, 0);
        character.facing = facing;
        character.resetLocomotion();

        // 2. Pose skeleton, settle cloth with zero velocity, and upload GPU transforms
        if (figure && typeof figure.reset === "function") {
            figure.reset();
        }

        // 3. Snap camera rig directly behind character without spring interpolation
        if (rig && typeof rig.teleport === "function") {
            rig.teleport(character.position, character.facing);
        }

        // 4. Reset terrain deformation contact state
        if (contact && typeof contact.reset === "function") {
            contact.reset();
        }

        // 5. Reset all active VFX particles, ribbons, and booster streams
        if (wake && typeof wake.reset === "function") wake.reset();
        if (spray && typeof spray.reset === "function") spray.reset();
        if (sublimation && typeof sublimation.reset === "function") sublimation.reset();
        if (auroraSilk && typeof auroraSilk.reset === "function") auroraSilk.reset();
        if (jetBooster && typeof jetBooster.reset === "function") jetBooster.reset();

        // 6. Cancel any in-flight spells and dynamic light leaks
        if (spells && typeof spells.cancelAll === "function") {
            spells.cancelAll();
        }

        // 7. Synchronize uniforms and pre-render a clean frame to warm pipelines
        if (figure && rig && typeof figure.sync === "function") {
            figure.sync(rig.camera.position);
        }
        if (scene && typeof scene.render === "function") {
            scene.render();
        }
    }
}
