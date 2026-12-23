import * as THREE from "three/webgpu";
import { Fn, dot, float, max, mix, normalWorldGeometry, positionWorld, saturate, sin, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { stood } from "../sim/garden.js";
import { thrown } from "./night.js";

const PAINTS = ["green", "rock", "sand", "bed", "snowColor"];

/** What all ground is painted with. A course only turns its dials and hangs its own pictures in it. */
export class Soil {
    constructor({ maps, time, level = float(0) }) {
        const paint = this.paint = Object.fromEntries(PAINTS.map(key => [key, uniform(new THREE.Color())])), tile = this.tile = uniform(1 / 7), snow = this.snow = uniform(0), sun = this.sun = uniform(0.95);
        const shore = this.shore = [texture(maps.sand, positionWorld.xz.mul(1 / 4.5)), texture(maps.sand, positionWorld.zx.mul(1 / 13))];
        const floor = this.floor = texture(maps.seabed, positionWorld.xz.mul(tile));
        const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.92 });
        const p = positionWorld;
        const bared = h => smoothstep(0.12, -0.05, h).mul(smoothstep(0.0, -0.5, level));
        material.roughnessNode = mix(float(0.92), float(0.34), bared(p.y));
        material.colorNode = Fn(() => {
            const flat = normalWorldGeometry.y;
            const broad = texture(maps.water, p.xz.mul(1 / 37)).b;
            const sandy = shore[0].rgb.mul(0.65).add(shore[1].rgb.mul(0.35)).mul(paint.sand);
            const green = texture(maps.grass, p.xz.mul(1 / 5)).rgb.mul(0.6).add(texture(maps.canopy, p.zx.mul(1 / 19)).rgb.mul(0.4)).mul(paint.green).mul(mix(vec3(0.42, 0.58, 0.46), vec3(0.78, 0.82, 0.70), smoothstep(0.3, 0.7, broad)));
            const wall = texture(maps.rock, vec2(p.x.add(p.z.mul(0.7)).mul(1 / 7), p.y.mul(1 / 7))).rgb;
            const stone = mix(wall, texture(maps.rock, p.xz.mul(1 / 8)).rgb, smoothstep(0.5, 0.9, flat)).mul(paint.rock);
            const h = p.y;
            const out = sandy.toVar();
            // Wet band where the last wave reached, pale bed below it.
            const wet = smoothstep(0.62, 0.18, h.add(broad.sub(0.5).mul(0.3)));
            out.assign(mix(out, out.mul(vec3(0.80, 0.70, 0.60)), wet));
            out.assign(mix(out, floor.rgb.mul(paint.bed), smoothstep(-0.2, -1.0, h)));
            // Sand the tide has just left is dark and shines.
            out.mulAssign(mix(vec3(1), vec3(0.80, 0.74, 0.69), bared(h)));
            const growth = smoothstep(1.55, 2.05, h.add(broad.sub(0.5).mul(1.0)));
            out.assign(mix(out, green, growth.mul(smoothstep(0.40, 0.58, flat.add(broad.sub(0.5).mul(0.35))))));
            // Green takes every ledge it can hold on to; bare rock is for the steepest faces and the foot of a cliff.
            const bare = smoothstep(0.62, 0.44, flat.add(broad.sub(0.5).mul(0.35))).max(smoothstep(0.80, 0.66, flat).mul(growth.oneMinus()));
            out.assign(mix(out, stone, bare.mul(smoothstep(0.3, 1.2, h))));
            // Snow lies wherever it is flat enough, and the sea keeps it off the beach.
            out.assign(mix(out, paint.snowColor.mul(broad.mul(0.12).add(0.90)), smoothstep(0.50, 0.80, flat.add(broad.sub(0.5).mul(0.55))).mul(smoothstep(0.5, 1.5, h.add(broad.sub(0.5)))).mul(snow)));
            // Sunlight focused by the ripples above.
            const t = time;
            const drift = vec2(sin(t.mul(0.4)).mul(0.03), t.mul(0.018));
            const one = texture(maps.caustics, p.xz.mul(1 / 6.5).add(drift)).r, two = texture(maps.caustics, p.zx.mul(1 / 5.1).sub(drift)).r;
            const net = max(one.mul(two).mul(2.6), one.min(two).mul(1.1));
            const lit = smoothstep(0.0, -0.6, h.sub(level)).mul(smoothstep(-7.5, -1.5, h));
            out.addAssign(vec3(0.95, 1.0, 0.86).mul(net).mul(lit).mul(sun));
            return out;
        })();
        material.emissiveNode = material.colorNode.mul(thrown(p)).mul(0.75);
        // Water scatters light, so shadows blur out on the way down.
        material.receivedShadowNode = Fn(([shadow]) => mix(shadow, float(1), smoothstep(-0.6, -3.2, p.y)));
        this.material = material;
    }

    /** ground: the course's words. pictures: its own, by name. light: how strongly the sun draws nets on the bed. */
    apply(ground, pictures, light) {
        for (const key of PAINTS) this.paint[key].value.set(ground[key]);
        this.paint.rock.value.multiplyScalar(1.12);
        this.tile.value = 1 / ground.tile;
        this.snow.value = ground.snow;
        this.sun.value = light;
        for (const node of this.shore) node.value = pictures[ground.shore];
        this.floor.value = pictures[ground.floor];
    }
}

/** Ground and seabed, from the triangles in sim/ground.js. */
export class Land {
    constructor({ positions, normals, index }, soil) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        this.mesh = new THREE.Mesh(geometry, soil.material);
        this.mesh.receiveShadow = true;
        this.triangles = index.length / 3;
    }
}

/** A course may draw one plant where its garden has another, or nothing: only the picture changes, never what a hull meets. */
export function standIn(instead, name) {
    const start = Object.keys(instead).find(kind => name.startsWith(kind));
    return start === undefined ? name : instead[start] && instead[start] + name.slice(start.length);
}

/** Pictures of what the course's garden says is there. density: how much of the small stuff to keep. put adds furniture. */
export function dress(world, { density = 1, instead = {} }) {
    const at = new THREE.Vector3(), turned = new THREE.Quaternion(), scale = new THREE.Vector3(), tip = new THREE.Euler();
    const matrix = ({ x, y, z, turn, size }) => new THREE.Matrix4().compose(at.set(x, y, z), turned.set(...turn).normalize(), scale.set(...size));
    const drawn = name => standIn(instead, name);
    // What the garden leans against a slope stands up straight once it is a tree.
    const upright = ({ y, turn, ...thing }) => ({ ...thing, y: y - 0.2, turn: [0, turn[1], 0, turn[3]] });
    const placed = world.garden.filter(thing => !(thing.spare >= density) && drawn(thing.name)).map(thing => { const name = drawn(thing.name); return { name, matrix: matrix(name.startsWith("conifers") ? upright(thing) : thing) }; });
    /** roll: tipped along its length, for things strung between posts. */
    const put = (asked, x, z, { roll = 0, ...how }) => {
        const name = drawn(asked);
        if (!name) return;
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
