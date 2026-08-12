// Bakes the macro landform (broad dunes + medium drifts + rock outcrops + flat lake bed)
// into a float texture covering the whole playable field.
//
// Channels:
//   R: height (metres)
//   G: rock mask (0..1)
//   B: ice / lake mask (0..1)
//   A: 1.0

#include<snowNoise>
#include<snowTerrain>

varying vUV: vec2f;

uniform worldOrigin: vec2f;
uniform worldSize: f32;
uniform windAngle: f32;
uniform heightAmp: f32;

uniform lakeCenter: vec2f;
uniform lakeRadius: f32;
uniform lakeShoreWidth: f32;
uniform lakeElevation: f32;
uniform enableLake: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;

    var h = terrainMacro(p, uniforms.windAngle, uniforms.heightAmp);

    // Rock displaces snow upward; snow then re-accumulates on the flatter faces,
    // which the snow material resolves from the mask in the aux bake.
    let rock = rockField(p, uniforms.windAngle);
    h += rock.x;

    var iceMask = 0.0;
    if (uniforms.enableLake > 0.5) {
        let dist = length(p - uniforms.lakeCenter);
        let innerRadius = max(0.0, uniforms.lakeRadius - uniforms.lakeShoreWidth);
        iceMask = 1.0 - smoothstep(innerRadius, uniforms.lakeRadius, dist);
        
        // Flatten height towards lake elevation based on iceMask
        h = mix(h, uniforms.lakeElevation, iceMask);
    }

    let rockMask = rock.y * (1.0 - iceMask);

    fragmentOutputs.color = vec4f(h, rockMask, iceMask, 1.0);
}
