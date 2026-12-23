/** How fast ripples run in open water, metres a second. */
export const PACE = 3;
/** The furthest a ripple may go in one step, in cells. Much past 0.63 a checkerboard of single cells grows until it fills the map. */
const STRIDE = 0.60;

/** How many steps a frame takes on cells this wide, so that none is too long: a slow frame takes the same time in more steps. */
export const split = (dt, texel) => Math.max(1, Math.ceil(dt * PACE / (STRIDE * texel)));

/**
 * What one step does, worked out for its length: water moves the same however often it is drawn.
 * Each step the water's rise is drawn towards the cells around it by pull and even and dies away by calm, then the height follows and dies away by sink.
 */
export function ripple(time, texel) {
    const ticks = time * 60;
    return {
        time, ticks,
        pull: 4 * PACE * PACE * time / (texel * texel),
        even: 1 - 0.90 ** ticks,
        calm: 0.985 ** ticks,
        sink: 0.994 ** ticks,
        blend: 1 - 0.86 ** ticks,
        spread: 1 - 0.70 ** ticks,
        clear: 0.972 ** ticks,
        fade: Math.exp(-time / 2.4)
    };
}
