// What a hull leaves behind it in the water: white water down the middle, which slows and rocks whoever follows, and a
// wave down each side, which lifts him and shoves him outwards. Worked out from where everybody has been. No three.js.
import { STEP, speedOf } from "./craft.js";

/** How strong the wash is for each water the race can be ridden on. */
export const WATERS = {
    glassy: { swell: 0.35, wash: 0.45, splash: 0.7 },
    splash: { swell: 1, wash: 1, splash: 1 },
    super: { swell: 1.3, wash: 1.7, splash: 1.7 }
};
export const WASH = {
    // Seconds between the places it remembers, how long they last, and how old his own must be before he can cross it.
    every: 0.1, life: 3.4, own: 0.9,
    // Speed at which a hull starts to leave one, where it is full, and what boost adds.
    slow: 7, full: 21, boost: 0.7,
    // White water: half its width and how that grows with age. The side waves: how far out they start and run, how wide, how high, how hard they shove.
    white: 1.0, spread: 0.55, out: 1.1, run: 2.7, wide: 0.75, widen: 0.3, high: 0.42, shove: 15,
    // Seconds after the hull has passed from which it counts.
    from: 0.12
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const none = { churn: 0, swell: 0, x: 0, z: 0 };

/** Remember where he is. A hull in the air or on its side leaves nothing. */
export function leave(racer, clock) {
    const c = racer.craft, trail = racer.trail, last = trail.at(-1);
    if (last && last.t > clock) trail.length = 0;
    if (last && clock - last.t < WASH.every - 1e-6) return;
    const power = c.flying || c.down > 0 ? 0 : clamp((speedOf(c) - WASH.slow) / (WASH.full - WASH.slow), 0, 1) * (1 + (c.boosting ? WASH.boost : 0));
    // Put somewhere else, he has not ridden there.
    if (last && Math.hypot(c.x - last.x, c.z - last.z) > 8) trail.length = 0;
    trail.push({ x: c.x, z: c.z, t: clock, power });
    while (trail[0].t < clock - WASH.life) trail.shift();
}

/** What one trail does at a point. The newest water there is what counts. */
export function washAt(trail, x, z, clock, from = WASH.from) {
    const W = WASH;
    let best = Infinity, found = null;
    for (let i = trail.length - 1; i > 0; i--) {
        const b = trail[i], a = trail[i - 1];
        if (clock - b.t < from || !a.power || !b.power) continue;
        const dx = a.x - b.x, dz = a.z - b.z, long = dx * dx + dz * dz;
        if (long < 0.01) continue;
        const k = ((x - b.x) * dx + (z - b.z) * dz) / long;
        if (k < 0 || k > 1) continue;
        const ox = x - b.x - dx * k, oz = z - b.z - dz * k, off = Math.hypot(ox, oz);
        if (off > 12 || off >= best) continue;
        best = off;
        found = { off, ox, oz, age: clock - b.t + (b.t - a.t) * k, power: b.power + (a.power - b.power) * k };
    }
    if (!found) return none;
    const { off, ox, oz, age, power } = found, left = clamp((W.life - age) / W.life, 0, 1), strong = power * left;
    const white = off / (W.white + W.spread * age), arm = (off - W.out - W.run * age) / (W.wide + W.widen * age), ridge = Math.exp(-arm * arm) * strong;
    return { churn: Math.exp(-white * white) * strong, swell: ridge * W.high, x: ox / (off || 1) * ridge * W.shove, z: oz / (off || 1) * ridge * W.shove };
}

/** One tick of riding through whatever the others, and he himself a moment ago, have left. */
export function wash(racer, racers, clock, strength = 1) {
    const c = racer.craft;
    let churn = 0, swell = 0, x = 0, z = 0;
    if (c.down <= 0 && !c.flying) for (const other of racers) if (other.loose === racer.loose && !other.silent && other.trail.length) {
        const w = washAt(other.trail, c.x, c.z, clock, other === racer ? WASH.own : WASH.from);
        if (w.churn > churn && other !== racer) racer.washedBy = other;
        churn = Math.max(churn, w.churn);
        swell = Math.max(swell, w.swell);
        x += w.x; z += w.z;
    }
    const rate = Math.min(1, STEP * 12), before = c.swell;
    c.churn += (clamp(churn * strength, 0, 1.4) - c.churn) * rate;
    c.swell += (swell * strength - c.swell) * Math.min(1, STEP * 20);
    c.lifting = clamp((c.swell - before) / STEP, -5, 5);
    const most = 18, hard = Math.hypot(x, z) * strength, k = hard > most ? most / hard : 1;
    c.shoveX = x * strength * k; c.shoveZ = z * strength * k;
}
