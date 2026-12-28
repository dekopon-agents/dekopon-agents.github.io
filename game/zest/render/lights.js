import * as THREE from "three/webgpu";
import { atan, attribute, cameraProjectionMatrix, cameraViewMatrix, cos, exp, float, floor, fract, length, max, mix, positionGeometry, pow, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { LAMPS, lamps } from "./night.js";
import { ARCH } from "../sim/world.js";

/** The most lights a map can have. */
export const MOST = 360;
/** What each kind of light does in the shader. */
const STEADY = 0, FLICKER = 1, FLY = 2, BURST = 3;
/** Metres of route within which a light is worth hanging. */
const REACH = 30;
/** How high in the lighthouse's model its lamp hangs. */
const LANTERN = 9.2;
/** How high above its foot something else carries its light. */
const HUNG = { "lantern-post": 2.1, cabin: 1.9, "pier-bay": 7.2, pavilion: 9.4, "helter-skelter": 11, "lock-tower": 8, pagoda: 9, footbridge: 4, terrace: 3 };
const BUOYS = { red: "#ff4a26", yellow: "#ffc22a" };

/** Every lamp, fire, firefly and rocket on a map after dark, as soft discs in one draw. */
export class Lights {
    constructor(time) {
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        const [spot, tone] = ["spot", "tone"].map(name => {
            const data = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
            geometry.setAttribute(name, data);
            return attribute(name, "vec4");
        });
        geometry.instanceCount = 0;
        this.shine = uniform(1);
        // The kind is the whole part of tone.w, and what sets one light apart from the next is the rest.
        const kind = floor(tone.w), seed = fract(tone.w), is = k => kind.greaterThan(k - 0.5).and(kind.lessThan(k + 0.5)).select(1, 0);
        const roam = vec3(sin(time.mul(0.6).add(seed.mul(60))), sin(time.mul(0.9).add(seed.mul(90))).mul(0.5), cos(time.mul(0.5).add(seed.mul(40)))).mul(is(FLY).mul(1.6));
        // A rocket goes up somewhere else each time.
        const turn = time.mul(0.23).add(seed.mul(7)), go = floor(turn), burst = fract(turn), wander = vec3(sin(go.mul(12.9)), sin(go.mul(7.3)).mul(0.35), sin(go.mul(4.7))).mul(is(BURST).mul(60));
        const seen = cameraViewMatrix.mul(vec4(spot.xyz.add(roam).add(wander), 1)).toVar(), away = seen.z.negate();
        // A little nearer than it is, or whatever carries it would hide it. Never smaller than a few dots, so that the next buoys show from far off.
        const wide = max(spot.w, away.mul(0.0055).min(spot.w.mul(1.6)));
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
        material.vertexNode = cameraProjectionMatrix.mul(seen.add(vec4(positionGeometry.xy.mul(wide), spot.w.min(1.1), 0)));
        const at = varying(positionGeometry.xy), out = length(at), soft = exp(out.mul(out).mul(-5.5)).sub(0.004).max(0), core = smoothstep(0.20, 0.08, out);
        const flutter = varying(mix(float(1), sin(time.mul(7).add(seed.mul(50))).mul(0.16).add(sin(time.mul(11.3).add(seed.mul(20))).mul(0.10)).add(0.86), is(FLICKER)).mul(mix(float(1), smoothstep(-0.2, 0.7, sin(time.mul(1.4).add(seed.mul(80)))), is(FLY))));
        // Spokes of sparks running out from the middle, falling a little and going out.
        const age = varying(burst), rocket = varying(is(BURST)), fallen = vec2(at.x, at.y.add(age.mul(age).mul(0.28))), far = length(fallen), spoke = fract(atan(fallen.y, fallen.x).div(Math.PI * 2).mul(26)).sub(0.5).abs();
        const front = pow(age.min(0.4).div(0.4), 0.45).mul(0.85), sparks = smoothstep(0.30, 0.02, spoke.mul(far).mul(3)).mul(smoothstep(front, front.sub(0.03), far)).mul(smoothstep(front.sub(0.42), front, far)).mul(smoothstep(0.72, 0.30, age));
        const color = varying(tone.xyz);
        material.colorNode = mix(color.mul(soft.mul(0.75)).add(mix(color, vec3(1), 0.65).mul(core)).mul(flutter), mix(color, vec3(1), 0.25).mul(sparks).mul(1.4), rocket).mul(this.shine);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 4;
        this.points = [];
        this.glows = [];
    }

    /** points: { x, y, z, size, color, kind, throws } where throws is how much light it casts round it. */
    lay(points) {
        const { spot, tone } = this.mesh.geometry.attributes, color = new THREE.Color();
        this.points = points.slice(0, MOST);
        this.points.forEach((p, i) => {
            color.set(p.color);
            p.rgb = color.toArray();
            spot.setXYZW(i, p.x, p.y, p.z, p.size);
            tone.setXYZW(i, ...p.rgb, (p.kind ?? STEADY) + (i * 0.618034 % 1) * 0.98);
        });
        spot.needsUpdate = tone.needsUpdate = true;
        this.glows = this.points.filter(p => p.throws);
        this.mesh.geometry.instanceCount = this.points.length;
        // The last map's lamps would go on shining here if none of these does.
        for (const place of lamps.places.array) place.w = 0;
    }

    /** The lamps nearest ahead are the ones that light the water. */
    update({ x, z }, { x: dx, z: dz }) {
        const { glows } = this;
        if (!glows.length) return;
        for (const p of glows) { const px = p.x - x, pz = p.z - z, d = Math.hypot(px, pz); p.off = d - (px * dx + pz * dz) * 0.6; p.far = d; }
        glows.sort((a, b) => a.off - b.off);
        for (let i = 0; i < LAMPS; i++) {
            const p = glows[i], place = lamps.places.array[i];
            if (!p) { place.w = 0; continue; }
            // The last one fades as the next takes its place.
            place.set(p.x, p.y, p.z, p.throws * Math.max(0, Math.min(1, (110 - p.far) / 30)));
            lamps.colors.array[i].set(...p.rgb, 1);
        }
    }

    clear() { this.lay([]); }
}

/** Where a map's lights stand after dark: on every buoy, and its own kind along the shore. */
export function strung(world, { kind, color, on = [], flies = 0 }) {
    const { route, terrain, course, garden } = world, points = [], line = [];
    for (let s = 0; s < route.length; s += 4) line.push(route.at(s));
    /** How far a spot is from the line, and which way that is. */
    const nearest = (x, z) => line.reduce((best, p) => { const d = Math.hypot(p.x - x, p.z - z); return d < best.d ? { d, x: (p.x - x) / d, z: (p.z - z) / d } : best; }, { d: Infinity });
    for (const b of world.buoys) points.push({ x: b.x, y: 1.9 * (b.big ?? 1), z: b.z, size: 1.6, color: BUOYS[b.color], throws: 0.9 });
    for (const thing of garden) if (thing.name === "lighthouse") points.push({ x: thing.x, y: thing.y + LANTERN * thing.size[1], z: thing.z, size: 9, color: "#ffcf78" });
    const spaced = (list, gap) => { const kept = []; for (const p of list) if (kept.every(q => Math.hypot(p.x - q.x, p.z - q.z) > gap)) kept.push(p); return kept; };
    const close = garden.map(thing => ({ thing, near: nearest(thing.x, thing.z) })).filter(({ near }) => near.d < REACH).sort((a, b) => a.near.d - b.near.d);
    for (const thing of garden) if (on.some(name => thing.name.startsWith(name))) points.push({ x: thing.x, y: thing.y + (HUNG[thing.name] ?? 1.1) * thing.size[1], z: thing.z, size: 2.2, color, kind: FLICKER, throws: 1 });
    for (const { x, z, name } of world.boats) if (on.includes(name)) points.push({ x, y: 3.4, z, size: 3.2, color, throws: 1 });
    if (kind === "lanterns") {
        for (const { x, z, yaw } of world.arches) for (const side of [-0.58, 0.58]) points.push({ x: x - Math.cos(yaw) * side * ARCH.half, y: 3.5, z: z + Math.sin(yaw) * side * ARCH.half, size: 0.9, color, kind: FLICKER, throws: 0.8 });
        const trees = close.filter(({ thing }) => /^(cedar-tree|palm|tree-clump|umbrella)/.test(thing.name)).map(({ thing, near }) => ({ x: thing.x + near.x * 1.3, y: thing.y + 2.2 * thing.size[1], z: thing.z + near.z * 1.3 }));
        for (const p of spaced(trees, 11)) points.push({ ...p, size: 0.85, color, kind: FLICKER, throws: 0.55 });
    }
    if (kind === "bonfires") {
        const spots = [];
        for (let s = 0; s < route.length; s += 6) for (const side of [-1, 1]) for (let out = 10; out < REACH; out += 2) {
            const p = route.at(s, side * out), h = terrain.height(p.x, p.z);
            if (h > 0.7 && h < 1.7) { spots.push({ x: p.x, y: h + 0.5, z: p.z }); break; }
        }
        for (const p of spaced(spots, 32)) points.push({ ...p, size: 2.6, color, kind: FLICKER, throws: 1.4 });
    }
    if (kind === "fireworks") for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2;
        points.push({ x: Math.sin(a) * 330, y: 118 + i % 3 * 22, z: Math.cos(a) * 330, size: 44, color: ["#ff7ac0", "#ffc04a", "#7ad0ff"][i % 3], kind: BURST });
    }
    const shore = close.filter(({ thing }) => thing.y < 4);
    for (let i = 0; i < flies && shore.length; i++) { const { thing, near } = shore[i * 7 % shore.length]; points.push({ x: thing.x + near.x * (1 + i % 3), y: Math.max(0.5, thing.y) + 0.7 + i % 4 * 0.5, z: thing.z + near.z * (1 + i % 3), size: 0.16, color: "#d8ff7a", kind: FLY }); }
    return points;
}
