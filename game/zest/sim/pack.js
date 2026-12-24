// What keeps a race a race: a tow behind whoever is in front, help for those who drop back, and a front that waits a little.
// Every screen can tell all of it from where everybody is. No three.js.
import { STEP, speedOf } from "./craft.js";
import { wrap } from "./route.js";

/** Metres behind a hull where its wake starts to pull, pulls best and lets go; how wide it is there; the most it adds to top speed. */
export const TOW = { from: 2.2, near: 5, far: 14, to: 32, wide: 1.7, spread: 0.07, most: 0.11, pace: 9, build: 1.6, fade: 2.2 };
/** Metres behind the front, and what top speed gains there. In between it is a straight line. */
const HELP = [[3, 0], [20, 0.16], [50, 0.28], [100, 0.38], [180, 0.42]];
/** Metres behind from where a mishap costs no engine. */
export const TRAILING = 25;
/** The front eases off by as much as this once the next is so far back. */
const WAIT = { from: 8, to: 55, most: 0.12 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** How well he sits in somebody's wake, 0 to 1. */
export function wake(c, o) {
    const pace = speedOf(o);
    if (o.down > 0 || pace < TOW.pace || speedOf(c) < TOW.pace) return 0;
    const x = o.vx / pace, z = o.vz / pace, dx = o.x - c.x, dz = o.z - c.z, back = dx * x + dz * z;
    if (back < TOW.from || back > TOW.to || Math.abs(wrap(Math.atan2(o.vx, o.vz) - c.yaw)) > 0.9) return 0;
    const side = Math.abs(dx * z - dz * x) / (TOW.wide + back * TOW.spread);
    return clamp(1.6 - side * 1.6, 0, 1) * clamp((back - TOW.from) / (TOW.near - TOW.from), 0, 1) * clamp((TOW.to - back) / (TOW.to - TOW.far), 0, 1);
}

/** One tick of being towed: it takes a moment to build and a moment to let go, which is what slings him past. */
export function tow(racer, racers) {
    let most = 0, by = null;
    if (racer.craft.down <= 0) for (const other of racers) if (other !== racer && other.loose === racer.loose && !other.silent) {
        const pull = wake(racer.craft, other.craft);
        if (pull > most) { most = pull; by = other; }
    }
    if (by) racer.towedBy = by;
    racer.tow += clamp(most - racer.tow, -TOW.fade * STEP, TOW.build * STEP);
}

/** What top speed gains so far behind the front. */
export function help(behind) {
    if (behind <= HELP[0][0]) return 0;
    for (let i = 1; i < HELP.length; i++) if (behind < HELP[i][0]) {
        const [[a, low], [b, high]] = [HELP[i - 1], HELP[i]];
        return low + (high - low) * (behind - a) / (b - a);
    }
    return HELP.at(-1)[1];
}

/** What the front gives up with the next so far back. */
export const wait = ahead => WAIT.most * clamp((ahead - WAIT.from) / (WAIT.to - WAIT.from), 0, 1);
