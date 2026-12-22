import * as THREE from "three/webgpu";
import { dressAll } from "./materials.js";

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const a = v(), b = v(), c = v(), d = v(), e = v(), q = new THREE.Quaternion(), r = new THREE.Quaternion();

/** Craft are modelled roomy and shown at this size beside Deke. */
export const CRAFT_SCALE = 0.82;

/** Where hands and boots go on every craft, in the rider group's space. */
export const FIT = { grip: v(0.291, 0.890, 0.140), foot: v(0.205, 0.485, -0.115), hips: v(0, 0.835, -0.205) };

export class Deke {
    constructor(gltf) {
        this.root = new THREE.Group();
        this.model = gltf.scene;
        this.root.add(this.model);
        dressAll(this.model);
        this.bones = {};
        this.parts = {};
        this.model.traverse(o => {
            if (o.isBone) this.bones[o.name] = o;
            if (o.isMesh) { o.frustumCulled = false; this.parts[o.parent?.isGroup && o.parent.name && !o.parent.isBone && o.parent !== this.model ? o.parent.name : o.name] = o; }
        });
        this.rest = Object.fromEntries(Object.entries(this.bones).map(([name, bone]) => [name, { q: bone.quaternion.clone(), p: bone.position.clone() }]));
        this.worn = new Map();
        this.leaf = { x: 0, z: 0, vx: 0, vz: 0 };
        this.face("smile");
    }

    /** Bind a garment's meshes to this skeleton; null takes the slot off. */
    wear(slot, gltf) {
        for (const mesh of this.worn.get(slot) ?? []) mesh.removeFromParent();
        this.worn.delete(slot);
        if (!gltf) return;
        const meshes = [];
        dressAll(gltf.scene);
        gltf.scene.traverse(o => {
            if (!o.isSkinnedMesh) return;
            const mesh = o.clone();
            mesh.bind(new THREE.Skeleton(o.skeleton.bones.map(bone => this.bones[bone.name]), o.skeleton.boneInverses), o.bindMatrix);
            mesh.frustumCulled = false;
            meshes.push(mesh);
        });
        for (const mesh of meshes) this.model.add(mesh);
        this.worn.set(slot, meshes);
    }

    show(name, on) {
        this.model.traverse(o => { if (o.name === name || o.name.startsWith(name + "_")) o.visible = on; });
    }

    face(mood) {
        if (mood === this.mood) return;
        this.mood = mood;
        for (const name of ["smile", "laugh", "oh"]) this.show(name, name === mood);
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
    ride({ crouch = 0, lean = 0, pitch = 0, look = 0, nod = 0, wave = 0, time = 0 } = {}) {
        this.relax();
        const drop = crouch * 0.09;
        this.model.position.set(-lean * 0.10, FIT.hips.y - 0.42 - drop, FIT.hips.z - pitch * 0.12);
        this.root.updateMatrixWorld(true);
        this.turn("hips", 0.16 + crouch * 0.30 + pitch * 0.25, 0, -lean * 0.16);
        this.turn("chest", 0.04 + crouch * 0.12, look * 0.25, -lean * 0.14);
        this.turn("head", -0.20 - crouch * 0.38 - pitch * 0.2 + nod, look * 0.75, lean * 0.12);
        for (const [side, s] of [["L", 1], ["R", -1]]) {
            this.reach("thigh" + side, "shin" + side, "foot" + side, v(FIT.foot.x * s, FIT.foot.y, FIT.foot.z), v(0.55 * s, 0.9, 0.55));
            this.level("foot" + side, s);
            if (wave && side === "R") {
                const swing = Math.sin(time * 11) * 0.10 * wave;
                this.reach("armR", "foreR", "handR", v(-0.42 - swing, 1.62, 0.02), v(-0.9, 1.0, -0.2));
            } else {
                const grip = v(FIT.grip.x * s, FIT.grip.y + 0.045, FIT.grip.z - 0.055);
                this.reach("arm" + side, "fore" + side, "hand" + side, grip, v(0.85 * s, 0.72, -0.25));
                this.palm(side, s);
            }
        }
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
        this.turn("coatB", amount * 1.0 + flap, 0, flick);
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
        this.turn("leaf1", x * 0.6, 0, z * 0.6 + Math.sin(time * 2.1) * 0.02);
        this.turn("leaf2", x * 0.5, 0, z * 0.5 + Math.sin(time * 3.3 + 1) * 0.03);
        this.turn("leaf3", x * 0.5, 0, z * 0.5 + Math.sin(time * 4.7 + 2) * 0.05);
    }
}
