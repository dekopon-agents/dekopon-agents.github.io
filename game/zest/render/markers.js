import * as THREE from "three/webgpu";
import { OFF, AGAINST } from "../sim/guide.js";
import { wrap } from "../sim/route.js";
import { signs } from "../sim/signs.js";

const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler(), look = new THREE.Vector3();
/** Metres from the line at which the turn-back signs start to come up. */
const LEAVING = 22;
/** How far a tall thing leans with the slope of the water under it. */
const LEAN = 0.35;
/** Metres from the eye at which the arrow is drawn. */
const CLOSE = 3.2;
/** The top of his leaf above the craft. */
const HEAD = 2.5;

/** 0 to 1, slow at both ends. */
const ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

/** What shows the way: signs on the bends, pins along the edge, signs that say turn back, and the arrow over the next buoy. Where they stand is decided in sim/signs.js. */
export class Markers {
    constructor(view, world) {
        const { props } = view, { turns, pins, backs, rim } = signs(world);
        Object.assign(this, { view, world, turns, pins, backs, rim });
        this.group = new THREE.Group();
        /** Where the arrow points, and its size there. */
        this.spot = new THREE.Vector3();
        this.big = 1;
        for (const o of [...world.buoys, ...pins]) o.lean = LEAN;
        for (const turn of turns) {
            turn.ground = world.terrain.height(turn.x, turn.z);
            turn.lean = turn.ground > -0.6 ? 0 : 0.2;
        }
        /** Things for the view to float: model, places, how to draw them. */
        this.floating = [["turn-left", turns.filter(t => t.way < 0), { far: true }], ["turn-right", turns.filter(t => t.way > 0), { far: true }], ["edge-pin", pins, { cast: false, far: true }]];
        if (!props.has("turn-back")) return;
        this.swarm = props.swarm("turn-back", Math.max(1, backs.length, rim.length), { cast: false, far: true });
        this.group.add(this.swarm.group);
    }

    update(dt, race) {
        this.bends(dt, race);
        // The floats along the edge give way to whoever rides over them.
        for (const { craft: c } of race?.racers ?? []) for (const pin of this.pins) if (Math.abs(pin.x - c.x) < 1.4 && Math.abs(pin.z - c.z) < 1.4 && c.y < 1.5) pin.kick = 1;
        this.turnBack(dt, race);
        this.point(race);
    }

    /** Only the bends coming up show their signs: another part of the lap's would lead him astray, and one he has reached would be in the way of the camera. */
    bends(dt, race) {
        const { route } = this.world, { x, z } = this.view.camera.position;
        for (const turn of this.turns) {
            const until = race ? route.ahead(race.player.s, turn.s) : -1;
            const on = until > 3 && until < 110 && Math.hypot(turn.x - x, turn.z - z) > 11;
            turn.big = Math.max(0, Math.min(1, (turn.big ?? 0) + (on ? dt * 2 : -dt * 6)));
        }
    }

    /** They come up out of the water as he nears the end of the course, so nobody on it ever sees them. */
    turnBack(dt, race) {
        const { view: { sea, time }, swarm } = this;
        if (!swarm) return;
        const c = race?.player.craft, free = race?.mode === "free", leaving = c && !race.done && !race.player.cut && !race.player.way && (free || Math.abs(race.player.offset ?? 0) > LEAVING);
        let n = 0;
        for (const b of free ? this.rim : this.backs) {
            const on = leaving && Math.hypot(b.x - c.x, b.z - c.z) < (free ? 90 : 36);
            b.up = Math.max(0, Math.min(1, (b.up ?? 0) + (on ? dt * 2.5 : -dt * 1.5)));
            if (!b.up) continue;
            const up = b.up * (2 - b.up);
            euler.set(Math.sin(time * 1.1 + b.x) * 0.05, b.yaw + Math.PI, Math.sin(time * 1.4 + b.z) * 0.05);
            swarm.set(n++, m4.compose(pos.set(b.x, sea.height(b.x, b.z, time) - 0.1 - (1 - up) * 4, b.z), quat.setFromEuler(euler), size.setScalar(1)));
        }
        swarm.flush(n);
    }

    /** Where he goes next: a buoy, the finish, or along the sandbar. Nothing while he needs showing back to the course first, or is lined up with an open ramp. */
    next(race) {
        if (!race || race.player.finish !== null || race.done || this.view.party) return null;
        // On the title screen he sits in a Free Ride that never starts.
        if (race.mode === "free" && race.time < 0) return null;
        const { player: p } = race, { buoys } = this.world;
        if (p.cut) {
            // Between walls there is only one way to go.
            if (this.world.course.guides) return null;
            const on = race.finale.line(p, 24);
            return on && { ...on, yaw: 0, side: 0 };
        }
        if (Math.abs(p.offset ?? 0) > OFF || p.wrong >= AGAINST) return null;
        if (race.finale?.aimed(p)) return null;
        // A shortcut has no buoys of its own.
        if (p.way) return null;
        const last = race.mode !== "free" && race.mode !== "stunt" && p.lap === race.laps - 1;
        const i = race.mode === "free" ? Math.max(0, buoys.findIndex(b => b.s > p.s)) : p.next;
        // The last buoy is behind him: there is no next lap, only the line.
        const { route } = this.world;
        if (route.open ? i >= buoys.length || i === 0 && p.s > buoys.at(-1).s : last && i === 0 && p.s > route.length / 2) return { ...route.at(route.open ? route.length : 0), side: 0 };
        // Level with one, he is already looking for the one after.
        if (route.ahead(p.s, buoys[i].s) >= 7) return buoys[i];
        return route.open && i === buoys.length - 1 ? { ...route.at(route.length), side: 0 } : buoys[(i + 1) % buoys.length];
    }

    /** A bouncing arrow down to the water beside the next buoy, on the side to pass. It grows and rises with distance, so it can be made out over whatever is between.
     *  While the buoy is out of sight round a bend the arrow waits at that side of the view and tips over toward it. */
    point(race) {
        const { view: { marker, camera, sea, time, racers } } = this, next = racers[0]?.sat ? null : this.next(race);
        marker.visible = Boolean(next);
        if (!next) return;
        const aside = 2.6 * next.side, eye = camera.position, c = race.player.craft;
        let x = next.x - Math.cos(next.yaw) * aside, z = next.z + Math.sin(next.yaw) * aside, d = Math.hypot(x - eye.x, z - eye.z);
        const ahead = camera.getWorldDirection(look), facing = Math.atan2(ahead.x, ahead.z), edge = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 0.74;
        const bearing = wrap(Math.atan2(x - eye.x, z - eye.z) - facing), out = Math.abs(bearing) - edge, tip = ease(out / 0.2) * Math.sign(bearing);
        if (out > 0) {
            const at = facing + Math.sign(bearing) * edge;
            d = Math.max(16, Math.min(d, 24));
            x = eye.x + Math.sin(at) * d;
            z = eye.z + Math.cos(at) * d;
        }
        const big = Math.min(1, d / 14) * (0.9 + Math.min(d, 130) / 34), bounce = Math.abs(Math.sin(time * 4.2)) * 0.35;
        let y = sea.height(x, z, time) + 2.1 + Math.max(0, d - 20) * 0.075 + big * (1.1 + bounce);
        // Never behind a crest, or his own head.
        const low = y;
        for (const k of [0.3, 0.45, 0.6, 0.8]) if (k * d > 7) y = Math.max(y, Math.min(low + 7, eye.y + (sea.height(eye.x + (x - eye.x) * k, eye.z + (z - eye.z) * k, time) + 0.6 - eye.y) / k + big));
        const body = Math.hypot(c.x - eye.x, c.z - eye.z), apart = Math.abs(wrap(Math.atan2(c.x - eye.x, c.z - eye.z) - Math.atan2(x - eye.x, z - eye.z)));
        if (d > body + 6) y += Math.max(0, eye.y + (c.y + HEAD - eye.y) / body * d + big * 1.2 - y) * ease((0.2 - apart) / 0.1);
        this.spot.set(x, y, z);
        this.big = big;
        marker.rotation.set(0, Math.atan2(eye.x - x, eye.z - z), -tip * Math.PI / 2);
        marker.children.forEach((m, i) => { m.visible = i === 0 || (i === 1) === (next.side !== 0); });
    }

    /** Drawn small and close instead of big and far, which looks the same from the eye but puts it in front of every post and sign on the way. Call once the camera has moved. */
    near({ position: eye }) {
        const { spot, big, view: { marker } } = this, close = Math.min(1, CLOSE / eye.distanceTo(spot));
        marker.position.copy(eye).lerp(spot, close);
        marker.scale.setScalar(big * close);
    }

    dispose() { this.swarm?.dispose(); }
}

/** Fat arrows pointing down with their tips near the origin, a red one for the buoys and a yellow one for the line, in a dark rim that shows against any sky. */
export function pointer() {
    const cut = grow => {
        const points = [[0, -0.95 - grow * 1.5], [0.82 + grow * 1.9, 0.02 + grow * 0.9], [0.32 + grow, 0.02 + grow * 0.9], [0.32 + grow, 0.85 + grow], [-0.32 - grow, 0.85 + grow], [-0.32 - grow, 0.02 + grow * 0.9], [-0.82 - grow * 1.9, 0.02 + grow * 0.9]];
        return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    };
    const body = new THREE.ExtrudeGeometry(cut(0), { depth: 0.16, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 }), rim = new THREE.ExtrudeGeometry(cut(0.17), { depth: 0.1, bevelEnabled: false });
    rim.translate(0, 0, -0.12);
    const group = new THREE.Group();
    group.add(new THREE.Mesh(rim, new THREE.MeshBasicNodeMaterial({ color: "#0b4650", fog: false })));
    // No shine: a low sun would bleach it.
    for (const color of ["#ff4a36", "#ffc81f"]) group.add(new THREE.Mesh(body, new THREE.MeshLambertNodeMaterial({ color: new THREE.Color(color).multiplyScalar(0.3), emissive: color, emissiveIntensity: 0.85, fog: false })));
    return group;
}
