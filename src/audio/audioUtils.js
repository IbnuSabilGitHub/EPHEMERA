/**
 * @module audioUtils — Shared Web Audio API helpers for spell audio classes.
 *
 * Static utility class — never instantiated. Provides factory methods for
 * spatial panners, convolution reverb buffers, and gain nodes. Imported by
 * all seven spell audio files.
 */
export class AudioUtils {
    static createPanner(ctx) {
        const panner = ctx.createPanner();
        panner.panningModel = 'equalpower';
        panner.distanceModel = 'exponential';
        panner.refDistance = 10.0;
        panner.maxDistance = 100.0;
        panner.rolloffFactor = 1.0;
        return panner;
    }

    static createReverbBuffer(ctx, duration) {
        const length = ctx.sampleRate * duration;
        const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
            const channel = buffer.getChannelData(c);
            for (let i = 0; i < length; i++) {
                channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
            }
        }
        return buffer;
    }

    static createNoiseBuffer(ctx, duration) {
        const length = ctx.sampleRate * duration;
        const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
        const channel = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
            channel[i] = Math.random() * 2 - 1;
        }
        return buffer;
    }
}
