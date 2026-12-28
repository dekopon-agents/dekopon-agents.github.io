// The arches that show the way round. Worked out from the line, so every course gets them. Nothing here is solid, and
// riding past one costs nothing. No three.js.
import { turns } from "./signs.js";

/** Metres from one arch to about the next, how far one may move to find a good place, and half the opening of the widest and the narrowest. */
const APART = 80, GIVE = 44, WIDE = 16, LEAST = 8;
/** Half the opening of a gold arch, which stands over a shortcut, and how far in it may stand. */
const GOLD = 9, SLIM = 6, IN = [10, 38];
/** Metres of open water between one arch and any other, more beside a gold one so that neither hides the other, and between an arch and a bridge or a gate of rock. */
const CLEAR = 24, BESIDE = 36, SPAN = 30;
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
    ...world.rocks.map(r => ({ ...r, r: r.r + 2 })), ...world.buoys.map(b => ({ ...b, r: 3 })), ...world.adrift.map(b => ({ ...b, r: 3 })), ...turns(world).map(b => ({ ...b, r: 4 })),
    ...world.ramps.map(r => ({ ...r, r: r.long / 2 + 2 })), ...world.strips.map(o => ({ ...o, r: o.wide / 2 + 1.6 }))
];

/** Every arch in the order he comes to them: { s, x, z, yaw, half }, some cedar and some gold. No two come near each other. */
export function hoops(world) {
    const { route, terrain, course, finale, ways } = world, taken = things(world), count = Math.round(route.length / (course.apart ?? APART)), list = [];
    const stands = ({ x, z }) => terrain.height(x, z) < -0.9 && !taken.some(o => Math.hypot(o.x - x, o.z - z) < o.r);
    const spans = (course.props ?? []).filter(p => /footbridge|basalt-arch/.test(p.name));
    const open = (a, room) => list.every(b => between(a, b) >= (room ?? (b.gold ? BESIDE : CLEAR))) && !spans.some(p => Math.hypot(p.x - a.x, p.z - a.z) < SPAN);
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
    for (let i = 1; i < count; i++) {
        const want = i * route.length / count;
        let best = null, most = -Infinity, close = null, some = -Infinity;
        for (let by = -GIVE; by <= GIVE; by += 2) {
            const reach = side => { for (let out = WIDE; out >= LEAST; out -= 0.5) { const p = route.at(want + by, side * out); if (stands(p) && route.nearest(p.x, p.z).distance > out - 2 && !(finale?.gates && finale.on(p).off < finale.wide)) return out; } return 0; };
            const left = reach(-1), right = reach(1);
            if (!left || !right) continue;
            const half = (left + right) / 2, at = { ...route.at(want + by, (right - left) / 2), s: want + by, half };
            // The widest place, and of two alike the nearer to where it should be.
            const worth = half - Math.abs(by) * 0.12;
            if (worth > most && open(at)) { most = worth; best = at; }
            if (worth > some && open(at, CLEAR)) { some = worth; close = at; }
        }
        // Nearer to a gold one than it might be is better than none for half a bend.
        if (best ?? close) list.push(best ?? close);
    }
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

/** How many he has gone through without leaving one out. A shortcut leaves none out. */
export function chain({ hoops: all }, racer, hoop) {
    const list = all.filter(h => !h.banner), i = list.indexOf(hoop), size = list.length, last = racer.arch;
    let missed = !last;
    for (let k = (list.indexOf(last) + 1) % size; !missed && k !== i; k = (k + 1) % size) missed = !list[k].gold && !(last.gold && list[k].s < last.way.to);
    racer.arch = hoop;
    return racer.arches = missed ? 1 : racer.arches + 1;
}
