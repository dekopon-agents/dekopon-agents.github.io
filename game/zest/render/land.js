import * as THREE from "three/webgpu";
import { Fn, abs, dot, float, max, mix, normalWorldGeometry, positionWorld, saturate, sin, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { stood } from "../sim/garden.js";
import { noise } from "../sim/terrain.js";

/** How many pieces a square of the ground's grid is cut into along each side where the sea meets it, so the waterline curves. */
const FINE = 3;
/** A smooth curve from b to c, past a and on to d. */
const bend = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));

/** Ground and seabed. Deep bed the eye can't reach is left out. */
export class Land {
    constructor({ terrain, maps, time, level = float(0), look, step = 1 }) {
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
        for (let j = 0; j + step < cells; j += step) for (let i = 0; i + step < cells; i += step) {
            if (Math.max(at(i, j), at(i + step, j), at(i, j + step), at(i + step, j + step)) < -7.4) continue;
            if (laps(i, j)) { shore(i, j); continue; }
            const a = id(i, j), b = id(i + step, j), c = id(i, j + step), d = id(i + step, j + step);
            if (terrain.folds(i, j, step)) index.push(a, c, d, a, d, b); else index.push(a, c, b, b, c, d);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setIndex(index);
        const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
        const p = positionWorld;
        const rockTint = new THREE.Color(look.rock ?? "#ffe3cd").multiplyScalar(1.12), sandTint = new THREE.Color(look.sand ?? "#ffffff"), greenTint = new THREE.Color(look.green ?? "#ffffff");
        const bared = h => smoothstep(0.12, -0.05, h).mul(smoothstep(0.0, -0.5, level));
        material.roughnessNode = mix(float(0.92), float(0.34), bared(p.y));
        material.colorNode = Fn(() => {
            const flat = normalWorldGeometry.y;
            const broad = texture(maps.water, p.xz.mul(1 / 37)).b;
            const sandy = texture(maps.sand, p.xz.mul(1 / 4.5)).rgb.mul(0.65).add(texture(maps.sand, p.zx.mul(1 / 13)).rgb.mul(0.35)).mul(vec3(sandTint.r, sandTint.g, sandTint.b));
            const bed = texture(maps.seabed, p.xz.mul(1 / 7)).rgb;
            const green = texture(maps.grass, p.xz.mul(1 / 5)).rgb.mul(0.6).add(texture(maps.canopy, p.zx.mul(1 / 19)).rgb.mul(0.4)).mul(vec3(greenTint.r, greenTint.g, greenTint.b)).mul(mix(vec3(0.42, 0.58, 0.46), vec3(0.78, 0.82, 0.70), smoothstep(0.3, 0.7, broad)));
            const wall = texture(maps.rock, vec2(p.x.add(p.z.mul(0.7)).mul(1 / 7), p.y.mul(1 / 7))).rgb;
            const stone = mix(wall, texture(maps.rock, p.xz.mul(1 / 8)).rgb, smoothstep(0.5, 0.9, flat)).mul(vec3(rockTint.r, rockTint.g, rockTint.b));
            const h = p.y;
            const out = sandy.toVar();
            // Wet band where the last wave reached, pale bed below it.
            const wet = smoothstep(0.62, 0.18, h.add(broad.sub(0.5).mul(0.3)));
            out.assign(mix(out, out.mul(vec3(0.80, 0.70, 0.60)), wet));
            out.assign(mix(out, bed.mul(vec3(1.0, 0.98, 0.92)), smoothstep(-0.2, -1.0, h)));
            // Sand the tide has just left is dark and shines.
            out.mulAssign(mix(vec3(1), vec3(0.80, 0.74, 0.69), bared(h)));
            const growth = smoothstep(1.55, 2.05, h.add(broad.sub(0.5).mul(1.0)));
            out.assign(mix(out, green, growth.mul(smoothstep(0.40, 0.58, flat.add(broad.sub(0.5).mul(0.35))))));
            // Green takes every ledge it can hold on to; bare rock is for the steepest faces and the foot of a cliff.
            const bare = smoothstep(0.62, 0.44, flat.add(broad.sub(0.5).mul(0.35))).max(smoothstep(0.80, 0.66, flat).mul(growth.oneMinus()));
            out.assign(mix(out, stone, bare.mul(smoothstep(0.3, 1.2, h))));
            // Sunlight focused by the ripples above.
            const t = time;
            const drift = vec2(sin(t.mul(0.4)).mul(0.03), t.mul(0.018));
            const one = texture(maps.caustics, p.xz.mul(1 / 6.5).add(drift)).r, two = texture(maps.caustics, p.zx.mul(1 / 5.1).sub(drift)).r;
            const net = max(one.mul(two).mul(2.6), one.min(two).mul(1.1));
            const lit = smoothstep(0.0, -0.6, h.sub(level)).mul(smoothstep(-7.5, -1.5, h));
            out.addAssign(vec3(0.95, 1.0, 0.86).mul(net).mul(lit).mul(0.95));
            return out;
        })();
        // Water scatters light, so shadows blur out on the way down.
        material.receivedShadowNode = Fn(([shadow]) => mix(shadow, float(1), smoothstep(-0.6, -3.2, p.y)));
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.receiveShadow = true;
        this.triangles = index.length / 3;
    }
}

/** Pictures of what the course's garden says is there. density: how much of the small stuff to keep. put adds furniture. */
export function dress(world, { density = 1 }) {
    const at = new THREE.Vector3(), turned = new THREE.Quaternion(), scale = new THREE.Vector3(), tip = new THREE.Euler();
    const matrix = ({ x, y, z, turn, size }) => new THREE.Matrix4().compose(at.set(x, y, z), turned.set(...turn), scale.set(...size));
    const placed = world.garden.filter(thing => !(thing.spare >= density)).map(thing => ({ name: thing.name, matrix: matrix(thing) }));
    /** roll: tipped along its length, for things strung between posts. */
    const put = (name, x, z, { roll = 0, ...how }) => {
        const thing = stood(world.terrain, name, x, z, how);
        if (roll) thing.turn = turned.setFromEuler(tip.set(0, how.yaw, roll, "YXZ")).toArray();
        placed.push({ name, matrix: matrix(thing) });
    };
    return { placed, put };
}

/** Walk from open water toward land and find where the sand reaches a height. */
export function shoreline(terrain, x, z, dx, dz, high = 0.6, reach = 90) {
    for (let d = 0; d < reach; d += 0.5) if (terrain.height(x + dx * d, z + dz * d) >= high) return { x: x + dx * d, z: z + dz * d };
    return null;
}
