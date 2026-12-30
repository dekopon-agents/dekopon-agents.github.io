// Seabed and islands as one height map, built from a course's island list. Physics reads it for depth
// and beaches, the water shader for colour and surf, and render/land.js for the visible ground.

import { Route } from "./route.js";

const hash = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth value noise in -1..1. */
export function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/** How finely a river's bends are followed, in metres. */
const REACH = 6;

/** A river as pieces [ax, az, half the width there, dx, dz, change of it, one over the length squared]. */
function reaches({ path, creeks = [], open = false }) {
    const course = new Route(path, open), corners = path.map(([x, z]) => course.nearest(x, z).s), count = Math.round(course.length / REACH), lines = creeks.map(creek => [...creek]);
    lines.push(Array.from({ length: count + 1 }, (_, i) => {
        const s = (open ? i : i % count) * course.length / count, { x, z } = course.at(s);
        if (open) {
            const next = Math.max(1, Math.min(path.length - 1, corners.findIndex(c => c > s) + path.length * !corners.some(c => c > s) + !corners.some(c => c > s))), last = next - 1;
            return [x, z, path[last][2] + (path[next][2] - path[last][2]) * smooth(corners[last], corners[next], s)];
        }
        const next = (corners.findIndex(c => c > s) + path.length) % path.length, last = (next || path.length) - 1, room = (corners[next] - corners[last] + course.length) % course.length;
        const f = smooth(0, 1, (s - corners[last] + course.length) % course.length / room);
        return [x, z, path[last][2] + (path[next][2] - path[last][2]) * f];
    }));
    return lines.flatMap(line => line.slice(1).map(([bx, bz, br], i) => { const [ax, az, ar] = line[i], dx = bx - ax, dz = bz - az; return [ax, az, ar, dx, dz, br - ar, 1 / (dx * dx + dz * dz)]; }));
}

/** Metres outside (+) or inside (-) an island's shoreline before wobble. */
function outside(island, x, z) {
    if (island.pieces) {
        // The other way round from an island: water along the river, land on both sides of it as far as its banks are thick.
        let wet = -Infinity;
        for (const [ax, az, ar, dx, dz, dr, k] of island.pieces) {
            const px = x - ax, pz = z - az, t = Math.min(1, Math.max(0, (px * dx + pz * dz) * k)), ex = px - dx * t, ez = pz - dz * t;
            wet = Math.max(wet, ar + dr * t - Math.sqrt(ex * ex + ez * ez));
        }
        return Math.max(wet, -wet - island.thick);
    }
    if (island.path) {
        // A coast: a thick line through points, each [x, z, radius].
        let best = Infinity;
        for (let i = 0; i + 1 < island.path.length; i++) {
            const [ax, az, ar] = island.path[i], [bx, bz, br] = island.path[i + 1];
            const dx = bx - ax, dz = bz - az;
            const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
            best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) - ar - (br - ar) * t);
        }
        return best;
    }
    const a = (island.turn ?? 0) * Math.PI / 180;
    const px = x - island.x, pz = z - island.z;
    const u = (px * Math.cos(a) + pz * Math.sin(a)) / island.rx, v = (-px * Math.sin(a) + pz * Math.cos(a)) / island.rz;
    const k = Math.hypot(u, v);
    return (k - 1) * Math.min(island.rx, island.rz) * (k > 1 ? 1 : 0.9);
}

/** Work that is done a step at a time, all at once. */
export function run(steps) {
    let step;
    do step = steps.next(); while (!step.done);
    return step.value;
}

/** How steeply a channel's sides go up, in metres per metre. */
const BANK = 2.6;

/** The most land may stand at a point beside a channel cut through it, or Infinity. path: points [x, z, half the width]. */
function cutting({ path, deep = 5 }, x, z) {
    let out = Infinity;
    for (let i = 0; i + 1 < path.length; i++) {
        const [ax, az, ar] = path[i], [bx, bz, br] = path[i + 1], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        out = Math.min(out, Math.hypot(x - ax - dx * t, z - az - dz * t) - ar - (br - ar) * t);
    }
    return out > 14 ? Infinity : -deep + Math.max(0, out + deep / BANK + noise(x * 0.16, z * 0.16)) * BANK;
}

/** The heights of the land on a grid, a row to a step. */
export function* survey({ size = 640, cells = 512, deep = 9, islands = [], channels = [] }) {
    const cell = size / (cells - 1), grid = new Float32Array(cells * cells);
    let top = 0;
    islands = islands.map(island => island.river ? { thick: 34, ...island, pieces: reaches(island.river) } : island);
    for (let j = 0; j < cells; j++, yield) for (let i = 0; i < cells; i++) {
        const x = i * cell - size / 2, z = j * cell - size / 2;
        let h = -deep + noise(x * 0.03, z * 0.03) * 0.8;
        for (const island of islands) {
            const { beach = 9, shelf = 26, rugged = 0, wobble = 3, inland = 14, benches = [] } = island;
            let { height = 0.9 } = island;
            // One step along the row changes the distance by no more than its length, so far from land most steps need no look.
            if (x < island.until && z === island.row) continue;
            let d = outside(island, x, z);
            if (d > shelf + 12) { if (island.pieces) { island.row = z; island.until = x + d - shelf - 12; } continue; }
            // Lower ground in a cliff: [x, z, how far round it, how high].
            for (const [bx, bz, r, high] of benches) height += (Math.min(high, height) - height) * smooth(r + 16, r, Math.hypot(x - bx, z - bz));
            d += noise(x * 0.045 + 7, z * 0.045) * wobble + noise(x * 0.13, z * 0.13 + 3) * wobble * 0.3;
            let land;
            if (d > 0) {
                const f = Math.min(1, d / shelf);
                land = Math.min(height, -deep * (f * 0.55 + f * f * 0.45));
            } else {
                // Sand rises gently for the width of the beach, then the hill begins.
                const sand = 1.5 * smooth(0, beach, -d);
                const hill = smooth(beach * 0.8, beach * 0.8 + inland, -d);
                const rocks = rugged ? (noise(x * 0.10, z * 0.10) * 0.6 + noise(x * 0.24 + 5, z * 0.24) * 0.4) * rugged * hill : 0;
                land = Math.min(sand, height) + Math.max(0, height - 1.5) * hill + rocks;
            }
            h = Math.max(h, land);
        }
        for (const channel of channels) h = Math.min(h, cutting(channel, x, z));
        grid[j * cells + i] = h;
        top = Math.max(top, h);
    }
    return { grid, top };
}

export class Terrain {
    /** made: the grid and top of the same land, worked out earlier. */
    constructor(land, made = run(survey(land))) {
        const { size = 640, cells = 512, deep = 9 } = land;
        this.size = size;
        this.cells = cells;
        this.cell = size / (cells - 1);
        this.low = -deep;
        this.grid = made.grid;
        this.top = made.top;
    }

    height(x, z) {
        const { cells, cell, size, grid } = this;
        const u = Math.min(cells - 1.001, Math.max(0, (x + size / 2) / cell)), v = Math.min(cells - 1.001, Math.max(0, (z + size / 2) / cell));
        const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, at = j * cells + i;
        const a = grid[at], b = grid[at + 1], c = grid[at + cells], d = grid[at + cells + 1];
        return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g;
    }

    /** Which way the visible ground folds in the square whose near corner is (i, j): true along (i, j) to (i + step, j + step). */
    folds(i, j, step) {
        const { cells, grid } = this, at = j * cells + i;
        return Math.abs(grid[at] - grid[at + step * cells + step]) < Math.abs(grid[at + step] - grid[at + step * cells]);
    }

    /** Height of the ground as drawn with every step-th point of the grid. */
    ground(x, z, step) {
        const { cells, cell, size, grid } = this, last = Math.floor((cells - 1) / step) * step - step;
        const u = Math.max(0, (x + size / 2) / cell), v = Math.max(0, (z + size / 2) / cell);
        const i = Math.min(last, Math.floor(u / step) * step), j = Math.min(last, Math.floor(v / step) * step), at = j * cells + i;
        const f = Math.min(1, (u - i) / step), g = Math.min(1, (v - j) / step);
        const a = grid[at], b = grid[at + step], c = grid[at + step * cells], d = grid[at + step * cells + step];
        if (this.folds(i, j, step)) return f > g ? a + (b - a) * f + (d - b) * g : a + (c - a) * g + (d - c) * f;
        return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
    }

    /** The lowest that any quality level draws the ground. */
    floor(x, z) { return Math.min(this.ground(x, z, 1), this.ground(x, z, 2)); }

    depth(x, z) { return -this.height(x, z); }
}
