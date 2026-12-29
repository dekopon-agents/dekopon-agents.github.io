import * as THREE from "three/webgpu";
import { CRAFT_SCALE, Deke } from "./deke.js";
import { Drip, rolls } from "./emit.js";
import { drape, fuse, own, tint } from "./materials.js";
import { Edge } from "./sheet.js";
import { FAR } from "./stage.js";
import { DOWN } from "../sim/race.js";
import { layers } from "../sim/wardrobe.js";

const KEYS = ["x", "y", "z", "yaw", "pitch", "roll", "lean", "flip", "twist", "barrel"];
const turnBetween = (a, b, f) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
const PIVOT = 0.75, tail = new THREE.Vector3(), level = new THREE.Quaternion(), facing = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const JUICE = new THREE.Color("#ffb45a"), WHITE = new THREE.Color("#ffffff");

/** One rider and craft on screen, eased between simulation ticks. */
export class RacerView {
    constructor(view, who) {
        this.view = view;
        this.who = who;
        /** How many riders are nearer the eye. The view keeps it. */
        this.rank = 0;
        this.root = new THREE.Group();
        this.tilt = new THREE.Group();
        this.spin = new THREE.Group();
        this.spin.position.y = PIVOT;
        this.hold = new THREE.Group();
        this.hold.position.y = -PIVOT;
        this.root.add(this.tilt);
        this.tilt.add(this.spin);
        this.spin.add(this.hold);
        this.reset();
    }

    /** As new for the next race, keeping his clothes and craft. */
    reset() {
        this.was = Object.fromEntries(KEYS.map(k => [k, 0]));
        this.now = { ...this.was };
        this.at = { ...this.was };
        this.emote = this.tails = this.sat = null;
        this.crouch = this.look = this.squash = this.thrown = 0;
        // His own weight on his legs, and what he does about the water ahead.
        this.lift = this.rising = this.brace = this.into = 0;
        this.sunk = 0.26;
        this.slid = 0;
        this.soaked = 0;
        this.burning = 0;
        this.speed = { x: 0, y: 0, z: 0 };
        this.flung = new Drip();
        for (const edge of this.edges ?? []) edge.cut();
        // Port, starboard, and the two halves of the jet.
        this.edges = this.view.spray ? Array.from({ length: 4 }, () => new Edge(this.view.spray.sheets, this)) : [];
        this.above = this.slap = this.dive = 0;
        // How far he has been thrown forward in the saddle, and how much of a standing start is left in him.
        this.heave = this.heaving = this.stood = 0;
        this.root.visible = true;
        this.root.scale.setScalar(this.here = 1);
        this.deke?.reset();
        return this;
    }

    /** What is only his goes; models stay loaded. */
    dispose() {
        this.root.removeFromParent();
        this.deke?.dispose();
        this.unmount();
    }

    unmount() {
        this.craft?.removeFromParent();
        this.craft?.traverse(o => { if (o.isMesh) o.dispose(); });
        for (const m of this.paint ?? []) m.dispose();
    }

    seat(body) {
        this.deke?.dispose();
        this.deke = new Deke(body);
        this.hold.add(this.deke.root);
    }

    mount(gltf, colors) {
        this.unmount();
        this.craft = fuse(gltf).scene.clone();
        this.craft.scale.setScalar(CRAFT_SCALE);
        this.paint = own(this.craft);
        tint(this.paint, colors);
        this.hold.add(this.craft);
    }

    /** Load everything an outfit needs without showing it yet. */
    async fetch(outfit) {
        const { stage } = this.view, { pieces } = layers(outfit);
        const [body, craft, ...clothes] = await Promise.all([stage.model("deke"), stage.model("craft/" + outfit.craft), ...pieces.map(p => stage.model("wear/" + p.id))]);
        return { body, craft, clothes: pieces.map((p, i) => ({ ...p, gltf: clothes[i] })) };
    }

    apply(outfit, { body, craft, clothes }) {
        const { tints } = outfit;
        if (!this.deke) this.seat(drape(body, 0.024));
        tint(this.deke.skin, tints.body);
        this.deke.sprout(layers(outfit).leaf);
        for (const slot of [...this.deke.worn.keys()]) if (!clothes.some(p => p.slot === slot)) this.deke.wear(slot, null);
        // Clothes that leave him bare bring their own skin.
        for (const { slot, id, tint: from, gltf } of clothes) this.deke.wear(slot, gltf, id, { ...tints[from], peel: tints.body?.peel });
        if (this.riding !== outfit.craft) {
            this.riding = outfit.craft;
            this.mount(craft);
        }
        tint(this.paint, tints.craft);
        this.shadeless = this.dressed = null;
        this.faint = false;
    }

    async wear(outfit) {
        this.apply(outfit, await this.fetch(outfit));
        this.dressed = JSON.stringify(outfit);
    }

    /** Out in the distance behind four others nobody misses his shadow, which costs as much to draw as he does. */
    plain(on) {
        if (this.shadeless === on) return;
        this.shadeless = on;
        this.root.traverse(o => { if (o.isMesh) o.castShadow = !on && (o.userData.shade ??= o.castShadow); });
    }

    /** Remember where the last tick left him. */
    snapshot(c) {
        Object.assign(this.was, this.now);
        for (const k of KEYS) this.now[k] = c[k];
    }

    /** Skip easing after a teleport. */
    jump(c) { for (const k of KEYS) this.was[k] = this.now[k] = c[k]; }

    /** He was put back on the course: what he was throwing falls where it was, and he never came up out of that hole. */
    settle() {
        for (const edge of this.edges) edge.cut();
        this.lift = this.rising = this.brace = this.into = this.slap = this.dive = this.heave = this.heaving = 0;
    }

    play(emote, length = 1.6) { this.emote = { name: emote, time: 0, length }; }

    update(dt, f, racer, t) {
        const { was, now, at, view, deke } = this, c = racer.craft, { own } = view;
        const toward = rate => 1 - Math.exp(-dt * rate);
        for (const k of KEYS) at[k] = k === "yaw" || k === "flip" || k === "twist" || k === "barrel" ? turnBetween(was[k], now[k], f) : was[k] + (now[k] - was[k]) * f;
        if (Math.hypot(now.x - was.x, now.z - was.z) > 4) { at.x = now.x; at.z = now.z; at.y = now.y; at.yaw = now.yaw; }
        // Hulls sit in the water at rest and ride up onto it with speed.
        this.sunk += ((c.flying || c.down > 0 ? 0.05 : 0.26 - Math.min(0.19, Math.hypot(c.vx, c.vz) * 0.015)) - this.sunk) * Math.min(1, dt * 6);
        this.root.position.set(at.x, at.y - this.sunk, at.z);
        this.tilt.rotation.set(-at.pitch, at.yaw, at.roll + at.lean, "YXZ");
        this.spin.rotation.set(at.flip, -at.twist, at.barrel, "YXZ");
        const speed = Math.hypot(c.vx, c.vz);
        const ax = (c.vx - this.speed.x) / Math.max(dt, 0.004), ay = (c.vy - this.speed.y) / Math.max(dt, 0.004), az = (c.vz - this.speed.z) / Math.max(dt, 0.004);
        this.balance(dt, c, at, c.vy - this.speed.y);
        this.speed.x = c.vx; this.speed.y = c.vy; this.speed.z = c.vz;
        const sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
        const ahead = ax * sin + az * cos, side = ax * cos - az * sin;

        // He tucks for boost, stands off a launch and folds into a landing.
        const tuck = c.trick ? 0.75 : c.flying ? 0.05 : 0.14 + (c.boosting || c.rush ? 0.5 : 0) + c.landing * 0.9 + Math.min(0.25, speed / 90);
        this.crouch += (tuck - this.crouch) * toward(c.landing > 0.5 ? 26 : 9);
        this.look += ((racer.gaze ?? (c.steer ?? 0) * -0.42) - this.look) * Math.min(1, dt * 7);
        this.squash += (c.landing - this.squash) * toward(20);
        const s = this.squash * 0.13;
        this.hold.scale.set(1 + s * 0.6, 1 - s, 1 + s * 0.6);
        if (this.emote) {
            this.emote.time += dt;
            if (this.emote.time > this.emote.length || c.down > 0) this.emote = null;
        }
        if (c.trick?.name === "mustache-twirl" && !this.emote) this.play("mustache-twirl", 1.1);
        const e = this.emote;
        const ease = e ? Math.min(1, e.time * 6, (e.length - e.time) * 6) : 0;
        if (c.down > 0) this.fall(dt, c, t);
        else {
            if (this.thrown) { this.thrown = 0; this.sat = null; deke.root.position.set(0, 0, 0); deke.root.rotation.set(0, 0, 0); this.squash = 0.7; }
            deke.ride({ crouch: this.crouch, lift: this.lift, into: this.into + this.heave * 1.5, roll: at.roll, lean: at.lean + (c.steer ?? 0) * 0.15, pitch: at.pitch * 0.6 + this.heave * 0.9, look: this.look, nod: (c.flying ? this.brace * 0.22 - 0.10 : 0) + this.heave * 0.5, emote: e?.name, ease, time: t });
            deke.flutter(Math.min(dt, 0.05), clamp(side * 1.1, 45), clamp(-ahead * 1.3 - speed * 1.5 - (c.boosting ? 16 : 0) + ay * 0.5, 62), t, e?.name === "leaf-spin" ? e.time * 14 : 0, Math.min(1, speed / 24) * (c.boosting || c.rush ? 1.35 : 0.8));
        }
        if (!this.sat) deke.face(c.down > 0 || c.spinout > 0 || c.whirl > 0 || own.sat && Math.hypot(at.x - own.sat.x, at.z - own.sat.z) < 24 || racer.ouch > 0 ? "oh" : c.flying && c.air > 0.25 || c.boosting || e || racer.cheer > 0 ? "laugh" : "smile");
        this.press(dt, c, at, speed, sin, cos);
        this.wet(dt, c, at, speed, sin, cos, racer);
        // The sand that came up with him takes a while to rinse off.
        this.drench(dt, c, at);
        if (this === own) deke.cake(this.sat ? 1 : Math.max(0, (deke.caked ?? 0) - dt * 0.4));
        const { x, z } = own.root.position;
        const away = Math.hypot(at.x - x, at.z - z);
        this.recede(away > 22 ? 2 : away > 9 ? 1 : 0);
    }

    /** A fall soaks him through and every deep landing or carve wets him a little. The wind dries him, and until then drops fly off his leaf. */
    drench(dt, c, at) {
        const { view, wash } = this, wet = view.world.depth(at.x, at.z) > 0.4;
        if (c.down > 0) this.soaked = wet && this.toss?.landed ? 1 : this.soaked;
        else this.soaked = Math.max(0, Math.min(1, this.soaked + (c.deep > 0.15 && wet ? dt * 1.6 * c.deep : 0) + (c.churn ?? 0) * dt * 0.25 - dt * 0.075));
        this.deke.soak(Math.round(this.soaked * 24) / 24);
        if (this.soaked < 0.12 || c.down > 0 || !wash || !view.near(at.x, at.z)) return;
        const { spray } = view, high = this.root.position.y + 1.72, sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
        spray.turn(this.rank);
        for (let n = rolls(this.soaked * (view.calm ? 0.4 : 1), dt * 60 * 1.2 * spray.scale); n > 0; n--) spray.drip(1, at.x - sin * 0.25, high, at.z - cos * 0.25, [c.vx * 0.72, 0.9, c.vz * 0.72], c.vx * 0.72, c.vz * 0.72, 0.16);
    }

    /** His weight rides on his legs: he stands to meet a landing, folds with it, comes up a little late, and gives with the chop. jolt is how much the hull's fall or rise just changed. */
    balance(dt, c, at, jolt) {
        const { sea, time } = this.view, falling = -c.vy, above = this.wash?.above ?? 1, calm = !c.flying && c.down <= 0;
        const soon = c.flying && !c.trick && falling > 1.5 ? Math.max(0, Math.min(1, (0.5 - Math.max(0, above) / falling) / 0.3)) : 0;
        this.brace += (soon - this.brace) * (1 - Math.exp(-dt * 14));
        if (dt > 0) this.rising -= clamp(jolt, 9) * 0.26;
        const goal = c.flying ? 0.035 + this.brace * 0.055 : 0;
        for (let left = dt; left > 0; left -= 0.012) {
            const h = Math.min(left, 0.012);
            this.rising += ((goal - this.lift) * 150 - this.rising * 11) * h;
            this.lift += this.rising * h;
            this.heaving -= (this.heave * 90 + this.heaving * 7) * h;
            this.heave += this.heaving * h;
        }
        this.heave = clamp(this.heave, 0.8);
        if (Math.abs(this.lift) > 0.13) { this.lift = clamp(this.lift, 0.13); this.rising *= 0.5; }
        // He leans at a wave before it gets there.
        const x = at.x + Math.sin(at.yaw) * 2.4, z = at.z + Math.cos(at.yaw) * 2.4;
        const wave = calm ? clamp((sea.height(x, z, time) - sea.height(at.x, at.z, time)) / 2.4, 0.5) : 0;
        this.into += (wave * 1.3 - this.into) * (1 - Math.exp(-dt * 7));
    }

    /** A wave stops the hull and not him: over the bars he goes, and back. The bow throws up what it ran into. */
    lurch(force, c) {
        const { view } = this, { spray } = view, near = view.near(c.x, c.z), calm = view.calm ? 0.45 : 1;
        this.heaving += force * 9.5 * calm;
        if (!near) return;
        spray.turn(this.rank);
        const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), cx = c.vx * 0.95, cz = c.vz * 0.95, up = (1.8 + force * 4.2) * (view.calm ? 0.6 : 1), out = 1.4 + force * 2.2;
        const rows = Array.from({ length: 11 }, (_, i) => {
            const a = (i / 10 - 0.5) * 2.7, along = Math.cos(a) * 1.05, right = Math.sin(a) * 0.5, high = up * (0.7 + Math.cos(a) * 0.3 + Math.random() * 0.25);
            const push = f => [cx + (sin * Math.cos(a) * 0.5 - cos * Math.sin(a)) * out * f, high * f, cz + (cos * Math.cos(a) * 0.5 + sin * Math.sin(a)) * out * f];
            return { x: c.x + sin * along - cos * right, z: c.z + cos * along + sin * right, foot: push(0.2), tip: push(1), thick: [0, 0.5][Math.min(i, 10 - i)] ?? 0.7 };
        });
        spray.sheets.burst(rows, this);
        for (const row of rows) spray.drip(Math.round(10 * force * near * spray.scale * calm), row.x, view.sea.height(c.x, c.z, view.time) + 0.1, row.z, row.tip, cx, cz, 0.14);
    }

    /** Contact shading goes first with distance, then the shadow: each is another draw of everything. */
    recede(off) {
        if (off === this.off) return;
        this.off = off;
        this.root.traverse(o => {
            if (!o.isMesh) return;
            o.layers.set(off ? FAR : 0);
            o.castShadow = off < 2 && !o.material.transparent;
        });
    }

    /** Standing on the turntable, or sat on his craft beside it. */
    show(dt, t, onCraft) {
        const e = this.emote;
        if (e) { e.time += dt; if (e.time > e.length) this.emote = null; }
        const ease = e ? Math.min(1, e.time * 6, (e.length - e.time) * 6) : 0;
        this.craft.visible = Boolean(onCraft);
        if (onCraft) this.deke.ride({ emote: e?.name, ease, time: t }); else this.deke.stand({ emote: e?.name, ease, time: t });
        this.deke.flutter(Math.min(dt, 0.05), 0, 0, t, e?.name === "leaf-spin" ? e.time * 14 : 0);
        this.deke.face(e ? "laugh" : "smile");
    }

    fade(opacity) {
        this.root.traverse(o => {
            if (!o.isMesh) return;
            o.castShadow = false;
            for (const m of [o.material].flat()) { m.transparent = true; m.opacity = opacity; m.depthWrite = true; }
        });
        this.faint = true;
    }

    /** A friend nobody has heard from for long shrinks away, and is back as he came. Making him see-through would have every shader on him made again, in the middle of the race. */
    away(on) {
        const here = this.here = Math.max(0, Math.min(1, (this.here ?? 1) + (on ? -0.05 : 0.05)));
        this.root.visible = here > 0;
        this.root.scale.setScalar(Math.max(0.01, here));
    }

    /** Follow a recorded run. */
    drift(dt, ghost, race) {
        const p = ghost.at(race.time, this.at);
        this.root.visible = race.time > 0 && race.time < ghost.length;
        this.root.position.set(p.x, p.y, p.z);
        this.tilt.rotation.set(-p.pitch, p.yaw, p.roll + p.lean, "YXZ");
        this.spin.rotation.set(p.flip, -p.twist, p.barrel, "YXZ");
        this.deke.ride({ crouch: 0.15, lean: p.lean, pitch: p.pitch * 0.6, time: race.time });
        this.deke.flutter(Math.min(dt, 0.05), 0, -14, race.time);
    }

    /** Off he goes: a comic arc, then sitting where he lands until the craft comes back. */
    fall(dt, c, t) {
        const { deke, view } = this, { sandy } = c;
        if (!this.thrown) {
            this.toss = sandy ? { x: 0.5, y: 0.6, z: 0.5, vx: 2.0, vy: 3.2, vz: 3.2 } : { x: 0, y: 0.7, z: 0, vx: (Math.random() - 0.5) * 2, vy: 6.4, vz: 3.2 };
            this.thrown = 1;
        }
        const s = this.toss, f = Math.max(0, 1 - c.down / (c.fell ?? DOWN)), { root } = this;
        s.vy -= 15 * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        const sin = Math.sin(root.rotation.y + this.at.yaw), cos = Math.cos(root.rotation.y + this.at.yaw);
        // Once sat in the sand he stays put, whatever his craft does.
        if (s.spot) {
            this.sat = this === view.own ? s.spot : null;
            deke.sprawl(1, t, true);
            deke.face("laugh");
            this.hold.updateWorldMatrix(true, false);
            deke.root.position.copy(this.hold.worldToLocal(tail.set(s.spot.x, s.spot.y - 0.10, s.spot.z)));
            deke.root.quaternion.copy(this.hold.getWorldQuaternion(level)).invert().multiply(facing.setFromAxisAngle(UP, s.spot.yaw));
            return;
        }
        const x = root.position.x + sin * s.z + cos * s.x, z = root.position.z + cos * s.z - sin * s.x;
        const ground = sandy ? view.world.surface(x, z, t) - root.position.y : 0;
        const flying = s.y > ground + 0.02 && f < 0.85;
        if (!flying) {
            if (!s.landed) {
                s.landed = true;
                if (sandy) { s.spot = { x, y: root.position.y + ground, z, yaw: Math.atan2(view.sky.sunward.x, view.sky.sunward.z) + 0.45 }; view.crumble(x, s.spot.y, z, s.spot.yaw); } else view.splash(root.position.x, root.position.z, 1.3);
            }
            s.y = ground - (sandy ? 0 : 0.12); s.vx *= sandy ? 0 : 0.8; s.vz *= sandy ? 0 : 0.8; s.vy = 0;
        }
        deke.sprawl(flying ? 0 : 1, t, sandy);
        deke.root.position.set(s.x, s.y, s.z);
        deke.root.rotation.set(flying ? f * 9 : 0, 0.5, 0);
    }

    /**
     * What his hull does to the water: a dent under it, a ridge off each side, the jet boiling up behind and the rim of a landing.
     * this.wash says how they met, for anything else that comes from there: the sea's height, how far the hull is above it,
     * how deep it is in a landing and how fast it is still going down.
     */
    press(dt, c, at, speed, sin, cos) {
        const { wake, sea, time } = this.view, level = sea.height(at.x, at.z, time), above = this.root.position.y - level;
        // Over a ramp or a rock just under the surface there is hardly any water to move.
        const room = Math.min(1, this.view.world.room(at.x, at.z, time) * 2), wet = Math.min(1 - c.shallow, room);
        const wash = this.wash = { level, above, wet, deep: c.deep, sinking: 0 };
        // On sand, a ramp or in the air he leaves the water alone, but low over it he presses on it just before he hits.
        if (c.down > 0 || above > 0.35 || !room) return;
        const e = 0.6, height = (along, right) => sea.height(at.x + sin * along - cos * right, at.z + cos * along + sin * right, time);
        const climb = (height(e, 0) - height(-e, 0)) / (2 * e), bank = (height(0, e) - height(0, -e)) / (2 * e), lean = at.roll + at.lean;
        const power = Math.min(1, speed / 20), heavy = 1.3 * this.big * (c.boosting ? 1.35 : 1);
        // Under way he planes in a hollow of his own; at rest the sea stands a hand's breadth up his sides.
        const rise = Math.tan(clamp(at.pitch, 0.7)) - climb;
        wake.hull(at.x, at.z, sin, cos, above + 0.02 + Math.max(0, 1 - speed / 12) * 0.22, rise, -Math.tan(clamp(lean, 0.7)) - bank, 0.05 + power * 0.13);
        if (c.flying) return;
        this.fringe(dt, at, speed, sin, cos, above, rise, wet, power);
        if (c.plunge > 0.05) wash.sinking = Math.max(0, (sea.height(at.x, at.z, time + 0.03) - level) / 0.03 + (c.vx * sin + c.vz * cos) * climb - c.vy);
        // A slow frame is drawn as the ticks it is made of, or the wake would come out in beads.
        const ticks = dt * 60, steps = Math.max(1, Math.round(ticks)), n = ticks / steps, airy = room * n;
        for (let i = 0; i < steps; i++) {
            const x = at.x - c.vx * dt * i / steps, z = at.z - c.vz * dt * i / steps;
            const put = (along, right, radius, foam, more) => wake.stamp(x + sin * along - cos * right, z + cos * along + sin * right, radius, foam * airy, more);
            if (speed > 1.5) {
                // Water pushed aside climbs the hull and rolls off as the arms of the wake, higher on the outside of a turn.
                for (const s of [-1, 1]) {
                    // Never quite even, or the arms would be ruled across the sea.
                    const t = time - dt * i / steps, outer = (1 + Math.max(0, -lean * s) * 2.2) * (1 - Math.min(0.85, Math.max(0, lean * s) * 2)) * (1 + 0.45 * Math.sin(t * 23 + s) + 0.35 * Math.sin(t * 41 - s * 2));
                    put(0.35, s * 0.56, 0.34, 0.05 * power, { push: (0.55 + power * 0.95) * heavy * outer * wet * n, lift: 0.024 * power * heavy * outer * wet * n });
                    put(-0.75, s * 0.61, 0.30, (0.04 + power * 0.10) * outer, { push: 0.45 * power * heavy * outer * wet * n });
                }
                // Air and water from the jet come up in lumps a little way behind the nozzle.
                // Until he gets going it all comes up in one place, so there is less of it.
                const thrust = c.throttle * (c.boosting || c.rush ? 1.4 : 0.65) * (0.35 + 0.65 * Math.min(1, speed / 9));
                put(-1.15, 0, 0.40, 0.17 * power, { air: (0.14 + thrust * 0.30) * airy });
                // Of the riders further off there is one lump to see.
                for (let k = this.rank < 4 ? 0 : 2; k < 3; k++) put(-1.45 - Math.random() * 1.7, either() * 0.34, 0.22 + Math.random() * 0.22, thrust * 0.18,
                    { push: (0.8 + either() * 2.0) * thrust * wet * n, air: 0.13 * thrust * airy, lift: (0.045 + either() * 0.05) * thrust * wet * n });
            } else put(0, 0, 1.0, 0.012, { push: Math.sin(time * 5.1) * 0.05 * wet * n });
            if (wash.sinking > 0.5) {
                // The hole's rim stands up all round while he goes down.
                const force = Math.min(1.4, wash.sinking / 7);
                put(0, 0, 1.45 + c.deep * 0.5, 0.12 * force, { push: 1.25 * force * airy, air: 0.16 * force * airy, ring: 1 });
            }
        }
    }

    /** How big this race's water makes the splashes and the wakes. */
    get splash() { return this.view.riding?.water?.splash ?? 1; }
    get big() { return this.view.riding?.water?.wash ?? 1; }

    /** Froth along the waterline, shorter by whichever end he has lifted clear. */
    fringe(dt, at, speed, sin, cos, above, rise, wet, power) {
        const { froth, camera: { position: eye } } = this.view, deep = Math.max(0.03, -above);
        // The pattern goes by no faster than the eye can follow.
        this.slid += Math.min(speed, 5) * dt;
        if (this.faint || Math.hypot(at.x - eye.x, at.z - eye.z) > 65) return;
        const bow = rise > 0.01 ? Math.min(0.75, Math.max(0.05, deep / rise)) : 0.75, stern = rise < -0.01 ? Math.min(0.76, Math.max(0.3, deep / -rise)) : 0.76, mid = (bow - stern) / 2;
        froth.ring(at.x + sin * mid, at.z + cos * mid, at.yaw, { a: 0.43 - power * 0.04, b: (bow + stern) / 2 - 0.03, square: 0.77 }, { wide: 0.34 + power * 0.10, strong: wet, seed: this.seed ??= Math.random(), slid: this.slid });
    }

    /** Spray in the air. */
    wet(dt, c, at, speed, sin, cos, racer) {
        const { spray } = this.view;
        spray.turn(this.rank);
        const ticks = dt * 60;
        if (c.flying && (c.flip || c.twist || c.barrel) && this.view.world.depth(at.x, at.z) > 0.4 && this.view.near(at.x, at.z) > 0.3) {
            // A spin throws a ring of water off the stern.
            const steps = this.flung.due(ticks * 3), last = this.tails ?? [];
            if (steps) {
                this.spin.updateWorldMatrix(true, false);
                this.tails = [-1, 1].map((s, i) => {
                    tail.set(0.34 * s, 0.12 - PIVOT, -1.05).applyMatrix4(this.spin.matrixWorld);
                    const now = [tail.x - at.x, tail.y - at.y, tail.z - at.z], from = last[i] ?? now;
                    const along = (j, k) => from[j] + (now[j] - from[j]) * k / steps;
                    for (let k = 1; k <= steps; k++) spray.trail([at.x, at.y, at.z], [0, 1, 2].map(j => along(j, k)), now.map((v, j) => (v - from[j]) / steps), [c.vx * 0.93, c.vy * 0.93, c.vz * 0.93]);
                    return now;
                });
            }
        } else this.tails = null;
        this.throwOff(dt, c, at, speed, sin, cos, ticks);
        if (racer === this.view.star) spray.tint.value.lerp(c.boosting ? JUICE : WHITE, Math.min(1, dt * 6));
    }

    /** Sheets off both sides of the hull and up behind it, on boost or from a standing start. They start where hull and water meet and keep most of his speed. */
    throwOff(dt, c, at, speed, sin, cos, ticks) {
        const { view, wash } = this, { spray } = view, near = view.near(at.x, at.z), power = Math.min(1, speed / 20), { wet } = wash;
        const dip = this.above - wash.above;
        this.above = wash.above;
        // The jet has nothing to push against but water until he gets going, so all of it goes up.
        this.stood = speed < 3 ? 1 : Math.max(0, this.stood - dt * 0.5);
        const tail = c.vx * sin + c.vz * cos < -0.5 ? 0 : c.throttle * (0.62 + 0.38 * this.stood) * (c.boosting ? 1.3 : 1), slow = speed < 4;
        if (c.flying || c.down > 0 || wash.above > 0.35 || slow && tail < 0.05 || wet < 0.1 || !near) {
            for (const edge of this.edges) edge.cut();
            return;
        }
        // Further off, half the lines do.
        for (const edge of this.edges) edge.beat = near < 1 || this.rank > 3 ? 2 : 1;
        // A hull that slaps into a wave throws more.
        this.slap = Math.max(Math.min(1, Math.max(0, dip / Math.max(dt, 0.004) - 0.5) / 2.5), this.slap - dt * 3.5);
        const calm = view.calm ? 0.6 : 1, splash = this.splash, lean = at.roll + at.lean, sinking = Math.min(1.3, wash.sinking / 7), t = view.time;
        const spot = (along, right) => [at.x + sin * along - cos * right, at.z + cos * along + sin * right];
        const flung = (ahead, right, up, carry) => [c.vx * carry + sin * ahead - cos * right, up, c.vz * carry + cos * ahead + sin * right];
        for (const [i, s] of [-1, 1].entries()) {
            if (slow) { this.edges[i].cut(); continue; }
            // The outside of a turn digs in, further back the harder it is, and throws a tall one.
            const carve = Math.min(1, Math.max(0, -lean * s) * 2.1) * power, inner = Math.min(1, Math.max(0, lean * s) * 2);
            const gust = 1 + 0.16 * Math.sin(t * 19 + s) + 0.12 * Math.sin(t * 31 - s * 2);
            const out = (1.1 + power * 1.3 + carve * 3.0 + sinking * 3.2) * gust * splash ** 0.5, up = (0.8 + power * 1.0 + carve * 6.2 + this.slap * 1.4 + sinking * 2.8) * (1 - inner * 0.6) * gust * calm * splash ** 0.5;
            const along = 0.42 - carve * 0.6, [x, z] = spot(along, s * (0.38 + carve * 0.05)), carry = 0.82 + carve * 0.05;
            const tip = flung(0, s * out, up, carry);
            this.edges[i].put(dt, x, z, flung(0, s * out * 0.25, 0.1, carry), tip, (0.52 + power * 0.14 + carve * 0.20 + this.slap * 0.1 + sinking * 0.1 - inner * 0.35) * wet);
            for (let n = rolls((0.35 * power + carve * 0.6 + this.slap * 0.4) * near * calm, ticks * (3 + carve * 5) * spray.scale); n > 0; n--) spray.drip(1, x, wash.level + 0.05, z, tip, c.vx * carry, c.vz * carry);
        }
        // The rooster tail: one thin jet straight up out of the stern, higher the more throttle he gives, that arcs back over the camera and falls where he was.
        for (const [i, s] of [-1, 1].entries()) {
            const edge = this.edges[2 + i];
            if (tail < 0.05) { edge.cut(); continue; }
            const [x, z] = spot(-1.05, s * 0.05), up = (3.2 + 6.6 * tail) * (1 + 0.08 * Math.sin(t * 23 + s * 2)) * calm * splash ** 0.4, carry = 0.68 - 0.3 * power * (1 - this.stood), tip = flung(-0.4, s * 0.22, up, carry);
            edge.put(dt, x, z, flung(-0.4, 0, up * 0.35, carry), tip, (0.34 + 0.26 * tail) * wet);
            // Thinner once he is under way, so that he can see past it where he is going.
            spray.jet(rolls((0.22 + 0.4 * this.stood) * near * wet, ticks * spray.scale), x, wash.level + 0.1, z, up, tip[0], tip[2]);
        }
        // Juice out of the nozzle while a slice burns, most as it is squeezed.
        this.burning = c.boosting ? this.burning + dt : 0;
        if (c.boosting && !view.calm) {
            const [x, z] = spot(-1.1, 0), many = rolls(this.burning < 0.2 ? 8 : 1, ticks * near);
            view.sparks.juice(x, wash.level + 0.35, z, c.vx * 0.86 - sin * 2, 3.2, c.vz * 0.86 - cos * 2, many);
        }
        // Once he is mostly up again the hole closes behind him and spits.
        if (c.deep > this.dive) this.dive = c.deep;
        else if (this.dive && c.deep < this.dive * 0.5) {
            if (this.dive > 0.25) this.spit(c, spot, this.dive * calm, near);
            this.dive = 0;
        }
    }

    /** The hole he made closes behind him and a jet stands up out of it. */
    spit(c, spot, dive, near) {
        const { spray, wake } = this.view, [x, z] = spot(-1.35, 0), carry = 0.8, up = 1.6 + dive * 3.4, cx = c.vx * carry, cz = c.vz * carry;
        const ring = Array.from({ length: 9 }, (_, i) => {
            const a = i / 8 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a), high = up * (0.8 + Math.random() * 0.35);
            return { x: x + sx * 0.10, z: z + sz * 0.10, foot: [cx + sx * 0.3, high * 0.3, cz + sz * 0.3], tip: [cx + sx * 0.75, high, cz + sz * 0.75], thick: 0.8 };
        });
        spray.sheets.burst(ring, this);
        spray.drip(Math.round(26 * near * dive), x, this.wash.level + 0.1, z, [cx, up * 1.15, cz], cx, cz, 0.16);
        wake.stamp(x, z, 0.8, 0.5, { push: 1.8 * dive, air: 0.6 * dive });
    }

    /** He comes down: a sheet out to each side the length of the hull, going along with him, lower and wider the flatter he hit. */
    hit({ hit, grade = 1 }, c) {
        const { view } = this, { spray } = view, near = view.near(c.x, c.z) * (this.rank < 4 ? 1 : 0.4), y = view.sea.height(c.x, c.z, view.time), wet = Math.min(1 - c.shallow, view.world.room(c.x, c.z, view.time) * 2);
        if (!near) return;
        view.knock(c.x, c.z, Math.min(2.6, 0.4 + hit * 0.17) * this.splash);
        if (wet < 0.1) return;
        spray.turn(this.rank);
        const force = Math.min(1.7, Math.max(0.12, (hit - 2) / 7.5)) * (view.calm ? 0.6 : 1) * wet * this.splash ** 0.6, flat = 1 - grade;
        const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), carry = 0.92, cx = c.vx * carry, cz = c.vz * carry;
        const out = 1.6 + force * (3.0 + flat * 1.4), up = 1.0 + force * (3.1 - flat * 0.9);
        for (const s of [-1, 1]) {
            const rows = Array.from({ length: 10 }, (_, i) => {
                const k = i / 9, along = 0.95 - k * 1.95, full = Math.sin((0.05 + k * 0.90) * Math.PI) ** 0.7 * (0.75 + Math.random() * 0.45), right = s * 0.40 * Math.min(1, (1.15 - along) * 1.6);
                const x = c.x + sin * along - cos * right, z = c.z + cos * along + sin * right, fan = (0.5 - k) * 2.2 * force;
                const push = f => [cx - cos * s * out * f + sin * fan * f, up * full * f, cz + sin * s * out * f + cos * fan * f];
                return { x, z, foot: push(0.2), tip: push(1), thick: [0, 0.5][Math.min(i, 9 - i)] ?? (0.62 + force * 0.16) * wet };
            });
            spray.sheets.burst(rows, this);
            for (const row of rows) spray.drip(Math.round(14 * force * near * spray.scale), row.x, y + 0.05, row.z, row.tip, cx, cz, 0.12);
        }
        // A big one throws a crown up all round, slower than he is, so that it stands behind him.
        if (force < 0.6) return;
        const slow = 0.55, high = 2.4 + force * 3.2, ring = Array.from({ length: 13 }, (_, i) => {
            const a = i / 12 * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a), tall = high * (0.75 + Math.random() * 0.4), wide = 1.4 + force * 1.8;
            return { x: c.x + sx * 0.7, z: c.z + sz * 0.7, foot: [c.vx * slow + sx * wide * 0.3, tall * 0.25, c.vz * slow + sz * wide * 0.3], tip: [c.vx * slow + sx * wide, tall, c.vz * slow + sz * wide], thick: 0.75 };
        });
        spray.sheets.burst(ring, this);
    }
}

const either = () => Math.random() * 2 - 1;
const clamp = (v, m) => Math.max(-m, Math.min(m, v));
