// The arches that show the way round, and the trail on the water from wherever he is to the next of them. Worked out from
// the line, so every course gets them. Nothing here is solid, and riding past one costs nothing. No three.js.

/** Metres from one arch to about the next, how much that may give to find a good place, and half the opening of the widest and the narrowest. */
const APART = 72, GIVE = 14, WIDE = 12.5, LEAST = 6.5;
/** The trail: how many points, metres from one to the next, and how far ahead of him it starts. */
export const TRAIL = { points: 40, step: 1.8, from: 5 };
/** Metres over which it comes from beside the line to the middle of it. */
const HOME = 48;
/** Metres over which it goes from the end of a shortcut across to the line. */
const JOIN = 26;
/** Water it needs under it. */
const WET = 0.7;

const smooth = f => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };

/** How far out to one side a foot can stand: in the water, clear of rocks and of what he rides over. */
function foot({ route, terrain, rocks, ramps, strips, finale }, s, side) {
    const free = out => {
        const { x, z } = route.at(s, side * out), near = (o, r) => Math.hypot(o.x - x, o.z - z) < r;
        return terrain.height(x, z) < -0.9 && route.nearest(x, z).distance > out - 1.5 && !rocks.some(r => near(r, r.r + 1.6)) && !ramps.some(r => near(r, r.long / 2 + 2)) && !strips.some(o => near(o, o.wide / 2 + 1.4)) && !(finale?.gates && finale.on({ x, z }).off < finale.wide);
    };
    for (let out = WIDE; out >= LEAST; out -= 0.5) if (free(out)) return out;
    return 0;
}

/** Every arch of a lap: { s, x, z, yaw, half }. The start banner is one more, at 0. */
export function hoops(world) {
    const { route, arches, course } = world, count = Math.round(route.length / (course.apart ?? APART)), list = [];
    for (let i = 1; i < count; i++) {
        const want = i * route.length / count;
        let best = null, most = -Infinity;
        for (let by = -GIVE; by <= GIVE; by += 2) {
            const s = want + by, left = foot(world, s, -1), right = foot(world, s, 1);
            // A cedar arch says enough by itself.
            if (!left || !right || arches.some(a => Math.abs(a.s - s) < 16)) continue;
            // The widest place, and of two alike the nearer to where it should be.
            const worth = Math.min(left, right) - Math.abs(by) * 0.12;
            if (worth > most) { most = worth; best = { s, half: (left + right) / 2, offset: (right - left) / 2 }; }
        }
        if (best) list.push({ ...best, ...route.at(best.s, best.offset) });
    }
    for (const { s } of arches) list.push({ ...route.at(s), s, half: 0, cedar: true });
    return list.sort((a, b) => a.s - b.s);
}

/** The one he comes to next and the one after, the start banner among them. */
export function coming({ route, hoops: list }, s) {
    const all = [...list, { ...route.at(0), s: route.length, half: 0, banner: true }], i = all.findIndex(g => g.s > s + 1);
    return [all[Math.max(0, i)], all[(Math.max(0, i) + 1) % all.length]];
}

/** The path he is on, where that isn't the line: a shortcut or the course's surprise. */
function aside(world, racer) {
    const { way, craft: c } = racer, { finale } = world;
    if (way) return { long: way.long, to: way.to, along: racer.along, across: racer.across, at: (along, across, out) => way.at(along, across, out) };
    if (!racer.cut || !finale?.at) return null;
    return { long: finale.long, to: finale.to, along: finale.on(c).along, across: 0, at: (along, across, out) => { [out.x, out.z] = finale.at(along); return out; } };
}

/** Points on the water from just ahead of him, coming gently from where he is to the middle of the way. Never over land. */
export function trail(world, racer, out = []) {
    const { route, terrain } = world, path = aside(world, racer), side = path ? path.across : racer.offset ?? 0;
    const end = path?.at(path.long, 0, {}), line = path && route.at(path.to);
    for (let i = 0; i < TRAIL.points; i++) {
        const d = TRAIL.from + i * TRAIL.step, p = out[i] ??= {};
        let off = side * (1 - smooth(d / HOME));
        for (let tries = 0; tries < 6; tries++, off = tries < 5 ? off * 0.6 : 0) {
            if (path && path.along + d < path.long) path.at(path.along + d, off, p);
            else if (path) {
                const past = path.along + d - path.long, left = tries < 5 ? 1 - smooth(past / JOIN) : 0;
                route.at(path.to + past, off, p);
                p.x += (end.x - line.x) * left;
                p.z += (end.z - line.z) * left;
            } else route.at(racer.s + d, off, p);
            if (terrain.height(p.x, p.z) < -WET) break;
        }
    }
    return out;
}
