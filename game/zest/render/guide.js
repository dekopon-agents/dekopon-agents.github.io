import * as THREE from "three/webgpu";
import { attribute, cos, float, mix, saturate, sin, transformNormalToView, uniform, varying, vec3 } from "three/tsl";
import { AGAINST } from "../sim/guide.js";
import { coming, leg, reached } from "../sim/hoops.js";
import { CLOTH, FLAME, GLOW, HALF, HIGH, LAMP, TURN, WHEEL, gate } from "./gates.js";

/** How many are up at once, metres at which they come up, and how far behind him one goes down again: by then the camera is through it too. */
const MANY = 2, SEEN = 300, GOLD = 140, PASSED = -11;
/** What says "or this way", on every course. */
const SHORT = "#ffb300";

/** What shows him the way round: the arches he comes to next, and the gold one over every shortcut. sim/hoops.js says where. */
export class Guide {
    constructor(view, world) {
        const { geometry: whole, color } = gate(world.course);
        Object.assign(this, { view, world });
        this.color = new THREE.Color(color);
        this.gold = new THREE.Color(SHORT);
        this.arches = world.hoops.filter(h => !h.cedar && !h.banner).map(spot => ({ spot, up: 0, lit: 0 }));
        const most = this.arches.length, geometry = new THREE.InstancedBufferGeometry().copy(whole);
        whole.dispose();
        geometry.instanceCount = 0;
        this.lists = ["place", "shape", "paint"].map(name => {
            const list = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, list);
            return list;
        });
        this.group = new THREE.Mesh(geometry, this.paint());
        this.group.frustumCulled = false;
    }

    /** place: x, z and the way it faces. shape: how wide, how far up, how big and how bright. paint: its own color, and how lit up it is. */
    paint() {
        const base = attribute("position", "vec3"), bump = attribute("bump", "vec4"), place = attribute("place", "vec4"), shape = attribute("shape", "vec4"), clock = this.clock = uniform(0);
        const material = new THREE.MeshStandardNodeMaterial({ fog: false, side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
        const kind = base.z, phase = bump.w, is = what => kind.sub(what).abs().lessThan(0.5);
        const round = is(TURN).select(clock.mul(1.6), float(0)), wheel = is(WHEEL).select(clock.mul(0.9).add(phase), float(0));
        const spin = v => {
            const x = v.x.mul(cos(wheel)).sub(v.y.mul(sin(wheel))), y = v.x.mul(sin(wheel)).add(v.y.mul(cos(wheel)));
            return vec3(x.mul(cos(round)).add(v.z.mul(sin(round))), y, v.z.mul(cos(round)).sub(x.mul(sin(round))));
        };
        const toward = v => vec3(v.z.mul(place.z).sub(v.x.mul(place.w)), v.y, v.x.mul(place.z).add(v.z.mul(place.w)));
        const lick = is(FLAME).select(sin(clock.mul(11).add(phase)).mul(0.14).add(sin(clock.mul(17).add(phase.mul(3))).mul(0.10)).add(1), float(1));
        const b = spin(bump.xyz), wave = is(CLOTH).select(sin(clock.mul(3.4).add(phase).add(bump.y)).mul(bump.y).mul(0.16), float(0));
        const at = vec3(base.x.mul(shape.x).add(b.x.mul(shape.z)), base.y.add(b.y.mul(lick)).mul(shape.z), b.z.add(wave).mul(shape.z));
        const out = toward(at);
        material.positionNode = vec3(place.x.add(out.x), out.y.add(shape.y), place.y.add(out.z));
        material.normalNode = varying(transformNormalToView(toward(spin(attribute("normal", "vec3"))))).normalize();
        const paint = varying(attribute("paint", "vec4")), tone = varying(attribute("tone", "vec4")), what = varying(kind), when = varying(phase), up = varying(bump.y), bright = varying(shape.w);
        const seen = code => what.sub(code).abs().lessThan(0.5), color = seen(FLAME).select(mix(vec3(1, 0.62, 0.08), vec3(0.95, 0.10, 0.01), up.div(3.2).clamp(0, 1)), mix(tone.rgb, paint.rgb, tone.a));
        // Lamps run up from both sides to the middle; fire flickers; whatever else shines breathes.
        const run = sin(clock.mul(6).add(when.mul(1.6))).mul(0.5).add(0.5), glow = seen(LAMP).select(run.mul(1.9).add(0.55), seen(FLAME).select(float(1.1), seen(GLOW).select(sin(clock.mul(2.4).add(when)).mul(0.25).add(1.15), seen(TURN).select(float(0.9), seen(WHEEL).select(float(0.3), tone.a.mul(0.22).add(0.10))))));
        material.colorNode = color;
        material.emissiveNode = color.mul(glow).mul(bright).add(vec3(1.5, 1.15, 0.5).mul(saturate(paint.w)).mul(0.75));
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
        const [place, shape, paint] = this.lists;
        let n = 0;
        for (const arch of this.arches) {
            const { spot } = arch, until = route.ahead(p.s, spot.s), near = until > PASSED && until < (spot.gold ? GOLD : SEEN);
            const mine = near && (until < 2 ? arch.up > 0 : spot.gold ? !p.way || p.way === spot.way : !away && next.includes(spot));
            arch.up = Math.max(0, Math.min(1, arch.up + (mine ? dt * 1.6 : -dt * 8)));
            arch.lit = Math.max(0, arch.lit - dt * 1.2);
            if (!arch.up) continue;
            const f = arch.up * arch.up * (3 - 2 * arch.up), first = spot.gold || spot === next[0], { r, g, b } = spot.gold ? this.gold : this.color, swell = 1 + Math.sin(arch.lit * Math.PI) * 0.05, big = Math.max(0.7, spot.half / HALF) * swell;
            place.setXYZW(n, spot.x, spot.z, Math.sin(spot.yaw), Math.cos(spot.yaw));
            shape.setXYZW(n, spot.half / HALF * swell, sea.height(spot.x, spot.z, time) * 0.4 - (1 - f) * (HIGH + 6), big, first ? 1 : 0.6);
            paint.setXYZW(n++, r, g, b, arch.lit);
        }
        group.geometry.instanceCount = n;
        for (const list of this.lists) list.needsUpdate = true;
    }

    dispose() { this.group.geometry.dispose(); this.group.material.dispose(); }
}
