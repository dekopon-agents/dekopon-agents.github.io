import * as THREE from "three/webgpu";
import { abs, attribute, cos, float, fract, mix, saturate, sin, smoothstep, uniform, varying, vec3 } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AGAINST } from "../sim/guide.js";
import { coming, leg, reached } from "../sim/hoops.js";

/** How high the widest arch stands, how thick its tube is, and half as wide as it is modelled. */
const HIGH = 13, THICK = 1.15, HALF = 16;
/** Lamps along each face of the tube, how big, and how big the star on top is. */
const LAMPS = 26, LAMP = 0.34, STAR = 2.3;
/** How many are up at once, metres at which they come up, and how far behind him one goes down again: by then the camera is through it too. */
const MANY = 3, SEEN = 270, GOLD = 140, PASSED = -11;
/** What says "this way", what says "or this way". */
const WAY = "#ff2f7d", SHORT = "#ffb300";
/** The parts of the model. */
const TUBE = 0, BULB = 1, TOP = 2;

/** A point of the model is base, which is stretched to the size of the arch, and bump, which is not. */
function part(geometry, kind, place) {
    const { position, normal } = geometry.attributes, base = [], bump = [], about = [];
    for (let i = 0; i < position.count; i++) {
        const at = place(i, position, normal);
        base.push(...at.base);
        bump.push(...at.bump);
        about.push(kind, at.along, normal.getY(i) * 0.16 + Math.abs(normal.getX(i)) * 0.05 + 0.86);
    }
    const out = new THREE.BufferGeometry();
    for (const [name, list] of [["position", base], ["bump", bump], ["about", about]]) out.setAttribute(name, new THREE.Float32BufferAttribute(list, 3));
    out.setIndex(geometry.index ? [...geometry.index.array] : [...position.array.keys()].slice(0, position.count));
    geometry.dispose();
    return out;
}

function model() {
    const line = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 - i / 24); line.push(new THREE.Vector3(Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62 * HALF, Math.sin(a) ** 0.72 * HIGH, 0)); }
    line[0].y = line[24].y = -2.2;
    const curve = new THREE.CatmullRomCurve3(line), at = new THREE.Vector3(), parts = [];
    parts.push(part(new THREE.TubeGeometry(curve, 80, THICK, 12), TUBE, (i, p, n) => {
        const bump = [n.getX(i) * THICK, n.getY(i) * THICK, n.getZ(i) * THICK];
        return { base: [p.getX(i) - bump[0], p.getY(i) - bump[1], p.getZ(i) - bump[2]], bump, along: Math.floor(i / 13) / 80 };
    }));
    for (let k = 0; k < LAMPS; k++) for (const face of [-1, 1]) {
        const along = (k + 0.5) / LAMPS, { x, y } = curve.getPointAt(along, at);
        parts.push(part(new THREE.IcosahedronGeometry(LAMP, 1), BULB, (i, p) => ({ base: [x, y, 0], bump: [p.getX(i), p.getY(i), p.getZ(i) + face * THICK], along: k })));
    }
    const star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.sin(i * Math.PI / 5), Math.cos(i * Math.PI / 5)).multiplyScalar(i % 2 ? STAR * 0.48 : STAR)));
    parts.push(part(new THREE.ExtrudeGeometry(star, { depth: 0.5, bevelSize: 0.16, bevelThickness: 0.2, bevelSegments: 2 }).translate(0, 0, -0.25), TOP, (i, p) => ({ base: [0, HIGH, 0], bump: [p.getX(i), p.getY(i) + THICK + STAR * 0.85, p.getZ(i)], along: 0 })));
    const whole = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    return whole;
}

/** What shows him the way round: the arches he comes to next, and the gold one over every shortcut. sim/hoops.js says where. */
export class Guide {
    constructor(view, world) {
        const look = world.course.guide ?? {};
        Object.assign(this, { view, world });
        this.color = new THREE.Color(look.color ?? WAY);
        this.gold = new THREE.Color(look.gold ?? SHORT);
        this.arches = world.hoops.filter(h => !h.cedar && !h.banner).map(spot => ({ spot, up: 0, lit: 0 }));
        const most = this.arches.length, whole = model(), geometry = new THREE.InstancedBufferGeometry().copy(whole);
        whole.dispose();
        geometry.instanceCount = 0;
        this.lists = ["place", "shape", "paint", "state"].map(name => {
            const list = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, list);
            return list;
        });
        this.group = new THREE.Mesh(geometry, this.paint());
        this.group.frustumCulled = false;
    }

    /** place: x, z and the way it faces. shape: how wide, how far up, how thick and how high. state: how lit up it is, and how bright. */
    paint() {
        const base = attribute("position", "vec3"), bump = attribute("bump", "vec3"), about = attribute("about", "vec3"), place = attribute("place", "vec4"), shape = attribute("shape", "vec4"), clock = this.clock = uniform(0);
        const material = new THREE.MeshBasicNodeMaterial({ fog: false });
        // The star turns.
        const top = about.x.greaterThan(1.5), turn = top.select(clock.mul(1.5), float(0)), bx = bump.x.mul(cos(turn)).add(bump.z.mul(sin(turn))), bz = bump.z.mul(cos(turn)).sub(bump.x.mul(sin(turn)));
        const x = base.x.mul(shape.x).add(bx.mul(shape.z)), y = base.y.mul(shape.w).add(shape.y).add(bump.y.mul(shape.z)), z = bz.mul(shape.z);
        material.positionNode = vec3(place.x.sub(x.mul(place.w)).add(z.mul(place.z)), y, place.y.add(x.mul(place.z)).add(z.mul(place.w)));
        const part = varying(about), paint = varying(attribute("paint", "vec4")), state = varying(attribute("state", "vec4"));
        // Stripes and a band of light climb from both feet to the top.
        const low = abs(part.y.sub(0.5)).mul(2), stripe = smoothstep(0.44, 0.50, abs(fract(low.mul(5).add(clock.mul(0.8))).sub(0.5)).mul(2)), band = smoothstep(0.16, 0, abs(fract(low.mul(0.8).add(clock.mul(0.7))).sub(0.5)));
        const tube = mix(vec3(1.0, 0.97, 0.92), paint.rgb.mul(1.15), stripe).mul(part.z).mul(band.mul(0.55).add(1));
        const on = smoothstep(0.35, 0.65, sin(part.y.mul(Math.PI).add(clock.mul(7))).mul(0.5).add(0.5)), bulb = mix(vec3(0.85, 0.42, 0.05), vec3(2.4, 1.75, 0.7), on);
        const star = vec3(1.5, 0.92, 0.12).mul(part.z).mul(sin(clock.mul(5)).mul(0.18).add(1.05));
        const color = part.x.greaterThan(1.5).select(star, part.x.greaterThan(0.5).select(bulb, tube));
        material.colorNode = mix(color.mul(state.y), vec3(2.0, 1.75, 0.9), saturate(state.x).mul(0.8));
        return material;
    }

    /** He is through one: it lights up, and what bursts out of it hangs where he is about to be. */
    cheer(arch, c) {
        const { view } = this, own = this.arches.find(a => a.spot === arch);
        if (own) own.lit = 1;
        const calm = view.calm, high = c.y + 1.2;
        for (const right of calm ? [-3, 3] : [-7, -4, -2, 2, 4, 7]) { const { x, z } = leg({ x: c.x + c.vx * 0.42, z: c.z + c.vz * 0.42, yaw: arch.yaw }, right); view.sparks.glint(x, high + Math.random() * 2, z, [0, 1, 5], calm ? 5 : 14); }
        if (!calm) for (const ahead of [0.5, 0.8]) view.sparks.paper(c.x + c.vx * ahead, high + 1.6, c.z + c.vz * ahead, 34);
    }

    update(dt, race) {
        const { view, world, clock, group } = this, p = race?.player;
        group.visible = Boolean(p) && p.finish === null && !race.done && !view.party && !(race.mode === "free" && race.time < 0);
        if (!group.visible) return;
        clock.value = (clock.value + dt * (view.calm ? 0.2 : 1)) % (Math.PI * 200);
        const { sea, time } = view, { route } = world, next = coming(world, reached(world, p), MANY), away = p.wrong >= AGAINST;
        const [place, shape, paint, state] = this.lists;
        let n = 0;
        for (const arch of this.arches) {
            const { spot } = arch, until = route.ahead(p.s, spot.s), near = until > PASSED && until < (spot.gold ? GOLD : SEEN);
            const mine = near && (until < 2 ? arch.up > 0 : spot.gold ? !p.way || p.way === spot.way : !away && next.includes(spot));
            arch.up = Math.max(0, Math.min(1, arch.up + (mine ? dt * 1.6 : -dt * 8)));
            arch.lit = Math.max(0, arch.lit - dt * 1.2);
            if (!arch.up) continue;
            const f = arch.up * arch.up * (3 - 2 * arch.up), first = spot.gold || spot === next[0], tall = Math.max(0.7, spot.half / HALF), { r, g, b } = spot.gold ? this.gold : this.color, swell = 1 + Math.sin(arch.lit * Math.PI) * 0.08;
            place.setXYZW(n, spot.x, spot.z, Math.sin(spot.yaw), Math.cos(spot.yaw));
            shape.setXYZW(n, spot.half / HALF * swell, sea.height(spot.x, spot.z, time) * 0.6 - (1 - f) * (HIGH + 6), tall * (first ? 1.06 + Math.sin(time * 5) * 0.06 : 0.94) * swell, tall * swell);
            paint.setXYZW(n, r, g, b, 1);
            state.setXYZW(n++, arch.lit, first ? 1 : 0.84, 0, 0);
        }
        group.geometry.instanceCount = n;
        for (const list of this.lists) list.needsUpdate = true;
    }

    dispose() { this.group.geometry.dispose(); this.group.material.dispose(); }
}
