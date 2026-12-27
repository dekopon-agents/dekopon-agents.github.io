// Measures where every prop meets the ground. After a remodel: node game/zest/tests/shapes.mjs rewrites sim/shapes.js.
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const KITS = ["basalt", "beach", "camp", "course", "cove", "dusk", "gorge", "greens", "land", "lodge", "paddling", "pickups", "prom", "seeds", "wild"];
const props = new URL("../assets/props/", import.meta.url);

/** Vertices of every model in a kit, by node name. Our models are quantized shorts under one scaled node each. */
export function vertices(kit) {
    const file = readFileSync(new URL(kit + ".glb", props)), head = file.readUInt32LE(12);
    const gltf = JSON.parse(file.subarray(20, 20 + head)), body = file.subarray(28 + head), out = {};
    const walk = (i, name, place) => {
        const node = gltf.nodes[i], { scale: s = [1, 1, 1], rotation: [x, y, z, w] = [0, 0, 0, 1], translation: t = [0, 0, 0] } = node;
        const here = p => {
            const v = p.map((n, k) => n * s[k]), c = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
            return place([v[0] + w * c[0] + y * c[2] - z * c[1] + t[0], v[1] + w * c[1] + z * c[0] - x * c[2] + t[1], v[2] + w * c[2] + x * c[1] - y * c[0] + t[2]]);
        };
        for (const { attributes } of gltf.meshes[node.mesh]?.primitives ?? []) {
            const spot = gltf.accessors[attributes.POSITION], { count, byteStride: wide, byteOffset = 0, byteLength, mode, filter } = gltf.bufferViews[spot.bufferView].extensions.EXT_meshopt_compression;
            if (spot.componentType !== 5122) throw new Error(name + " has positions this can't read");
            const raw = new Uint8Array(count * wide);
            MeshoptDecoder.decodeGltfBuffer(raw, count, wide, body.subarray(byteOffset, byteOffset + byteLength), mode, filter);
            const view = new DataView(raw.buffer);
            for (let k = 0; k < spot.count; k++) (out[name] ??= []).push(here([0, 2, 4].map(at => view.getInt16((spot.byteOffset ?? 0) + k * wide + at, true) / (spot.normalized ? 32767 : 1))));
        }
        for (const child of node.children ?? []) walk(child, name, here);
    };
    for (const i of gltf.scenes[0].nodes) walk(i, gltf.nodes[i].name, p => p);
    return out;
}

/** foot: how far the bottom reaches in eight directions from +x toward +z. base and rim: the lowest and highest points of that bottom. top: the highest of all. Models and their far stand-ins count as one. */
export async function measure() {
    await MeshoptDecoder.ready;
    const shapes = {};
    for (const kit of KITS) {
        const models = vertices(kit);
        for (const name of Object.keys(models).filter(name => !name.endsWith("-far")).sort()) {
            const all = [models[name], models[name + "-far"] ?? []].map(list => {
                const low = list.reduce((low, p) => Math.min(low, p[1]), Infinity), high = list.reduce((high, p) => Math.max(high, p[1]), -Infinity);
                return { low, high, rim: list.filter(p => p[1] <= low + Math.min(0.12, (high - low) * 0.08)) };
            });
            const rim = all.flatMap(a => a.rim), round = v => Math.round(v * 100) / 100 + 0;
            shapes[name] = {
                foot: Array.from({ length: 8 }, (_, i) => round(Math.max(0.04, ...rim.map(p => p[0] * Math.cos(i * Math.PI / 4) + p[2] * Math.sin(i * Math.PI / 4))))),
                base: round(all[0].low), rim: round(Math.max(...rim.map(p => p[1]))), top: round(all[0].high)
            };
        }
    }
    return shapes;
}

if (process.argv[1] === import.meta.filename) {
    const lines = Object.entries(await measure()).map(([name, shape]) => "    " + JSON.stringify(name) + ": " + JSON.stringify(shape));
    await writeFile(new URL("../sim/shapes.js", import.meta.url), "// Written by tests/shapes.mjs from the models: where each prop meets the ground.\nexport const SHAPES = {\n" + lines.join(",\n") + "\n};\n");
}
