// The arches that show the way round. Worked out from the line, so every course gets them. Nothing here is solid, and
// riding past one costs nothing. No three.js.
import { turns } from "./signs.js";

/** Metres from one arch to about the next, how far one may move to find a good place, how long a stretch gets one more, and half the opening of the widest and the narrowest. */
const APART = 130, GIVE = 56, LONG = 180, WIDE = 16, LEAST = 8;
/** Half the opening of a gold arch, which stands over a shortcut, and how far in it may stand. */
const GOLD = 9, SLIM = 6, IN = [10, 38];
/** Metres of open water between one arch and any other, a little less beside a gold one and where one more fills a long stretch, and between an arch and a bridge or a gate of rock. */
const CLEAR = 50, BESIDE = 40, SNUG = 34, SPAN = 30;
/** Half the opening of a cedar arch, a little more than its posts leave, and of the start banner. */
const CEDAR = 6, BANNER = 9;

/** One foot of an arch. right: which side of it, in metres. */
export const leg = ({ x, z, yaw }, right) => ({ x: x - Math.cos(yaw) * right, z: z + Math.sin(yaw) * right });

/** Metres between two arches, foot to foot and all along. */
export function between(a, b) {
    let least = Infinity;
    for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) {
        const p = leg(a, a.half * i / 4), q = leg(b, b.half * k / 4);
        least = Math.min(least, Math.hypot(p.x - q.x, p.z - q.z));
    }
    return least;
}

/** What is in the way of a foot. */
const things = world => [
    ...world.rocks.map(r => ({ ...r, r: r.r + 2 })), ...(world.flow ? [] : world.buoys).map(b => ({ ...b, r: 3 })), ...world.adrift.map(b => ({ ...b, r: 3 })), ...turns(world).map(b => ({ ...b, r: 4 })),
    ...world.ramps.map(r => ({ ...r, r: r.long / 2 + 2 })), ...world.strips.map(o => ({ ...o, r: o.wide / 2 + 1.6 }))
];

/** Every arch in the order he comes to them: { s, x, z, yaw, half }, some cedar and some gold. No two come near each other. */
export function hoops(world) {
    const { route, terrain, course, finale, ways } = world, taken = things(world), count = Math.round(route.length / (course.apart ?? APART)), list = [];
    const stands = ({ x, z }) => terrain.height(x, z) < -0.9 && !taken.some(o => Math.hypot(o.x - x, o.z - z) < o.r);
    const spans = (course.props ?? []).filter(p => /footbridge|basalt-arch/.test(p.name));
    const open = (a, room) => list.every(b => between(a, b) >= (room ?? (a.gold || b.gold ? BESIDE : CLEAR))) && !spans.some(p => Math.hypot(p.x - a.x, p.z - a.z) < SPAN);
    for (const { x, z, yaw, s } of world.arches) list.push({ x, z, yaw, s, half: CEDAR, cedar: true });
    list.push({ ...route.at(0), s: route.length, half: BANNER, banner: true });
    // Gold ones first: they have the fewest places to stand. As soon as the two ways are apart, and before the flume.
    for (const way of ways) {
        const { falls } = way, far = Math.min(IN[1], falls ? way.on(falls.x, falls.z).along - falls.long / 2 : Infinity);
        let best = null, most = -Infinity;
        for (let along = IN[0]; along <= far; along++) for (let half = GOLD; half >= SLIM; half -= 0.5) {
            const at = { ...way.at(along), half };
            if (!stands(leg(at, half)) || !stands(leg(at, -half))) continue;
            const worth = Math.min(route.nearest(at.x, at.z).distance, half + 6) + half - (open(at, 12) ? 0 : 40);
            if (worth > most) { most = worth; best = { ...at, s: way.counts(along), way, along, gold: true }; }
            break;
        }
        if (best) list.push(best);
    }
    /** The best place for one within reach of where it should be. */
    const place = (want, give, room) => {
        let best = null, most = -Infinity;
        for (let by = -give; by <= give; by += 2) {
            const reach = side => { for (let out = WIDE; out >= LEAST; out -= 0.5) { const p = route.at(want + by, side * out); if (stands(p) && route.nearest(p.x, p.z).distance > out - 2 && !(finale?.gates && finale.on(p).off < finale.wide)) return out; } return 0; };
            const left = reach(-1), right = reach(1);
            if (!left || !right) continue;
            const half = (left + right) / 2, offset = (right - left) / 2, at = { ...route.at(want + by, offset), s: want + by, half };
            // The widest place, and of two alike the nearer to where it should be.
            const worth = half - Math.abs(by) * 0.12;
            if (worth > most && open(at, room)) { most = worth; best = at; }
        }
        if (best) list.push(best);
        return best;
    };
    if (course.gates) for (const s of course.gates) place(s, 12, SNUG);
    else for (let i = 1; i < count; i++) place(i * route.length / count, GIVE);
    // Where two of them ended up far apart, one more between them if there is room.
    const line = list.filter(h => !h.gold).sort((a, b) => a.s - b.s);
    if (!course.gates) line.forEach((h, i) => { const from = i ? line[i - 1].s : 0; if (h.s - from > LONG) place((h.s + from) / 2, (h.s - from) / 2 - CLEAR, SNUG); });
    return list.sort((a, b) => a.s - b.s);
}

/** The ones he comes to next, along the line. */
export function coming({ hoops: all }, s, many = 2) {
    const list = all.filter(h => !h.gold), i = Math.max(0, list.findIndex(h => h.s > s + 1));
    return Array.from({ length: Math.min(many, list.length) }, (_, k) => list[(i + k) % list.length]);
}

/** Where he is along the line, as far as the arches go. On a shortcut that is its far end. */
export const reached = ({ finale }, { way, cut, s }) => (way ?? (cut && finale?.to ? finale : null))?.to - 2 || s;

/** The arch he went through in the last tick, going the right way. */
export function through({ hoops: all }, { way, craft: { x, z, vx, vz } }, dt) {
    return all.find(h => {
        const sin = Math.sin(h.yaw), cos = Math.cos(h.yaw), dx = x - h.x, dz = z - h.z, past = dx * sin + dz * cos, moved = (vx * sin + vz * cos) * dt;
        return !h.banner && (!h.gold || way === h.way) && past >= 0 && past < moved && Math.abs(dz * sin - dx * cos) < h.half;
    }) ?? null;
}

/** How far past an arch he is when it is settled that he missed it. */
const PAST = 4;

/**
 * Which arches he has come past since the last tick without going through them. Those that a shortcut goes round aren't
 * missed, nor those he was put back beyond.
 */
export function missed(world, racer) {
    const list = world.marks, { route } = world, out = [];
    // A shortcut or the way through the course's surprise takes him past some.
    const round = racer.way ?? (racer.cut ? world.finale : null);
    if (round?.to) racer.spared = racer.travelled + Math.max(0, route.ahead(racer.s, round.to)) + PAST;
    for (let guard = 0; guard < list.length; guard++) {
        const arch = list[racer.due % list.length], until = route.ahead(racer.s, arch.s);
        if (racer.travelled < 0 || until > -PAST || until < -route.length / 3) break;
        racer.due = (racer.due + 1) % list.length;
        if (racer.arch !== arch && racer.travelled + until > racer.spared) out.push(arch);
        // Next lap it is there to be gone through again.
        if (racer.arch === arch) racer.arch = null;
    }
    return out;
}
