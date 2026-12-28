// Buoys far out along both edges of the course, red on his left and yellow on his right, so that its shape can be read and
// everything between them is his. None stands anywhere else. No three.js.
import { FAR as BOUND } from "./signs.js";

/** Metres from the line to the edge on open water, how much sooner that is than where he is put back, and how near the line a shore may push it. Nearer than that the shore is the edge. */
const OUT = 32, SPARE = 8, LEAST = 13;
/** Metres from one to the next on a straight, and round a sharp bend. */
const FAR = 20, NEAR = 13;
/** How much bigger than a slalom's they are, to be seen from the middle. */
const BIG = 1.5;

/** How far out the edge is at s on one side, over water deep enough to float in. */
export function reach({ route, terrain, course }, s, side, open = () => true) {
    for (let out = Math.min(OUT, (course.bounds ?? BOUND) - SPARE); out >= LEAST; out--) {
        const p = route.at(s, side * out);
        if (terrain.height(p.x, p.z) < -1.4 && route.nearest(p.x, p.z).distance > out - 1.5 && open(p)) return out;
    }
    return 0;
}

/** Every place for one: { s, color, offset }. */
export function edges(world) {
    const { route, rocks, ways, ramps, strips, finale } = world, list = [], far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const open = p => !rocks.some(r => far(r, p) < r.r + 2.5) && !ramps.some(r => far(r, p) < 11) && !strips.some(o => far(o, p) < o.long / 2 + 2)
        && !ways.some(way => way.on(p.x, p.z).off < way.wide + 3) && !(finale?.long && finale.path && finale.on(p).off < (finale.wide ?? 8) + 3);
    for (const [color, side] of [["red", -1], ["yellow", 1]]) for (let s = 14; s < route.length - 10;) {
        const turn = route.at(s + 10).yaw - route.at(s - 10).yaw, bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), out = reach(world, s, side, open), p = route.at(s, side * out);
        // On the inside of a bend they would crowd together.
        if (out && !list.some(b => far(b, p) < 10)) list.push({ s, color, offset: side * out, big: BIG, x: p.x, z: p.z });
        s += FAR + (NEAR - FAR) * Math.min(1, bend / 0.6);
    }
    return list;
}
