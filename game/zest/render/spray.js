import * as THREE from "three/webgpu";
import { atan, attribute, cameraProjectionMatrix, cameraViewMatrix, cos, float, length, mix, positionGeometry, pow, saturate, sin, smoothstep, sqrt, texture, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";

/** A pool of camera-facing quads moved on the CPU. */
class Pool {
    constructor(count, material, build) {
        this.count = count;
        this.next = 0;
        this.data = Array.from({ length: count }, () => ({ life: 0 }));
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        this.buffers = Object.fromEntries(["place", "extra", "push"].map(name => {
            const buffer = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, buffer);
            return [name, buffer];
        }));
        build(material, attribute("place", "vec4"), attribute("extra", "vec4"), attribute("push", "vec4"));
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
    }

    add(p) {
        const d = this.data[this.next];
        this.next = (this.next + 1) % this.count;
        Object.assign(d, { grow: 0, drag: 0, kind: 0, spin: 0, turn: 0, fall: 1, floor: false }, p);
        d.span = d.life;
    }

    update(dt, height) {
        let live = 0;
        for (const d of this.data) {
            if (d.life <= 0) continue;
            d.life -= dt;
            const slow = Math.exp(-d.drag * dt);
            d.vx *= slow; d.vz *= slow;
            d.vy = d.vy * slow - 9.81 * dt * d.fall;
            d.spin += d.turn * dt;
            d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
            d.size += d.grow * dt;
            if (d.floor && d.vy < 0 && d.y < height(d.x, d.z) - 0.05) d.life = 0;
            if (d.life <= 0) continue;
            const f = d.life / d.span;
            const { place, extra, push } = this.buffers;
            place.setXYZW(live, d.x, d.y, d.z, d.size);
            extra.setXYZW(live, f, d.kind, d.spin, d.kind % 2 ? -1 : 1);
            push.setXYZW(live, d.vx, d.vy, d.vz, 0);
            live++;
        }
        this.mesh.geometry.instanceCount = live;
        this.mesh.visible = live > 0;
        for (const buffer of Object.values(this.buffers)) buffer.needsUpdate = true;
    }

    clear() { for (const d of this.data) d.life = 0; }
}

const billboard = (place, corner) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place.xyz, 1)).add(vec4(corner, 0, 0)));
const turned = (c, a) => vec2(c.x.mul(cos(a)).sub(c.y.mul(sin(a))), c.x.mul(sin(a)).add(c.y.mul(cos(a))));

// Cells of the painted sheet.
const CROWN = [0, 1], FAN = [2, 3], CLUMP = [4, 5], SCATTER = [6, 7];
const pick = list => list[Math.floor(Math.random() * list.length)];

export class Spray {
    constructor({ sheet, scale = 1 }) {
        this.scale = scale;
        this.tint = uniform(new THREE.Color(1, 1, 1));
        const paint = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        this.painted = new Pool(Math.round(420 * scale), paint, (material, place, extra, push) => {
            const kind = extra.y;
            // Fans point along their travel; the art leans 45 degrees up to the right.
            const heading = cameraViewMatrix.mul(vec4(push.xyz, 0)).xy;
            const along = atan(heading.y, heading.x).sub(Math.PI / 4);
            const fan = kind.greaterThan(1.5).and(kind.lessThan(3.5));
            const corner = positionGeometry.xy.add(fan.select(vec2(0.8), vec2(0)));
            material.vertexNode = billboard(place, turned(corner, fan.select(along, extra.z)).mul(place.w));
            const cell = vec2(kind.mod(4), kind.div(4).floor().oneMinus()).mul(vec2(0.25, 0.5));
            const flip = fan.select(1, extra.w);
            const at = vec2(uv().x.sub(0.5).mul(flip).add(0.5), uv().y);
            const s = texture(sheet, at.mul(vec2(0.25, 0.5)).add(varying(cell)));
            const life = varying(extra.x);
            const wear = smoothstep(0.0, 0.5, life);
            material.colorNode = pow(s.rgb, vec3(1.25)).mul(1.13).mul(this.tint);
            // Thin parts vanish first, so splashes break up instead of fading.
            material.opacityNode = smoothstep(wear.oneMinus().mul(0.75), wear.oneMinus().mul(0.75).add(0.30), s.a).mul(smoothstep(0.0, 0.12, life)).mul(smoothstep(1.0, 0.93, life));
        });
        const drop = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        this.drops = new Pool(Math.round(900 * scale), drop, (material, place, extra, push) => {
            const c = positionGeometry.xy;
            const pull = cameraViewMatrix.mul(vec4(push.xyz, 0)).xy.mul(0.02);
            const along = length(pull).add(0.0001);
            const dir = pull.div(along);
            const stretch = along.mul(1.6).add(1);
            const side = vec2(dir.y.negate(), dir.x);
            material.vertexNode = billboard(place, side.mul(c.x).add(dir.mul(c.y).mul(stretch)).mul(place.w));
            const q = uv().sub(0.5).mul(2);
            const r = length(q);
            const nz = sqrt(saturate(float(1).sub(r.mul(r))));
            const shine = smoothstep(0.34, 0.12, length(q.sub(vec2(-0.32, 0.40))));
            const low = smoothstep(0.55, 1.0, r).mul(saturate(q.y.mul(-0.7).add(0.55)));
            const body = mix(vec3(0.72, 0.95, 0.97), vec3(0.24, 0.70, 0.80), nz.oneMinus().mul(0.8));
            material.colorNode = mix(body, this.tint.mul(1.15), saturate(shine.add(low.mul(0.8))));
            material.opacityNode = smoothstep(1.0, 0.86, r).mul(smoothstep(0, 0.2, varying(extra.x))).mul(nz.oneMinus().mul(0.45).add(0.5).add(shine));
        });
    }

    /** Throw water from a point: velocity is the push, amount scales counts and sizes. */
    burst(x, y, z, vx, vy, vz, amount = 1, spread = 1) {
        const r = () => Math.random() * 2 - 1;
        const some = n => Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
        for (let i = some(amount * 1.1); i > 0; i--) {
            const k = 0.6 + Math.random() * 0.6;
            this.painted.add({ x: x + r() * 0.14 * spread, y: y + r() * 0.04, z: z + r() * 0.14 * spread, vx: vx * k + r() * spread, vy: vy * k + r() * 0.4 * spread, vz: vz * k + r() * spread,
                size: 0.10 + Math.random() * 0.12, grow: 0.75 + Math.random() * 0.6, life: 0.4 + Math.random() * 0.35, drag: 2.2, fall: 0.9, kind: pick(FAN) });
        }
        for (let i = some(amount * 1.0); i > 0; i--) {
            const k = 0.3 + Math.random() * 0.5;
            this.painted.add({ x: x + r() * 0.2 * spread, y: y + r() * 0.05, z: z + r() * 0.2 * spread, vx: vx * k + r() * spread, vy: vy * k * 0.7 + r() * 0.3 * spread, vz: vz * k + r() * spread,
                size: 0.12 + Math.random() * 0.12, grow: 0.5 + Math.random() * 0.4, life: 0.45 + Math.random() * 0.45, drag: 2.0, fall: 0.7, kind: pick(Math.random() < 0.7 ? CLUMP : SCATTER), spin: Math.random() * 6.3, turn: r() * 1.5 });
        }
        for (let i = some(amount * 3.5); i > 0; i--) {
            const k = 0.7 + Math.random() * 0.9;
            this.drops.add({ x: x + r() * 0.15 * spread, y: y + r() * 0.08, z: z + r() * 0.15 * spread, vx: vx * k + r() * 1.3 * spread, vy: vy * k + Math.random() * 1.2 * spread, vz: vz * k + r() * 1.3 * spread,
                size: 0.007 + Math.random() ** 3 * 0.030, life: 0.6 + Math.random() * 0.8, drag: 0.35, floor: true });
        }
    }

    /** One upright crown, for landings and the breaker's foot. */
    crown(x, y, z, size, vx = 0, vz = 0) {
        this.painted.add({ x, y: y + size * 0.55, z, vx, vy: 1.2, vz, size, grow: size * 1.3, life: 0.5 + Math.random() * 0.3, drag: 1.2, fall: 0.5, kind: pick(CROWN) });
    }

    update(dt, height) {
        this.painted.update(dt, height);
        this.drops.update(dt, height);
    }

    add(scene) { scene.add(this.painted.mesh, this.drops.mesh); }

    clear() { for (const pool of [this.painted, this.drops]) for (const d of pool.data) d.life = 0; }
}
