import * as THREE from "three/webgpu";
import { CRAFT_SCALE, Deke } from "./deke.js";
import { Drip, rolls } from "./emit.js";
import { drape, fuse, own, tint } from "./materials.js";
import { FAR } from "./stage.js";
import { DOWN } from "../sim/race.js";
import { layers } from "../sim/wardrobe.js";

const KEYS = ["x", "y", "z", "yaw", "pitch", "roll", "lean", "flip", "twist", "barrel"];
const turnBetween = (a, b, f) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
const PIVOT = 0.75, tail = new THREE.Vector3(), level = new THREE.Quaternion(), facing = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const HOT = new THREE.Color("#ffeeb0"), WHITE = new THREE.Color("#ffffff");

/** One rider and craft on screen, eased between simulation ticks. */
export class RacerView {
    constructor(view, who) {
        this.view = view;
        this.who = who;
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
        this.sunk = 0.17;
        this.speed = { x: 0, y: 0, z: 0 };
        this.flung = new Drip();
        this.root.visible = true;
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
        for (const { slot, id, tint: from, gltf } of clothes) this.deke.wear(slot, gltf, id, from ? tints[from] : undefined);
        if (this.riding !== outfit.craft) {
            this.riding = outfit.craft;
            this.mount(craft);
        }
        tint(this.paint, tints.craft);
    }

    async wear(outfit) { this.apply(outfit, await this.fetch(outfit)); }

    /** Remember where the last tick left him. */
    snapshot(c) {
        Object.assign(this.was, this.now);
        for (const k of KEYS) this.now[k] = c[k];
    }

    /** Skip easing after a teleport. */
    jump(c) { for (const k of KEYS) this.was[k] = this.now[k] = c[k]; }

    play(emote, length = 1.6) { this.emote = { name: emote, time: 0, length }; }

    update(dt, f, racer, t) {
        const { was, now, at, view, deke } = this, c = racer.craft, [first] = view.racers;
        for (const k of KEYS) at[k] = k === "yaw" || k === "flip" || k === "twist" || k === "barrel" ? turnBetween(was[k], now[k], f) : was[k] + (now[k] - was[k]) * f;
        if (Math.hypot(now.x - was.x, now.z - was.z) > 4) { at.x = now.x; at.z = now.z; at.y = now.y; at.yaw = now.yaw; }
        // Hulls sit in the water at rest and ride up onto it with speed.
        this.sunk += ((c.flying || c.down > 0 ? 0.05 : 0.17 - Math.min(0.10, Math.hypot(c.vx, c.vz) * 0.008)) - this.sunk) * Math.min(1, dt * 6);
        this.root.position.set(at.x, at.y - this.sunk, at.z);
        this.tilt.rotation.set(-at.pitch, at.yaw, at.roll + at.lean, "YXZ");
        this.spin.rotation.set(at.flip, -at.twist, at.barrel, "YXZ");
        const speed = Math.hypot(c.vx, c.vz);
        const ax = (c.vx - this.speed.x) / Math.max(dt, 0.004), ay = (c.vy - this.speed.y) / Math.max(dt, 0.004), az = (c.vz - this.speed.z) / Math.max(dt, 0.004);
        this.speed.x = c.vx; this.speed.y = c.vy; this.speed.z = c.vz;
        const sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
        const ahead = ax * sin + az * cos, side = ax * cos - az * sin;

        // He tucks for boost, stands off a launch and folds into a landing.
        const tuck = c.trick ? 0.75 : c.flying ? 0.05 : 0.14 + (c.boosting ? 0.5 : 0) + c.landing * 1.3 + Math.min(0.25, speed / 90);
        this.crouch += (tuck - this.crouch) * Math.min(1, dt * (c.landing > 0.5 ? 26 : 9));
        this.look += ((racer.gaze ?? (c.steer ?? 0) * -0.42) - this.look) * Math.min(1, dt * 7);
        this.squash += (c.landing - this.squash) * Math.min(1, dt * 20);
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
            deke.ride({ crouch: this.crouch, lean: at.lean + (c.steer ?? 0) * 0.15, pitch: at.pitch * 0.6, look: this.look, nod: c.flying ? -0.10 : 0, emote: e?.name, ease, time: t });
            deke.flutter(Math.min(dt, 0.05), clamp(side * 1.1, 45), clamp(-ahead * 1.3 - speed * 0.9 + ay * 0.5, 55), t, e?.name === "leaf-spin" ? e.time * 14 : 0);
        }
        if (!this.sat) deke.face(c.down > 0 || c.spinout > 0 || first.sat && Math.hypot(at.x - first.sat.x, at.z - first.sat.z) < 24 ? "oh" : c.flying && c.air > 0.25 || c.boosting || e || racer.cheer > 0 ? "laugh" : "smile");
        this.wet(dt, c, at, speed, sin, cos, racer);
        // The sand that came up with him takes a while to rinse off.
        if (this === first) deke.cake(this.sat ? 1 : Math.max(0, (deke.caked ?? 0) - dt * 0.4));
        const { x, z } = first.root.position;
        const away = Math.hypot(at.x - x, at.z - z);
        this.recede(away > 22 ? 2 : away > 9 ? 1 : 0);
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
            this.sat = this === view.racers[0] ? s.spot : null;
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

    /** Wake on the water and spray in the air. */
    wet(dt, c, at, speed, sin, cos, racer) {
        const { wake, spray, quality, calm } = this.view;
        const ticks = dt * 60;
        if (c.flying && (c.flip || c.twist || c.barrel) && this.view.near(at.x, at.z) > 0.3) {
            // A spin throws a ring of water off the stern.
            const steps = this.flung.due(ticks * 3), last = this.tails ?? [];
            if (steps) {
                this.spin.updateWorldMatrix(true, false);
                this.tails = [-1, 1].map((s, i) => {
                    tail.set(0.34 * s, 0.12 - PIVOT, -1.05).applyMatrix4(this.spin.matrixWorld);
                    const now = [tail.x - at.x, tail.y - at.y, tail.z - at.z], from = last[i] ?? now;
                    const along = (j, k) => from[j] + (now[j] - from[j]) * k / steps;
                    for (let k = 1; k <= steps; k++) spray.trail(along(0, k) + at.x, along(1, k) + at.y, along(2, k) + at.z, c.vx * 0.93, c.vy * 0.93, c.vz * 0.93);
                    return now;
                });
            }
        } else this.tails = null;
        if (c.flying || c.down > 0) return;
        const power = Math.min(1, speed / 20), dry = c.shallow;
        const back = -0.95, half = 0.36;
        const px = (along, right) => at.x + sin * along - cos * right, pz = (along, right) => at.z + cos * along + sin * right;
        if (speed > 1.5) {
            wake.stamp(px(back, 0), pz(back, 0), 0.50 + power * 0.25, (0.10 + power * 0.20) * ticks, 0.05 * power * ticks);
            for (const s of [-1, 1]) wake.stamp(px(back * 0.4, half * s * 1.5), pz(back * 0.4, half * s * 1.5), 0.30 + power * 0.18, (0.05 + power * 0.13) * ticks, 0.10 * power * ticks);
        } else wake.stamp(at.x, at.z, 1.0, 0.012 * ticks);
        if (speed < 4) return;
        const near = this.view.near(at.x, at.z);
        if (!near) return;
        const odds = power * near * (calm ? 0.45 : 1) * (1 - dry * 0.7);
        const turning = Math.abs(c.lean) * 1.6;
        for (const s of [-1, 1]) {
            const outer = Math.sign(c.lean) === -s ? 1 + turning * 1.6 : 1 - Math.min(0.6, turning * 0.5);
            const push = 1.2 + power * 2.2 + (outer > 1 ? turning * 2.4 : 0);
            for (let i = rolls(odds * 0.75 * outer, ticks); i > 0; i--) {
                const along = 0.75 - Math.random() * 1.1;
                spray.burst(px(along, half * s), at.y + 0.08, pz(along, half * s), -cos * s * push - sin * 1.5, 1.2 + power * 1.4 * outer, sin * s * push - cos * 1.5, 0.6 * outer, 0.55, c.vx * 0.82, c.vz * 0.82);
            }
        }
        for (let i = rolls(odds * (0.35 + (c.boosting ? 0.9 : 0)), ticks); i > 0; i--) spray.burst(px(-1.0, 0), at.y + 0.12, pz(-1.0, 0), -sin * 2.0, 1.2 + power * 0.9 + (c.boosting ? 1.0 : 0), -cos * 2.0, 0.55, 0.6, c.vx * 0.62, c.vz * 0.62);
        if (racer === this.view.star) spray.tint.value.lerp(c.level >= 5 ? HOT : WHITE, Math.min(1, dt * 3));
    }
}

const clamp = (v, m) => Math.max(-m, Math.min(m, v));
