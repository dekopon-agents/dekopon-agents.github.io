import * as THREE from "three/webgpu";
import { atan, cameraProjectionMatrix, cameraViewMatrix, cos, length, mix, positionGeometry, sin, smoothstep, uniformArray, uv, varying, vec2, vec4 } from "three/tsl";
import { STEP } from "../sim/craft.js";
import { AFTER, HANDS, ITEMS, WARNING, looksOf } from "../sim/items.js";
import { Pool } from "./spray.js";

/** How many of each can be on screen at once. Nothing is made during a race. */
const POOLS = { seed: 110, "item-seeds": 8, "item-fruit": 20, "item-tomato": 20, "item-banana": 40, "item-net": 24, "item-mine": 40, "item-reamer": 16, "worn-fruit": 8, "worn-tomato": 8 };
/** Of each: its size in his hand and in the air or on the water, and how he holds it: turns about x and z, and how far above the mitt. */
const LOOK = { seeds: [1.15, 1.15, 0, 0.1, 0.26], fruit: [1.05, 1.7, 0, 0.15, 0.36], tomato: [1.0, 1.7, 0, 0.2, 0.27], banana: [1.0, 1.75, 0, 0.1, 0.04], net: [0.42, 1.5, 0.9, 0.3, 0.06], mine: [0.78, 2.0, 0, 0.1, 0.30], reamer: [1.05, 2.0, 0.1, 0.25, 0.36] };
const JUICES = ["#f5384a", "#ffd21c", "#ffe93a", "#ff9417", "#fff2cc", "#1e1310", "#62b52c", "#ffb42e"];
/** What flies when it lands: colours by number, how many, how fast and how big. */
const MESS = { seeds: [[0, 0, 5], 26, 3.2, 0.045], fruit: [[1, 1, 7], 76, 5.6, 0.072], tomato: [[0, 0, 0, 7], 90, 5.6, 0.078], banana: [[1, 4], 16, 3.4, 0.05], net: [[4], 8, 2.0, 0.035], mine: [[2, 2, 2, 2, 2, 6], 100, 7.0, 0.075], reamer: [[3, 7], 70, 5.4, 0.06], juicer: [[3, 3, 7], 100, 6.4, 0.078] };
/** Seconds a hit stays on him. */
const STUCK = 2.6;
/** Metres past which nobody could tell what it is. */
const FAR_OFF = 150;

const mix1 = (a, b, k) => a + (b - a) * k, clamp01 = k => Math.max(0, Math.min(1, k)), either = () => Math.random() * 2 - 1;
const m4 = new THREE.Matrix4(), local = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), twirl = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler(), hand = new THREE.Vector3(), way = new THREE.Vector3(), AHEAD = new THREE.Vector3(0, 1, 0);
/** A repeatable scatter, so seeds in one mouthful keep their places from frame to frame. */
const scatter = (i, k) => (Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1;

const SIDE = [-0.70, 1.36, 0.10], REST = t => ({ handR: [SIDE[0], SIDE[1] + Math.sin(t * 5) * 0.012, SIDE[2]] });
/** What he does with each thing, by the seconds since he pressed: hands and head as render/deke.js has them. */
const GESTURES = {
    // Three quick bites, then his head snaps forward with each mouthful.
    seeds: t => {
        const [wind, , gap] = HANDS[1];
        if (t < wind) return { handR: [-0.07, 1.10 + Math.abs(Math.sin(t * 17)) * 0.05, 0.44], handL: [0.16, 1.06, 0.40], nod: -0.05 + Math.sin(t * 34) * 0.10 };
        const since = (t - wind) % gap / gap, last = t > wind + gap * 2.9;
        return { handR: SIDE, nod: last ? 0 : since < 0.3 ? 0.26 - since * 0.6 : -0.42 * (since - 0.3) / 0.7 };
    },
    fruit: t => t < HANDS[2][0] ? { handR: [-0.40, 1.52, -0.46], nod: -0.14, tip: 0.22, hips: 0.12 } : { handR: [-0.20, 1.44, 0.66], nod: 0.16, tip: -0.12, hips: -0.12 },
    banana: t => t < HANDS[3][0] ? { handR: [-0.62, 1.32, -0.10], tip: 0.1 } : { handR: [-0.42, 0.96, -0.62], tip: 0.24, nod: -0.05 },
    net: t => t < HANDS[4][0] ? { handR: [-0.34 + Math.sin(t * 26) * 0.24, 1.76, Math.cos(t * 26) * 0.24], nod: -0.2, hips: 0.1 } : { handR: [-0.34, 1.34, 0.66], handL: [0.40, 1.34, 0.60], nod: 0.14 },
    mine: t => t < HANDS[5][0] ? { handR: [-0.62, 1.32, -0.10], tip: 0.1 } : { handR: [-0.42, 0.96, -0.62], tip: 0.24, nod: -0.05 },
    reamer: t => t < HANDS[6][0] ? { handR: [-0.42, 1.80, 0.02], nod: -0.3, tip: 0.12 } : { handR: [-0.24, 1.62, 0.60], nod: 0.05 }
};
const WRIGGLE = t => ({ handR: [-0.36, 1.34 + Math.sin(t * 21) * 0.16, 0.26 + Math.cos(t * 17) * 0.10], handL: [0.36, 1.34 - Math.sin(t * 21) * 0.16, 0.26 - Math.cos(t * 17) * 0.10], nod: Math.sin(t * 15) * 0.12, tip: Math.sin(t * 19) * 0.22, hips: Math.sin(t * 13) * 0.08 });
const SHAKE = t => ({ nod: 0.08, tip: Math.sin(t * 26) * 0.34, hips: Math.sin(t * 26 + 1) * 0.05 });
const GLOAT = t => ({ handR: [-0.50, 1.56 + Math.sin(t * 15) * 0.13, 0.14], nod: -0.14, tip: 0.10 });

/** Drops of juice: round, shiny, and drawn out along their way. */
class Juice {
    constructor(count) {
        const palette = uniformArray(JUICES.map(c => new THREE.Color(c))), material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        this.pool = new Pool(count, material, (m, place, extra, push) => {
            const going = cameraViewMatrix.mul(vec4(push.xyz, 0)).xy, fast = length(going), turn = atan(going.y, going.x.add(0.0001));
            // Drawn out behind into a tail.
            const long = fast.mul(0.16).min(1.6).toVar(), c = positionGeometry.xy.mul(vec2(long.mul(0.5).add(1), 1)).sub(vec2(long.mul(0.5), 0));
            const corner = vec2(c.x.mul(cos(turn)).sub(c.y.mul(sin(turn))), c.x.mul(sin(turn)).add(c.y.mul(cos(turn))));
            m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place.xyz, 1)).add(vec4(corner.mul(place.w), 0, 0)));
            // A round head at the front; behind it the sides close to a point.
            const l = varying(long), u = uv().sub(0.5).mul(2), at = vec2(u.x.mul(l.mul(0.5).add(1)).sub(l.mul(0.5)), u.y), back = at.x.negate().max(0).div(l.add(1));
            const r = length(vec2(at.x.max(0), at.y.div(back.oneMinus().max(0.02)))).max(back), shine = smoothstep(0.30, 0.16, length(at.sub(vec2(0.10, 0.36)))), color = palette.element(varying(extra.y).round().toInt());
            m.colorNode = mix(color.mul(mix(1.12, 0.74, smoothstep(0.2, 1.0, r.sub(u.y.mul(0.25))))), vec4(1).rgb, shine.mul(0.85));
            // One about to hit the lens would hide the course.
            const clear = varying(smoothstep(1.6, 3.6, length(cameraViewMatrix.mul(vec4(place.xyz, 1)).xyz)));
            m.opacityNode = smoothstep(1.0, 0.93, r).mul(smoothstep(0, 0.12, varying(extra.x))).mul(clear);
        });
    }

    drop(x, y, z, vx, vy, vz, big, kind, life = 0.9) { this.pool.add({ x, y, z, vx, vy, vz, size: big, life, drag: 0.5, fall: 1.15, kind, floor: true }); }
}

/** Everything the food fight puts on screen. The rules are in sim/items.js, which never looks in here. */
export class Larder {
    constructor(view) {
        const { props } = this.view = view;
        this.group = new THREE.Group();
        this.pools = Object.fromEntries(Object.entries(POOLS).map(([name, count]) => [name, { swarm: props.swarm(name, count, { cast: name !== "seed" }), count, n: 0 }]));
        for (const { swarm } of Object.values(this.pools)) this.group.add(swarm.group);
        this.juice = new Juice(420);
        this.group.add(this.juice.pool.mesh);
        /** White water that spreads from where something fell, and goes. */
        this.rings = Array.from({ length: 12 }, () => ({ left: 0 }));
        this.turn = 0;
        this.marks = new Map();
        this.lever = 0;
        this.slam = 9;
        // Every kind is drawn once, too small to see, before anybody throws: a new shader takes a moment that a race hasn't got.
        this.warm = 4;
        // And behind the veil while the course loads, where it holds nobody up at all.
        for (const { swarm } of Object.values(this.pools)) { swarm.set(0, m4.makeScale(1e-4, 1e-4, 1e-4)); swarm.flush(1); }
        this.juice.pool.mesh.visible = true;
        this.juice.pool.mesh.geometry.instanceCount = 1;
    }

    /** The crates and the juicer of a race. */
    stock(items) {
        this.empty();
        this.items = items;
        const { props } = this.view, { crates, juicer } = items;
        this.shelves = crates.map(crate => ({ ...crate, shown: 1 }));
        this.fixed = Object.fromEntries([["item-crate", crates.length], ...juicer ? ["juicer", "juicer-cup", "juicer-base", "juicer-arm"].map(name => [name, 1]) : []].filter(([, count]) => count).map(([name, count]) => [name, props.swarm(name, count, {})]));
        for (const swarm of Object.values(this.fixed)) this.group.add(swarm.group);
        const { center, radius } = props.ball("item-crate");
        this.wide = center.length() + radius;
        this.warm = 4;
    }

    empty() {
        for (const swarm of Object.values(this.fixed ?? {})) { swarm.group.removeFromParent(); swarm.dispose(); }
        this.fixed = {};
        this.shelves = [];
        this.items = null;
        this.clear();
    }

    /** Between races. */
    clear() {
        this.juice.pool.clear();
        this.marks.clear();
        for (const ring of this.rings) ring.left = 0;
        this.lever = 0;
        this.slam = 9;
        for (const rider of this.view.cast.values()) rider.carry = null;
    }

    dispose() {
        this.empty();
        for (const { swarm } of Object.values(this.pools)) swarm.dispose();
        this.juice.pool.mesh.geometry.dispose();
        this.juice.pool.mesh.material.dispose();
        this.group.removeFromParent();
    }

    /** What stays on a rider for a while: { hit, at, cheer }. */
    of(racer) {
        if (!this.marks.has(racer)) this.marks.set(racer, { item: null, at: -99, cheer: -99 });
        return this.marks.get(racer);
    }

    mess(item, x, y, z, vx = 0, vz = 0, share = 1) {
        const { view } = this, [kinds, count, fast, big] = MESS[item], near = view.near(x, z);
        for (let n = Math.round(count * share * near * (view.calm ? 0.4 : 1)); n > 0; n--) {
            const a = Math.random() * Math.PI * 2, out = Math.random() ** 0.5 * fast * 0.6;
            this.juice.drop(x + Math.sin(a) * 0.25, y + Math.random() * 0.4, z + Math.cos(a) * 0.25, vx * 0.75 + Math.sin(a) * out, fast * (0.45 + Math.random() * 0.75), vz * 0.75 + Math.cos(a) * out, big * (0.35 + Math.random() ** 2 * 1.1), kinds[Math.floor(Math.random() * kinds.length)]);
        }
    }

    spread(x, z, wide, length = 0.9) { Object.assign(this.rings[this.turn++ % this.rings.length], { x, z, wide, length, left: length }); }

    happened(e, race) {
        const { view } = this, c = e.racer?.shown ?? e.racer?.craft, looks = looksOf(e.item, race);
        if (e.type === "hit") {
            const mark = this.of(e.racer), { vx, vz } = e.racer.craft;
            if (e.blocked) for (let i = 0; i < 26; i++) this.juice.drop(e.x + either() * 0.5, e.y + 0.6 + Math.random() * 0.8, e.z + either() * 0.5, vx + either() * 3.4, 2 + Math.random() * 3, vz + either() * 3.4, 0.05 + Math.random() * 0.06, 6);
            else Object.assign(mark, { item: looks, at: view.time });
            this.mess(looks, e.x, e.y + 0.9, e.z, vx, vz, e.blocked ? 0.35 : 1);
            if (e.by) this.of(e.by).cheer = view.time;
            if (e.item === "juicer") this.slam = 0;
            if (["mine", "juicer", "fruit"].includes(e.item)) { view.splash(e.x, e.z, e.item === "mine" ? 1.7 : 1.0); this.spread(e.x, e.z, e.item === "mine" ? 5 : 3); }
            if (e.racer === race.player && !e.blocked) view.chase.kick({ mine: 1, juicer: 1, reamer: 0.8, banana: 0.6, fruit: 0.6 }[e.item] ?? 0.3);
        }
        if (e.type === "plop") {
            this.mess(looks, e.x, e.y + 0.1, e.z, 0, 0, 0.7);
            if (!e.dry && e.item !== "seeds") { view.splash(e.x, e.z, e.item === "fruit" ? 1.1 : 0.5); this.spread(e.x, e.z, e.item === "fruit" ? 3.4 : 2); }
        }
        if (e.type === "dodge") { view.splash(e.x, e.z, 1.4); this.spread(e.x, e.z, 3); }
        if (e.type === "crate") {
            const y = view.sea.height(e.x, e.z, view.time);
            for (const item of ["fruit", "seeds", "mine"]) this.mess(looksOf(item, race), e.x, y + 0.5, e.z, c.vx ?? 0, c.vz ?? 0, 0.22);
            view.splash(e.x, e.z, 0.7);
        }
        if (e.type === "throw" && e.item === "seeds") for (let i = 0; i < 6; i++) this.juice.drop(c.x + Math.sin(c.yaw) * 0.5, c.y + 1.3, c.z + Math.cos(c.yaw) * 0.5, c.vx + either() * 1.6 + Math.sin(c.yaw) * 5, 1 + Math.random() * 2, c.vz + either() * 1.6 + Math.cos(c.yaw) * 5, 0.03 + Math.random() * 0.04, 0, 0.5);
    }

    /** What each rider is up to, for the pose he has next frame, and what is stuck to him now. */
    update(dt, race) {
        const { view, juice } = this, { time } = view, items = race?.items ?? null;
        if (items !== this.items) { if (items) this.stock(items); else this.empty(); }
        juice.pool.update(dt, (x, z) => view.sea.height(x, z, time), view.top);
        for (const ring of this.rings) ring.left = Math.max(0, ring.left - dt);
        if (!items) return;
        this.tick = items.tick + (time - race.clock) / STEP;
        this.slam += dt;
        this.lever += ((items.press.by === null ? 0 : 1) - this.lever) * (1 - Math.exp(-dt * 12));
        for (const shelf of this.shelves) shelf.shown = items.full(shelf) ? Math.min(1, shelf.shown + dt * 3) : 0;
        for (const racer of race.racers) {
            const rider = view.rider(racer);
            if (rider) this.pose(rider, racer, time, dt);
        }
    }

    pose(rider, racer, time, dt) {
        const { food, craft: c } = racer, mark = this.of(racer), since = time - mark.at, cheer = time - mark.cheer, carry = rider.carry ??= {}, calm = this.view.calm;
        const [wind = 0, shots = 1, gap = 0] = HANDS[food.using] ?? [], end = wind + (shots - 1) * gap + AFTER;
        let pose = null, ease = 1, at = time, mood = null;
        if (food.using && food.used < end) {
            pose = GESTURES[ITEMS[food.using]]; at = food.used; ease = Math.min(1, food.used * 10, (end - food.used) * 7);
            mood = food.using === 1 ? food.used < wind ? Math.sin(at * 34) > 0 ? "oh" : "smile" : "oh" : "laugh";
        } else if (c.netted > 0) { pose = WRIGGLE; ease = Math.min(1, c.netted * 5); mood = "oh"; }
        else if (mark.item && since < 1.3 && mark.item !== "net") { pose = SHAKE; ease = Math.min(1, since * 8, (1.3 - since) * 3) * (calm ? 0.4 : 1); mood = "oh"; }
        else if (cheer < 1.2) { pose = GLOAT; at = cheer; ease = Math.min(1, cheer * 8, (1.2 - cheer) * 5); mood = "laugh"; }
        else if (food.held) pose = REST;
        // Both hands are on the bars for a trick.
        carry.busy = mix1(carry.busy ?? 0, c.trick || c.down > 0 ? 1 : 0, Math.min(1, dt * 12));
        Object.assign(carry, { pose, time: at, ease: ease * (1 - carry.busy), mood });
        // Squeezed flat as a slice, then he springs back.
        if (mark.item === "juicer" && since < 1.7) {
            const flat = since < 0.55 ? Math.min(1, since * 12) : Math.exp(-(since - 0.55) * 4.5) * Math.cos((since - 0.55) * 17), k = calm ? Math.max(0, flat) : flat;
            rider.hold.scale.set(1 + k * 0.45, 1 - k * 0.68, 1 + k * 0.30);
        }
        if (mark.item && mark.item !== "net" && mark.item !== "banana" && since < STUCK && Math.random() < dt * (calm ? 4 : 14)) this.juice.drop(c.x + either() * 0.3, c.y + 1.3 + Math.random() * 0.4, c.z + either() * 0.3, c.vx * 0.8 + either(), 0.6 + Math.random(), c.vz * 0.8 + either(), 0.03 + Math.random() * 0.04, MESS[mark.item][0][0]);
    }

    /** Rings on the water: where something lobbed is about to land, what a mine draws in, and what has just fallen. */
    fringe(froth, near) {
        const { items, tick } = this;
        for (const { x, z, wide, length, left } of this.rings) if (left > 0) { const k = 1 - left / length; froth.ring(x, z, 0, { a: wide * (0.25 + 0.75 * Math.sqrt(k)) }, { wide: 0.7, strong: Math.min(1, left * 2.2), seed: x % 1 }); }
        if (!items || tick === undefined) return;
        for (const thing of items.things) {
            const { ex: x, ez: z, item } = thing, k = (tick - thing.born) / thing.span;
            // It closes on him, and is tight round the hull when it is time to hop.
            const prey = item === "reamer" && items.rider(thing.to), left = thing.born + thing.span - tick;
            if (prey && left > 0 && left < WARNING) { const at = prey.shown ?? prey.craft; if (near(at.x, at.z)) froth.ring(at.x, at.z, 0, { a: 1.3 + 4.2 * Math.max(0, left - 20) / WARNING }, { wide: left < 34 ? 0.8 : 0.45, strong: left < 34 ? 1 : 0.75, seed: 0.3 }); }
            if (k < 0 || x === undefined || !near(x, z)) continue;
            if (item === "fruit" && k < 1) froth.ring(x, z, 0, { a: 1.5 + (1 - k) * 2.2 }, { wide: 0.45, strong: 0.5 + k * 0.5, seed: thing.id * 0.13 });
            if ((item === "mine" || item === "banana") && k > 1) froth.ring(x, z, 0, { a: item === "mine" ? 0.66 : 0.75 }, { wide: 0.45, seed: thing.id * 0.13 });
            if (item === "mine" && thing.drawn) for (const lag of [0, 0.5]) { const pull = (tick / 40 + lag) % 1; froth.ring(x, z, 0, { a: 1.2 + (1 - pull) * 6 }, { wide: 0.4, strong: Math.min(1, pull * 3), seed: lag }); }
        }
    }

    put(name, matrix) { const pool = this.pools[name]; if (pool.n < pool.count) pool.swarm.set(pool.n++, matrix); }

    /** Set everything where it is this frame. The camera and the riders have moved by now. */
    float(seen) {
        const { view, pools, items, fixed } = this, { sea, time, camera: { position: eye } } = view;
        for (const pool of Object.values(pools)) pool.n = 0;
        if (this.warm > 0) {
            this.warm--;
            m4.makeScale(1e-4, 1e-4, 1e-4).setPosition(eye);
            for (const name of Object.keys(pools)) this.put(name, m4);
            this.juice.drop(eye.x, eye.y + 50, eye.z, 0, 0, 0, 1e-4, 0, 0.2);
        }
        if (items && this.tick !== undefined) {
            for (const thing of items.things) this.fly(thing, seen, sea, time, eye);
            for (const [racer, mark] of this.marks) this.wear(racer, mark, time, seen);
            this.shelve(seen, sea, time, eye);
            if (fixed.juicer) this.press(items.juicer, sea, time, seen);
        }
        for (const { swarm, n } of Object.values(pools)) swarm.flush(n);
    }

    fly(thing, seen, sea, time, eye) {
        const { items, tick } = this, { item } = thing, age = tick - thing.born, [held, big] = LOOK[item];
        if (age < 0 || !seen(thing.x, 1, thing.z, 60)) return;
        const at = items.where(thing, tick, this.at ??= {}), { x, y, z } = at;
        if (Math.hypot(x - eye.x, z - eye.z) > FAR_OFF) return;
        const grown = mix1(held, big, Math.min(1, age / 14)), yaw = Math.atan2(thing.dx, thing.dz);
        if (item === "seeds") {
            const wide = 0.25 + at.k * 1.5, sin = Math.sin(yaw), cos = Math.cos(yaw);
            for (let i = 0; i < 7; i++) {
                const right = scatter(i, thing.id) * wide, up = scatter(i, thing.id + 40) * wide * 0.45, along = scatter(i, thing.id + 80) * (0.8 + at.k * 1.6);
                euler.set(age * 0.37 + i * 2, yaw + i, 0, "YXZ");
                this.put("seed", m4.compose(pos.set(x + cos * right + sin * along, y + up, z - sin * right + cos * along), quat.setFromEuler(euler), size.set(2.2, 1.5, 2.1).multiplyScalar(Math.min(1, Math.hypot(x - eye.x, z - eye.z) / 7))));
            }
            return;
        }
        if (item === "fruit") euler.set(age * 0.21, yaw, 0, "YXZ");
        else if (item === "net") euler.set(0.75 - at.k * 0.75, yaw + age * 0.16, 0, "YXZ");
        else if (item === "reamer") {
            // Point first, along its way until it circles him, then down at him.
            const next = items.where(thing, tick + 2, this.after ??= {});
            way.set(next.x - x, next.y - y, next.z - z).normalize();
            if (at.over) way.lerp(pos.set(0, -1, 0), at.over > 0.85 ? 1 : 0.5).normalize();
            quat.setFromUnitVectors(AHEAD, way).multiply(twirl.setFromAxisAngle(AHEAD, age * 0.5));
            this.put("item-reamer", m4.compose(pos.set(x, y, z), quat, size.setScalar(grown)));
            if (Math.random() < 0.5) this.juice.drop(x, y, z, either() * 1.5, either(), either() * 1.5, 0.04 + Math.random() * 0.05, 3, 0.6);
            return;
        } else {
            const e = 0.8, lying = Math.min(1, Math.max(0, age - thing.span) / 10), sx = (sea.height(x + e, z, time) - sea.height(x - e, z, time)) / (2 * e), sz = (sea.height(x, z + e, time) - sea.height(x, z - e, time)) / (2 * e), angry = thing.drawn ? Math.sin(time * 46) * 0.13 : 0;
            euler.set(sz * lying + (1 - lying) * age * 0.3, yaw + (item === "banana" ? Math.sin(time * 0.7 + thing.id) * 0.5 : 0) + angry, -sx * lying + Math.sin(time * 1.7 + thing.id) * 0.09 + angry, "YXZ");
            this.put("item-" + item, m4.compose(pos.set(x, y + (item === "mine" ? 0.42 : -0.10), z), quat.setFromEuler(euler), size.setScalar(grown * (1 + Math.abs(angry) * 0.6))));
            return;
        }
        const thrown = item === "net" ? 0.35 + at.k * 0.65 : 1;
        this.put("item-" + looksOf(item, items.race), m4.compose(pos.set(x, y, z), quat.setFromEuler(euler), item === "net" ? size.set(grown * thrown, grown * (1.2 - at.k * 0.6), grown * thrown) : size.setScalar(grown)));
    }

    /** What a rider has in his hand, over him and on him. */
    wear(racer, mark, time, seen) {
        const rider = this.view.rider(racer), { food, craft: c } = racer, since = time - mark.at;
        if (!rider?.deke || !rider.root.visible || !this.view.racers.includes(rider) || !seen(rider.root.position.x, rider.root.position.y, rider.root.position.z, 3)) return;
        const { deke } = rider, kind = food.held || food.using, item = looksOf(ITEMS[kind], this.items.race), [wind = 0, shots = 1, gap = 0] = HANDS[food.using] ?? [];
        rider.hold.updateWorldMatrix(true, false);
        deke.root.updateMatrixWorld();
        const { matrixWorld } = deke.root;
        const on = (name, x, y, z, turnX, turnY, turnZ, sx, sy = sx, sz = sx) => this.put(name, m4.multiplyMatrices(matrixWorld, local.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(turnX, turnY, turnZ, "YXZ")), size.set(sx, sy, sz))));
        if (item && c.down <= 0 && !(food.using && food.used >= wind + (shots - 1) * gap)) {
            const [big, , tip, lean, up] = LOOK[item];
            deke.whereabouts(deke.joints.handR, hand);
            on("item-" + item, hand.x, hand.y + up, hand.z + 0.02, tip, item === "seeds" && food.using ? 0 : 0.25, lean, big);
        }
        if (c.netted > 0) { const t = Math.sin(time * 21) * 0.04; on("item-net", 0, 0.42, 0.06, t, time * 0.6, t, 1.02 + t, 2.0 - t * 2, 1.34 + t); }
        if (!mark.item || since > STUCK || c.down > 0) return;
        const fade = clamp01((STUCK - since) * 3);
        deke.whereabouts(deke.joints.head, hand);
        // A crown of his own, a bit too big.
        if (mark.item === "fruit" || mark.item === "tomato") on("worn-" + mark.item, hand.x, hand.y + 0.50, hand.z, 0.1, since * 0.8, Math.sin(time * 9) * 0.10, 1.15 * fade);
        if (mark.item === "seeds") for (let i = 0; i < 8; i++) { const a = scatter(i, 3) * 1.5, h = 0.18 + scatter(i, 9) * 0.22; on("seed", hand.x + Math.sin(a) * 0.36, hand.y + h, hand.z + Math.cos(a) * 0.34, 0.6, a, 0.5 * i, 0.62 * fade); }
    }

    shelve(seen, sea, time, eye) {
        const swarm = this.fixed["item-crate"];
        let n = 0;
        if (!swarm) return;
        for (const { x, z, id, yaw, shown } of this.shelves) {
            if (!shown || Math.hypot(x - eye.x, z - eye.z) > FAR_OFF || !seen(x, 0, z, this.wide * 1.3)) continue;
            const y = sea.height(x, z, time), e = 0.7, sx = (sea.height(x + e, z, time) - sea.height(x - e, z, time)) / (2 * e), sz = (sea.height(x, z + e, time) - sea.height(x, z - e, time)) / (2 * e);
            euler.set(sz * 0.8, yaw + 0.5 + Math.sin(time * 0.8 + id) * 0.6, -sx * 0.8 + Math.sin(time * 1.6 + id) * 0.07, "YXZ");
            const pop = shown < 1 ? shown * (1 + Math.sin(shown * Math.PI) * 0.35) : 1;
            swarm.set(n++, m4.compose(pos.set(x, y - 0.12, z), quat.setFromEuler(euler), size.setScalar(1.35 * pop)));
        }
        swarm.flush(n);
    }

    /** The juicer waits with its cup up, trembles once somebody has pulled the lever, and comes down on whoever is next. */
    press({ x, z, yaw, lever }, sea, time, seen) {
        const { fixed, lever: pulled, slam } = this, calm = this.view.calm, show = seen(x, 3, z, 9) ? 1 : 0;
        const set = (name, matrix) => { if (show) fixed[name].set(0, matrix); fixed[name].flush(show); };
        set("juicer", m4.makeRotationY(yaw).setPosition(x, sea.level, z));
        const down = slam < 0.07 ? slam / 0.07 : slam < 0.16 ? 1 : slam < 0.45 ? 1 - (slam - 0.16) / 0.29 : 0, ready = pulled * (0.55 + (calm ? 0 : Math.sin(time * 38) * 0.045));
        set("juicer-cup", m4.compose(pos.set(x, sea.level + 3.9 - ready - down * 2.6, z), quat.setFromEuler(euler.set(0, yaw + (calm ? 0 : pulled * Math.sin(time * 31) * 0.02), 0, "YXZ")), size.setScalar(1)));
        const y = sea.height(lever.x, lever.z, time);
        set("juicer-base", m4.makeRotationY(yaw).setPosition(lever.x, y - 0.05, lever.z));
        set("juicer-arm", m4.compose(pos.set(lever.x, y + 0.45, lever.z), quat.setFromEuler(euler.set(-0.5 + pulled * 1.4, yaw, 0, "YXZ")), size.setScalar(1.15)));
    }
}
