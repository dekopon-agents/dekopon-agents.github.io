import * as THREE from "three/webgpu";
import { Fn, abs, dot, float, max, mix, normalWorldGeometry, positionWorld, saturate, sin, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { noise } from "../sim/terrain.js";

/** Ground and seabed. Deep bed the eye can't reach is left out. */
export class Land {
    constructor({ terrain, maps, time, look, step = 1 }) {
        const { cells, cell, size, grid } = terrain;
        const positions = [], normals = [], index = [], ids = new Map();
        const at = (i, j) => grid[Math.min(cells - 1, Math.max(0, j)) * cells + Math.min(cells - 1, Math.max(0, i))];
        const id = (i, j) => {
            const key = j * cells + i;
            if (ids.has(key)) return ids.get(key);
            const nx = at(i - 1, j) - at(i + 1, j), nz = at(i, j - 1) - at(i, j + 1), ny = 2 * cell, n = Math.hypot(nx, ny, nz);
            positions.push(i * cell - size / 2, at(i, j), j * cell - size / 2);
            normals.push(nx / n, ny / n, nz / n);
            ids.set(key, positions.length / 3 - 1);
            return positions.length / 3 - 1;
        };
        for (let j = 0; j + step < cells; j += step) for (let i = 0; i + step < cells; i += step) {
            if (Math.max(at(i, j), at(i + step, j), at(i, j + step), at(i + step, j + step)) < -7.4) continue;
            const a = id(i, j), b = id(i + step, j), c = id(i, j + step), d = id(i + step, j + step);
            if (Math.abs(at(i, j) - at(i + step, j + step)) < Math.abs(at(i + step, j) - at(i, j + step))) index.push(a, c, d, a, d, b); else index.push(a, c, b, b, c, d);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setIndex(index);
        const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
        const p = positionWorld;
        const rockTint = new THREE.Color(look.rock ?? "#ffe3cd").multiplyScalar(1.12), sandTint = new THREE.Color(look.sand ?? "#ffffff"), greenTint = new THREE.Color(look.green ?? "#ffffff");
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
            const lit = smoothstep(0.0, -0.6, h).mul(smoothstep(-7.5, -1.5, h));
            out.addAssign(vec3(0.95, 1.0, 0.86).mul(net).mul(lit).mul(0.95));
            return out;
        })();
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.receiveShadow = true;
        this.triangles = index.length / 3;
    }
}

const TAU = Math.PI * 2;

const CORALS = ["pink", "gold", "plum", "rust"];

/** Decide what grows where. Same course, same garden. */
export function garden(world, { density = 1, props }) {
    const { terrain, route, course } = world, placed = [];
    let seed = 91;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const matrix = (x, y, z, yaw, size, lean, turn) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, turn, "YXZ")), typeof size === "number" ? new THREE.Vector3().setScalar(size) : new THREE.Vector3(...size));
    const put = (name, x, z, { yaw = random() * TAU, size = 1, sink = 0.1, lean = 0, turn = 0, y } = {}) => {
        if (props.has(name)) placed.push({ name, matrix: matrix(x, (y ?? terrain.height(x, z)) - sink * (typeof size === "number" ? size : 1), z, yaw, size, lean, turn) });
    };
    const slope = (x, z) => Math.hypot(terrain.height(x + 1.5, z) - terrain.height(x - 1.5, z), terrain.height(x, z + 1.5) - terrain.height(x, z - 1.5)) / 3;
    const style = { trees: 1, palms: 1, boulders: 1, stone: "pink", cedars: 0, cell: 4.6, scale: 1, ...course.garden };
    const clear = (x, z, r) => !(course.keep ?? []).some(k => Math.hypot(k.x - x, k.z - z) < k.r + r);
    const patchy = (x, z) => noise(x * 0.05 + 40, z * 0.05);
    const half = terrain.size / 2 - 4, cell = style.cell / Math.sqrt(density);
    const plant = (name, x, z, { size, ...rest }) => put(name, x, z, { size: typeof size === "number" ? size * style.scale : size.map(s => s * style.scale), ...rest });
    for (let gx = -half; gx < half; gx += cell) for (let gz = -half; gz < half; gz += cell) {
        const x = gx + random() * cell, z = gz + random() * cell, pick = random(), more = random();
        const h = terrain.height(x, z);
        if (h < -2.8) continue;
        if (h < -0.7 && style.coral && noise(x * 0.11, z * 0.11 + 9) > -0.15 && pick < style.coral) {
            for (let i = 0; i < 1 + more * 2.5; i++) plant("coral-" + CORALS[Math.floor(random() * 4)], x + random() * 3.4, z + random() * 3.4, { size: Math.min(2.2, -h * 0.85) * (0.6 + random() * 0.4), sink: 0.05 });
            continue;
        }
        if (h < -1.6) continue;
        const steep = slope(x, z), patch = patchy(x, z);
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
        if (h > -1.3 && steep > 0.42 && pick > 1 - 0.55 * style.boulders && clear(x, z, 2)) {
            const stone = style.stone === "mixed" ? (patch > 0 ? "pink" : "grey") : style.stone;
            plant("boulder-" + stone + "-" + (1 + Math.floor(random() * 3)), x, z, { size: 1.1 + more ** 2 * 2.6, sink: 0.35 });
        }
        // Cliffs are stacked columns: the steeper the ground, the more of them per step.
        if (h > 0.6 && steep > 0.85 && clear(x, z, 2)) for (let i = 0, n = Math.min(3, steep * 1.05 * style.boulders + random()); i < n - 1; i++) {
            const stone = style.stone === "mixed" ? (patch > 0 ? "pink" : "grey") : style.stone;
            plant("boulder-" + stone + "-" + (1 + Math.floor(random() * 3)), x + random() * cell, z + random() * cell, { size: [2.6 + random() * 2.2, 2.6 + random() * 2.4, 2.6 + random() * 2.2], sink: 1.5 });
        }
        // Green spills over the top of them.
        if (h > 5 && steep >= 0.9 && steep < 2.6 && more < 0.62 * style.trees) plant("tree-clump-" + (1 + Math.floor(random() * 3)), x, z, { size: 1.1 + random() * 0.9, sink: -1.1 });
    }
    // Rocks he can hit stand out from the scenery: always grey, always awash.
    world.rocks.filter(r => !r.post).forEach((rock, i) => {
        put("boulder-grey-" + (1 + i % 3), rock.x, rock.z, { size: rock.r / 1.0, y: -0.25 * rock.r, sink: 0 });
        put("boulder-grey-" + (1 + (i + 1) % 3), rock.x + rock.r * 0.9, rock.z + rock.r * 0.5, { size: rock.r * 0.45, y: -0.2 * rock.r, sink: 0 });
    });
    for (const { name, x, z, yaw = 0, size = 1, y, sink = 0 } of course.props ?? []) put(name, x, z, { yaw: yaw * Math.PI / 180, size, y, sink });
    return { placed, put, random };
}

/** Walk from open water toward land and find where the sand reaches a height. */
export function shoreline(terrain, x, z, dx, dz, high = 0.6, reach = 90) {
    for (let d = 0; d < reach; d += 0.5) if (terrain.height(x + dx * d, z + dz * d) >= high) return { x: x + dx * d, z: z + dz * d };
    return null;
}
