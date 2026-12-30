import * as THREE from "three/webgpu";
import { attribute, dot, float, instanceIndex, positionLocal, positionWorld, uniformArray, vec3, vec4 } from "three/tsl";
import { ANIMALS, pose } from "../sim/leap.js";
import { Fireworks } from "./fireworks.js";
import { Paints, merge } from "./materials.js";
import { dark, thrown } from "./night.js";

/** Crabs drawn at once, how far off the last ones are, and how near a rider has to come for them to wave. */
const CRABS = 18, FAR = 62, HELLO = 24;
const TAU = Math.PI * 2;
const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler();
const spare = {};

/** What one model is painted with, made once however many courses it turns up on. */
const painted = new WeakMap();

/** Many of one animal in one draw, each bent its own way. Its shape keys are stored with the model, and how far each one is played is a number per animal. */
class Herd {
    constructor(gltf, count, keys) {
        this.count = count;
        const made = painted.get(gltf) ?? this.paint(gltf, count, keys);
        painted.set(gltf, made);
        this.turns = made.turns;
        this.mesh = new THREE.InstancedMesh(made.geometry, made.material, count);
        this.mesh.count = 0;
        this.mesh.visible = false;
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = this.mesh.receiveShadow = true;
    }

    paint(gltf, count, keys) {
        const paints = new Paints(0.16), items = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse(o => { if (o.isMesh) items.push({ geometry: o.geometry, matrix: o.matrixWorld, turn: new THREE.Matrix3().setFromMatrix4(o.matrixWorld), row: paints.add(o.material).row, morphs: o.morphTargetDictionary ?? {} }); });
        const d = new THREE.Vector3();
        const geometry = merge(items, Object.fromEntries(keys.map(name => [name, {
            size: 3,
            fill(out, at, item, i) {
                const morph = item.geometry.morphAttributes.position?.[item.morphs[name]];
                if (morph) d.fromBufferAttribute(morph, i).applyMatrix3(item.turn).toArray(out, at);
            }
        }])));
        // Three rows an animal: how it is turned, and in the last place of each how far one shape key is played.
        const turns = uniformArray(Array.from({ length: count * 3 }, () => new THREE.Vector4())), rows = [0, 1, 2].map(k => turns.element(instanceIndex.mul(3).add(k)));
        const bent = keys.reduce((sum, name, k) => sum.add(attribute(name, "vec3").mul(rows[k].w)), vec3(0));
        const material = paints.material(paints.tables[0]);
        material.positionNode = material.place(positionLocal.add(vec3(...rows.map(row => dot(row.xyz, bent)))));
        // As props are after dark, but these are easier to make out: nobody should miss one.
        const base = material.colorNode.rgb;
        material.emissiveNode = material.emissiveNode.mul(float(1).sub(dark.mul(0.6))).add(base.mul(thrown(positionWorld).mul(0.5).add(dark.mul(0.10))));
        return { geometry, material, turns };
    }

    set(i, matrix, ...weights) {
        this.mesh.setMatrixAt(i, matrix);
        const { elements: e } = matrix, { array } = this.turns;
        for (let k = 0; k < 3; k++) array[i * 3 + k].set(e[k], e[k + 4], e[k + 8], weights[k] ?? 0);
    }

    flush(n) {
        this.mesh.count = n;
        this.mesh.visible = n > 0;
        if (n) this.mesh.instanceMatrix.needsUpdate = true;
    }

    dispose() { this.mesh.dispose(); }
}

/** The files a course's wild ones come from. */
export const wild = course => ["life/crab", course.animal && "life/" + course.animal].filter(Boolean);

/** Crabs on the sand, and what a big combo brings: the course's animal, sparklers and fireworks. What they do is decided in sim/. */
export class Life {
    constructor(view, world, [crab, animal]) {
        Object.assign(this, { view, world, kind: animal ? ANIMALS[world.course.animal] : null });
        this.group = new THREE.Group();
        this.fireworks = new Fireworks();
        this.group.add(this.fireworks.mesh);
        this.moods = new Map();
        /** Whose sparklers are burning, and for how long still. */
        this.shows = [];
        this.above = new Map();
        // Drawn once out of sight at the start, so that nothing has to be readied in the middle of a race.
        this.unseen = 3;
        if (crab) this.group.add((this.crabs = new Herd(crab, CRABS, ["step", "wave", "pinch"])).mesh);
        if (this.kind) this.group.add((this.leapers = new Herd(animal, 24, ["beat", "bend"])).mesh);
    }

    update(dt, race, focus) {
        if (!race) return;
        this.beach(dt, race, focus);
        this.leap(dt, race, focus);
        this.react(dt, race);
        for (const show of this.shows) this.sparkle(show, dt);
        this.shows = this.shows.filter(show => show.left > 0);
        if (this.unseen > 0) {
            this.unseen--;
            m4.makeScale(0, 0, 0).setPosition(focus.x, -40, focus.z);
            for (const herd of [this.crabs, this.leapers]) if (herd) { if (!herd.mesh.visible) { herd.set(0, m4); herd.flush(1); } herd.mesh.castShadow = true; }
            this.fireworks.sparks.pool.add({ x: focus.x, y: -40, z: focus.z, vx: 0, vy: 0, vz: 0, size: 0.001, life: 0.1 });
        }
        this.fireworks.update(dt);
    }

    beach(dt, race, focus) {
        const { crabs: herd, view, moods, world } = this, { crabs } = race, { time } = view;
        if (!herd) return;
        const near = this.near ??= [];
        near.length = 0;
        for (const home of crabs.homes) {
            const away = (home.x - focus.x) ** 2 + (home.z - focus.z) ** 2;
            // At the results one would stand right in front of the picture.
            if (view.party && away < 100) continue;
            if (away < FAR * FAR || crabs.out.has(home.id)) near.push({ home, away });
        }
        near.sort((a, b) => a.away - b.away);
        const shown = Math.min(CRABS, near.length);
        for (let i = 0; i < shown; i++) {
            const { home } = near[i], crab = crabs.at(home), out = crabs.out.get(home.id), beat = home.beat * TAU;
            const { x, z } = crab;
            let { yaw } = crab, close = Infinity, who = null;
            for (const { craft: c } of race.racers) { const d = Math.hypot(c.x - x, c.z - z); if (d < close) { close = d; who = c; } }
            if (!moods.has(home.id)) moods.set(home.id, { wave: 0, pinch: 0, turn: 0, walk: beat });
            const mood = moods.get(home.id), toward = rate => 1 - Math.exp(-dt * rate);
            const busy = out && out.stage !== "home", hello = !busy && close < HELLO && !crab.pace ? 1 : 0;
            mood.wave += ((hello || out?.stage === "proud" ? 1 : 0) - mood.wave) * toward(7);
            // It snaps at the air on the way, holds its claws open, and shuts them on him.
            const snap = !busy ? 0 : out.stage === "after" ? 0.35 + 0.35 * Math.sin(time * 15) : out.stage === "aim" ? -0.45 : out.time < 0.35 ? 1.25 : 0;
            mood.pinch += (snap - mood.pinch) * toward(out?.stage === "proud" ? 40 : 16);
            // Round to whoever it is waving at, as far as a crab's neck goes.
            const off = who && hello ? Math.atan2(Math.sin(Math.atan2(who.x - x, who.z - z) - yaw), Math.cos(Math.atan2(who.x - x, who.z - z) - yaw)) : 0;
            mood.turn += (Math.max(-1.2, Math.min(1.2, off)) - mood.turn) * toward(6);
            yaw += mood.turn;
            const pace = crab.pace * (out ? 1.35 : 1);
            mood.walk += dt * Math.abs(pace) * 24;
            const step = Math.sin(mood.walk) * Math.min(1, Math.abs(pace)), glee = out?.stage === "proud" || hello && who && Math.hypot(who.vx, who.vz) > 8 && close < 13;
            const hop = glee ? Math.abs(Math.sin(time * 9 + beat)) * 0.32 * home.big : Math.abs(step) * 0.05;
            const wave = mood.wave * (0.62 + 0.42 * Math.sin(time * 11 + beat));
            euler.set(-0.05 - mood.wave * 0.07, yaw, -pace * 0.10 + Math.sin(time * 5.5 + beat) * 0.07 * mood.wave + step * 0.04, "YXZ");
            herd.set(i, m4.compose(pos.set(x, world.terrain.height(x, z) + hop, z), quat.setFromEuler(euler), size.setScalar(home.big)), step, wave, mood.pinch);
        }
        herd.flush(shown);
        herd.mesh.castShadow = shown > 0 && near[0].away < 26 * 26;
    }

    leap(dt, race, focus) {
        const { leapers: herd, view, kind, above } = this;
        if (!herd) return;
        let n = 0;
        for (const leap of race.leaps.list) {
            const rider = view.rider(leap.racer), at = rider?.root.visible ? rider.at : leap.racer.craft, t = view.time - leap.start, sin = Math.sin(leap.yaw), cos = Math.cos(leap.yaw);
            // If he is off the water again, up there with him.
            const lift = Math.max(0, Math.min(5, at.y - view.sea.height(at.x, at.z, view.time) - 0.4));
            for (let i = 0; i < kind.many && n < herd.count; i++) {
                const p = pose(kind, leap.side, i, t, spare), key = leap.start + i / 100 + leap.racer.who, was = above.get(key) ?? 0;
                if (!p) { if (was) above.delete(key); continue; }
                const x = at.x + sin * p.along - cos * p.across, z = at.z + cos * p.along + sin * p.across, y = view.sea.height(x, z, view.time) * (1 - 0.6 * p.show) + p.up + lift * p.show;
                euler.set(-p.pitch, leap.yaw - p.yaw, p.roll, "YXZ");
                herd.set(n++, m4.compose(pos.set(x, y, z), quat.setFromEuler(euler), size.setScalar(kind.big)), p.beat, p.bend);
                // Out of the water with a splash, dripping, and back in with a bigger one.
                const up = p.up > -0.25 ? 1 : 0, amount = Math.min(1.5, 0.45 + kind.room * 0.55);
                if (up !== was) {
                    above.set(key, up);
                    view.splash(x, z, up ? amount : amount * 1.25);
                    if (up && i === 0) leap.racer.gazing = { side: leap.side, left: kind.air * 0.85 };
                }
                if (up && !view.calm && dt > 0 && Math.random() < dt * 26 * (1 - p.show * 0.55)) view.spray.burst(x + (Math.random() - 0.5) * kind.room, y - kind.room * 0.3, z + (Math.random() - 0.5) * kind.room, sin * 3, 0.3, cos * 3, 0.45, 0.6, sin * 4, cos * 4);
            }
        }
        // Where a course keeps some, they go round and round just under the top.
        const { school } = this.world.course;
        if (school && Math.hypot(school.x - focus.x, school.z - focus.z) < 90) for (let i = 0; i < school.many && n < herd.count; i++) {
            const r = school.r * (0.35 + 0.65 * (i * 0.618 % 1)), way = i % 3 ? 1 : -1, a = i * 2.4 + way * view.time * 1.5 / r, x = school.x + Math.sin(a) * r, z = school.z + Math.cos(a) * r;
            euler.set(0, a + way * Math.PI / 2, 0, "YXZ");
            herd.set(n++, m4.compose(pos.set(x, view.sea.height(x, z, view.time) - 0.08 + 0.10 * Math.sin(view.time * 0.8 + i), z), quat.setFromEuler(euler), size.setScalar(kind.big)), 0.3 * Math.sin(view.time * 3 + i), Math.sin(view.time * 4 + i));
        }
        herd.flush(n);
    }

    /** What it does to their faces. */
    react(dt, race) {
        for (const racer of race.racers) {
            racer.ouch = Math.max(0, (racer.ouch ?? 0) - dt);
            const g = racer.gazing;
            if (!g) continue;
            g.left -= dt;
            racer.gaze = g.left > 0 ? g.side * -0.62 : undefined;
            racer.cheer = g.left > 0 ? 1 : 0;
            if (g.left <= 0) racer.gazing = null;
        }
    }

    /** Somebody's combo was that good. */
    show(racer, grand) {
        this.shows.push({ racer, left: this.view.calm ? 0.8 : 1.7, due: 0 });
        if (!grand) return;
        const { craft: c } = racer, where = { x: c.x, z: c.z, yaw: Math.atan2(c.vx, c.vz) };
        const all = this.view.calm ? [0] : [-0.34, 0.30, -0.12, 0.42, 0.06];
        all.forEach((aside, i) => this.fireworks.launch(where, 108 + (i % 3) * 14, aside, 0.15 + i * 0.32, 0.58));
    }

    /** Two fountains of gold off the stern. */
    sparkle(show, dt) {
        const { view } = this, rider = view.rider(show.racer), c = show.racer.craft, at = rider?.at ?? c, sin = Math.sin(at.yaw), cos = Math.cos(at.yaw), { pool } = this.fireworks.sparks;
        show.left -= dt;
        show.due += dt * (view.calm ? 35 : 105) * view.quality.spray;
        for (; show.due > 0; show.due--) {
            const side = Math.random() < 0.5 ? -1 : 1, out = Math.random() * 1.5, back = 0.5 + Math.random() * 2.2, k = Math.random();
            pool.add({
                x: at.x - sin * 1.0 - cos * side * 0.55, y: at.y + 0.62, z: at.z - cos * 1.0 + sin * side * 0.55,
                vx: c.vx * 0.93 - sin * back - cos * side * out, vy: Math.max(0, c.vy) * 0.6 + 3.2 + k * 3.6, vz: c.vz * 0.93 - cos * back + sin * side * out,
                size: 0.045 + Math.random() ** 2 * 0.10, life: 0.35 + Math.random() * 0.55, drag: 0.7, fall: 0.75, kind: [0, 0, 5, 1, 0, 5][Math.floor(Math.random() * 6)], spin: Math.random() * 6, turn: 8
            });
        }
    }

    /** Snap: sand flies where it stands. */
    pinched({ racer, x, z }) { racer.ouch = 0.9; this.view.sparks.sand(x, this.world.terrain.height(x, z) + 0.2, z, this.view.calm ? 6 : 16); }

    /** Nothing going on from the race before. */
    clear() {
        this.shows = [];
        this.above.clear();
        this.fireworks.clear();
    }

    dispose() {
        this.crabs?.dispose();
        this.leapers?.dispose();
        this.fireworks.dispose();
    }
}
