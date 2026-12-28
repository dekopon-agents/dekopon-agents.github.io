// What grows and lies where on a course. Drawing and collision both read this one list, so what looks
// solid is solid. No three.js, and nothing here knows about graphics quality.
import { SHAPES } from "./shapes.js";
import { noise, run } from "./terrain.js";

const TAU = Math.PI * 2;
const CORALS = ["pink", "gold", "plum", "rust"];

/** Boulders as the lumps they were sculpted from: [x, y, z, radius, height above y] at size 1. */
export const LUMPS = {
    "boulder-grey-1": [[0.30, 0.34, 0, 0.93, 0.78], [-0.30, 0.34, 0, 0.93, 0.78]],
    "boulder-grey-2": [[0, 0.39, 0, 0.87, 0.88]],
    "boulder-grey-3": [[0.32, 0.20, 0, 0.72, 0.43], [-0.32, 0.20, 0, 0.72, 0.43]],
    "boulder-pink-1": [[0, 0.55, 0, 0.80, 1.08], [0.85, 0.25, -0.10, 0.60, 0.78], [-0.72, 0.20, 0.18, 0.56, 0.70]],
    "boulder-pink-2": [[0, 0.45, 0, 0.95, 0.85], [-0.95, 0.12, -0.05, 0.56, 0.55]],
    "boulder-pink-3": [[-0.42, 0.75, 0, 0.61, 1.43], [0.42, 0.50, -0.08, 0.63, 1.08], [1.02, 0.15, 0.05, 0.49, 0.60], [0.02, 0.10, 0.55, 0.48, 0.53]],
    "boulder-karst-1": [[0, 0.80, 0, 0.46, 1.15], [0.46, 0.50, -0.12, 0.40, 0.85], [-0.44, 0.62, 0.10, 0.42, 0.95], [0.12, 0.35, 0.42, 0.38, 0.75], [-0.16, 0.45, -0.42, 0.40, 0.80]],
    "boulder-karst-2": [[0, 0.50, 0, 0.54, 0.85], [0.50, 0.32, 0.12, 0.42, 0.65], [-0.48, 0.38, -0.14, 0.46, 0.72], [0.06, 0.25, -0.46, 0.40, 0.58]],
    "boulder-karst-3": [[-0.24, 0.95, 0, 0.45, 1.40], [0.30, 0.70, -0.10, 0.47, 1.10], [0.02, 0.45, 0.42, 0.40, 0.85], [0.66, 0.35, 0.12, 0.34, 0.65]],
    "boulder-basalt-1": [[-0.15, 0.60, -0.25, 0.62, 0.95], [-0.30, 0.45, 0.25, 0.62, 0.75], [0.50, 0.40, -0.10, 0.58, 0.72], [0.15, 0.30, 0.35, 0.55, 0.60]],
    "boulder-basalt-2": [[0, 0.35, 0, 0.85, 0.52], [0.42, 0.25, 0, 0.60, 0.42], [-0.45, 0.25, 0.10, 0.60, 0.50]],
    "boulder-basalt-3": [[0, 0.80, 0, 0.50, 1.12], [0.30, 0.60, -0.25, 0.50, 1.00], [-0.35, 0.50, -0.20, 0.50, 0.75], [0.20, 0.40, 0.30, 0.50, 0.70], [-0.30, 0.30, 0.30, 0.45, 0.50]]
};

/** What else on a course is solid where it stands: columns [x, z, radius] at size 1. */
export const POSTS = {
    "basalt-arch": [[-14, -2.4, 3.6], [-14, 2.4, 3.6], [-18, 0, 3.4], [14, -2.4, 3.6], [14, 2.4, 3.6], [18, 0, 3.4]],
    "lantern-boat": [[-2, 0, 1.3], [0, 0, 1.35], [2, 0, 1.3]],
    "pier-bay": [[-2.65, 0, 0.45], [2.65, 0, 0.45]],
    terrace: [[-3.6, -1.2, 1.5], [-1.2, -1.2, 1.5], [1.2, -1.2, 1.5], [3.6, -1.2, 1.5]],
    "snow-jetty": [[-1.55, -0.5, 0.3], [1.55, -0.5, 0.3], [0, -2, 1.6]],
    "log-boom": [[0, -5, 0.6], [0, -3, 0.6], [0, -1, 0.6], [0, 1, 0.6], [0, 3, 0.6], [0, 5, 0.6]],
    "flip-flop": [[0.2, 5.2, 2.2], [0.3, 2.6, 2.7], [0, 0, 2.3], [0, -2.6, 2.2], [0.1, -5, 2.2]]
};

/** Those columns for a prop with a heading in radians. */
export const posts = ({ name, x, z, yaw = 0, size = 1 }) => (POSTS[name] ?? []).map(([a, b, r]) => ({ x: x + (a * Math.cos(yaw) + b * Math.sin(yaw)) * size, z: z + (b * Math.cos(yaw) - a * Math.sin(yaw)) * size, r: r * size, post: true }));

/** Small enough to leave out on a slow machine. */
const SPARE = /^(coral|grass|flower|bush)/;
/** Wide, soft things lie back against a slope instead of standing up from it. */
const LEANS = /^(tree-clump|bush|flower-bush)/;

/** The quaternion for a turn about the up axis, then leaning up toward (nx, ny, nz). */
function facing(yaw, nx, ny, nz) {
    const w = Math.sqrt((1 + ny) / 2), x = nz / (2 * w), z = -nx / (2 * w), s = Math.sin(yaw / 2), c = Math.cos(yaw / 2);
    return [x * c - z * s, w * s, z * c + x * s, w * c];
}

/** A model point in the world, relative to where its origin stands. */
export function turned([x, y, z, w], [a, b, c]) {
    const u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), t = 2 * (x * b - y * a);
    return [a + w * u + y * t - z * v, b + w * v + z * u - x * t, c + w * t + x * v - y * u];
}

/**
 * Stand something so that all of its foot is in the ground, whichever land mesh is drawn, and enough of it still
 * shows. On a slope soft things lean, stones grow taller, and what still can't be both shrinks. Null: nothing fits.
 */
export function seat(terrain, name, x, z, { yaw = 0, size = 1, sink = 0 } = {}) {
    const { foot, rim, top } = SHAPES[name], stone = name in LUMPS, leans = LEANS.test(name);
    let [w, h] = typeof size === "number" ? [size, size] : size;
    const middle = terrain.height(x, z);
    for (let tries = 0; tries < 9; tries++, w *= 0.84, h *= 0.84) {
        let turn = facing(yaw, 0, 1, 0);
        if (leans) {
            const e = foot[0] * w * 0.8, dx = (terrain.height(x - e, z) - terrain.height(x + e, z)) / (2 * e), dz = (terrain.height(x, z - e) - terrain.height(x, z + e)) / (2 * e);
            const steep = Math.hypot(dx, dz), lean = Math.min(0.8, Math.atan(steep) * 0.9), k = steep ? Math.sin(lean) / steep : 0;
            turn = facing(yaw, dx * k, Math.cos(lean), dz * k);
        }
        const settle = () => {
            let y = middle - sink;
            // Feel the ground about as finely as it is drawn.
            const rings = Math.min(6, Math.ceil(foot[0] * w)), spokes = 8 * Math.min(3, Math.ceil(foot[0] * w / 2));
            for (let ring = 0; ring <= rings; ring++) for (let i = 0; i < (ring ? spokes : 1); i++) {
                const a = i * TAU / spokes, k = i * 8 / spokes, reach = Math.max(foot[Math.floor(k)], foot[Math.ceil(k) % 8]) * w * ring / rings;
                const p = turned(turn, [Math.cos(a) * reach, rim * h, Math.sin(a) * reach]);
                y = Math.min(y, terrain.floor(x + p[0], z + p[2]) - p[1] - (stone || leans ? 0.22 + 0.05 * w : 0.02));
            }
            return y;
        };
        let y = settle();
        const crown = turned(turn, [0, top * h, 0]), ground = Math.max(terrain.ground(x + crown[0], z + crown[2], 1), terrain.ground(x + crown[0], z + crown[2], 2));
        const show = 0.35 * top * h, short = ground + show - y - crown[1];
        if (short <= 0) return { name, x, y, z, turn, size: [w, h, w] };
        if (!stone) continue;
        const taller = h + short / (top - rim);
        if (taller > h * 1.9) continue;
        h = taller;
        y = settle();
        // A flat stone sunk deep can still be all under after that.
        if (y + top * h < ground + 0.2) continue;
        return { name, x, y, z, turn, size: [w, h, w] };
    }
    return null;
}

/** A boulder's lumps where it stands. */
export const lumps = ({ name, x, y, z, turn, size: [w, h] }) => LUMPS[name].map(([a, b, c, r, high]) => {
    const p = turned(turn, [a * w, b * h, c * w]);
    return { x: x + p[0], y: y + p[1], z: z + p[2], r: r * w, high: high * h };
});

/** Water that has to stay open: the line, the way to every pickup, off every ramp, and wherever he is put down. */
function open(world) {
    const { route, course, ramps, buoys, floats, pickups, arches, finale } = world, spots = [];
    for (let s = 0; s < route.length; s += 2) spots.push({ ...route.at(s), r: course.garden?.lane ?? 6.5 });
    for (const ramp of ramps) for (let d = -16; d <= (ramp.finale ? 60 : 32); d += 4) spots.push({ x: ramp.x + Math.sin(ramp.yaw) * d, z: ramp.z + Math.cos(ramp.yaw) * d, r: 4 });
    if (finale?.gates) for (let along = 0; along < finale.long; along += 2) { const [x, z] = finale.at(along); spots.push({ x, z, r: 6.5 }); }
    for (const way of world.ways) for (let along = 0; along < way.long; along += 2) spots.push({ ...way.at(along), r: way.wide + 1.5 });
    for (const p of [...buoys, ...arches]) spots.push({ x: p.x, z: p.z, r: 5.5 });
    for (const p of pickups) if (!p.lift) spots.push({ x: p.x, z: p.z, r: 4 });
    for (const p of floats) spots.push({ x: p.x, z: p.z, r: 3 });
    if (course.title) spots.push({ x: course.title.x, z: course.title.z, r: 6 });
    return (x, z, r) => spots.every(p => (p.x - x) ** 2 + (p.z - z) ** 2 > (p.r + r) ** 2);
}

/** Everything that stands still on a course: { name, x, y, z, turn, size }, with spare (0 to 1) on what may be left out. Same course, same garden. */
export const garden = world => run(planting(world));

/** The same, a strip of the land to a step. */
export function* planting(world) {
    const { terrain, course } = world, placed = [], free = open(world);
    let seed = 91;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const slope = (x, z) => Math.hypot(terrain.height(x + 1.5, z) - terrain.height(x - 1.5, z), terrain.height(x, z + 1.5) - terrain.height(x, z - 1.5)) / 3;
    const style = { trees: 1, palms: 1, boulders: 1, stone: "pink", cedars: 0, cell: 4.6, scale: 1, reach: Infinity, tall: 1, sheer: false, ...course.garden };
    const clear = (x, z, r) => !(course.keep ?? []).some(k => Math.hypot(k.x - x, k.z - z) < k.r + r);
    const patchy = (x, z) => noise(x * 0.05 + 40, z * 0.05);
    const half = terrain.size / 2 - 4, { cell } = style, sights = [];
    if (style.reach < Infinity) for (let s = 0; s < world.route.length; s += 6) sights.push(world.route.at(s));
    for (const [x, z] of course.garden?.also ?? []) sights.push({ x, z });
    const beyond = (x, z, r) => !sights.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
    const add = thing => {
        if (!thing) return;
        if (SPARE.test(thing.name)) thing.spare = placed.length * 0.618034 % 1;
        placed.push(thing);
    };
    const plant = (name, x, z, { size, sink = 0.1 }) => {
        const yaw = random() * TAU, wide = typeof size === "number";
        const thing = seat(terrain, name, x, z, { yaw, size: wide ? size * style.scale : size.map(s => s * style.scale), sink: wide ? sink * size * style.scale : sink });
        if (thing && style.sheer && name.startsWith("tree")) {
            const low = gap(terrain, thing);
            // A small one let down that far would be gone.
            if (low > Math.min(0.5, SHAPES[name].top * thing.size[1] * 0.25)) return;
            thing.y -= low;
        }
        add(thing);
    };
    // He can cross a sandbar, so only land that stops him anyway has boulders.
    const shore = (x, z) => { for (let a = 0; a < TAU; a += TAU / 12) for (const d of [4, 8]) if (terrain.height(x + Math.cos(a) * d, z + Math.sin(a) * d) > 1) return true; return false; };
    const rock = (stone, x, z, { size, sink }) => {
        const name = "boulder-" + stone + "-" + (1 + Math.floor(random() * 3)), yaw = random() * TAU;
        const thing = seat(terrain, name, x, z, { yaw, size: (typeof size === "number" ? [size, size] : size).map(s => s * style.scale), sink: typeof size === "number" ? sink * size * style.scale : sink });
        if (thing && shore(x, z) && clear(x, z, 2) && lumps(thing).every(l => free(l.x, l.z, l.r))) add(thing);
    };
    for (let gx = -half; gx < half; gx += cell, yield) for (let gz = -half; gz < half; gz += cell) {
        const x = gx + random() * cell, z = gz + random() * cell, pick = random(), more = random();
        const h = terrain.height(x, z);
        if (h < -2.8) continue;
        // Behind the first ridge nobody sees what grows.
        if (style.reach < Infinity && beyond(x, z, style.reach)) continue;
        if (h < -0.7 && style.coral && noise(x * 0.11, z * 0.11 + 9) > -0.15 && pick < style.coral) {
            for (let i = 0; i < 1 + more * 2.5; i++) {
                const name = "coral-" + CORALS[Math.floor(random() * 4)], cx = x + random() * 3.4, cz = z + random() * 3.4, big = 0.6 + random() * 0.4;
                plant(name, cx, cz, { size: Math.min(2.2, -h * 0.85, Math.max(0.3, -terrain.height(cx, cz) * 0.85)) * big, sink: 0.05 });
            }
            continue;
        }
        if (h < -1.6) continue;
        const steep = slope(x, z), patch = patchy(x, z), stone = style.stone === "mixed" ? patch > 0 ? "pink" : "grey" : style.stone;
        if (h > 2.3 && steep < 1.0 && clear(x, z, 3)) {
            if (pick < 0.62 * style.trees) {
                if (random() < style.cedars) plant("cedar-tree-" + (1 + Math.floor(random() * 2)), x, z, { size: 0.8 + more * 0.7 });
                else plant("tree-clump-" + (1 + Math.floor(random() * 3)), x, z, { size: 0.9 + more * 0.8, sink: 0.35 });
            } else if (pick < 0.62 * style.trees + 0.20) plant("bush", x, z, { size: 0.8 + more * 0.9 });
        } else if (h > 1.25 && h < 2.6 && clear(x, z, 1.2)) {
            if (pick < 0.10 * style.palms) plant("palm-" + (1 + Math.floor(random() * 2)), x, z, { size: 0.9 + more * 0.45 });
            else if (pick < 0.30 && patch > -0.3) plant("grass-tuft", x, z, { size: 0.8 + more * 0.7 });
            else if (pick < 0.40) plant("flower-bush", x, z, { size: 0.8 + more * 0.4 });
        }
        if (h > -1.3 && steep > 0.42 && pick > 1 - 0.55 * style.boulders && clear(x, z, 2)) rock(stone, x, z, { size: 1.1 + more ** 2 * 2.6, sink: 0.35 });
        // Cliffs are stacked columns: the steeper the ground, the more of them per step.
        if (h > 0.6 && steep > 0.85 && clear(x, z, 2)) for (let i = 0, n = Math.min(3, steep * 1.05 * style.boulders + random()); i < n - 1; i++) {
            const px = x + random() * cell, pz = z + random() * cell, wide = 2.6 + random() * 2.2, high = 2.6 + random() * 2.4;
            random();
            rock(stone, px, pz, { size: [wide, high * style.tall], sink: 1.5 * style.tall });
        }
        // Green spills down the face between them.
        if (h > 5 && steep >= 0.9 && steep < 2.6 && more < 0.62 * style.trees) plant("tree-clump-" + (1 + Math.floor(random() * 3)), x, z, { size: 1.1 + random() * 0.9, sink: 0 });
    }
    // Rocks out on the course stand apart from the scenery: always grey, always awash, on a mound that reaches the bed.
    world.rocks.filter(r => !r.post).forEach(({ x, z, r }, i) => {
        const stand = (n, dx, dz, size, y) => { const s = size * r, px = x + dx * r, pz = z + dz * r; return { name: "boulder-grey-" + (1 + n % 3), x: px, y: Math.max(y * r, terrain.floor(px, pz) - 0.1 * s), z: pz, turn: facing(random() * TAU, 0, 1, 0), size: [s, s, s] }; };
        const mx = x + 0.35 * r, mz = z + 0.2 * r, { rim, top } = SHAPES["boulder-grey-2"], wide = 3 * r;
        let bed = Infinity;
        for (const d of [0, 0.2, 0.4, 0.6, 0.8]) for (let a = 0; a < TAU; a += TAU / 24) bed = Math.min(bed, terrain.floor(mx + Math.cos(a) * wide * d, mz + Math.sin(a) * wide * d));
        placed.push(stand(i, 0, 0, 1, -0.25), stand(i + 1, 0.9, 0.5, 0.45, -0.2));
        if (bed > -0.45 * r) return;
        const high = (-0.12 * r - bed + 0.1) / (top - rim);
        placed.push({ name: "boulder-grey-2", x: mx, y: bed - 0.1 - rim * high, z: mz, turn: facing(random() * TAU, 0, 1, 0), size: [wide, high, wide] });
    });
    for (const { name, x, z, yaw = 0, size = 1, y, sink = 0 } of course.props ?? []) add(stood(terrain, name, x, z, { yaw: yaw * Math.PI / 180, size, y, sink: sink * size }));
    return placed;
}

/** How far a plant's foot hangs over a dip that seat() stepped across, felt every half metre. For ground as broken as a cliff. */
function gap(terrain, { name, x, y, z, turn, size: [w, h] }) {
    const { foot, rim } = SHAPES[name], wide = Math.max(...foot) * w / Math.cos(TAU / 16);
    let most = 0;
    for (let r = 0.5; r < wide + 0.5; r += 0.5) for (let a = 0; a < TAU; a += 0.5 / r) {
        const p = turned(turn, [Math.cos(a) * Math.min(r, wide), rim * h, Math.sin(a) * Math.min(r, wide)]);
        most = Math.max(most, y + p[1] - terrain.floor(x + p[0], z + p[2]));
    }
    return most;
}

/** Furniture: upright, at the height it is given or with its foot just in the ground. */
export function stood(terrain, name, x, z, { yaw = 0, size = 1, y, sink = 0 }) {
    const { foot, base } = SHAPES[name], [w, h, d] = typeof size === "number" ? [size, size, size] : size, turn = facing(yaw, 0, 1, 0);
    if (y === undefined) {
        y = terrain.height(x, z);
        for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4, p = turned(turn, [Math.cos(a) * foot[i] * w, base * h, Math.sin(a) * foot[i] * d]);
            y = Math.min(y, terrain.floor(x + p[0], z + p[2]) - p[1]);
        }
    }
    return { name, x, y: y - sink, z, turn, size: [w, h, d] };
}

const PATCH = 8, WIDE = 100;
/** Hull: three circles from bow to stern. */
const HULL = { along: [0.42, 0, -0.42], r: 0.58, high: 1.2 };
/** Furthest a hull's edge gets from its middle, and room for a push. */
const EDGE = 1.6;

/** Everything a hull can't pass through, filed by where it is so that a step only meets its neighbours. */
export class Solids {
    constructor(world) {
        this.all = [];
        for (const thing of world.garden) if (thing.name in LUMPS) this.all.push(...lumps(thing));
        // Posts are plain columns.
        for (const { x, z, r, post } of world.rocks) if (post) {
            const thing = world.garden.find(t => t.x === x && t.z === z);
            this.all.push({ x, y: thing ? thing.y + SHAPES[thing.name].top * thing.size[1] : 4, z, r, high: 0, post });
        }
        this.patches = new Map();
        for (const lump of this.all) {
            const reach = lump.r + EDGE;
            for (let i = Math.floor((lump.x - reach) / PATCH); i <= Math.floor((lump.x + reach) / PATCH); i++) for (let j = Math.floor((lump.z - reach) / PATCH); j <= Math.floor((lump.z + reach) / PATCH); j++) {
                const key = i * WIDE + j;
                if (!this.patches.has(key)) this.patches.set(key, []);
                this.patches.get(key).push(lump);
            }
        }
    }

    near(x, z) { return this.patches.get(Math.floor(x / PATCH) * WIDE + Math.floor(z / PATCH)); }

    /** The deepest overlap between a hull and anything solid: the way out and how far. */
    touch(c, out) {
        out.deep = 0;
        const list = this.near(c.x, c.z);
        if (!list) return false;
        const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
        for (const lump of list) {
            // Sunk by a landing, he meets what he would meet riding there.
            const at = c.y + c.deep + 0.05;
            if (at >= lump.y + lump.high || (lump.x - c.x) ** 2 + (lump.z - c.z) ** 2 > (lump.r + EDGE) ** 2) continue;
            // As wide as the lump is at the height he meets it, tapering to nothing at the top.
            const off = lump.post ? 0 : at > lump.y ? (at - lump.y) / lump.high : at + HULL.high < lump.y ? (lump.y - at - HULL.high) / lump.high : 0;
            if (off >= 1) continue;
            const wide = lump.r * Math.sqrt(1 - off * off), reach = wide + HULL.r * Math.min(1, wide / 0.15);
            for (const along of HULL.along) {
                const dx = c.x + sin * along - lump.x, dz = c.z + cos * along - lump.z, d = Math.hypot(dx, dz);
                if (reach - d <= out.deep) continue;
                out.deep = reach - d;
                out.nx = d > 0.01 ? dx / d : -sin; out.nz = d > 0.01 ? dz / d : -cos;
            }
        }
        return out.deep > 0;
    }

    /** Top of whatever stands at a point. */
    top(x, z) {
        let top = -Infinity;
        for (const lump of this.near(x, z) ?? []) {
            const d = Math.hypot(x - lump.x, z - lump.z) / lump.r;
            if (d < 1) top = Math.max(top, lump.y + lump.high * Math.sqrt(1 - d * d));
        }
        return top;
    }
}
