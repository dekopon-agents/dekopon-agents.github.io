import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, cos, dot, faceDirection, float, max, mix, normalize, positionWorld, pow, saturate, sin, smoothstep, texture, uniform, varying, vec2, vec3 } from "three/tsl";

const ALONG = 320, OVER = 28;

/** The sheet of water thrown off the top of the breaker. The face below it is ordinary sea. */
export class Breaker {
    constructor({ nodes, sky, maps, colors }) {
        this.nodes = nodes;
        const { place, size, form, snake, lip, front, window, curl } = nodes.roller;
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

        // A hook in units of wave height: it leaves the face where that is steepest, goes over the top and drops.
        const hook = (v, open) => {
            const w = v.oneMinus(), a = w.mul(w).mul(w), b = w.mul(w).mul(v).mul(3), c = w.mul(v).mul(v).mul(3), d = v.mul(v).mul(v);
            const bend = (from, one, two, three) => a.mul(from).add(b.mul(one)).add(c.mul(two)).add(d.mul(three));
            return vec2(bend(0.30, 0.04, mix(float(0.14), 0.80, open), mix(float(0.18), 0.98, open)), bend(0.46, 0.94, mix(float(0.92), 1.46, open), mix(float(0.90), 0.36, open)));
        };
        const shape = Fn(([u, v]) => {
            const aside = u.mul(size.y).mul(0.46), across = aside.add(form.w.mul(front));
            const grown = nodes.grown(across), torn = nodes.torn(across);
            const strength = smoothstep(form.z.mul(1.033), 1.0, abs(u)).oneMinus().mul(window).mul(grown);
            const wander = sin(across.mul(0.21).add(t.mul(0.5))).mul(0.10).add(sin(across.mul(0.63).sub(t.mul(0.9))).mul(0.05));
            // The lip folds back into the crest before the breaker itself runs out.
            const open = saturate(smoothstep(0.36, 0.68, abs(u)).oneMinus().mul(window).mul(curl).mul(wander.add(0.95)).mul(grown.mul(grown)).mul(torn.mul(0.75).add(0.25)));
            const h = size.x.mul(strength), long = size.z;
            const leaves = front.add(sin(across.sub(snake.z).mul(snake.y)).mul(snake.x)).add(long.mul(lip.x));
            const root = place.xy.add(place.zw.mul(leaves)).add(vec2(place.w, place.z.negate()).mul(across));
            const at = hook(v, open);
            const drip = sin(across.mul(2.9).add(t.mul(3))).mul(sin(across.mul(1.3).sub(t.mul(2)))).mul(0.05).mul(v.mul(v));
            const a = leaves.add(at.x.sub(0.30).mul(h).mul(lip.y));
            const y = nodes.surface(root).x.add(at.y.sub(0.46).sub(drip).mul(h).mul(lip.y)).sub(0.03);
            return vec3(place.x.add(place.z.mul(a)).add(place.w.mul(across)), y, place.y.add(place.w.mul(a)).sub(place.z.mul(across)));
        });
        const at = shape(grid.x, grid.y);
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, fog: false });
        material.positionNode = at;
        const e = 0.02;
        const du = shape(grid.x.add(e), grid.y).sub(shape(grid.x.sub(e), grid.y));
        const dv = shape(grid.x, grid.y.add(e)).sub(shape(grid.x, grid.y.sub(e)));
        const normal = varying(normalize(dv.cross(du)));
        const uvw = varying(vec3(grid.x.mul(size.y).mul(0.46), grid.y, smoothstep(0.40, 0.56, abs(grid.x)).oneMinus().mul(smoothstep(0.05, 0.3, window))));
        // Where the lip has folded away its loose strands go too.
        const loose = varying(smoothstep(0.26, 0.42, abs(grid.x)).oneMinus());
        const across = grid.x.mul(size.y).mul(0.46).add(form.w.mul(front)), there = varying(nodes.torn(across).mul(smoothstep(0.35, 0.75, nodes.grown(across))));
        const lipAt = vec2(uvw.x.div(4.6), smoothstep(0.58, 1.0, uvw.y).oneMinus().clamp(0.02, 0.98));
        material.colorNode = Fn(() => {
            const view = normalize(cameraPosition.sub(positionWorld));
            const n = normalize(normal).mul(faceDirection).toVar();
            const strands = texture(maps.wall, vec2(uvw.x.mul(0.15), uvw.y.mul(0.55).sub(t.mul(0.16))));
            const thin = smoothstep(0.0, 0.9, uvw.y);
            const body = mix(mix(colors.deep, colors.body, thin.mul(0.6)), colors.crest, saturate(smoothstep(0.46, 1.0, strands.g).mul(0.42).add(thin.mul(0.08)))).toVar();
            body.addAssign(vec3(1.0, 0.92, 0.72).mul(pow(strands.r, 5)).mul(0.5));
            const back = pow(saturate(dot(view.negate(), sky.uniforms.sun)), 4);
            // Sun through the curl turns it emerald, not grey.
            body.mulAssign(vec3(0.62, 1.04, 0.98).add(vec3(0.10, 0.30, 0.16).mul(back)));
            // The outer side is laced with foam; the inside of the curl stays glassy.
            const lace = texture(maps.foam, vec2(uvw.x.mul(0.20), uvw.y.mul(0.70).sub(t.mul(0.08))));
            const outer = faceDirection.greaterThan(0).select(1.0, 0.0);
            const veil = max(lace.g.mul(0.9), lace.b.mul(smoothstep(0.35, 0.75, uvw.y))).mul(outer);
            const edge = texture(maps.lip, lipAt), ragged = uvw.y.add(lace.r.sub(0.5).mul(0.34));
            const light = float(0.92).add(saturate(n.y).mul(0.12));
            return mix(mix(body, colors.foam.mul(light), veil), edge.rgb.mul(1.06), edge.a.mul(smoothstep(0.54, 0.60, ragged)));
        })();
        material.opacityNode = max(smoothstep(0.80, 0.72, uvw.y), texture(maps.lip, lipAt).a.mul(loose)).mul(uvw.z).mul(smoothstep(0.0, 0.24, uvw.y)).mul(there);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
    }

    /** Spray torn off the lip and thrown up where it lands. */
    shed(spray, sea, time, camera, amount) {
        const r = sea.waves.roller;
        if (!r) return;
        const { front, window: strength } = this.nodes;
        if (strength < 0.3) return;
        amount *= r.curl;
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

    /** Below this strength the sheet is fully clear. */
    update(waves) { this.mesh.visible = Boolean(waves.roller) && this.nodes.roller.window.value > 0.05; }
}
