// Landing in the water instead of on it. The hull keeps part of its fall, sinks against a spring much softer than the
// one it rides on, and comes back up. A fresh landing fades out within about a second. No three.js.
export const PLUNGE = {
    // Closing speed in m/s where he starts to go under and where he does so fully, and the most that counts.
    from: 2.5, full: 9.5, most: 16,
    // Metres he can never pass, and how much water that takes with room left under the hull.
    deepest: 0.9, spare: 0.3,
    // Share of the fall kept on the way in, how much more a dropped nose keeps, how much less a flat belly.
    keep: 0.5, dig: 0.34, flat: 0.42,
    // Spring, how it hardens with depth, drag going down and coming up. Coming up lifts water with it.
    soft: 36, stiffer: 1.2, sink: 3.4, rise: 7.2, heavy: 1.4,
    // The fastest he may come up, at the surface and per metre under it: too slow to leave the water again.
    up: 0.75, upDeep: 4,
    // Seconds for the ordinary ride to take over, while he is under and after.
    under: 1.36, after: 0.34,
    // Nose above the slope for a perfect entry, error forgiven, error that is a flop.
    trim: 0.08, easy: 0.14, poor: 0.62,
    // Speed lost to depth, lost at once by a flop, and given back by a clean landing.
    drag: 0.52, slap: 0.008, surge: 16,
    // How hard a landing must be before it gives any speed back, so that hopping along the flat never beats riding.
    earned: 0.4,
    // The spring on nose and roll, and what sets it going.
    sway: 9, settle: 0.34, nod: 0.085, whip: 0.42, bow: 0.42
};
/** Meeting a wave out of step: the water's own speed upwards where it starts and where it is as bad as it gets, and what it does to him. */
export const LURCH = { from: 0.5, full: 2.6, met: 0.4, missed: 1.7, eased: 0.35, least: 0.12, cost: 0.24, dig: 2.6, hold: 0.35, deep: 0.10, sunk: 0.13, slow: 8 };
/** Seconds before he touches that he starts to match the slope, how far he does so by himself, and how long a brake held from the air waits to bite. */
export const LEAN = { sight: 0.4, alone: 0.45, back: 0.12, grace: 0.25 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** How close he is to touching down: 0 in open air, 1 for the last tenth of a second. */
export const nearing = (gap, closing) => closing > 0 ? clamp((LEAN.sight - gap / closing) / (LEAN.sight - 0.08), 0, 1) : 0;

/** How well the hull meets the slope: 1 along it with the nose a little up; 0 on its belly, its nose or its side. */
function grade(off, drift) {
    const wrong = Math.max(Math.abs(off), drift * 0.7);
    return { wrong, grade: clamp(1 - (wrong - PLUNGE.easy) / (PLUNGE.poor - PLUNGE.easy), 0, 1) };
}

/** How deep he may go in so much water. */
const limit = room => clamp(room - PLUNGE.spare, 0, PLUNGE.deepest);

/**
 * Into the water. fall is how fast the two met, off how far the nose is above the slope, room the water under him.
 * Returns how fast he goes on sinking; without room that is hardly at all.
 */
export function enter(c, fall, off, drift, room) {
    const P = PLUNGE, hit = Math.min(fall, P.most), missed = off - P.trim, met = grade(missed, drift), light = Math.min(1.4, fall * 0.12);
    c.grade = met.grade;
    c.hard = clamp((hit - P.from) / (P.full - P.from), 0, 1.4) * limit(room) / P.deepest;
    c.plunge = Math.min(1, c.hard);
    // Whichever end touches first stops, so the bow always drops, further the worse he met the water.
    c.tip = -hit * (P.nod + P.whip * Math.max(0, met.wrong - P.easy)) * c.plunge;
    c.rock = clamp((c.roll + c.lean) * -hit * 0.25, -3, 3) * c.plunge;
    const lost = 1 - Math.min(0.4, P.slap * hit * (1 - c.grade)) * c.plunge;
    c.vx *= lost; c.vz *= lost;
    const kept = hit * (P.keep + P.dig * clamp(-missed, 0, 1) - P.flat * clamp(missed - P.easy, 0, 0.6));
    return light + (kept - light) * c.plunge;
}

/**
 * How badly he meets a wave that is coming up at him, 0 to 1. rising is how fast the water under him goes up, load how
 * hard it takes him. Along the slope he flows over it, best with the nose held up; across it the wave stops him.
 */
export function jarred({ rising, load, grade, eased }) {
    const L = LURCH, force = clamp((rising - L.from) / (L.full - L.from), 0, 1) * load * (L.met + L.missed * (1 - grade)) * (eased ? L.eased : 1);
    return force < L.least ? 0 : Math.min(1, force);
}

/** The bow stops and the rest of him doesn't: it digs in, swings back up, and some of his speed is gone. */
export function lurch(c, force) {
    const L = LURCH, kept = 1 - L.cost * force;
    c.vx *= kept; c.vz *= kept;
    c.plunge = Math.max(c.plunge, Math.min(1, L.hold + force * 0.5));
    c.tip -= L.dig * force;
    c.lurch = Math.max(c.lurch, force);
}

/** The push on a hull this deep, sinking this fast against the water. ordinary is what it would be when riding. */
export function buoyancy(c, deep, sinking, ordinary) {
    const P = PLUNGE, k = Math.max(0, deep) / P.deepest;
    const soft = deep * P.soft * (1 + P.stiffer * k * k) + sinking * (sinking > 0 ? P.sink : P.rise * (1 + P.heavy * k));
    return ordinary + (soft - ordinary) * c.plunge;
}

/** Speed while he is under: the hole drags on him, and coming up the jet throws him out of it, most after a clean landing. */
export function haul(c, deep, rising, dt) {
    const P = PLUNGE, k = Math.exp(-P.drag * Math.max(0, deep) * (1 + 3 * (1 - c.grade)) * c.plunge * dt);
    const out = rising && deep > 0.02 ? P.surge * c.grade * c.grade * Math.max(0, c.hard - P.earned) * c.throttle * dt : 0;
    c.vx = c.vx * k + Math.sin(c.yaw) * out;
    c.vz = c.vz * k + Math.cos(c.yaw) * out;
}

/** After he has moved: how deep he is under float, never past what the water allows and never coming up fast enough to fly. */
export function hold(c, float, surface, room, dt) {
    const P = PLUNGE, most = limit(room), deep = float - c.y;
    c.plunge = Math.min(c.plunge, most / P.deepest);
    if (deep > most) { c.y = float - most; c.vy = Math.max(c.vy, surface); }
    c.deep = clamp(deep, 0, most);
    if (c.deep) c.vy = Math.min(c.vy, surface + P.up + P.upDeep * c.deep);
    // Up again, he is done with this landing: the next wave is ridden, not sunk into.
    if (deep < 0.05 && c.vy > surface) c.hard = 0;
    c.plunge *= Math.exp(-dt / (c.hard ? P.under : P.after));
    if (c.plunge < 0.02) settled(c);
}

/** The bow digs in, comes up past level and settles: a spring, where the ordinary ride only eases. */
export function sway(c, nose, tilt, rising, dt) {
    const P = PLUNGE, k = P.sway * P.sway * dt, goal = nose - P.bow * c.deep + clamp(rising * 0.05, -0.1, 0.16);
    c.tip += k * (goal - c.pitch) - 2 * P.settle * P.sway * c.tip * dt;
    c.rock += k * 1.4 * (tilt - c.roll) - 0.8 * P.sway * c.rock * dt;
    return { pitch: c.tip * dt, roll: c.rock * dt };
}

/** Riding as usual again. */
export const settled = c => { c.plunge = c.hard = c.deep = c.tip = c.rock = 0; c.waiting = false; };
