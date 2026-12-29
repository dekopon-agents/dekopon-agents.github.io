import * as THREE from "three/webgpu";
import { abs, atan, attribute, cameraProjectionMatrix, cameraViewMatrix, cos, dot, float, length, mix, positionGeometry, pow, saturate, sin, smoothstep, sqrt, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { mark } from "./props.js";
import { Sheets } from "./sheet.js";

// What the pool keeps for each piece, one after another in a single array.
const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, SIZE = 6, LIFE = 7, SPAN = 8, GROW = 9, DRAG = 10, KIND = 11, SPIN = 12, TURN = 13, FALL = 14, FLOOR = 15, CX = 16, CZ = 17, CY = 18, EACH = 19;

/** A pool of camera-facing quads moved on the CPU. */
class Pool {
    /** afloat: the shader wants to know how high the sea is under each piece. */
    constructor(count, material, build, { afloat = false } = {}) {
        this.count = count;
        this.afloat = afloat;
        this.next = 0;
        this.live = 0;
        /** Whoever is adding may fill this much of it. */
        this.share = 1;
        this.data = new Float64Array(count * EACH);
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        this.buffers = ["place", "extra", "push"].map(name => {
            const buffer = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
            geometry.setAttribute(name, buffer);
            return buffer;
        });
        build(material, attribute("place", "vec4"), attribute("extra", "vec4"), attribute("push", "vec4"));
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
        this.mesh.visible = false;
        geometry.instanceCount = 0;
    }

    add({ x, y, z, vx, vy, vz, size, life, grow = 0, drag = 0, kind = 0, spin = 0, turn = 0, fall = 1, floor = false, cx = 0, cy = 0, cz = 0 }) {
        const { data, count } = this;
        if (this.live >= count * this.share && this.share < 1) return;
        // A free place if there is one; the oldest makes way only when there is none.
        if (this.live < count) for (let i = 0; i < count && data[this.next * EACH + LIFE] > 0; i++) this.next = (this.next + 1) % count;
        const d = this.next * EACH;
        if (data[d + LIFE] <= 0) this.live++;
        this.next = (this.next + 1) % count;
        data[d + X] = x; data[d + Y] = y; data[d + Z] = z;
        data[d + VX] = vx; data[d + VY] = vy; data[d + VZ] = vz;
        data[d + SIZE] = size; data[d + LIFE] = data[d + SPAN] = life; data[d + GROW] = grow; data[d + DRAG] = drag;
        data[d + KIND] = kind; data[d + SPIN] = spin; data[d + TURN] = turn; data[d + FALL] = fall; data[d + FLOOR] = floor ? 1 : 0;
        data[d + CX] = cx; data[d + CY] = cy; data[d + CZ] = cz;
    }

    /** Nothing above top can have touched the sea. */
    update(dt, height, top = Infinity) {
        // live counts anything added since, so an empty pool costs nothing.
        if (!this.live) return;
        const { data, buffers: [place, extra, push] } = this, at = place.array, more = extra.array, by = push.array;
        let live = 0;
        for (let d = 0; d < data.length; d += EACH) {
            if (data[d + LIFE] <= 0) continue;
            const life = data[d + LIFE] -= dt, slow = Math.exp(-data[d + DRAG] * dt);
            const vx = data[d + VX] *= slow, vz = data[d + VZ] *= slow, cx = data[d + CX] *= slow, cz = data[d + CZ] *= slow;
            const vy = data[d + VY] = data[d + VY] * slow - 9.81 * dt * data[d + FALL];
            const spin = data[d + SPIN] += data[d + TURN] * dt;
            const x = data[d + X] += vx * dt, y = data[d + Y] += vy * dt, z = data[d + Z] += vz * dt;
            const size = data[d + SIZE] += data[d + GROW] * dt;
            if (life <= 0) continue;
            if (data[d + FLOOR] && vy < 0 && y < top && y < height(x, z) - 0.05) { data[d + LIFE] = 0; continue; }
            const kind = data[d + KIND], i = live * 4;
            at[i] = x; at[i + 1] = y; at[i + 2] = z; at[i + 3] = size;
            more[i] = life / data[d + SPAN]; more[i + 1] = kind; more[i + 2] = spin; more[i + 3] = kind % 2 ? -1 : 1;
            by[i] = vx - cx; by[i + 1] = vy - data[d + CY]; by[i + 2] = vz - cz; by[i + 3] = this.afloat ? height(x, z) : 0;
            live++;
        }
        this.live = live;
        this.mesh.geometry.instanceCount = live;
        this.mesh.visible = live > 0;
        if (live) for (const buffer of this.buffers) mark(buffer, 0, live * 4);
    }

    clear() {
        for (let d = LIFE; d < this.data.length; d += EACH) this.data[d] = 0;
        this.live = this.mesh.geometry.instanceCount = 0;
        this.mesh.visible = false;
    }
}

const billboard = (place, corner) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place.xyz, 1)).add(vec4(corner, 0, 0)));
/** Water about to hit the lens would hide the course, so it clears just before. */
const clearing = place => varying(smoothstep(0.7, 2.4, length(cameraViewMatrix.mul(vec4(place.xyz, 1)).xyz)));
const turned = (c, a) => vec2(c.x.mul(cos(a)).sub(c.y.mul(sin(a))), c.x.mul(sin(a)).add(c.y.mul(cos(a))));

// Cells of the painted sheet.
const CROWN = [0, 1], FAN = [2, 3], CLUMP = [4, 5], SCATTER = [6];
const pick = list => list[Math.floor(Math.random() * list.length)];

/** How far out the streaks of a spin run, as shares of its reach. */
const LANES = [-0.05, 0, 0, 0.02, 0.09, 0.17];

/** Glints for pickups and paper for parties. */
export class Sparks {
    constructor(count = 260) {
        const colors = ["#ffd23f", "#ff9229", "#2fc4c9", "#ff6f91", "#a5d03c", "#fff8ec", "#f0cf98", "#d9ac6e"].map(c => new THREE.Color(c));
        const palette = uniformArray(colors);
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        this.pool = new Pool(count, material, (m, place, extra) => {
            const kind = extra.y, smoke = varying(kind.greaterThan(15.5).select(1.0, 0.0)).greaterThan(0.5), paper = kind.greaterThan(7.5).and(kind.lessThan(15.5));
            const flutter = cos(extra.z.mul(3)).abs().mul(0.8).add(0.2);
            const corner = positionGeometry.xy.mul(paper.select(vec2(0.55, flutter), vec2(1)));
            m.vertexNode = billboard(place, turned(corner, extra.z).mul(place.w));
            const q = uv().sub(0.5).mul(2).abs();
            const star = smoothstep(1.0, 0.75, pow(q.x, 0.55).add(pow(q.y, 0.55)));
            // A lumpy little cloud, lit from above.
            const at = uv().sub(0.5).mul(2), lump = length(at).add(sin(atan(at.y, at.x).mul(5).add(varying(extra.z).mul(4))).mul(0.09));
            m.colorNode = smoke.select(mix(vec3(0.045, 0.05, 0.07), vec3(0.21, 0.22, 0.26), smoothstep(-0.5, 0.7, at.y)), palette.element(varying(kind).round().toInt().mod(8)).mul(paper.select(1.0, 1.35)));
            const puff = smoothstep(0.88, 0.76, lump).mul(0.85);
            m.opacityNode = smoke.select(puff, varying(paper.select(1.0, 0.0)).greaterThan(0.5).select(1, star)).mul(smoothstep(0, smoke.select(0.8, 0.25), varying(extra.x)));
        });
        this.mesh = this.pool.mesh;
    }

    glint(x, y, z, kinds = [0, 1, 5], count = 12) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2, up = Math.random();
            this.pool.add({ x, y, z, vx: Math.sin(a) * 2.6 * (1 - up * 0.5), vy: 1 + up * 3, vz: Math.cos(a) * 2.6 * (1 - up * 0.5), size: 0.09 + Math.random() * 0.13, life: 0.4 + Math.random() * 0.4, drag: 2.4, fall: 0.35, kind: pick(kinds), spin: Math.random() * 6, turn: 3 });
        }
    }

    /** Juice squirted out behind him, in drops of orange and yellow. */
    juice(x, y, z, vx, vy, vz, count) {
        for (let i = 0; i < count; i++) {
            const k = 0.6 + Math.random() * 0.7, r = () => (Math.random() - 0.5) * 2.2;
            this.pool.add({ x, y, z, vx: vx * k + r(), vy: vy * k + Math.random() * 1.5, vz: vz * k + r(), size: 0.035 + Math.random() * 0.05, life: 0.3 + Math.random() * 0.35, drag: 0.8, fall: 1, kind: Math.random() < 0.7 ? 1 : 0, spin: Math.random() * 6 });
        }
    }

    /** Confetti that goes along with whoever earned it. */
    cheer(x, y, z, vx, vz, count) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2, out = 1 + Math.random() * 2.6;
            this.pool.add({ x: x + Math.sin(a) * 0.4, y: y + Math.random() * 0.8, z: z + Math.cos(a) * 0.4, vx: vx + Math.sin(a) * out, vy: 2.5 + Math.random() * 3.5, vz: vz + Math.cos(a) * out, size: 0.05 + Math.random() * 0.05, life: 0.9 + Math.random() * 0.7, drag: 0.5, fall: 0.6, kind: 8 + Math.floor(Math.random() * 5), spin: Math.random() * 6, turn: (Math.random() - 0.5) * 16 });
        }
    }

    /** Dry sand kicked up. */
    sand(x, y, z, count) {
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2, out = 0.8 + Math.random() * 2.2;
            this.pool.add({ x: x + Math.sin(a) * 0.3, y: y + 0.1, z: z + Math.cos(a) * 0.3, vx: Math.sin(a) * out, vy: 1.5 + Math.random() * 3, vz: Math.cos(a) * out, size: 0.008 + Math.random() ** 2 * 0.022, life: 0.5 + Math.random() * 0.5, drag: 0.6, fall: 1, kind: 14 + Math.floor(Math.random() * 2), spin: Math.random() * 6, turn: 4 });
        }
    }

    /** One dark puff out of an engine that isn't well. */
    smoke(x, y, z, vx, vz) {
        this.pool.add({ x, y, z, vx: vx + (Math.random() - 0.5) * 0.8, vy: 1.7 + Math.random() * 0.9, vz: vz + (Math.random() - 0.5) * 0.8, size: 0.08 + Math.random() * 0.07, life: 0.45 + Math.random() * 0.35, grow: 0.42, drag: 1.6, fall: -0.03, kind: 16, spin: Math.random() * 6, turn: 1 });
    }

    paper(x, y, z, count) {
        for (let i = 0; i < count; i++) this.pool.add({ x: x + (Math.random() - 0.5) * 6, y: y + Math.random() * 1.5, z: z + (Math.random() - 0.5) * 6, vx: Math.random() - 0.5, vy: 0.4, vz: Math.random() - 0.5, size: 0.055 + Math.random() * 0.04, life: 3.4, drag: 1.6, fall: 0.18, kind: 8 + Math.floor(Math.random() * 6), spin: Math.random() * 6, turn: 2 + Math.random() * 3 });
    }

    update(dt) { this.pool.update(dt, () => -99); }
}

export class Spray {
    constructor({ sheet, scale = 1, ...sea }) {
        const { spray: shaded, white } = sea.colors;
        this.scale = scale;
        this.sheets = new Sheets(sea);
        this.tint = uniform(new THREE.Color(1, 1, 1));
        const paint = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        this.painted = new Pool(Math.round(420 * scale), paint, (material, place, extra, push) => {
            const kind = extra.y;
            // Fans point along their travel; the art leans 45 degrees up to the right.
            const heading = cameraViewMatrix.mul(vec4(push.xyz, 0)).xy;
            // A fan coming down again keeps pointing up, or it reads as icicles.
            const along = atan(heading.y.max(abs(heading.x).mul(0.35)), heading.x).sub(Math.PI / 4);
            const fan = kind.greaterThan(1.5).and(kind.lessThan(3.5));
            const corner = positionGeometry.xy.add(fan.select(vec2(0.8), vec2(0)));
            const spread = turned(corner, fan.select(along, extra.z)).mul(place.w);
            material.vertexNode = billboard(place, spread);
            // Fade into the sea instead of being cut off by it.
            const above = varying(place.y.add(spread.y).sub(push.w));
            const cell = vec2(kind.mod(4), kind.div(4).floor().oneMinus()).mul(vec2(0.25, 0.5));
            const flip = fan.select(1, extra.w);
            const at = vec2(uv().x.sub(0.5).mul(flip).add(0.5), uv().y);
            const s = texture(sheet, at.mul(vec2(0.25, 0.5)).add(varying(cell)));
            const life = varying(extra.x);
            const wear = smoothstep(0.0, 0.5, life);
            // White where it's lit, sea-blue in its own shade.
            material.colorNode = mix(shaded, white.mul(vec3(1.08, 1.07, 1.05)), smoothstep(0.50, 0.92, dot(s.rgb, vec3(0.3, 0.5, 0.2)))).mul(mix(vec3(1), this.tint, 0.18));
            // Thin parts vanish first, so splashes break up instead of fading.
            material.opacityNode = smoothstep(wear.oneMinus().mul(0.75), wear.oneMinus().mul(0.75).add(0.55), s.a).mul(smoothstep(0.0, 0.12, life)).mul(smoothstep(1.0, 0.93, life)).mul(smoothstep(-0.02, 0.16, above)).mul(clearing(place));
        }, { afloat: true });
        const drop = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        this.drops = new Pool(Math.round(1600 * scale), drop, (material, place, extra, push) => {
            const c = positionGeometry.xy;
            const pull = cameraViewMatrix.mul(vec4(push.xyz, 0)).xy.mul(0.02);
            const along = length(pull).add(0.0001);
            const dir = pull.div(along);
            // The kind draws a drop out into a streak. Without one it is wound backwards and never shows: splashes are tuned without their drops.
            const stretch = along.mul(1.6).add(1).add(extra.y);
            const side = vec2(dir.y.negate(), dir.x).mul(extra.y.greaterThan(0).select(-1, 1));
            material.vertexNode = billboard(place, side.mul(c.x).add(dir.mul(c.y).mul(stretch)).mul(place.w));
            const q = uv().sub(0.5).mul(2);
            const r = length(q);
            const nz = sqrt(saturate(float(1).sub(r.mul(r))));
            const shine = smoothstep(0.34, 0.12, length(q.sub(vec2(-0.32, 0.40))));
            const low = smoothstep(0.55, 1.0, r).mul(saturate(q.y.mul(-0.7).add(0.55)));
            const body = mix(white, shaded, saturate(q.x.mul(0.45).sub(q.y.mul(0.65)).add(r.mul(0.35))));
            material.colorNode = mix(body, white.mul(this.tint).mul(1.15), saturate(shine.add(low.mul(0.8))));
            material.opacityNode = smoothstep(1.0, 0.86, r).mul(smoothstep(0, 0.2, varying(extra.x))).mul(nz.oneMinus().mul(0.25).add(0.72).add(shine)).mul(clearing(place));
        });
    }

    /** Whose water comes next, by how many are nearer the eye: the pools never fill up with that of the far ones. */
    turn(rank = 0) { this.painted.share = this.drops.share = rank < 4 ? 1 : 0.85 - (rank - 4) * 0.1; }

    /** Throw water from a point. (vx, vy, vz) is the push, (cx, cz) the speed it shares with whatever threw it. */
    burst(x, y, z, vx, vy, vz, amount = 1, spread = 1, cx = 0, cz = 0) {
        const r = () => Math.random() * 2 - 1;
        const some = n => Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
        for (let i = some(amount * 1.1); i > 0; i--) {
            const k = 0.6 + Math.random() * 0.6;
            this.painted.add({ x: x + r() * 0.14 * spread, y: y + r() * 0.04, z: z + r() * 0.14 * spread, vx: cx + vx * k + r() * 0.7 * spread, vy: vy * k + r() * 0.4 * spread, vz: cz + vz * k + r() * 0.7 * spread, cx, cz,
                size: 0.10 + Math.random() * 0.12, grow: 0.75 + Math.random() * 0.6, life: 0.32 + Math.random() * 0.26, drag: 1.6, fall: 0.9, kind: pick(FAN) });
        }
        for (let i = some(amount * 0.6); i > 0; i--) {
            const k = 0.3 + Math.random() * 0.5;
            this.painted.add({ x: x + r() * 0.2 * spread, y: y + r() * 0.05, z: z + r() * 0.2 * spread, vx: cx + vx * k + r() * 0.8 * spread, vy: vy * k * 0.7 + r() * 0.3 * spread, vz: cz + vz * k + r() * 0.8 * spread, cx, cz,
                size: 0.12 + Math.random() * 0.12, grow: 0.5 + Math.random() * 0.4, life: 0.32 + Math.random() * 0.32, drag: 1.8, fall: 0.7, kind: pick(Math.random() < 0.7 ? CLUMP : SCATTER), spin: Math.random() * 6.3, turn: r() * 1.5 });
        }
        for (let i = some(amount * 7); i > 0; i--) {
            const k = 0.7 + Math.random() * 0.9;
            this.drops.add({ x: x + r() * 0.15 * spread, y: y + r() * 0.08, z: z + r() * 0.15 * spread, vx: cx + vx * k + r() * 1.3 * spread, vy: vy * k + Math.random() * 1.2 * spread, vz: cz + vz * k + r() * 1.3 * spread, cx, cz,
                size: 0.006 + Math.random() ** 3 * 0.026, life: 0.6 + Math.random() * 0.8, drag: 0.35, floor: true });
        }
    }

    /** Thin streaks slung round a spin, with a few drops flying off them. arm is where from the centre, way how far that has moved since the last one, and the whole ring goes along with carry. */
    trail([x, y, z], arm, way, [cx, cy, cz]) {
        const r = () => Math.random() * 2 - 1, far = Math.hypot(...way);
        if (far < 0.001) return;
        const [wx, wy, wz] = way.map(v => v / far);
        for (let i = 0; i < 2; i++) {
            // A few lanes, or they would blur into a band.
            const out = 1 + pick(LANES) + r() * 0.012, slip = 0.8 + Math.random() * 0.5, size = 0.004 + Math.random() ** 2 * 0.012, life = 0.35 + Math.random() * 0.35;
            this.drops.add({ x: x + arm[0] * out, y: y + arm[1] * out, z: z + arm[2] * out, vx: cx + wx * slip, vy: cy + wy * slip, vz: cz + wz * slip, cx, cy, cz, size, grow: size / life * -0.7, life, drag: 0.1, fall: 0.12, kind: 12 + Math.random() * 14, floor: true });
        }
        for (let i = 0; i < 2; i++) {
            const out = 1 + Math.random() * 0.22, fling = 0.6 + Math.random() * 1.6;
            this.drops.add({ x: x + arm[0] * out, y: y + arm[1] * out, z: z + arm[2] * out, vx: cx + wx * fling + arm[0] * 0.7 + r() * 0.4, vy: cy + wy * fling + arm[1] * 0.7 + r() * 0.4, vz: cz + wz * fling + arm[2] * 0.7 + r() * 0.4, cx, cy, cz, kind: 0.5, size: 0.005 + Math.random() ** 3 * 0.020, life: 0.45 + Math.random() * 0.35, drag: 0.1, fall: 0.8, floor: true });
        }
    }

    /** Drops torn off a sheet: the push is that of its tip, (cx, cz) the speed they share with the hull. */
    drip(count, x, y, z, push, cx, cz, wide = 0.2) {
        const r = () => Math.random() * 2 - 1;
        for (let i = 0; i < count; i++) {
            const k = 0.75 + Math.random() ** 2 * 0.75;
            this.drops.add({ x: x + r() * wide, y: y + Math.random() * 0.05, z: z + r() * wide, vx: cx + (push[0] - cx) * k + r() * 0.5, vy: push[1] * k + r() * 0.3, vz: cz + (push[2] - cz) * k + r() * 0.5, cx, cz,
                size: 0.014 + Math.random() ** 3 * 0.044, life: 1.2, drag: 1.1, floor: true });
        }
    }

    /** The rooster tail: a narrow column of water, seen from any side, that breaks up into drops at the top. */
    jet(count, x, y, z, up, vx, vz) {
        const r = () => Math.random() * 2 - 1;
        for (let i = 0; i < count; i++) {
            const k = 0.72 + Math.random() * 0.34;
            this.painted.add({ x: x + r() * 0.05, y, z: z + r() * 0.05, vx: vx + r() * 0.35, vy: up * k, vz: vz + r() * 0.35, cx: vx, cz: vz, size: 0.07 + Math.random() * 0.04, grow: 0.16 + up * 0.022, life: up * k / 9.81 * 1.35, drag: 0.15, fall: 1, kind: pick(FAN) });
            for (let n = 0; n < 2; n++) {
                const high = 0.8 + Math.random() * 0.45;
                this.drops.add({ x: x + r() * 0.05, y, z: z + r() * 0.05, vx: vx + r() * 0.6, vy: up * high, vz: vz + r() * 0.6, cx: vx, cz: vz, size: 0.007 + Math.random() ** 3 * 0.015, life: up * high / 9.81 * 1.9, drag: 0.1, kind: 1 + Math.random() * 3, floor: true });
            }
        }
    }

    /** One upright crown, for landings and the breaker's foot. */
    crown(x, y, z, size, vx = 0, vz = 0) {
        this.painted.add({ x, y: y + size * 0.55, z, vx, vy: 1.2, vz, size, grow: size * 1.3, life: 0.5 + Math.random() * 0.3, drag: 1.2, fall: 0.5, kind: pick(CROWN) });
    }

    update(dt, height, top) {
        this.sheets.update(dt);
        this.painted.update(dt, height, top);
        this.drops.update(dt, height, top);
    }

    add(scene) { scene.add(...this.meshes); }

    get meshes() { return [this.sheets.mesh, this.painted.mesh, this.drops.mesh]; }

    clear() { this.sheets.clear(); this.painted.clear(); this.drops.clear(); }
}
