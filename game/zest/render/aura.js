import * as THREE from "three/webgpu";
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cross, exp, float, fract, length, max, min, mix, normalize, positionGeometry, smoothstep, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { SEATS } from "../sim/race.js";
import { colorOf } from "../ui/dom.js";
import { mark } from "./props.js";

/** Lines of air going past: a few round him in somebody's wake, more in fast water, and out at the sides of the view whenever he is quick. */
const TOWED = 18, LINES = 34, PAST = 46, ALL = LINES + PAST;
/** What a friend's shows and what a rival's does: beside him, far off, and its size for each metre away. */
const FRIEND = { near: 0.12, far: 1, grow: 0.040 }, RIVAL = { near: 0.05, far: 0.50, grow: 0.024 };
/** Metres over which it comes up from one to the other. */
const FROM = 7, FULL = 32;
/** How much is left of one with a hill in front of it, and how often each is looked for behind one. */
const BLOCKED = 0.3, LOOKS = 9;
/** It is drawn as if it were this near the eye: in front of every wave and behind the player himself. */
const FRONT = 8;

const clamp = v => Math.max(0, Math.min(1, v)), color = new THREE.Color();

/** A ring of light round everybody else, in his own colour, with a pip over it that can still be made out when the ring is a dot; and the air going past in somebody's wake. One draw. */
export class Auras {
    constructor(time) {
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        const [spot, tone] = this.buffers = ["spot", "tone"].map(name => {
            const data = new THREE.InstancedBufferAttribute(new Float32Array((SEATS + ALL) * 4), 4).setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, data);
            return data;
        });
        for (let i = 0; i < ALL; i++) spot.array[(SEATS + i) * 4 + 3] = -1 - i;
        geometry.instanceCount = 0;
        const place = attribute("spot", "vec4"), hue = attribute("tone", "vec4"), at = positionGeometry.xy;
        this.way = uniform(new THREE.Vector3(0, 0, 1));
        this.haste = uniform(0);
        // A line's place in the queue is its size, below nothing.
        const line = place.w.lessThan(0), seed = fract(place.w.mul(0.618034)), go = fract(time.mul(1.9).add(seed.mul(7)));
        const seen = cameraViewMatrix.mul(vec4(place.xyz, 1)).xyz;
        const ring = vec4(seen.add(vec3(at.mul(place.w), 0)), 1), away = seen.z.negate();
        const middle = cameraViewMatrix.mul(vec4(place.xyz.add(this.way.mul(go.mul(-9).add(4.5).mul(this.haste.mul(0.7).add(1)))), 1)).xyz, along = cameraViewMatrix.mul(vec4(this.way, 0)).xyz;
        const streak = vec4(middle.add(along.mul(at.y.mul(this.haste.mul(1.7).add(1.1)))).add(normalize(cross(along, middle)).mul(at.x.mul(this.haste.mul(0.014).add(0.026)))), 1);
        const near = cameraProjectionMatrix.mul(vec4(0, 0, min(away, FRONT).negate(), 1)), whole = cameraProjectionMatrix.mul(ring).toVar();
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
        material.vertexNode = line.select(cameraProjectionMatrix.mul(streak), vec4(whole.xy, near.z.div(near.w).mul(whole.w), whole.w));
        const far = varying(smoothstep(38, 62, away)), p = varying(at), lines = varying(line.select(1.0, 0.0)), strong = varying(hue.w), tint = varying(hue.xyz), passing = varying(go);
        // The ring sits low in the picture and leaves its middle clear, so that he is seen in it.
        const out = length(p.add(vec2(0, 0.24))).div(0.66), rim = out.sub(1), band = smoothstep(0.17, 0.06, rim.abs()), glow = exp(rim.mul(rim).mul(-16)), inside = smoothstep(1.05, 0.2, out).mul(0.16);
        // Every colour needs an edge against something: white against snow, yellow against sand, blue against the sea.
        const edge = smoothstep(0.32, 0.17, rim.abs());
        const pip = max(p.x.abs().mul(1.25).add(p.y.sub(0.62).negate()), p.y.sub(0.92)), tip = smoothstep(0.03, -0.03, pip), dark = smoothstep(0.13, 0.07, pip);
        // Nearer than that his name hangs there.
        const body = max(band, tip.mul(far)), under = max(edge, dark.mul(far)).mul(0.62);
        material.colorNode = mix(mix(tint.mul(0.10), tint, max(body, glow.mul(0.55)).clamp(0, 1)), vec3(1), lines);
        const lit = max(max(body, under), max(glow.mul(0.42), inside));
        material.opacityNode = mix(lit, smoothstep(1, 0, p.x.abs()).mul(smoothstep(1, 0.2, p.y.abs())).mul(smoothstep(0, 0.2, passing)).mul(smoothstep(1, 0.7, passing)).mul(float(0.8)), lines).mul(strong);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 5;
        this.mesh.visible = false;
        /** Who has a hill between him and the camera, and since how many looks. */
        this.behind = new Map();
        this.turn = 0;
    }

    /** Whether land hides him from the eye. */
    blocked(racer) { return this.behind.get(racer.who) ?? false; }

    look(racer, eye, { terrain }) {
        const { x, y, z } = racer.shown ?? racer.craft, steps = 14;
        for (let i = 1; i < steps; i++) {
            const k = i / steps;
            if (terrain.height(eye.x + (x - eye.x) * k, eye.z + (z - eye.z) * k) > eye.y + (y + 1.6 - eye.y) * k) return true;
        }
        return false;
    }

    update(view, race) {
        const { mesh, buffers: [spot, tone] } = this, me = race?.player, eye = view.camera.position;
        let n = 0;
        const put = (x, y, z, size, strong) => { spot.setXYZW(n, x, y, z, size); tone.setXYZW(n, color.r, color.g, color.b, strong); n++; };
        if (race && !view.party && !view.chase?.parted) {
            this.turn++;
            for (const [i, racer] of race.racers.entries()) {
                if (racer === me || racer.silent) continue;
                const { x, y, z } = racer.shown ?? racer.craft, away = Math.hypot(x - eye.x, y - eye.y, z - eye.z), kind = racer.guest ? FRIEND : RIVAL;
                if ((this.turn + i) % LOOKS === 0 || !this.behind.has(racer.who)) this.behind.set(racer.who, this.look(racer, eye, view.world));
                const far = clamp((away - FROM) / (FULL - FROM)), pull = me.towedBy === racer ? me.tow : 0;
                color.set(colorOf(racer));
                put(x, y + 0.85 + away * kind.grow * 0.35, z, Math.max(1.9, away * kind.grow) + 0.4 * pull, (kind.near + (kind.far - kind.near) * far) * (this.blocked(racer) ? BLOCKED : 1) + 0.35 * pull * (1 - far));
            }
            const { craft: c, tow } = me, rush = view.chase?.rush ?? 0, strong = Math.max(tow, rush);
            const pace = c.flying ? 0.6 : 1, quick = Math.max(0, Math.min(1, (Math.hypot(c.vx, c.vz) - 12) / 14)) * pace;
            if ((strong > 0.12 || quick > 0.05) && !view.calm) {
                this.haste.value = Math.max(rush, quick * 0.5);
                const speed = Math.hypot(c.vx, c.vz) || 1, wx = c.vx / speed, wz = c.vz / speed;
                this.way.value.set(wx, 0, wz);
                color.set("#ffffff");
                if (strong > 0.12) for (let i = 0; i < (rush > 0.12 ? LINES : TOWED); i++) {
                    const a = i * 2.4, right = Math.cos(a) * (1.1 + i % 3 * 0.45), up = 0.9 + Math.sin(a) * (0.75 + i % 2 * 0.3);
                    put(c.x - wz * right, c.y + Math.max(0.15, up), c.z + wx * right, -1 - i, Math.min(1, (strong - 0.12) * 1.5));
                }
                // Clear of him and of the way ahead: half of them low over the water, half beside his head.
                for (let i = 0; i < PAST * Math.max(quick, rush); i++) {
                    const side = i % 2 ? 1 : -1, right = side * (2.6 + i * 0.618 % 1 * 5.5), up = i % 4 < 2 ? 0.25 + i * 0.37 % 1 * 0.6 : 1.2 + i * 0.47 % 1 * 2.6;
                    put(c.x - wz * right + wx * (i % 5 - 1) * 1.6, c.y + up, c.z + wx * right + wz * (i % 5 - 1) * 1.6, -1 - LINES - i, 0.20 + Math.max(quick, rush) * 0.45);
                }
            }
        }
        mesh.visible = n > 0;
        mesh.geometry.instanceCount = n;
        if (n) for (const buffer of [spot, tone]) mark(buffer, 0, n * 4);
    }
}
