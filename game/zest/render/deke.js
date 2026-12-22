import * as THREE from "three/webgpu";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { STARTLED, drape, fuse, own, reveal, tint } from "./materials.js";

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const a = v(), b = v(), c = v(), d = v(), e = v(), q = new THREE.Quaternion(), r = new THREE.Quaternion();

/** Craft are modelled roomy and shown at this size beside Deke. */
export const CRAFT_SCALE = 0.82;

/** Where hands and boots go on every craft, in the rider group's space. */
export const FIT = { grip: v(0.291, 0.890, 0.140), foot: v(0.205, 0.485, -0.115), hips: v(0, 0.835, -0.205) };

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
        this.rest = Object.fromEntries(Object.entries(this.bones).map(([name, bone]) => [name, { q: bone.quaternion.clone(), p: bone.position.clone() }]));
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
        for (const mesh of now?.meshes ?? []) mesh.removeFromParent();
        this.worn.delete(slot);
        if (!gltf) return;
        const meshes = [];
        // Clothes take his shape; a rubber ring or a board keeps its own.
        (/ring$|surfboard/.test(id) || slot === "hand" ? fuse(gltf) : drape(gltf)).scene.traverse(o => {
            if (!o.isSkinnedMesh) return;
            const mesh = o.clone();
            mesh.bind(new THREE.Skeleton(o.skeleton.bones.map(bone => this.bones[bone.name]), o.skeleton.boneInverses), o.bindMatrix);
            mesh.frustumCulled = false;
            meshes.push(mesh);
        });
        const group = new THREE.Group();
        group.add(...meshes);
        const paint = own(group);
        tint(paint, colors);
        this.model.add(group);
        this.worn.set(slot, { id, meshes: [group], paint });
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

    face(mood) {
        if (mood === this.mood) return;
        this.mood = mood;
        for (const name of ["smile", "laugh", "oh"]) this.show(name, name === mood);
        for (const name of this.startles) { this.show(name, mood !== "oh"); this.show(STARTLED + name, mood === "oh"); }
    }

    relax() {
        for (const [name, bone] of Object.entries(this.bones)) {
            bone.quaternion.copy(this.rest[name].q);
            bone.position.copy(this.rest[name].p);
        }
        this.model.position.set(0, 0, 0);
    }

    /** Turn a bone about axes given in model space. */
    turn(name, x = 0, y = 0, z = 0) {
        const bone = this.bones[name];
        bone.updateWorldMatrix(true, false);
        this.model.getWorldQuaternion(r);
        q.setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
        q.premultiply(r).multiply(r.invert());
        this.applyWorld(bone, q);
    }

    applyWorld(bone, delta) {
        const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(delta);
        const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        bone.quaternion.copy(parent.invert().multiply(world));
        bone.updateMatrixWorld(true);
    }

    aim(name, childName, target) {
        const bone = this.bones[name];
        bone.getWorldPosition(a);
        this.bones[childName].getWorldPosition(b);
        q.setFromUnitVectors(b.sub(a).normalize(), c.copy(target).sub(a).normalize());
        this.applyWorld(bone, q.clone());
    }

    /** Two-bone reach: put end at target, bending toward pole (all in the root's space). */
    reach(upper, lower, end, target, pole) {
        const goal = this.root.localToWorld(target.clone());
        const hint = this.root.localToWorld(pole.clone());
        const start = this.bones[upper].getWorldPosition(v());
        const elbow = this.bones[lower].getWorldPosition(v());
        const tip = this.bones[end].getWorldPosition(v());
        const one = start.distanceTo(elbow), two = elbow.distanceTo(tip);
        const line = goal.clone().sub(start);
        const length = Math.min(line.length(), (one + two) * 0.999);
        line.normalize();
        const along = (one * one - two * two + length * length) / (2 * length);
        const out = Math.sqrt(Math.max(0, one * one - along * along));
        const side = hint.sub(start);
        side.addScaledVector(line, -side.dot(line)).normalize();
        const joint = start.clone().addScaledVector(line, along).addScaledVector(side, out);
        this.aim(upper, lower, joint);
        this.aim(lower, end, start.addScaledVector(line, length));
    }

    /** Sit on a craft. crouch 0..1 tucks, lean and pitch follow the craft, look turns the head. */
    ride({ crouch = 0, lean = 0, pitch = 0, look = 0, nod = 0, emote = null, ease = 1, time = 0 } = {}) {
        this.relax();
        const drop = crouch * 0.09;
        this.model.position.set(-lean * 0.10, FIT.hips.y - 0.42 - drop, FIT.hips.z - pitch * 0.12);
        this.root.updateMatrixWorld(true);
        this.turn("hips", 0.16 + crouch * 0.30 + pitch * 0.25, 0, -lean * 0.16);
        this.turn("chest", 0.04 + crouch * 0.12, look * 0.25, -lean * 0.14);
        this.turn("head", -0.20 - crouch * 0.38 - pitch * 0.2 + nod, look * 0.75, lean * 0.12);
        const act = EMOTES[emote]?.(time, look) ?? {};
        for (const [side, s] of [["L", 1], ["R", -1]]) {
            const foot = v(FIT.foot.x * s, FIT.foot.y, FIT.foot.z);
            if (act["foot" + side]) foot.lerp(v(...act["foot" + side]), ease);
            this.reach("thigh" + side, "shin" + side, "foot" + side, foot, v(0.55 * s, 0.9, 0.55));
            this.level("foot" + side, s);
            const grip = v(FIT.grip.x * s, FIT.grip.y + 0.045, FIT.grip.z - 0.055), pole = v(0.85 * s, 0.72, -0.25);
            const hand = act["hand" + side];
            if (hand) {
                grip.lerp(v(...hand), ease);
                pole.lerp(v(0.95 * s, 1.0, -0.1), ease);
            }
            this.reach("arm" + side, "fore" + side, "hand" + side, grip, pole);
            if (!hand || ease < 0.4) this.palm(side, s);
        }
        if (act.hips) this.turn("hips", 0, 0, act.hips * ease);
        if (act.nod) this.turn("head", act.nod * ease, 0, (act.tip ?? 0) * ease);
    }

    /** Standing about: breathing, a gentle sway and any emote. */
    stand({ time = 0, emote = null, ease = 1, look = 0 } = {}) {
        this.relax();
        this.root.updateMatrixWorld(true);
        const breath = Math.sin(time * 2.1);
        this.turn("hips", 0, 0, Math.sin(time * 1.05) * 0.025);
        this.turn("chest", breath * 0.012, look * 0.3, 0);
        this.turn("head", breath * -0.012, look * 0.6, Math.sin(time * 1.05 + 0.6) * -0.03);
        const act = EMOTES[emote]?.(time, look) ?? {};
        for (const [side, s] of [["L", 1], ["R", -1]]) {
            const hand = act["hand" + side], foot = act["foot" + side];
            if (hand) {
                // Emote targets are given seated; standing he is lower.
                const at = this.root.worldToLocal(this.bones["hand" + side].getWorldPosition(v()));
                this.reach("arm" + side, "fore" + side, "hand" + side, at.lerp(v(hand[0] * 1.05, hand[1] - 0.42, hand[2] + 0.18), ease), v(0.95 * s, 0.55, -0.1));
            }
            if (foot) this.turn("thigh" + side, -0.35 * ease * (0.5 + 0.5 * Math.sin(time * 9)), 0, 0);
        }
        // A sword is no use pointing at the floor.
        if (this.worn.get("hand")?.id === "cardboard-sword" && !act.handR) this.reach("armR", "foreR", "handR", v(-0.50, 0.63, 0.20), v(-0.95, 0.35, -0.25));
        if (act.hips) this.turn("hips", 0, 0, act.hips * ease);
        if (act.nod) this.turn("head", act.nod * ease, 0, (act.tip ?? 0) * ease);
    }

    /** Knocked off: limbs out in the air, then sat down with legs in front. */
    sprawl(sat, time, happy = false) {
        this.relax();
        this.root.updateMatrixWorld(true);
        this.model.position.set(0, sat ? -0.30 : 0, 0);
        const flail = Math.sin(time * 18) * 0.3 * (1 - sat);
        for (const [side, s] of [["L", 1], ["R", -1]]) {
            this.turn("thigh" + side, sat ? -1.35 : -0.5 + flail * s, 0, s * 0.35);
            this.turn("arm" + side, sat ? -0.3 : flail, 0, s * (sat ? 0.35 : 1.5));
        }
        if (sat && happy) {
            // Hand behind the head, the other propping him up.
            this.root.updateMatrixWorld(true);
            this.reach("armR", "foreR", "handR", v(-0.40, 0.98 + Math.sin(time * 9) * 0.03, -0.16), v(-0.95, 0.75, 0));
            this.turn("head", -0.08, 0.10, -0.12 + Math.sin(time * 9) * 0.03);
            return;
        }
        this.turn("head", sat ? Math.sin(time * 7) * 0.05 : 0, sat ? Math.sin(time * 5) * 0.25 : 0, 0);
    }

    /** Flatten a boot on the deck. */
    level(name, s) {
        const bone = this.bones[name];
        const rest = this.restWorld ??= this.captureRest();
        const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion());
        const want = this.root.getWorldQuaternion(new THREE.Quaternion()).multiply(rest[name]);
        bone.quaternion.copy(parent.invert().multiply(want));
        bone.updateMatrixWorld(true);
    }

    captureRest() {
        const saved = Object.entries(this.bones).map(([, bone]) => [bone, bone.quaternion.clone(), bone.position.clone()]);
        const at = this.model.position.clone();
        this.relax();
        this.root.updateMatrixWorld(true);
        const root = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
        const out = Object.fromEntries(Object.entries(this.bones).map(([name, bone]) => [name, root.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion()))]));
        for (const [bone, quaternion, position] of saved) { bone.quaternion.copy(quaternion); bone.position.copy(position); }
        this.model.position.copy(at);
        this.root.updateMatrixWorld(true);
        return out;
    }

    /** Wrap a mitt over the grip: fingers forward and down. */
    palm(side, s) {
        const bone = this.bones["hand" + side];
        const goal = this.root.localToWorld(v(FIT.grip.x * s + 0.02 * s, FIT.grip.y - 0.03, FIT.grip.z + 0.05));
        bone.getWorldPosition(a);
        const tip = v(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()));
        q.setFromUnitVectors(tip, goal.sub(a).normalize());
        this.applyWorld(bone, q.clone());
    }

    /** Open the coat: 0 hangs, 1 is flat out behind him. */
    billow(amount, time) {
        const flap = Math.sin(time * 9) * 0.10 * amount, flick = Math.sin(time * 13 + 1) * 0.08 * amount;
        this.turn("coatL", amount * 0.35 + flick, -amount * 0.5, amount * 0.9 + flap);
        this.turn("coatR", amount * 0.35 - flick, amount * 0.5, -amount * 0.9 + flap);
        // Anything on his back holds the tail down.
        this.turn("coatB", (amount * 1.0 + flap) * (this.worn.has("back") ? 0.2 : 1), 0, flick);
    }

    /** Springy leaf: push is acceleration in the head's frame. */
    flutter(dt, pushX, pushZ, time, twist = 0) {
        const l = this.leaf;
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
        this.billow(0.10 + Math.min(0.7, Math.hypot(pushX, pushZ) * 0.012), time);
        // Whatever stands on his hat, and the ends of his mustache.
        const breeze = Math.hypot(pushX, pushZ);
        if (this.worn.get("head")?.id === "propeller-beanie") this.bones.top.rotateY(this.whirl = (this.whirl ?? 0) + dt * (3 + breeze * 0.6));
        else this.turn("top", x * 0.25, 0, z * 0.25 + Math.sin(time * 2.4) * 0.03);
        this.turn("tacheL", 0, 0, z * 0.25 + Math.sin(time * 5.1) * 0.02);
        this.turn("tacheR", 0, 0, z * 0.25 - Math.sin(time * 5.1) * 0.02);
        this.turn("leaf1", x * 0.6, 0, z * 0.6 + Math.sin(time * 2.1) * 0.02);
        this.turn("leaf2", x * 0.5, 0, z * 0.5 + Math.sin(time * 3.3 + 1) * 0.03);
        this.turn("leaf3", x * 0.5, 0, z * 0.5 + Math.sin(time * 4.7 + 2) * 0.05);
    }
}
