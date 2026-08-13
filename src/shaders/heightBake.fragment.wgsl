// Bakes the macro landform (broad dunes + medium drifts + rock outcrops + flat lake bed + organic padding)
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
    let rock = rockField(p, uniforms.windAngle);

    var iceMask = 0.0;
    var shoreBlend = 0.0;

    if (uniforms.enableLake > 0.5) {
        let dir = p - uniforms.lakeCenter;
        let dist = length(dir);
        let angle = atan2(dir.y, dir.x);

        // Multi-harmonic organic shoreline radius wobble (irregular bays and coves)
        let rWobble = sin(angle * 2.0) * 11.0 + cos(angle * 5.0 + 1.2) * 5.5 + sin(angle * 9.0 + 3.4) * 2.5;
        let effectiveRadius = max(10.0, uniforms.lakeRadius + rWobble);

        // Non-uniform irregular padding surround width (varying 22m..42m across perimeter)
        let paddingWobble = cos(angle * 3.0 + 2.1) * 10.0 + sin(angle * 7.0) * 4.0;
        let totalPadding = max(15.0, uniforms.lakeShoreWidth + 28.0 + paddingWobble);

        // Shore blend: ultra-smooth S-curve flattening dunes down into flat padding basin
        let blendEnd = effectiveRadius + totalPadding;
        shoreBlend = 1.0 - smoothstep(effectiveRadius, blendEnd, dist);

        // Ice mask: ice covers the flat lake bed up to effectiveRadius with an organic edge
        let rInner = max(0.0, effectiveRadius - 6.0);
        let rOuter = effectiveRadius + 4.0;
        iceMask = 1.0 - smoothstep(rInner, rOuter, dist);

        // Flatten terrain height down to lake elevation across the flat padding & lake basin
        h = mix(h, uniforms.lakeElevation, shoreBlend);
    }

    // Suppress rock displacement inside lake basin and flat padding zone
    let rockHeight = rock.x * (1.0 - shoreBlend);
    h += rockHeight;

    let rockMask = rock.y * (1.0 - shoreBlend);

    fragmentOutputs.color = vec4f(h, rockMask, iceMask, 1.0);
}
