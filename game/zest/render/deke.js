import * as THREE from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { STARTLED, drape, fuse, own, reveal, tint } from "./materials.js";

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const a = v(), b = v(), q = new THREE.Quaternion(), above = new THREE.Quaternion(), euler = new THREE.Euler();
const goal = v(), start = v(), elbow = v(), tip = v(), line = v(), side = v(), bend = v(), to = v(), pole = v();
const SIDES = [["L", 1], ["R", -1]], NONE = {}, UP = v(0, 1, 0);

/** Craft are modelled roomy and shown at this size beside Deke. */
export const CRAFT_SCALE = 0.82;

/** Where hands and boots go on every craft, in the rider group's space. */
export const FIT = { grip: v(0.291, 0.890, 0.140), foot: v(0.205, 0.485, -0.115), hips: v(0, 0.835, -0.205) };

/** Where his right eye and his left look from, measured from the joint of his head. They are drawn 0.21 further forward: seen at an angle, that would put the spot that crosses them to one side of the middle of his face. */
export const EYES = [v(-0.117, 0.309, 0.1), v(0.117, 0.309, 0.1)];
const AHEAD = { x: 0, y: 0 };
/** How far an iris can go, as a share of the picture of both. They are painted close to his nose, so there is more room away from it. */
const IN = 0.085, OUT = 0.13;

/** Where hands and boots go for each emote, seated on a craft. */
const EMOTES = {
    // Turned aside, he waves the far hand so it never crosses his face.
    "wave": (t, look) => look < -0.3 ? { handL: [0.44 + Math.sin(t * 11) * 0.07, 1.50, 0.44 + Math.sin(t * 11) * 0.09], nod: -0.05, tip: -0.08 } : { handR: [-0.70 + Math.sin(t * 11) * 0.13, 1.46, 0.16], nod: -0.05, tip: 0.10 },
    "mustache-twirl": t => ({ handR: [-0.20 + Math.cos(t * 13) * 0.035, 1.25 + Math.sin(t * 13) * 0.035, 0.34], nod: -0.12, tip: -0.12 }),
    "leaf-spin": t => ({ handL: [0.50, 1.22, 0.1], handR: [-0.50, 1.22, 0.1], nod: 0.18 }),
    "duck-squeak": t => ({ handL: [0.13, 1.02 + Math.sin(t * 16) * 0.02, 0.30], handR: [-0.13, 1.02 - Math.sin(t * 16) * 0.02, 0.30], nod: Math.sin(t * 16) * 0.06 }),
    "boot-tap": t => ({ footR: [-0.48, 0.52 + Math.abs(Math.sin(t * 9)) * 0.12, 0.10], handR: [-0.42, 0.86, 0.0], nod: Math.sin(t * 9) * 0.05 }),
    "disco-pose": t => (Math.sin(t * 5) > 0 ? { handR: [-0.52, 1.62, 0.1], handL: [0.36, 0.80, 0.0], hips: 0.10, nod: -0.1, tip: 0.14 } : { handR: [-0.12, 0.95, 0.30], handL: [0.36, 0.80, 0.0], hips: -0.08, nod: 0.05, tip: -0.1 }),
    "sandcastle": t => ({ handL: [0.17, 0.95 + Math.sin(t * 9) * 0.09, 0.32], handR: [-0.17, 0.95 - Math.sin(t * 9) * 0.09, 0.32], nod: 0.2 })
};

export class Deke {
    constructor(gltf) {
        this.root = new THREE.Group();
        this.model = clone(fuse(gltf).scene);
        this.root.add(this.model);
        this.skin = own(this.model);
        this.bones = {};
        this.model.traverse(o => {
            if (o.isBone) this.bones[o.name] = o;
            if (o.isMesh) o.frustumCulled = false;
        });
        // Poses are worked out here in the root's space; three makes matrices of the result once, when it draws.
        this.joints = Object.fromEntries(Object.entries(this.bones).map(([name, bone]) => [name, { bone, q: bone.quaternion, p: bone.position, up: null, restQ: bone.quaternion.clone(), restP: bone.position.clone(), level: null }]));
        this.all = Object.values(this.joints);
        for (const j of this.all) j.up = this.joints[j.bone.parent.name] ?? null;
        for (const j of this.all) j.level = this.facing(j, new THREE.Quaternion());
        // One skeleton for his skin and everything he wears, so his bones go to the GPU once a frame.
        const skins = [];
        this.model.traverse(o => { if (o.isSkinnedMesh) skins.push(o); });
        this.skeleton = skins[0].skeleton;
        for (const mesh of skins) mesh.skeleton = this.skeleton;
        this.worn = new Map();
        this.leaf = { x: 0, z: 0, vx: 0, vz: 0 };
        const nodes = this.skin.flatMap(m => m.userData.parts.map(part => part.node));
        this.startles = nodes.filter(node => nodes.includes(STARTLED + node));
        this.face("smile");
    }

    /** Bind a garment's meshes to this skeleton; null takes the slot off. */
    wear(slot, gltf, id, colors) {
        const now = this.worn.get(slot);
        if (gltf && now?.id === id) { tint(now.paint, colors); return; }
        if (now) this.shed(now);
        this.worn.delete(slot);
        if (!gltf) return;
        const group = new THREE.Group();
        // Clothes take his shape; a rubber ring or a board keeps its own.
        (/ring$|surfboard/.test(id) || slot === "hand" ? fuse(gltf) : drape(gltf)).scene.traverse(o => {
            if (!o.isSkinnedMesh) return;
            const mesh = o.clone();
            mesh.bind(this.skeleton, this.fit(o));
            mesh.frustumCulled = false;
            group.add(mesh);
        });
        const paint = own(group);
        tint(paint, colors);
        this.model.add(group);
        this.worn.set(slot, { id, group, paint });
    }

    /** Clothes are packed for their own copy of his skeleton. This takes one from there to his. */
    fit({ skeleton: { bones, boneInverses } }) {
        const mine = bones.map(bone => this.skeleton.bones.indexOf(this.bones[bone.name]));
        if (mine.some((at, i) => at !== i)) throw new Error("Bones out of order");
        return this.skeleton.boneInverses[0].clone().invert().multiply(boneInverses[0]);
    }

    shed({ group, paint }) {
        group.removeFromParent();
        for (const mesh of group.children) mesh.dispose();
        for (const m of paint) m.dispose();
    }

    /** His own paint and bones go; the shapes are shared with the next one. */
    dispose() {
        for (const worn of this.worn.values()) this.shed(worn);
        this.worn.clear();
        this.root.removeFromParent();
        this.model.traverse(o => { if (o.isMesh) o.dispose(); });
        for (const m of this.skin) m.dispose();
        this.skeleton.dispose();
    }

    /** Calm and clean again. */
    reset() {
        this.leaf = { x: 0, z: 0, vx: 0, vz: 0 };
        this.whirl = 0;
        this.root.position.set(0, 0, 0);
        this.root.rotation.set(0, 0, 0);
        this.cake(0);
        this.soak(0);
        this.face("smile");
        this.look();
    }

    /** Turn his right eye and his left: right and up as whoever faces him sees it, each from -1 to 1. */
    look(right = AHEAD, left = AHEAD) {
        for (const { userData: { gaze } } of this.skin) gaze?.value.set(right.x * (right.x > 0 ? IN : OUT), right.y * -0.075, left.x * (left.x > 0 ? OUT : IN), left.y * -0.075);
    }

    show(name, on) { reveal(this.skin, part => part.node === name, on); }

    /** Hats that cover the crown take the leaf with them. */
    sprout(on) { reveal(this.skin, part => part.kind === "leaf", on); }

    /** Sand stuck to skin and clothes, 0 to 1. */
    cake(much) {
        if (much === this.caked) return;
        this.caked = much;
        for (const m of [this.skin, ...[...this.worn.values()].map(w => w.paint)].flat()) m.userData.sandy.value = much;
    }

    /** Water in his clothes and on his skin, 0 to 1. */
    soak(much) {
        if (much === this.soaked) return;
        this.soaked = much;
        this.each("soaked", much);
    }

    each(name, value) { for (const m of [this.skin, ...[...this.worn.values()].map(w => w.paint)].flat()) m.userData[name].value = value; }

    face(mood) {
        if (mood === this.mood) return;
        this.mood = mood;
        for (const name of ["smile", "laugh", "oh"]) this.show(name, name === mood);
        for (const name of this.startles) { this.show(name, mood !== "oh"); this.show(STARTLED + name, mood === "oh"); }
    }

    relax() {
        for (const j of this.all) { j.q.copy(j.restQ); j.p.copy(j.restP); }
        this.model.position.set(0, 0, 0);
    }

    /** Which way a joint faces, and where it is, in the root's space. */
    facing(joint, out) {
        out.copy(joint.q);
        for (let up = joint.up; up; up = up.up) out.premultiply(up.q);
        return out;
    }

    whereabouts(joint, out) {
        out.copy(joint.p);
        for (let up = joint.up; up; up = up.up) out.applyQuaternion(up.q).add(up.p);
        return out.add(this.model.position);
    }

    /** Turn a bone about axes given in model space. */
    turn(name, x = 0, y = 0, z = 0) {
        this.swing(this.joints[name], q.setFromEuler(euler.set(x, y, z, "YXZ")));
    }

    /** Turn a joint by a rotation given in the root's space. */
    swing(joint, by) {
        if (!joint.up) { joint.q.premultiply(by); return; }
        this.facing(joint.up, above);
        joint.q.premultiply(above).premultiply(by).premultiply(above.conjugate());
    }

    aim(joint, child, target) {
        this.whereabouts(joint, a);
        this.whereabouts(child, b).sub(a).normalize();
        this.swing(joint, q.setFromUnitVectors(b, a.subVectors(target, a).normalize()));
    }

    /** Two-bone reach: put end at target, bending toward pole (all in the root's space). */
    reach(upper, lower, end, target, pole) {
        const top = this.joints[upper], middle = this.joints[lower], last = this.joints[end];
        this.whereabouts(top, start);
        this.whereabouts(middle, elbow);
        this.whereabouts(last, tip);
        const one = start.distanceTo(elbow), two = elbow.distanceTo(tip);
        line.subVectors(target, start);
        const length = Math.min(line.length(), (one + two) * 0.999);
        line.normalize();
        const along = (one * one - two * two + length * length) / (2 * length);
        const out = Math.sqrt(Math.max(0, one * one - along * along));
        side.subVectors(pole, start);
        side.addScaledVector(line, -side.dot(line)).normalize();
        this.aim(top, middle, bend.copy(start).addScaledVector(line, along).addScaledVector(side, out));
        this.aim(middle, last, bend.copy(start).addScaledVector(line, length));
    }

    /** Sit on a craft. crouch 0..1 tucks, lean and pitch follow the craft, look turns the head. lift is how far he stands off the seat or is pressed into it, in metres, into how far he leans to meet a wave, roll what his body evens out. */
    ride({ crouch = 0, lift = 0, into = 0, roll = 0, lean = 0, pitch = 0, look = 0, nod = 0, emote = null, ease = 1, time = 0 } = {}) {
        this.relax();
        // Pressed down he folds over the bars and still looks where he is going; standing up he straightens.
        const drop = crouch * 0.09 - lift, fold = Math.max(0, -lift) * 7 - Math.max(0, lift) * 1.6 + into;
        this.model.position.set(-lean * 0.10, FIT.hips.y - 0.42 - drop, FIT.hips.z - pitch * 0.12);
        this.turn("hips", 0.16 + crouch * 0.30 + pitch * 0.25 + fold * 0.26, 0, -lean * 0.16 - roll * 0.45);
        this.turn("chest", 0.04 + crouch * 0.12 + fold * 0.22, look * 0.25, -lean * 0.14);
        this.turn("head", -0.20 - crouch * 0.38 - pitch * 0.2 - fold * 0.30 + nod, look * 0.75, lean * 0.12);
        const act = EMOTES[emote]?.(time, look) ?? NONE;
        for (const [side, s] of SIDES) {
            const foot = act["foot" + side], hand = act["hand" + side];
            goal.set(FIT.foot.x * s, FIT.foot.y, FIT.foot.z);
            if (foot) goal.lerp(to.fromArray(foot), ease);
            this.reach("thigh" + side, "shin" + side, "foot" + side, goal, pole.set(0.55 * s, 0.9, 0.55));
            this.level("foot" + side);
            goal.set(FIT.grip.x * s, FIT.grip.y + 0.045, FIT.grip.z - 0.055);
            pole.set(0.85 * s, 0.72, -0.25);
            if (hand) {
                goal.lerp(to.fromArray(hand), ease);
                pole.lerp(to.set(0.95 * s, 1.0, -0.1), ease);
            }
            this.reach("arm" + side, "fore" + side, "hand" + side, goal, pole);
            if (!hand || ease < 0.4) this.palm(side, s);
        }
        if (act.hips) this.turn("hips", 0, 0, act.hips * ease);
        if (act.nod) this.turn("head", act.nod * ease, 0, (act.tip ?? 0) * ease);
    }

    /** Standing about: breathing, a gentle sway and any emote. */
    stand({ time = 0, emote = null, ease = 1, look = 0 } = {}) {
        this.relax();
        const breath = Math.sin(time * 2.1);
        this.turn("hips", 0, 0, Math.sin(time * 1.05) * 0.025);
        this.turn("chest", breath * 0.012, look * 0.3, 0);
        this.turn("head", breath * -0.012, look * 0.6, Math.sin(time * 1.05 + 0.6) * -0.03);
        const act = EMOTES[emote]?.(time, look) ?? NONE;
        for (const [side, s] of SIDES) {
            const hand = act["hand" + side], foot = act["foot" + side];
            if (hand) {
                // Emote targets are given seated; standing he is lower.
                this.whereabouts(this.joints["hand" + side], goal).lerp(to.set(hand[0] * 1.05, hand[1] - 0.42, hand[2] + 0.18), ease);
                this.reach("arm" + side, "fore" + side, "hand" + side, goal, pole.set(0.95 * s, 0.55, -0.1));
            }
            if (foot) this.turn("thigh" + side, -0.35 * ease * (0.5 + 0.5 * Math.sin(time * 9)), 0, 0);
        }
        // A sword is no use pointing at the floor.
        if (this.worn.get("hand")?.id === "cardboard-sword" && !act.handR) this.reach("armR", "foreR", "handR", goal.set(-0.50, 0.63, 0.20), pole.set(-0.95, 0.35, -0.25));
        if (act.hips) this.turn("hips", 0, 0, act.hips * ease);
        if (act.nod) this.turn("head", act.nod * ease, 0, (act.tip ?? 0) * ease);
    }

    /** Knocked off: limbs out in the air, then sat down with legs in front. */
    sprawl(sat, time, happy = false) {
        this.relax();
        this.model.position.set(0, sat ? -0.30 : 0, 0);
        const flail = Math.sin(time * 18) * 0.3 * (1 - sat);
        for (const [side, s] of SIDES) {
            this.turn("thigh" + side, sat ? -1.45 : -0.5 + flail * s, 0, s * (sat ? -0.09 : 0.35));
            this.turn("arm" + side, sat ? -0.3 : flail, 0, s * (sat ? 0.35 : 1.5));
        }
        if (sat && happy) {
            // Hand behind the head, the other propping him up.
            this.reach("armR", "foreR", "handR", goal.set(-0.40, 0.98 + Math.sin(time * 9) * 0.03, -0.16), pole.set(-0.95, 0.75, 0));
            this.turn("head", -0.08, 0.10, -0.12 + Math.sin(time * 9) * 0.03);
            return;
        }
        this.turn("head", sat ? Math.sin(time * 7) * 0.05 : 0, sat ? Math.sin(time * 5) * 0.25 : 0, 0);
    }

    /** Flatten a boot on the deck. */
    level(name) {
        const { q, up, level } = this.joints[name];
        q.copy(this.facing(up, above).conjugate()).multiply(level);
    }

    /** Wrap a mitt over the grip: fingers forward and down. */
    palm(side, s) {
        const hand = this.joints["hand" + side];
        this.whereabouts(hand, a);
        tip.copy(UP).applyQuaternion(this.facing(hand, above));
        goal.set(FIT.grip.x * s + 0.02 * s, FIT.grip.y - 0.03, FIT.grip.z + 0.05).sub(a).normalize();
        this.swing(hand, q.setFromUnitVectors(tip, goal));
    }

    /** Open the coat: 0 hangs, 1 is flat out behind him. */
    billow(amount, time) {
        const flap = Math.sin(time * 9) * 0.10 * amount, flick = Math.sin(time * 13 + 1) * 0.08 * amount;
        this.turn("coatL", amount * 0.35 + flick, -amount * 0.5, amount * 0.9 + flap);
        this.turn("coatR", amount * 0.35 - flick, amount * 0.5, -amount * 0.9 + flap);
        // Anything on his back holds the tail down.
        this.turn("coatB", (amount * 1.0 + flap) * (this.worn.has("back") ? 0.2 : 1), 0, flick);
    }

    /** Springy leaf: push is acceleration in the head's frame. gale is how hard the wind of his own ride blows, 0 to 1 and past it on a boost. */
    flutter(dt, pushX, pushZ, time, twist = 0, gale = 0) {
        const l = this.leaf, beat = Math.sin(time * 31) * gale;
        this.blow = (this.blow ?? 0) + dt * (4 + gale * 26);
        for (const m of [...this.worn.values()].flatMap(w => w.paint)) m.userData.breeze.value.set(Math.min(1.3, 0.12 + gale), this.blow);
        const steps = Math.max(1, Math.ceil(dt / 0.012));
        for (let i = 0; i < steps; i++) {
            const h = dt / steps;
            l.vx += (-l.x * 90 - l.vx * 7 + pushX) * h;
            l.vz += (-l.z * 90 - l.vz * 7 + pushZ) * h;
            l.x += l.vx * h;
            l.z += l.vz * h;
        }
        if (twist) this.turn("leaf1", twist, 0, 0);
        const x = Math.max(-0.7, Math.min(0.7, l.x)), z = Math.max(-0.7, Math.min(0.7, l.z));
        this.billow(0.10 + gale * 0.25 + Math.min(0.7, Math.hypot(pushX, pushZ) * 0.012), time);
        // Whatever stands on his hat, and the ends of his mustache.
        const breeze = Math.hypot(pushX, pushZ);
        if (this.worn.get("head")?.id === "propeller-beanie") this.bones.top.rotateY(this.whirl = (this.whirl ?? 0) + dt * (3 + breeze * 0.6));
        else this.turn("top", x * 0.25, 0, z * 0.25 + Math.sin(time * 2.4) * 0.03);
        this.turn("tacheL", 0, 0, z * 0.25 + Math.sin(time * 5.1) * 0.02);
        this.turn("tacheR", 0, 0, z * 0.25 - Math.sin(time * 5.1) * 0.02);
        this.turn("leaf1", x * 0.6 + beat * 0.07, 0, z * 0.6 + Math.sin(time * 2.1) * 0.02);
        this.turn("leaf2", x * 0.5 + Math.sin(time * 37 - 1.2) * 0.13 * gale, 0, z * 0.5 + Math.sin(time * 3.3 + 1) * 0.03);
        this.turn("leaf3", x * 0.5 + Math.sin(time * 37 - 2.6) * 0.20 * gale, 0, z * 0.5 + Math.sin(time * 4.7 + 2) * 0.05);
    }
}
