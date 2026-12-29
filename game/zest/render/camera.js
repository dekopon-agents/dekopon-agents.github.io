import * as THREE from "three/webgpu";

const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
const at = new THREE.Vector3(), eye = new THREE.Vector3();

/** Seconds it watches him go before the results. */
export const PARTED = 4.8;

/** Follows a racer. Low and close at speed, drops back and under for big air. */
export class Chase {
    constructor(camera) {
        this.camera = camera;
        this.steady = false;
        this.reset({ x: 0, y: 0, z: 0, yaw: 0 });
    }

    reset(p) {
        this.yaw = p.yaw;
        this.y = p.y;
        this.back = 5.3;
        this.air = 0;
        this.shake = 0;
        this.sag = this.sagging = 0;
        this.surge = this.surging = 0;
        this.pull = 0;
        this.rush = 0;
        this.pace = 0;
        this.parted = null;
        this.swing = 0;
        this.way = 1;
        this.fov = 60;
    }

    /** How far off he is, once it has let him go. */
    get away() { return this.parted ? this.camera.position.distanceTo(this.parted.at) : 0; }

    kick(force) { if (!this.steady) this.shake = Math.max(this.shake, force); }

    /** A landing he sinks into carries the camera down after him, and it comes back up a little late. */
    thump(hit) { if (!this.steady) this.sagging -= Math.max(0, hit - 4) * 0.30; }

    /** He is stopped short and the camera isn't: it runs up behind him and is drawn back. */
    lurch(force) { if (!this.steady) { this.surging += force * 9; this.sagging -= force * 1.6; } }

    /** He is over the line: from here the camera falls behind and watches him go. */
    part(c) {
        const { x, y, z } = this.camera.position;
        this.parted = { time: 0, x, y, z, pace: Math.max(8, Math.hypot(c.vx, c.vz)), at: at.clone(), fov: this.camera.fov };
    }

    watch(dt, p, c, world, t) {
        const { camera, parted: q } = this, dx = p.x - q.x, dz = p.z - q.z, away = Math.hypot(dx, dz) || 1;
        q.time += dt;
        // After him, slower and slower, and a little to one side, or he would hide the course ahead of him.
        const pace = q.pace * Math.exp(-q.time * 0.6) * dt / away, aside = Math.max(0, 1 - q.time) * 0.25;
        q.x += (dx - dz * aside) * pace; q.z += (dz + dx * aside) * pace;
        let floor = Math.max(world.surface(q.x, q.z, t), world.terrain.height(q.x, q.z)) + 1.7;
        // Up until no land stands between them.
        for (let i = 1; i < 10; i++) {
            const k = i / 10, land = world.terrain.height(q.x + (p.x - q.x) * k, q.z + (p.z - q.z) * k) + 0.6;
            floor = Math.max(floor, Math.min(floor + 14, (land - (p.y + 1) * k) / (1 - k)));
        }
        q.y += (floor - q.y) * Math.min(1, dt * 2.2);
        q.at.lerp(eye.set(p.x, p.y + 1, p.z), Math.min(1, dt * 7));
        camera.position.set(q.x, q.y, q.z);
        camera.up.set(0, 1, 0);
        camera.lookAt(q.at);
        // A longer lens the further he gets, so that he shrinks but is never lost.
        const want = Math.max(22, Math.min(52, 1000 / away)) * Math.max(1, 1.2 / camera.aspect) ** 0.6;
        q.fov += (want - q.fov) * Math.min(1, dt * 1.6);
        if (Math.abs(camera.fov - q.fov) > 0.01) { camera.fov = q.fov; camera.updateProjectionMatrix(); }
    }

    update(dt, p, c, world, t, { rear = false, wide = 1, count = 0, churn = 0 } = {}) {
        if (this.parted) return this.watch(dt, p, c, world, t);
        const { camera } = this;
        const speed = Math.hypot(c.vx, c.vz);
        const heading = speed > 3 ? p.yaw + turn(Math.atan2(c.vx, c.vz) - p.yaw) * 0.35 : p.yaw;
        this.yaw += turn(heading - this.yaw) * Math.min(1, dt * (c.flying ? 2.2 : 5.2));
        this.air += ((c.flying ? Math.min(1, c.air * 1.8) : 0) - this.air) * Math.min(1, dt * (c.flying ? 3.5 : 2.6));
        this.pull += ((c.boosting ? 1 : 0) - this.pull) * Math.min(1, dt * 4);
        // Fast water, and his own boost: he leaps away from the camera, everything widens, and it takes its time to settle.
        const rush = Math.max(Math.min(1, c.rush * 1.4), c.boosting ? 0.8 : 0), calm = this.steady ? 0.25 : 1;
        this.rush += (rush - this.rush) * Math.min(1, dt * (rush > this.rush ? 9 : 1.6));
        // Speed by itself, long before any boost: the view widens and sinks, he comes closer, and the hull hammers.
        this.pace += (Math.max(0, Math.min(1, (speed - 7) / 19)) - this.pace) * Math.min(1, dt * 2.6);
        if (!this.steady) this.shake = Math.max(this.shake, 0.46 * this.rush, c.flying ? 0 : 0.30 * this.pace, 0.62 * Math.min(1, churn));
        this.y += (p.y - this.y) * Math.min(1, dt * (c.flying ? 5 : 6.5));
        // Tricks with real height get seen from the side, low, against the sky.
        const show = c.flying && c.trick && c.peak > 1.1 && !this.steady && !rear ? 1 : 0;
        if (show && this.swing < 0.05) this.way = (c.trick.way ?? 1) * -1;
        this.swing += (show - this.swing) * Math.min(1, dt * (show ? 3.6 : 4.2));
        // The countdown opens on his face and comes round behind him by Go.
        const f = this.steady ? 1 : Math.min(1, Math.max(0, 1 - (count - 0.45) / 2.55)), open = 1 - f * f * (3 - 2 * f);
        const back = (4.15 + open * 0.5 + speed * 0.022 - this.pace * 1.05 * calm + this.air * 0.9 + this.pull * 0.35 + this.rush * 0.75 * calm + this.swing * 0.4 - Math.max(-0.6, Math.min(1.3, this.surge))) * wide;
        const high = 1.82 - this.pace * 0.30 * calm - this.air * 0.55 - this.swing * 0.9 - this.rush * 0.42 * calm + (wide - 1) * 1.2 - open * 1.05;
        const yaw = this.yaw + (rear ? Math.PI : 0) + this.swing * this.way * 0.8 + open * 2.6;
        eye.set(p.x - Math.sin(yaw) * back, this.y + high, p.z - Math.cos(yaw) * back);
        const floor = Math.max(world.surface(eye.x, eye.z, t), world.terrain.height(eye.x, eye.z)) + 0.75;
        for (let left = dt; left > 0; left -= 0.016) {
            const small = Math.min(left, 0.016);
            this.sagging -= (this.sag * 100 + this.sagging * 9) * small;
            this.sag += this.sagging * small;
            this.surging -= (this.surge * 60 + this.surging * 9) * small;
            this.surge += this.surging * small;
        }
        eye.y = Math.max(Math.max(eye.y, floor) + this.sag, floor - 0.25);
        this.shake = Math.max(0, this.shake - dt * 2.6);
        const j = this.shake * this.shake * 0.16;
        const past = 2.6 * (1 - this.swing * 0.9) * (1 - open);
        at.set(p.x + Math.sin(yaw) * past, this.y + 1.02 + this.air * 0.35 + this.sag * 1.8, p.z + Math.cos(yaw) * past);
        camera.position.set(eye.x + Math.sin(t * 61) * j, eye.y + Math.sin(t * 73 + 1) * j, eye.z + Math.sin(t * 67 + 2) * j);
        camera.up.set(0, 1, 0);
        camera.lookAt(at);
        if (!this.steady) camera.rotateZ((c.lean ?? 0) * -0.15);
        const fov = 57 - open * 9 + Math.min(11, speed * 0.42) + this.pace * 13 * calm + this.pull * 7;
        this.fov += (fov - this.fov) * Math.min(1, dt * 4);
        // Tall screens keep enough of the course in view.
        const tall = Math.max(1, 1.2 / camera.aspect);
        const want = Math.min(108, (this.fov + this.rush * 17 * calm) * tall ** 0.6);
        if (Math.abs(camera.fov - want) > 0.01) { camera.fov = want; camera.updateProjectionMatrix(); }
    }

    /** Circle a point, for the title, results and photo modes. */
    orbit(p, { yaw, up = 0.25, back = 4.6, high = 0.95, fov = 42, side = 0 }) {
        const { camera } = this;
        eye.set(Math.sin(yaw) * Math.cos(up) * back, Math.sin(up) * back, Math.cos(yaw) * Math.cos(up) * back);
        at.set(p.x, p.y + high, p.z);
        camera.up.set(0, 1, 0);
        camera.position.copy(at).add(eye);
        camera.lookAt(at);
        if (side) camera.translateX(side);
        const want = Math.min(96, fov * Math.max(1, 1.15 / camera.aspect) ** 0.7);
        if (Math.abs(camera.fov - want) > 0.01) { camera.fov = want; camera.updateProjectionMatrix(); }
    }
}
