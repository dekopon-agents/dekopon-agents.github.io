import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, cos, dot, faceDirection, float, max, mix, normalize, positionWorld, pow, saturate, sin, smoothstep, texture, uniform, varying, vec2, vec3 } from "three/tsl";

const ALONG = 150, OVER = 26;

/** The sheet of water thrown off the top of the breaker. The face below it is ordinary sea. */
export class Breaker {
    constructor({ nodes, sky, maps, colors }) {
        this.nodes = nodes;
        this.peel = uniform(0);
        this.curl = uniform(1);
        const { place, size, front, window } = nodes.roller;
        const t = nodes.time;
        const positions = [], index = [];
        for (let i = 0; i <= ALONG; i++) for (let j = 0; j <= OVER; j++) positions.push(i / ALONG * 2 - 1, j / OVER, 0);
        for (let i = 0; i < ALONG; i++) for (let j = 0; j < OVER; j++) {
            const a = i * (OVER + 1) + j;
            index.push(a, a + 1, a + OVER + 2, a, a + OVER + 2, a + OVER + 1);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("grid", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setIndex(index);
        const grid = attribute("grid", "vec3");

        const shape = Fn(([u, v]) => {
            const across = u.mul(size.y).mul(0.46);
            const wander = sin(across.mul(0.21).add(t.mul(0.5))).mul(0.10).add(sin(across.mul(0.63).sub(t.mul(0.9))).mul(0.05));
            const open = smoothstep(1.0, 0.72, abs(u)).mul(window).mul(this.curl).mul(wander.add(0.95));
            const h = size.x.mul(window);
            const root = place.xy.add(place.zw.mul(front.sub(0.12))).add(vec2(place.w, place.z.negate()).mul(across));
            const crest = nodes.surface(root).x;
            // Leaves the crest level, arcs forward and drops.
            const reach = v.mul(1.30).sub(pow(v, 3).mul(0.34)).mul(open);
            const lift = v.mul(0.34).sub(v.mul(v).mul(0.46)).sub(pow(v, 4).mul(0.50)).mul(open);
            const drip = sin(across.mul(5.1).add(t.mul(3))).mul(sin(across.mul(2.3).sub(t.mul(2)))).mul(0.045).mul(v.mul(v));
            const a = front.add(reach.mul(h)).sub(0.12);
            const y = crest.sub(0.06).add(h.mul(lift.sub(drip))).sub(open.oneMinus().mul(0.35));
            return vec3(place.x.add(place.z.mul(a)).add(place.w.mul(across)), y, place.y.add(place.w.mul(a)).sub(place.z.mul(across)));
        });
        const at = shape(grid.x, grid.y);
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, fog: false });
        material.positionNode = at;
        const e = 0.02;
        const du = shape(grid.x.add(e), grid.y).sub(shape(grid.x.sub(e), grid.y));
        const dv = shape(grid.x, grid.y.add(e)).sub(shape(grid.x, grid.y.sub(e)));
        const normal = varying(normalize(dv.cross(du)));
        const uvw = varying(vec3(grid.x.mul(size.y).mul(0.46), grid.y, window));
        const lipAt = vec2(uvw.x.div(4.6), smoothstep(0.58, 1.0, uvw.y).oneMinus());
        material.colorNode = Fn(() => {
            const view = normalize(cameraPosition.sub(positionWorld));
            const n = normalize(normal).mul(faceDirection).toVar();
            const streak = texture(maps.water, vec2(uvw.x.mul(0.21), uvw.y.mul(0.10).sub(t.mul(0.05)))).b;
            const fine = texture(maps.water, vec2(uvw.x.mul(0.77), uvw.y.mul(0.16).sub(t.mul(0.10)))).b;
            const thin = smoothstep(0.0, 0.9, uvw.y);
            const body = mix(mix(colors.deep, colors.body, 0.55), colors.crest, saturate(thin.mul(0.30).add(0.12).add(streak.sub(0.5).mul(2.0)).add(fine.sub(0.5).mul(1.6)))).toVar();
            const back = pow(saturate(dot(view.negate(), sky.uniforms.sun)), 4);
            body.addAssign(sky.uniforms.glow.mul(back).mul(0.10));
            // The outer side is laced with foam; the inside of the curl stays glassy.
            const lace = texture(maps.foam, vec2(uvw.x.mul(0.20), uvw.y.mul(0.70).sub(t.mul(0.08))));
            const outer = faceDirection.greaterThan(0).select(1.0, 0.0);
            const veil = max(lace.g.mul(0.9), lace.b.mul(smoothstep(0.35, 0.75, uvw.y))).mul(outer);
            const edge = texture(maps.lip, lipAt);
            const light = float(0.92).add(saturate(n.y).mul(0.12));
            return mix(mix(body, colors.foam.mul(light), veil), edge.rgb.mul(1.06), edge.a.mul(smoothstep(0.50, 0.66, uvw.y)));
        })();
        material.opacityNode = max(smoothstep(0.80, 0.72, uvw.y), texture(maps.lip, lipAt).a).mul(smoothstep(0.0, 0.08, uvw.z));
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
    }

    /** Spray torn off the lip and thrown up where it lands. */
    shed(spray, sea, time, camera, amount) {
        const r = sea.waves.roller;
        if (!r) return;
        const { front, strength } = sea.rollerAt(r.x, r.z, time);
        if (strength < 0.3) return;
        const h = r.height * strength;
        const camAcross = (camera.position.x - r.x) * r.dz - (camera.position.z - r.z) * r.dx;
        for (let i = 0; i < amount; i++) {
            const across = Math.max(-r.width * 0.36, Math.min(r.width * 0.36, camAcross + (Math.random() - 0.5) * 26));
            const lands = Math.random() < 0.55;
            const a = front + h * (lands ? 0.86 : 0.45 + Math.random() * 0.35);
            const y = lands ? 0.1 : h * (0.92 + Math.random() * 0.12);
            const x = r.x + r.dx * a + r.dz * across, z = r.z + r.dz * a - r.dx * across;
            if (lands && Math.random() < 0.5) spray.crown(x, y, z, 0.35 + Math.random() * 0.5, r.dx * r.speed, r.dz * r.speed);
            else spray.burst(x, y, z, r.dx * (r.speed + 1), lands ? 3.2 : 1.6, r.dz * (r.speed + 1), 0.8, 1.2);
        }
    }

    update(waves) { this.mesh.visible = Boolean(waves.roller); }
}
