import * as THREE from "three/webgpu";
import { fract, mix, saturate, smoothstep, texture, uv, vec2, vec3 } from "three/tsl";

/** Pieces up the slope and across it, and down the curtain. */
const UP = 24, ACROSS = 10, DOWN = 12;
/** Metres the curtain leaps out from the edge, and how far under the sea it goes on. */
const LEAP = 1.9, UNDER = 0.9;
/** How fast it runs up the flume, in metres a second, and from one arrow to the next. */
const PACE = 7, APART = 4.6;
/** Metres from which spray at its foot can be seen. */
const NEAR = 75;

/** A flume and the waterfall off the end of it. What it does is decided in sim/ways.js. */
export class FallsView {
    constructor({ maps, nodes, colors }, falls) {
        this.falls = falls;
        this.group = new THREE.Group();
        const { long, wide, high } = falls, { time } = nodes;
        const sheet = (rows, spot, material) => {
            const positions = [], uvs = [], index = [];
            for (let i = 0; i <= rows; i++) for (let k = 0; k <= ACROSS; k++) { const v = (k / ACROSS - 0.5) * wide, { x, y, z, w } = spot(i / rows, v); positions.push(x, y, z); uvs.push(v, w); }
            for (let i = 0; i < rows; i++) for (let k = 0; k < ACROSS; k++) { const a = i * (ACROSS + 1) + k, b = a + ACROSS + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
            geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
            geometry.setIndex(index);
            geometry.computeVertexNormals();
            const mesh = new THREE.Mesh(geometry, material);
            this.group.add(mesh);
            return mesh;
        };
        const at = uv();
        // Up the flume: dark water laced with foam, and the arrows of fast water.
        const slope = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
        const lace = texture(maps.foam, vec2(at.x.mul(0.16), at.y.sub(time.mul(PACE)).mul(0.09))).r, fine = texture(maps.foam, vec2(at.x.mul(0.41), at.y.sub(time.mul(PACE * 1.25)).mul(0.17))).r;
        const run = fract(at.y.add(at.x.abs().mul(0.8)).sub(time.mul(PACE)).div(APART)), lane = smoothstep(3.0, 2.7, at.x.abs()), arrow = smoothstep(0.52, 0.60, run).mul(smoothstep(0.98, 0.93, run)).mul(lane).mul(smoothstep(0.5, 3, at.y));
        const banks = smoothstep(wide / 2 - 3.6, wide / 2 - 1.4, at.x.abs()), edge = smoothstep(long - 2.4, long, at.y);
        const running = mix(mix(colors.body, colors.crest, 0.45), colors.foam, saturate(smoothstep(0.42, 0.75, lace).mul(0.7).add(smoothstep(0.5, 0.85, fine).mul(0.4)).add(banks.mul(0.8)).add(edge.mul(0.85))));
        slope.colorNode = mix(running, vec3(1.0, 0.33, 0.014), arrow.mul(0.92).mul(edge.oneMinus()));
        sheet(UP, (f, v) => ({ ...falls.spot(f * long, v), y: falls.rise(f * long) + 0.03, w: f * long }), slope);
        // Over the edge: long white strands with the sea's own colour between them.
        const curtain = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
        const strand = texture(maps.foam, vec2(at.x.mul(0.30), at.y.sub(time.mul(5.2)).mul(0.055))).r, thin = texture(maps.foam, vec2(at.x.mul(0.85), at.y.sub(time.mul(7.4)).mul(0.07))).r;
        const foot = smoothstep(high - 1.0, high + 0.4, at.y);
        curtain.colorNode = mix(mix(colors.body, colors.crest, 0.75), colors.foam, saturate(smoothstep(0.25, 0.62, strand).mul(0.75).add(smoothstep(0.4, 0.8, thin).mul(0.45)).add(foot).add(smoothstep(0.7, 0, at.y))));
        sheet(DOWN, (f, v) => ({ ...falls.spot(long + LEAP * Math.sqrt(f), v), y: high + 0.03 - f * (high + UNDER), w: f * (high + UNDER) }), curtain);
    }

    /** Spray and churned water at its foot. */
    update(dt, view) {
        const { falls } = this, { x, z } = falls.spot(falls.long + LEAP), eye = view.camera.position;
        if (Math.hypot(x - eye.x, z - eye.z) > NEAR) return;
        for (const side of [-0.32, 0, 0.32]) { const p = falls.spot(falls.long + LEAP + 1.2, side * falls.wide); view.wake.stamp(p.x, p.z, 3, 1.4 * dt); }
        for (let due = dt * (view.calm ? 8 : 34) * view.quality.spray; due > 0; due--) {
            if (Math.random() > due) continue;
            const p = falls.spot(falls.long + LEAP + Math.random() * 0.8, (Math.random() - 0.5) * falls.wide * 0.9);
            view.spray.burst(p.x, view.sea.height(p.x, p.z, view.time) + 0.2, p.z, falls.sin * (1 + Math.random() * 2), 1.6 + Math.random() * 2.2, falls.cos * (1 + Math.random() * 2), 1.3, 1.2);
        }
    }

    dispose() { for (const { geometry, material } of this.group.children) { geometry.dispose(); material.dispose(); } }
}
