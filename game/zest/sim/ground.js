import { noise, run } from "./terrain.js";

/** How many pieces a square of the ground's grid is cut into along each side where the sea meets it, so the waterline curves. */
const FINE = 3;
/** A smooth curve from b to c, past a and on to d. */
const bend = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));

/** The visible ground and seabed as triangles, on every step-th point of the grid. Deep bed the eye can't reach is left out. */
export const mesh = (terrain, step = 1) => run(meshing(terrain, step));

/** The same, a row to a step. */
export function* meshing(terrain, step) {
    const { cells, cell, size, grid } = terrain;
    const positions = [], normals = [], index = [], ids = new Map();
    const at = (i, j) => grid[Math.min(cells - 1, Math.max(0, j)) * cells + Math.min(cells - 1, Math.max(0, i))];
    const point = (i, j, high, nx, nz) => {
        const key = Math.round((j * cells * FINE + i) * FINE), ny = 2 * cell, n = Math.hypot(nx, ny, nz);
        if (!ids.has(key)) {
            positions.push(i * cell - size / 2, high, j * cell - size / 2);
            normals.push(nx / n, ny / n, nz / n);
            ids.set(key, positions.length / 3 - 1);
        }
        return ids.get(key);
    };
    const east = (i, j) => at(i - 1, j) - at(i + 1, j), south = (i, j) => at(i, j - 1) - at(i, j + 1);
    const id = (i, j) => point(i, j, at(i, j), east(i, j), south(i, j));
    const laps = (i, j) => {
        const around = [at(i, j), at(i + step, j), at(i, j + step), at(i + step, j + step)];
        return Math.min(...around) < 0.08 && Math.max(...around) > -0.08;
    };
    const smooth = (x, z) => {
        const i = Math.floor(x), j = Math.floor(z);
        return bend(...[-1, 0, 1, 2].map(k => bend(...[-1, 0, 1, 2].map(n => at(i + n, j + k)), x - i)), z - j);
    };
    /** A square the waterline crosses, rounded off and a little uneven. A side it shares with a plain square stays straight. */
    const shore = (i, j) => {
        const plain = [!laps(i, j - step), !laps(i, j + step), !laps(i - step, j), !laps(i + step, j)], made = [], blend = (get, f, g) => (get(i, j) * (1 - f) + get(i + step, j) * f) * (1 - g) + (get(i, j + step) * (1 - f) + get(i + step, j + step) * f) * g;
        for (let v = 0; v <= FINE; v++) for (let u = 0; u <= FINE; u++) {
            const f = u / FINE, g = v / FINE, x = i + f * step, z = j + g * step, corner = u % FINE === 0 && v % FINE === 0;
            const straight = corner || v === 0 && plain[0] || v === FINE && plain[1] || u === 0 && plain[2] || u === FINE && plain[3];
            const high = straight ? blend(at, f, g) : smooth(x, z) + noise(x * cell * 0.9 + 3, z * cell * 0.9) * 0.05;
            made.push(point(x, z, high, blend(east, f, g), blend(south, f, g)));
        }
        for (let v = 0; v < FINE; v++) for (let u = 0; u < FINE; u++) {
            const a = made[v * (FINE + 1) + u], b = made[v * (FINE + 1) + u + 1], c = made[(v + 1) * (FINE + 1) + u], d = made[(v + 1) * (FINE + 1) + u + 1];
            index.push(a, c, b, b, c, d);
        }
    };
    for (let j = 0; j + step < cells; j += step, yield) for (let i = 0; i + step < cells; i += step) {
        if (Math.max(at(i, j), at(i + step, j), at(i, j + step), at(i + step, j + step)) < -7.4) continue;
        if (laps(i, j)) { shore(i, j); continue; }
        const a = id(i, j), b = id(i + step, j), c = id(i, j + step), d = id(i + step, j + step);
        if (terrain.folds(i, j, step)) index.push(a, c, d, a, d, b); else index.push(a, c, b, b, c, d);
    }
    return { positions: new Float32Array(positions), normals: new Float32Array(normals), index: new Uint32Array(index) };
}
