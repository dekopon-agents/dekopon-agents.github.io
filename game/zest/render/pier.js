import * as THREE from "three/webgpu";
import { normalWorldGeometry, positionWorld, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { noise } from "../sim/terrain.js";
import { dark } from "./night.js";

/** Rows down a pier and points round it. */
const DOWN = 9, ROUND = 28;

/** Every course's piers are the same stone. */
const stones = new Map();
function stoneOf(map) {
    const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide }), p = positionWorld, side = normalWorldGeometry.x.abs().greaterThan(0.6).select(p.z, p.x);
    const stone = texture(map, vec2(side, p.y).mul(1 / 2.6)).rgb;
    // Dark and a little green where the sea has been at it.
    material.colorNode = stone.mul(vec3(0.80, 0.82, 0.84)).mul(smoothstep(-2.6, -0.4, p.y).mul(0.25).add(0.70)).mul(vec3(0.94, 1, 0.97));
    material.emissiveNode = material.colorNode.mul(0.18).mul(dark.mul(0.7).oneMinus());
    return material;
}

/** Rough stone from the foot of each post down into the bed: the models stop just under the surface, and in a trough or clear water that shows. feet: { x, z, yaw, a } */
export function piers(feet, terrain, map) {
    const positions = [], index = [];
    feet.forEach(({ x, z, yaw, a: half }, n) => {
        const bed = Math.min(...[[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, k]) => terrain.height(x + i * half, z + k * half))) - 0.3, top = -half * 0.45, first = positions.length / 3;
        if (bed > top - 0.1) return;
        for (let i = 0; i <= DOWN; i++) for (let k = 0; k < ROUND; k++) {
            const f = i / DOWN, y = top + (bed - top) * f, turn = k / ROUND * Math.PI * 2, s = Math.sin(turn), c = Math.cos(turn);
            // Square like the stone it carries, in courses that step out as they go down.
            const wide = half * (0.94 + 0.10 * Math.min(1, i) + 0.055 * i) * (1 + 0.07 * noise(n * 7 + s * 2.1 + y * 1.3, c * 2.1 + y * 0.9) + (i % 2 ? 0.03 : 0)), px = Math.sign(s) * Math.abs(s) ** 0.36 * wide, pz = Math.sign(c) * Math.abs(c) ** 0.36 * wide;
            positions.push(x + Math.sin(yaw) * pz - Math.cos(yaw) * px, y, z + Math.cos(yaw) * pz + Math.sin(yaw) * px);
            if (i < DOWN) { const p = first + i * ROUND + k, q = first + i * ROUND + (k + 1) % ROUND; index.push(p, q, p + ROUND, q, q + ROUND, p + ROUND); }
        }
    });
    if (!index.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    if (!stones.has(map)) stones.set(map, stoneOf(map));
    const mesh = new THREE.Mesh(geometry, stones.get(map));
    mesh.receiveShadow = true;
    return mesh;
}