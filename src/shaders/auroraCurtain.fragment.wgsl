// Aurora Silk Curtain — Fragment Shader (Babylon.js WebGPU / WGSL)
//
// Features:
// 1. Fold-Locked Lighting (phase matching the vertex sway)
// 2. Vertical Aurora Ray Streaks (uRays)
// 3. Dense Hem Boost at ground level
// 4. 3-Stop Gradient (uHem -> uMid -> uTop) or Cosine Cycle Spectrum
// 5. Feathered Crest and Soft Endings

varying vDist: f32;
varying vV: f32;
varying vFoldPhase: f32;
varying vUnfurl: f32;
varying vWorld: vec3f;

uniform uTotal: f32;
uniform uFlow: f32;
uniform uRays: f32;
uniform uBright: f32;
uniform uDim: f32;
uniform uSpectrum: f32;
uniform uHem: vec3f;
uniform uMid: vec3f;
uniform uTop: vec3f;
uniform uLifeAlpha: f32;
uniform uTime: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let T = uniforms.uTime * uniforms.uFlow;
    let aDist = input.vDist;
    let aV = input.vV;
    let foldPhase = input.vFoldPhase;
    let unfurl = input.vUnfurl;

    // 1. Fold light: glows brightest along its moving folds
    let folds = pow(abs(cos(foldPhase)), 1.6) * 0.85 + 0.4;

    // 2. Vertical ray streaks drifting slowly along the curtain
    let rayWave = sin(aDist * 36.0 + sin(T * 0.45) * 1.6 + aV * 2.2) * 0.5 + 0.5;
    let rays = mix(1.0, pow(rayWave, 2.4) * 1.7 + 0.25, uniforms.uRays);

    // 3. Intense lower border (hem boost)
    let hemBoost = (1.0 - smoothstep(0.0, 0.22, aV)) * 1.3 + 1.0;

    // 4. Palette gradient (Hem -> Mid -> Top)
    var grad = mix(uniforms.uHem, uniforms.uMid, smoothstep(0.03, 0.45, aV));
    grad = mix(grad, uniforms.uTop, smoothstep(0.45, 0.95, aV));

    // 5. Cosine harmonic spectrum mode (Inigo Quilez)
    let specArg = vec3f(
        aDist * 0.9 + T * 0.1,
        aDist * 0.9 + T * 0.1 + 2.094395,
        aDist * 0.9 + T * 0.1 + 4.188790
    );
    let spec = (cos(specArg) * 0.5 + 0.5) * vec3f(0.9, 1.0, 1.2);
    let color = mix(grad, spec, uniforms.uSpectrum);

    // 6. Final RGB color composition
    let finalRgb = color * folds * rays * hemBoost * uniforms.uBright * (1.3 * uniforms.uDim);

    // 7. Soft opacity, feathering, and segment fade
    let endFade = smoothstep(0.0, 0.22, min(aDist, max(uniforms.uTotal - aDist, 0.0)));
    let feather = sin(aDist * 17.0 + aV * 9.0 + T * 0.8) * 0.12 + 0.88;
    let opacity = pow(max(1.0 - aV, 0.0), 1.15) * unfurl * endFade * feather * 0.85 * uniforms.uLifeAlpha;

    fragmentOutputs.color = vec4f(finalRgb * opacity, opacity);
}
