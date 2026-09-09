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
uniform lakeShapeAmp: f32;
uniform lakeShapeFreq: f32;
uniform lakeSeed: f32;
uniform enableLake: f32;
uniform worldSeed: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let p = uniforms.worldOrigin + input.vUV * uniforms.worldSize;

    var h = terrainMacro(p, uniforms.windAngle, uniforms.heightAmp, uniforms.worldSeed);
    let rock = rockField(p, uniforms.windAngle, uniforms.worldSeed);

    var iceMask = 0.0;
    var shoreBlend = 0.0;

    if (uniforms.enableLake > 0.5) {
        let dir = p - uniforms.lakeCenter;
        let dist = length(dir);
        let angle = atan2(dir.y, dir.x);

        // Multi-harmonic organic shoreline radius wobble (parameterized lobes, irregularity & seed)
        let w = (
            sin(angle * uniforms.lakeShapeFreq + uniforms.lakeSeed) +
            0.50 * sin(angle * (uniforms.lakeShapeFreq * 2.0 + 1.0) - uniforms.lakeSeed * 1.3) +
            0.25 * sin(angle * (uniforms.lakeShapeFreq * 3.0 + 2.0) + uniforms.lakeSeed * 2.1)
        ) / 1.75;
        let rWobble = uniforms.lakeRadius * uniforms.lakeShapeAmp * w;
        let effectiveRadius = max(10.0, uniforms.lakeRadius + rWobble);

        // Non-uniform irregular padding surround width (varying across perimeter)
        let paddingWobble = cos(angle * (uniforms.lakeShapeFreq + 1.0) + 2.1 + uniforms.lakeSeed * 0.7) * 10.0 +
                            sin(angle * (uniforms.lakeShapeFreq * 2.0 + 1.0) + uniforms.lakeSeed) * 4.0;
        let totalPadding = max(15.0, uniforms.lakeShoreWidth + 28.0 + paddingWobble);

        // Shore blend: ultra-smooth S-curve flattening dunes down into lake basin
        let blendEnd = effectiveRadius + totalPadding;
        shoreBlend = 1.0 - smoothstep(effectiveRadius, blendEnd, dist);

        // Natural Shoreline Bank & Basin Lip:
        // Surrounding dunes slope down to an aesthetic shoreline bank (+0.35m above lake level).
        // At the shore margin, a gentle, natural drop descends onto the mirror-smooth ice plane.
        let bankHeight = uniforms.lakeElevation + 0.35;
        let basinH = mix(h, bankHeight, shoreBlend);
        let iceStep = smoothstep(effectiveRadius - 1.5, effectiveRadius + 2.5, dist);
        h = mix(uniforms.lakeElevation, basinH, iceStep);

        // Ice mask: ice covers the flat lake bed up to effectiveRadius with an organic edge
        let rInner = max(0.0, effectiveRadius - 4.5);
        let rOuter = effectiveRadius + 2.5;
        iceMask = 1.0 - smoothstep(rInner, rOuter, dist);
    }

    // Suppress rock displacement inside lake basin and flat padding zone
    let rockHeight = rock.x * (1.0 - shoreBlend);
    h += rockHeight;

    let rockMask = rock.y * (1.0 - shoreBlend);

    fragmentOutputs.color = vec4f(h, rockMask, iceMask, 1.0);
}
