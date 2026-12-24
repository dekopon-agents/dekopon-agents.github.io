import { Sparks } from "./spray.js";

/** Colours that go up together, by their place in the glints' own palette. */
const PALETTES = [[0, 1, 5], [3, 5, 0], [2, 5, 4], [1, 3], [0, 5]];

/** Rockets out of the water, and what they turn into. One pool for everybody who sets some off. */
export class Fireworks {
    constructor(count = 1500) {
        this.sparks = new Sparks(count);
        this.mesh = this.sparks.mesh;
        this.shells = [];
        this.lit = 0;
    }

    /** Up from the water somewhere ahead of him, so there is always one to see. A lower one is smaller too, and stays in view of somebody racing. */
    launch({ x, z, yaw }, far = 95 + Math.random() * 60, aside = (Math.random() - 0.5) * 1.1, wait = 0, high = 1) {
        const a = yaw + aside;
        this.shells.push({ x: x + Math.sin(a) * far, y: 1, z: z + Math.cos(a) * far, vx: (Math.random() - 0.5) * 5, vy: (31 + Math.random() * 11) * high, vz: (Math.random() - 0.5) * 5, wait, high, fuse: 1.15 + Math.random() * 0.45, colors: PALETTES[Math.floor(Math.random() * PALETTES.length)] });
    }

    update(dt) {
        const { sparks: { pool } } = this;
        for (const s of this.shells) {
            if ((s.wait -= dt) > 0) continue;
            s.fuse -= dt;
            s.vy -= 9.8 * dt;
            s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
            if (s.fuse > 0) { for (const back of [0, 0.5]) pool.add({ x: s.x - s.vx * dt * back, y: s.y - s.vy * dt * back, z: s.z - s.vz * dt * back, vx: 0, vy: -1, vz: 0, size: 0.5, life: 0.35, drag: 1, fall: 0.2, kind: s.colors[0] }); continue; }
            for (let i = 0; i < 90; i++) {
                const up = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, flat = Math.sqrt(1 - up * up), out = (i % 3 ? 33 : 17) * s.high * (0.92 + Math.random() * 0.16);
                pool.add({ x: s.x, y: s.y, z: s.z, vx: Math.cos(a) * flat * out, vy: up * out, vz: Math.sin(a) * flat * out, size: 1.1 + Math.random() * 0.8, life: 1.3 + Math.random() * 0.8, drag: 1.7, fall: 0.22, kind: s.colors[i % s.colors.length], spin: Math.random() * 6, turn: 2 });
            }
            this.onburst?.(s);
        }
        this.shells = this.shells.filter(s => s.fuse > 0);
        if (this.shells.length) this.lit = 3;
        if ((this.lit -= dt) > 0 || pool.live) this.sparks.update(dt);
    }

    /** Nothing in the air from the race before. */
    clear() {
        this.shells = [];
        this.sparks.pool.clear();
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
