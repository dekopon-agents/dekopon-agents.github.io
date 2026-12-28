import * as THREE from "three/webgpu";
import { abs, attribute, cameraProjectionMatrix, cameraViewMatrix, float, fract, max, mix, positionGeometry, saturate, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from "three/tsl";
import { AGAINST } from "../sim/guide.js";
import { TRAIL, coming, trail } from "../sim/hoops.js";

/** How high an arch stands, how thick its tube is, and half as wide as it is modelled. */
const HIGH = 8.2, THICK = 0.72, HALF = 12.5;
/** Half the opening of the arch over a shortcut, and how far in it stands. */
const NARROW = 6.4, INSIDE = 12;
/** Metres at which the arches come up, and how far behind him one goes down again: by then the camera is through it too. */
const SEEN = 175, PASSED = -10;
/** The trail: half as wide as it is, metres from one arrow to the next, and how fast they run ahead of him. */
const SLIM = 1.15, APART = 4.4, RUN = 24;
/** What says "this way", what says "or this way", and white between them. */
const WAY = "#ff2f7d", SHORT = "#ffc21a";

/** What leads him round: the next two arches, the trail to them, and the gold arch over every shortcut. sim/hoops.js says where. */
export class Guide {
    constructor(view, world) {
        const { course } = world, look = course.guide ?? {};
        Object.assign(this, { view, world });
        this.color = new THREE.Color(look.color ?? WAY);
        this.gold = new THREE.Color(look.short ?? SHORT);
        this.group = new THREE.Group();
        const over = way => { const at = way.at(INSIDE); return { ...at, s: way.s, until: way.s + INSIDE, half: NARROW, way }; };
        this.arches = [...world.hoops.filter(h => h.half), ...world.ways.map(over)].map(h => ({ ...h, up: 0 }));
        this.points = [];
        this.raise();
        this.lay();
    }

    /** Blown-up arches, all in one draw. */
    raise() {
        const most = this.arches.length, points = [];
        for (let i = 0; i <= 24; i++) { const a = Math.PI * (1 - i / 24); points.push(new THREE.Vector3(Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.62 * HALF, Math.sin(a) ** 0.72 * HIGH, 0)); }
        points[0].y = points[24].y = -1.6;
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 72, THICK, 12), geometry = new THREE.InstancedBufferGeometry().copy(tube);
        geometry.instanceCount = 0;
        this.places = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
        this.shapes = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
        this.paints = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
        for (const [name, list] of [["place", this.places], ["shape", this.shapes], ["paint", this.paints]]) geometry.setAttribute(name, list.setUsage(THREE.DynamicDrawUsage));
        // shape: how wide against the model, how high it floats, how thick its tube is drawn. paint: colour and how bright.
        const place = attribute("place", "vec4"), shape = attribute("shape", "vec4"), paint = varying(attribute("paint", "vec4")), normal = attribute("normal", "vec3");
        const p = positionGeometry, x = p.x.mul(shape.x).add(normal.x.mul(shape.z)), y = p.y.mul(shape.w).add(shape.y).add(normal.y.mul(shape.z)), z = p.z.add(normal.z.mul(shape.z));
        const material = new THREE.MeshBasicNodeMaterial({ fog: false });
        material.positionNode = vec3(place.x.sub(x.mul(place.w)).add(z.mul(place.z)), y, place.y.add(x.mul(place.z)).add(z.mul(place.w)));
        const light = varying(normal.y.mul(0.17).add(abs(normal.x).mul(0.05)).add(0.86)), stripe = smoothstep(0.46, 0.5, abs(fract(uv().x.mul(9)).sub(0.5)).mul(2).oneMinus().mul(0.9));
        material.colorNode = mix(vec3(1.0, 0.97, 0.92), paint.rgb, stripe).mul(light).mul(paint.a);
        this.hoops = new THREE.Mesh(geometry, material);
        this.hoops.frustumCulled = false;
        this.group.add(this.hoops);
        tube.dispose();
    }

    /** Arrows on the water. Where they lie is worked out anew every frame. */
    lay() {
        const { nodes, wake } = this.view, { points, step } = TRAIL, across = [], index = [], geometry = new THREE.BufferGeometry();
        for (let i = 0; i < points; i++) for (const side of [-1, 0, 1]) across.push(side, i * step, i / (points - 1));
        for (let i = 0; i + 1 < points; i++) for (const k of [0, 1]) { const a = i * 3 + k, b = a + 3; index.push(a, b, a + 1, b, b + 1, a + 1); }
        this.spots = new THREE.Float32BufferAttribute(new Float32Array(points * 9), 3).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("position", this.spots);
        geometry.setAttribute("lane", new THREE.Float32BufferAttribute(across, 3));
        geometry.setIndex(index);
        this.shift = uniform(0);
        this.strong = uniform(0);
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        material.forceSinglePass = true;
        // The height that comes with each point is that of a flume, where he is on one.
        const flat = vec2(positionGeometry.x, positionGeometry.z), high = max(nodes.surface(flat).x.add(wake.lift(flat)), positionGeometry.y).add(0.05);
        const seen = cameraViewMatrix.mul(vec4(vec3(flat.x, high, flat.y), 1)).toVar(), drawn = cameraProjectionMatrix.mul(seen).toVar(), nearer = cameraProjectionMatrix.mul(vec4(seen.xy, seen.z.mul(0.982), 1));
        material.vertexNode = vec4(drawn.xy, nearer.z.div(nearer.w).mul(drawn.w), drawn.w);
        const lane = varying(attribute("lane", "vec3")), side = abs(lane.x), run = fract(lane.y.add(side.mul(-1.5)).add(this.shift).div(APART).negate()).oneMinus();
        const arrow = smoothstep(0.34, 0.40, run).mul(smoothstep(0.86, 0.80, run)), core = smoothstep(0.42, 0.48, run).mul(smoothstep(0.78, 0.72, run)).mul(smoothstep(0.90, 0.80, side));
        const ends = smoothstep(0, 0.10, lane.z).mul(smoothstep(1, 0.72, lane.z));
        material.colorNode = mix(vec3(1.0, 0.97, 0.92), uniform(this.color), core);
        material.opacityNode = saturate(arrow.mul(smoothstep(1.0, 0.93, side))).mul(ends).mul(float(0.92)).mul(this.strong);
        this.path = new THREE.Mesh(geometry, material);
        this.path.frustumCulled = false;
        this.path.renderOrder = 2;
        this.group.add(this.path);
    }

    update(dt, race) {
        const { view, world } = this, p = race?.player, on = Boolean(p) && p.finish === null && !race.done && !view.party && !(race.mode === "free" && race.time < 0);
        this.group.visible = on;
        if (!on) return;
        this.stand(dt, race, p);
        // Turning into a shortcut or out of one, it goes and comes back rather than jumping across.
        const path = p.way ?? p.cut, lost = p.craft.down > 0;
        if (path !== this.on) { this.on = path; this.strong.value = 0; }
        this.strong.value += ((view.trailing === false || lost ? 0 : 1) - this.strong.value) * Math.min(1, dt * 5);
        this.path.visible = this.strong.value > 0.02;
        if (!this.path.visible) return;
        trail(world, p, this.points);
        const { array } = this.spots, { points } = this, last = points.length - 1;
        points.forEach(({ x, z }, i) => {
            const a = points[Math.max(0, i - 1)], b = points[Math.min(last, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / d * SLIM, dz = (b.z - a.z) / d * SLIM;
            let high = -50;
            for (const falls of world.falls) high = Math.max(high, falls.height(x, z));
            for (let k = 0; k < 3; k++) { const at = (i * 3 + k) * 3; array[at] = x - dz * (1 - k); array[at + 1] = Math.max(-50, high); array[at + 2] = z + dx * (1 - k); }
        });
        this.spots.needsUpdate = true;
        this.shift.value = (((race.player.travelled - race.clock * RUN) % APART) + APART) % APART;
    }

    /** Which arches are up. */
    stand(dt, race, p) {
        const { view: { sea, time }, world: { route }, places, shapes, paints } = this, next = coming(this.world, p.s), away = Math.abs(p.offset ?? 0) > 0 && p.wrong >= AGAINST;
        let n = 0;
        for (const arch of this.arches) {
            const until = route.ahead(p.s, arch.until ?? arch.s), mine = until > PASSED && until < (arch.way ? 105 : SEEN) && (until < 2 ? arch.up > 0 : arch.way ? !p.way : !away && next.some(h => h.s === arch.s));
            arch.up = Math.max(0, Math.min(1, arch.up + (mine ? dt * 1.8 : -dt * 8)));
            if (!arch.up) continue;
            const f = arch.up * arch.up * (3 - 2 * arch.up), first = arch.way || arch.s === next[0].s, { r, g, b } = arch.way ? this.gold : this.color;
            places.setXYZW(n, arch.x, arch.z, Math.sin(arch.yaw), Math.cos(arch.yaw));
            shapes.setXYZW(n, arch.half / HALF, sea.height(arch.x, arch.z, time) * 0.6 - (1 - f) * (HIGH + 1), first ? 0.12 + Math.sin(time * 5) * 0.10 : -0.12, arch.way ? 0.82 : 1);
            // The nearer of the two is the brighter.
            paints.setXYZW(n++, r, g, b, first ? 1.06 : 0.86);
        }
        this.hoops.geometry.instanceCount = n;
        this.hoops.visible = n > 0;
        for (const list of [places, shapes, paints]) list.needsUpdate = true;
    }

    dispose() { for (const mesh of [this.hoops, this.path]) { mesh.geometry.dispose(); mesh.material.dispose(); } }
}
