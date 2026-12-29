// What marks the way round and the edge of it: worked out from the line, so every course gets it. Nothing here is solid.
// No three.js.
import { wrap } from "./route.js";

/** Metres from the racing line to the pins along the edge of the course, and the least where the water is narrow. */
export const EDGE = 20, NARROW = 11;
/** Metres from the line at which a race puts him back. */
export const FAR = 46;
/** The sea is drawn on for ever, but there is nothing out past here. */
export const SHORE = 300;
/** What he can take in at a glance: this far off his heading, which an upright phone still shows, and this far away. */
const GLANCE = 25 * Math.PI / 180, REACH = 72;
/** The start gate is big enough to see from further off, and so is the arrow over the next buoy. */
const GATE = 95, ARROW = 135;
/** How far outside a bend its sign stands. */
const OUTSIDE = 13;
/** Metres he covers in the half second it takes to look. */
export const LOOK = 10;
/** Between walls he sees which way it goes for longer without a sign. */
export const look = ({ course }) => course.guides ? LOOK * 3 : LOOK;
/** Metres from one pin to the next on a straight and round a bend, and between the signs that say turn back. */
const PINS = 16, CLOSE = 10, BACKS = 15;

const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Can someone at a point, looking along yaw, see that at a glance? */
export function glance(from, { x, z }, reach = REACH, least = 9) {
    const dx = x - from.x, dz = z - from.z, d = Math.hypot(dx, dz);
    return d < reach && d > least && Math.abs(wrap(Math.atan2(dx, dz) - from.yaw)) < GLANCE;
}

/** What tells a rider at s where to go: a sign, one of the next two buoys or the start gate, or null when he would have to guess. */
export function lead(world, turns, s) {
    const { route, buoys } = world, here = route.at(s), line = route.open ? route.length : 0, gate = route.at(line);
    // Under the last gate there is nothing more to say.
    if (route.open && s > route.length - 12) return gate;
    // Whatever he is level with has already told him all it can.
    const coming = (at, reach) => { const until = route.ahead(s, at); return until > 6 && until < reach; };
    const i = buoys.findIndex(b => b.s > s + 6), next = [buoys[Math.max(0, i)], buoys[(Math.max(0, i) + 1) % buoys.length]].filter(b => b && (!route.open || i >= 0 && b.s > s));
    return turns.find(turn => coming(turn.s, 90) && glance(here, turn)) ?? next.find((b, k) => glance(here, b, k ? REACH : ARROW)) ?? (coming(line, GATE) && glance(here, gate, GATE) ? gate : null);
}

/** Points along the way a last-lap surprise is ridden. */
function surprise(finale) {
    if (!finale) return [];
    if (finale.parts) return Array.from({ length: Math.ceil(finale.long / 4) + 1 }, (_, i) => finale.at(i * 4)).map(([x, z]) => ({ x, z }));
    if (finale.path) return finale.path.map(({ along }) => finale.at(along));
    return Array.from({ length: 25 }, (_, i) => finale.spot.at(i * 4 - 48, 0));
}

/** The way through a lock is part of the course: nothing along it may tell him to keep out. */
const within = ({ finale, ways }, at) => Boolean(finale?.gates) && finale.on(at).off < finale.wide + 3 || ways.some(way => way.on(at.x, at.z).off < way.wide + 3);

/** Is there room for a sign here, out of the way of everything he rides over, into or after? */
function clear(world, keep, at, room) {
    const { ramps, rocks, arches, pickups, buoys, strips = [] } = world;
    const inside = (list, reach) => list.some(o => far(at, o) < reach(o));
    return !(inside(ramps, r => r.long / 2 + room) || inside(strips, o => o.long / 2 + room / 2) || inside(rocks, r => r.r + room / 2) || inside(arches, () => 7 + room / 2)
        || inside(pickups, () => room / 2) || inside(buoys, () => room) || inside(keep, () => 5 + room / 2));
}

/** Metres from s for which he would have to guess, up to most. */
export function blind(world, turns, s, most = 60) {
    let d = 0;
    while (d < most && !lead(world, turns, s + d)) d += 2;
    return d;
}

/** A sign on the outside of a bend, ahead of whoever is coming, wherever he would be left guessing for longer than it takes to look. */
function bends(world, keep) {
    const { route, terrain } = world, turns = [];
    for (let s = 0; s < route.length; s += 2) {
        if (blind(world, turns, s) <= look(world)) continue;
        const from = route.at(s);
        let best = null, most = 0;
        // Of all the places that would do, the one that is of use for longest.
        for (let on = 16; on < 80; on += 2) for (const out of [OUTSIDE - 2, OUTSIDE, OUTSIDE + 3, OUTSIDE + 6]) {
            const bend = wrap(route.at(s + on + 25).yaw - route.at(s + on - 25).yaw), way = bend > 0 ? -1 : 1;
            if (Math.abs(bend) < 0.12) continue;
            const at = route.at(s + on, -way * out), sign = { x: at.x, z: at.z, s: route.open ? s + on : (s + on) % route.length, way };
            // Dry sand will do, a hillside won't.
            if (terrain.height(at.x, at.z) > 0.9 || route.nearest(at.x, at.z).distance < out - 1 || !clear(world, keep, at, 5)) continue;
            let use = 0;
            while (use < 80 && glance(route.at(s + use), sign)) use += 2;
            if (use > most) { most = use; best = sign; }
        }
        // It faces him as he first needs it.
        if (best) turns.push({ ...best, yaw: Math.atan2(best.x - from.x, best.z - from.z) });
    }
    return turns;
}

/** Land this near on its own side shows where the course ends better than anything floating. */
const COAST = 34;

/** Slim pins, only where the water is wide open: down both sides like the floats of a swimming lane, close enough together to read as one line, drawn in where the water is narrow. None is in the way of another part of the lap. */
function edges(world, keep, turns) {
    const { route, terrain, course } = world, pins = [];
    if (course.guides) return pins;
    const dry = (x, z) => terrain.height(x, z) > -0.6, near = at => [0, 1, 2, 3, 4, 5].some(k => dry(at.x + Math.cos(k * Math.PI / 3) * 8, at.z + Math.sin(k * Math.PI / 3) * 8));
    const shore = (s, side) => { for (let out = NARROW; out <= COAST; out += 4) { const at = route.at(s, side * out); if (dry(at.x, at.z)) return true; } return false; };
    for (const side of [-1, 1]) for (let s = 0; s < route.length;) {
        const bend = Math.abs(wrap(route.at(s + 10).yaw - route.at(s - 10).yaw));
        for (let out = EDGE; out >= NARROW; out--) {
            const at = route.at(s, side * out);
            if (terrain.height(at.x, at.z) > -1.2 || route.nearest(at.x, at.z).distance < out - 1) continue;
            if (!shore(s, side) && !near(at) && !pins.some(p => far(at, p) < CLOSE - 3) && !turns.some(p => far(at, p) < 5) && clear(world, keep, at, 5) && !within(world, at)) pins.push({ x: at.x, z: at.z, yaw: at.yaw, side });
            break;
        }
        s += PINS + (CLOSE - PINS) * Math.min(1, bend / 0.5);
    }
    return pins;
}

/** Turn-back signs where a race would put him back, facing whoever is on the way out. */
function limits(world) {
    const { route, terrain, course } = world, bound = (course.bounds ?? FAR) - 3, list = [], count = Math.round(route.length / BACKS);
    for (const side of [-1, 1]) for (let i = 0; i < count; i++) {
        const at = route.at(i * route.length / count, side * bound);
        if (terrain.height(at.x, at.z) > -0.8 || route.nearest(at.x, at.z).distance < bound - 2 || list.some(p => far(at, p) < 11) || within(world, at)) continue;
        list.push({ x: at.x, z: at.z, yaw: at.yaw - side * Math.PI / 2 });
    }
    return list;
}

/** The same signs round the rim of the world, for Free Ride. */
function rim({ terrain }) {
    const list = [];
    for (let k = -SHORE + 12; k < SHORE; k += 24) for (const [x, z, yaw] of [[k, -SHORE, Math.PI], [k, SHORE, 0], [-SHORE, k, -Math.PI / 2], [SHORE, k, Math.PI / 2]])
        if (terrain.height(x, z) < -0.8) list.push({ x, z, yaw });
    return list;
}

/** What no sign may stand in the way of. */
const kept = world => [...surprise(world.finale), ...world.ways.flatMap(way => way.points)];

/** The boards at the bends alone. */
export const turns = world => bends(world, kept(world));

/** All of a course's signs. yaw is the way someone reading one is heading. */
export function signs(world) {
    const keep = kept(world), boards = bends(world, keep);
    return { turns: boards, pins: edges(world, keep, boards), backs: limits(world), rim: rim(world) };
}
