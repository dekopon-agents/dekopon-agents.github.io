import * as THREE from "three/webgpu";
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, max, mix, positionGeometry, saturate, sign, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from "three/tsl";
import { mark } from "./props.js";

/** Pieces round a ring and across it, the most rings drawn at once, and metres of picture to one repeat. */
const AROUND = 44, ACROSS = 4, MOST = 72, TILE = 1.25;
/** Metres a ring starts inside what it goes round, so no water shows between them. */
const TUCK = 0.14;

/** White water where something stands in the sea: a ragged ring lying on the surface round every hull, buoy and post. */
export class Froth {
    constructor({ maps, nodes, wake, colors }) {
        const geometry = new THREE.InstancedBufferGeometry(), positions = [], index = [];
        for (let i = 0; i <= ACROSS; i++) for (let k = 0; k < AROUND; k++) positions.push(k / AROUND * Math.PI * 2, (i / ACROSS) ** 1.5, 0);
        for (let i = 0; i < ACROSS; i++) for (let k = 0; k < AROUND; k++) {
            const a = i * AROUND + k, b = i * AROUND + (k + 1) % AROUND;
            index.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
        }
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setIndex(index);
        geometry.instanceCount = 0;
        this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(MOST * 12), 12).setUsage(THREE.DynamicDrawUsage);
        // place: x, z, sine and cosine of the heading. shape: half width, half length, how square, how far the froth reaches. more: strength, seed, how far the water has slid past.
        const [place, shape, more] = ["place", "shape", "more"].map((name, i) => {
            geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4));
            return attribute(name, "vec4");
        });
        const angle = positionGeometry.x, off = mix(-TUCK, shape.w, positionGeometry.y).toVar();
        const round = v => sign(v).mul(v.abs().max(0.0001).pow(shape.z));
        const local = vec2(round(sin(angle)).mul(shape.x.add(off).max(0)), round(cos(angle)).mul(shape.y.add(off).max(0))).toVar();
        const flat = vec2(place.x.add(local.y.mul(place.z)).sub(local.x.mul(place.w)), place.y.add(local.y.mul(place.w)).add(local.x.mul(place.z))).toVar();
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        material.forceSinglePass = true;
        // Far off, the sea is drawn in pieces too big to follow every ripple, so the ring counts as a little nearer than it is or the sea would cover it.
        const seen = cameraViewMatrix.mul(vec4(vec3(flat.x, nodes.surface(flat).x.add(wake.lift(flat)).add(0.012), flat.y), 1)).toVar(), drawn = cameraProjectionMatrix.mul(seen).toVar(), nearer = cameraProjectionMatrix.mul(vec4(seen.xyz.mul(0.985), 1)).toVar();
        material.vertexNode = vec4(drawn.xy, nearer.z.div(nearer.w).mul(drawn.w), drawn.w);
        const t = nodes.time, out = varying(off), reach = varying(shape.w), strong = varying(more.x), seed = varying(more.y);
        const at = varying(vec2(local.x, local.y.add(more.z)).div(TILE).add(more.y));
        const lace = texture(maps.foam, at.add(vec2(sin(t.mul(0.7).add(seed)).mul(0.03), t.mul(0.018))));
        const broad = texture(maps.foam, at.mul(0.37).sub(vec2(t.mul(0.02), 0)));
        // It washes out and draws back, further in some places than others.
        const breath = sin(t.mul(1.9).add(seed.mul(9)).add(broad.r.mul(4))).mul(0.16).add(0.84);
        const left = saturate(out.div(reach.mul(broad.r.mul(0.95).add(0.30)).mul(breath)).oneMinus()).mul(strong).toVar();
        const lip = smoothstep(0.055, 0.0, out.add(broad.r.sub(0.5).mul(0.05))).mul(strong);
        const mask = saturate(max(lip, smoothstep(left.oneMinus(), left.oneMinus().add(0.22), lace.r.mul(0.75).add(lace.b.mul(0.25))).mul(smoothstep(0.02, 0.20, left)))).toVar();
        material.colorNode = mix(mix(colors.crest, colors.foam, 0.62), colors.foam, smoothstep(0.35, 0.95, mask));
        material.opacityNode = mask.mul(0.95);
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
        this.mesh.visible = false;
        this.count = 0;
    }

    /** One ring for this frame. */
    ring(x, z, yaw, { a, b = a, square = 1 }, { wide = 0.35, strong = 1, seed = 0, slid = 0 } = {}) {
        if (this.count >= MOST || strong < 0.03) return;
        this.data.array.set([x, z, Math.sin(yaw), Math.cos(yaw), a, b, square, wide, strong, seed, slid % (TILE * 100), 0], this.count++ * 12);
    }

    /** Send what was asked for since the last time. */
    flush() {
        this.mesh.geometry.instanceCount = this.count;
        this.mesh.visible = this.count > 0;
        if (this.count) mark(this.data, 0, this.count * 12);
        this.count = 0;
    }
}

/**
 * Where a model cuts the water when its origin is `high` below the surface: each separate foot as { x, z, a, b, square }.
 * square is 1 for a round one and near 0 for a box.
 */
export function feet(parts, high = 0) {
    const cut = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const { geometry: { index, attributes: { position } } } of parts) for (let i = 0; i < index.count; i += 3) {
        v.forEach((p, k) => p.fromBufferAttribute(position, index.getX(i + k)));
        for (let k = 0; k < 3; k++) {
            const p = v[k], q = v[(k + 1) % 3];
            if (p.y < high === q.y < high) continue;
            const f = (high - p.y) / (q.y - p.y);
            cut.push([p.x + (q.x - p.x) * f, p.z + (q.z - p.z) * f]);
        }
    }
    cut.sort((p, q) => p[0] - q[0]);
    const groups = [];
    for (const p of cut) { if (!groups.length || p[0] - groups.at(-1).at(-1)[0] > 0.3) groups.push([]); groups.at(-1).push(p); }
    return groups.filter(group => group.length > 5).map(group => {
        const zs = group.map(p => p[1]), x0 = group[0][0], x1 = group.at(-1)[0], z0 = Math.min(...zs), z1 = Math.max(...zs), x = (x0 + x1) / 2, z = (z0 + z1) / 2, a = Math.max(0.02, (x1 - x0) / 2), b = Math.max(0.02, (z1 - z0) / 2);
        const corner = Math.max(...group.map(p => Math.abs((p[0] - x) / a * (p[1] - z) / b)));
        return { x, z, a, b, square: Math.min(1, Math.max(0.12, -Math.log2(Math.max(0.01, corner)))) };
    });
}
