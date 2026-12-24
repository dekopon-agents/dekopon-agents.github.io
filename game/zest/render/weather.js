import * as THREE from "three/webgpu";
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, fract, length, mix, positionGeometry, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from "three/tsl";

/** Metres each way of the box round the eye that it all falls in, and the most pieces in it. */
const BOX = new THREE.Vector3(34, 18, 34), MOST = 1100;
// speed: metres a second down. size: half a piece's width. long: how far it is drawn out along its way. sway: how far it wanders.
const KINDS = {
    snow: { speed: 1.5, size: 0.030, long: 1, sway: 0.7, solid: 0.92 },
    rain: { speed: 15, size: 0.010, long: 40, sway: 0, solid: 0.42 },
    dust: { speed: -0.05, size: 0.014, long: 1, sway: 1.1, solid: 0.55 }
};

/** Snow, rain or dust round the camera. The pieces never move in memory: the shader wraps them round the eye. */
export class Weather {
    constructor(time, scale = 1) {
        this.most = Math.round(MOST * scale);
        const geometry = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(this.most * 4);
        let seed = 11;
        for (let i = 0; i < seeds.length; i++) seeds[i] = (seed = seed * 16807 % 2147483647) / 2147483647;
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
        geometry.instanceCount = 0;
        const u = this.uniforms = { size: uniform(0.03), long: uniform(1), sway: uniform(0), fall: uniform(new THREE.Vector3()), way: uniform(new THREE.Vector3(0, -1, 0)), color: uniform(new THREE.Color()), solid: uniform(1) };
        const s = attribute("seed", "vec4"), corner = positionGeometry.xy;
        const drift = vec3(sin(time.mul(0.9).add(s.w.mul(40))), sin(time.mul(0.7).add(s.x.mul(30))).mul(0.3), sin(time.mul(1.1).add(s.y.mul(50)))).mul(u.sway);
        const at = fract(s.xyz.add(u.fall.mul(s.w.mul(0.5).add(0.75))).add(drift.sub(cameraPosition).div(BOX))).sub(0.5).mul(BOX).toVar();
        const seen = cameraViewMatrix.mul(vec4(at.add(cameraPosition), 1)), far = length(at);
        // What is drawn out leans the way it falls.
        const grown = u.size.mul(s.x.mul(0.8).add(0.6)).mul(far.mul(0.05).add(0.7));
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
        const down = cameraViewMatrix.mul(vec4(u.way, 0)).xy, up = down.div(length(down).max(0.001)).negate();
        material.vertexNode = cameraProjectionMatrix.mul(seen.add(vec4(up.mul(corner.y).mul(u.long).add(vec2(up.y, up.x.negate()).mul(corner.x)).mul(grown), 0, 0)));
        // Nothing lands on the lens, and nothing pops at the edge of the box.
        const clear = varying(smoothstep(1.2, 3.2, far).mul(smoothstep(0.5 * BOX.x, 0.36 * BOX.x, far))), here = varying(corner);
        material.colorNode = u.color;
        material.opacityNode = mix(smoothstep(1.0, 0.35, length(here)), smoothstep(1, 0, here.x.abs()).mul(smoothstep(1, 0.2, here.y.abs())), smoothstep(2, 3, u.long)).mul(clear).mul(u.solid);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 4;
        this.wind = [0, 0];
    }

    /** shade: how bright the light on it is. */
    apply({ kind, much, color, wind }, shade = 1) {
        this.kind = KINDS[kind];
        this.mesh.geometry.instanceCount = this.kind ? Math.round(this.most * Math.min(1, much)) : 0;
        if (!this.kind) return;
        const u = this.uniforms;
        for (const key of ["size", "long", "sway", "solid"]) u[key].value = this.kind[key];
        u.color.value.set(color).multiplyScalar(shade);
        this.wind = wind;
        // Flakes and dust stay upright.
        u.way.value.set(...this.kind.long > 1 ? [wind[0], -this.kind.speed, wind[1]] : [0, -1, 0]).normalize();
    }

    update(dt) {
        if (!this.kind) return;
        const { value } = this.uniforms.fall;
        value.x = (value.x + this.wind[0] * dt / BOX.x) % 4;
        value.y = (value.y - this.kind.speed * dt / BOX.y) % 4;
        value.z = (value.z + this.wind[1] * dt / BOX.z) % 4;
    }
}
