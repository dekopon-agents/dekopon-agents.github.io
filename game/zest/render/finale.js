import * as THREE from "three/webgpu";
import { LOCK } from "../sim/finale.js";
import { hoard } from "./night.js";

const m4 = new THREE.Matrix4(), size = new THREE.Vector3();

/** How each course's last-lap surprise looks. What it does is decided in sim/finale.js. */
export function staged(view, world) {
    const { finale: site } = world;
    return site ? new KINDS[world.course.finale.kind](view, world, site) : null;
}

/** The slice ramp, stretched to whatever size this one is, coming up through the water. */
class Rise {
    constructor(view, world, ramp) {
        Object.assign(this, { view, world, ramp });
        this.model = view.props.has("slice-ramp") ? view.props.single("slice-ramp") : new THREE.Group();
        this.model.scale.set(ramp.wide / 5, ramp.high / 1.9, ramp.long / 8);
        this.model.rotation.y = ramp.yaw;
    }

    update(dt, time, focus) {
        const { view, world, ramp, model } = this, moving = ramp.sunk > 0.02 && ramp.sunk < ramp.deep - 0.02;
        model.visible = ramp.sunk < ramp.deep - 0.02;
        if (!model.visible) return;
        model.position.set(ramp.x, world.lift(ramp, time), ramp.z);
        const sin = Math.sin(ramp.yaw), cos = Math.cos(ramp.yaw);
        if (Math.hypot(ramp.x - focus.x, ramp.z - focus.z) < 38) for (const k of [-0.38, 0, 0.38]) view.wake.stamp(ramp.x + sin * k * ramp.long, ramp.z + cos * k * ramp.long, ramp.wide * 0.6, (moving ? 1.6 : 0.35) * dt);
        // Water pours off it on the way up.
        if (moving && !view.calm && Math.random() < dt * 30) {
            const along = (Math.random() - 0.5) * ramp.long, side = (Math.random() < 0.5 ? -1 : 1) * ramp.wide / 2, x = ramp.x + sin * along - cos * side, z = ramp.z + cos * along + sin * side;
            view.spray.burst(x, view.sea.height(x, z, time) + 0.1, z, -cos * side * 0.6, 2.6, sin * side * 0.6, 1.4, 1.2);
        }
    }
}

class VaultView {
    constructor(view, world, site) {
        Object.assign(this, { view, world, site });
        this.group = new THREE.Group();
        this.ramp = new Rise(view, world, site.ramp);
        this.group.add(this.ramp.model);
        if (!view.props.has("vault-door")) return;
        const { spot, size, up } = site, safe = this.safe = new THREE.Group();
        this.door = new THREE.Group().add(view.props.single("vault-door"));
        this.door.position.set(-1.50, 0, 1.62);
        safe.add(view.props.single("vault"), this.door);
        safe.position.set(spot.x, up, spot.z);
        safe.rotation.y = spot.yaw + Math.PI;
        safe.scale.setScalar(size);
        this.group.add(safe);
        // The hoard lights itself, so the doorway reads as gold from across the water. A light of three's own would have every material on the map made again.
        safe.updateMatrixWorld();
        safe.localToWorld(hoard.at.value.set(0, 1.7, 0.4));
    }

    dispose() { hoard.power.value = 0; }

    update(dt, race, focus) {
        const { view, site, safe } = this, k = race?.finale?.k ?? 0, { time } = view;
        this.ramp.update(dt, time, focus);
        if (!safe) return;
        this.door.rotation.y = -site.swing(k);
        hoard.power.value = 6 * k;
        const { spot } = site, near = Math.hypot(spot.x - focus.x, spot.z - focus.z);
        if (near < 38) for (const side of [-1, 1]) { const p = spot.at(0, side * 3); view.wake.stamp(p.x, p.z, site.base * 0.8, 0.4 * dt); }
        // Gold dust drifts out of the doorway.
        if (k > 0.1 && near < 120 && Math.random() < dt * (k < 1 ? 26 : 9)) {
            const p = spot.at(-site.deep - Math.random() * 2, (Math.random() - 0.5) * site.half * 1.8);
            view.sparks.glint(p.x, site.sill + Math.random() * 4.5, p.z, [0, 0, 1, 5], 3);
        }
    }

    paid(racer) { burst(this.view, racer.craft); }
}

class WaveView {
    constructor(view, world, site) {
        Object.assign(this, { view, world, site });
        this.group = new THREE.Group();
        if (!view.props.has("golden-dekopon")) return;
        this.riders = view.props.swarm("golden-dekopon", 4, { far: true });
        this.group.add(this.riders.group);
    }

    update(dt, race, focus) {
        const { view, site, riders } = this, k = race?.finale?.k ?? 0, { time, sea } = view;
        if (!riders) return;
        const list = k > 0.05 && !race.player.bonus ? site.riders(time) : [];
        list.forEach(({ x, z }, i) => {
            const grown = k * Math.min(1, sea.rollerAt(x, z, time).strength * 2) * 3.4, y = sea.height(x, z, time) + 0.5 + grown * 0.32 + Math.sin(time * 3 + i) * 0.12;
            m4.makeRotationY(time * 1.6 + i).scale(size.setScalar(Math.max(0.001, grown))).setPosition(x, y, z);
            riders.set(i, m4);
            if (!view.calm && Math.hypot(x - focus.x, z - focus.z) < 110 && Math.random() < dt * 12) view.sparks.glint(x + Math.random() - 0.5, y + 0.6, z + Math.random() - 0.5, [0, 0, 1, 5], 3);
        });
        riders.flush(list.length);
    }

    dispose() { this.riders?.dispose(); }

    paid(racer) { burst(this.view, racer.craft); }
}

/** A big golden dekopon bouncing over the way in. */
class Beacon {
    constructor(view, spot, high = 3.2) {
        Object.assign(this, { view, spot, high });
        this.model = view.props.has("golden-dekopon") ? view.props.single("golden-dekopon") : new THREE.Group();
    }

    update(dt, on, size = 2.4) {
        const { view, spot: { x, z }, model } = this, { time } = view;
        model.visible = on > 0.02;
        if (!model.visible) return;
        model.position.set(x, view.sea.level + this.high + Math.abs(Math.sin(time * 2.6)) * 0.9, z);
        model.rotation.y = time * 1.6;
        model.scale.setScalar(size * on);
        if (!view.calm && Math.random() < dt * 8) view.sparks.glint(x, model.position.y + 1, z, [0, 0, 1, 5], 3);
    }
}

class TideView {
    constructor(view, world, site) {
        Object.assign(this, { view, world, site });
        const [x, z] = site.at(18);
        this.group = new THREE.Group();
        this.beacon = new Beacon(view, { x, z });
        this.group.add(this.beacon.model);
    }

    update(dt, race) {
        const { view, site } = this, k = race?.finale?.k ?? 0;
        this.beacon.update(dt, race?.player.bonus || race?.player.cut ? 0 : k);
        // Sun on the wet sand.
        if (k > 0.5 && !view.calm && Math.random() < dt * 14) {
            const [x, z] = site.at(14 + Math.random() * (site.long - 30), (Math.random() - 0.5) * 9);
            view.sparks.glint(x, view.world.surface(x, z, view.time) + 0.15, z, [5, 0], 1);
        }
    }

    paid(racer) { burst(this.view, racer.craft); }
}

class LockView {
    constructor(view, world, site) {
        Object.assign(this, { view, world, site });
        this.group = new THREE.Group();
        this.leaves = [];
        const [x, z] = site.at(6);
        this.beacon = new Beacon(view, { x, z }, 5);
        this.group.add(this.beacon.model);
        if (!view.props.has("lock-leaf")) return;
        // Seen from the front his right is the model's left.
        for (const gate of site.gates) for (const side of [-1, 1]) {
            const hinge = gate.at(0, side * LOCK.hinge), post = gate.at(0, side * (LOCK.hinge + LOCK.tower * 0.6)), leaf = new THREE.Group().add(view.props.single("lock-leaf")), tower = new THREE.Group().add(view.props.single("lock-tower"));
            leaf.position.set(hinge.x, 0, hinge.z);
            tower.position.set(post.x, 0, post.z);
            tower.rotation.y = gate.yaw;
            this.leaves.push({ leaf, gate, side });
            this.group.add(leaf, tower);
        }
    }

    update(dt, race, focus) {
        const { view, site, leaves } = this, both = race?.finale?.both ?? [0, 0], { time } = view;
        this.beacon.update(dt, race?.player.cut ? 0 : both[0]);
        for (const { leaf, gate, side } of leaves) {
            const k = both[site.gates.indexOf(gate)], swing = site.swing(k);
            // The way a leaf points: across the lock while it is shut, along it when it is open.
            const dx = Math.sin(swing) * gate.sin + side * Math.cos(swing) * gate.cos, dz = Math.sin(swing) * gate.cos - side * Math.cos(swing) * gate.sin;
            leaf.rotation.y = Math.atan2(-dz, dx);
            const { x, z } = leaf.position, near = Math.hypot(x - focus.x, z - focus.z);
            if (near > 90 || k <= 0) continue;
            // Water pours round the edges as they give.
            const along = Math.random() * LOCK.leaf, px = x + dx * along, pz = z + dz * along;
            if (k < 1) view.wake.stamp(px, pz, 2.4, 2.2 * dt);
            if (k < 1 && !view.calm && Math.random() < dt * 34) view.spray.burst(px, view.sea.height(px, pz, time) + 0.1, pz, gate.sin * 1.2, 2.4, gate.cos * 1.2, 1.4, 1.2);
        }
    }

    paid(racer) { burst(this.view, racer.craft); }
}

class JumpView {
    constructor(view, world, site) {
        Object.assign(this, { view, world, site });
        this.group = new THREE.Group();
        this.ramp = new Rise(view, world, site.ramp);
        this.beacon = new Beacon(view, site.spot.at(site.ramp.long / 2 + 3), 8);
        this.wait = 0;
        this.group.add(this.ramp.model, this.beacon.model);
    }

    update(dt, race, focus) {
        const { view } = this, k = race?.finale?.k ?? 0, { time } = view;
        this.ramp.update(dt, time, focus);
        this.beacon.update(dt, race?.player.bonus || race?.player.leap ? 0 : k);
        this.wait -= dt;
        if (k > 0.05 && this.wait <= 0 && dt > 0) {
            view.life.fireworks.launch(race.player.craft);
            this.wait = view.calm ? 1.8 : 0.25 + Math.random() * 0.5;
        }
    }

    paid(racer) {
        burst(this.view, racer.craft);
        for (const aside of [-0.5, -0.25, 0, 0.25, 0.5]) this.view.life.fireworks.launch(racer.craft, 95, aside);
    }
}

/** Paper, glints and a roar for whoever pulled it off. */
function burst(view, c) {
    if (view.calm) return;
    const ahead = 6, x = c.x + Math.sin(c.yaw) * ahead, z = c.z + Math.cos(c.yaw) * ahead;
    view.sparks.paper(x, c.y + 2.2, z, 70);
    for (let i = 0; i < 4; i++) view.sparks.glint(x + (Math.random() - 0.5) * 5, c.y + 1 + Math.random() * 2, z + (Math.random() - 0.5) * 5, [0, 0, 1, 5], 14);
    view.roar = 3;
}

const KINDS = { vault: VaultView, wave: WaveView, tide: TideView, lock: LockView, jump: JumpView };
