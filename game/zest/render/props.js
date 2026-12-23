import * as THREE from "three/webgpu";
import { attribute, positionLocal, sin, uniform, vec3 } from "three/tsl";
import { Paints, merge } from "./materials.js";
import { FAR } from "./stage.js";

// Full sun eases bright orange to pink, so the golden one starts out yellower and keeps less of its own light.
const GOLDEN = new THREE.Color(0.95, 1.30, 0.42);

/** What bends in the wind, and how much. */
const WINDY = [["palm", 1], ["grass", 0.6], ["cedar-tree", 0.5], ["tree-clump", 0.4], ["bush", 0.4], ["flower", 0.4], ["citrus", 0.4], ["bunting", 0.25]];

/** How far each vertex leans: nothing at the roots, more toward the top. */
const sway = strength => ({
    sway: {
        size: 1,
        fill(out, at, { geometry, matrix }, i) {
            if (!strength) return;
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const scale = Math.hypot(matrix.elements[4], matrix.elements[5], matrix.elements[6]), high = geometry.boundingBox.max.y * scale;
            out[at] = strength * (Math.max(0, geometry.attributes.position.getY(i) * scale) / high) ** 2 * high * 0.3;
        }
    }
});

/** Models indexed by node name, each as a list of { geometry, material }. Every model sits at the file's origin. */
export class Props {
    constructor(stage) {
        this.stage = stage;
        this.nodes = new Map();
        this.files = new Set();
        this.time = uniform(0);
    }

    async load(...files) {
        files = files.filter(file => !this.files.has(file));
        // Without its kit a buoy is judged but never drawn, so a failed one fails the load.
        const loaded = await Promise.all(files.map(file => this.stage.model("props/" + file)));
        for (const file of files) this.files.add(file);
        const paints = new Paints(0.2), fresh = [];
        for (const gltf of loaded) for (const node of gltf.scene.children) {
            const tables = new Map();
            node.updateMatrixWorld(true);
            node.traverse(o => {
                if (!o.isMesh) return;
                const golden = node.name === "golden-dekopon" && o.material.name.startsWith("peel");
                const { table, row } = paints.add(o.material, "", node.name.startsWith("coral") ? 0.75 : golden ? 0.08 : undefined);
                if (golden) table.parts[row].color.copy(GOLDEN);
                if (!tables.has(table)) tables.set(table, []);
                tables.get(table).push({ geometry: o.geometry, matrix: o.matrixWorld, row });
            });
            const strength = WINDY.find(([name]) => node.name.startsWith(name))?.[1] ?? 0;
            const parts = [...tables].map(([table, items]) => ({ geometry: merge(items, sway(strength)), table }));
            fresh.push(...parts);
            this.nodes.set(node.name, parts);
        }
        for (const part of fresh) part.material = this.windy(paints.material(part.table));
        return this;
    }

    windy(material) {
        if (material.userData.windy) return material;
        const t = this.time, phase = positionLocal.x.mul(0.35).add(positionLocal.z.mul(0.27));
        const push = vec3(sin(t.mul(1.3).add(phase)).mul(0.6).add(sin(t.mul(2.9).add(phase.mul(2.3))).mul(0.25)), 0, sin(t.mul(1.7).add(phase)).mul(0.4));
        material.positionNode = material.place(positionLocal.add(push.mul(attribute("sway", "float")).mul(0.035)));
        material.userData.windy = true;
        return material;
    }

    has(name) { return this.nodes.has(name); }

    /** The ball a model fits in, about its own origin. */
    ball(name) {
        const bounds = new THREE.Box3();
        for (const { geometry } of this.nodes.get(name)) { if (!geometry.boundingBox) geometry.computeBoundingBox(); bounds.union(geometry.boundingBox); }
        return bounds.getBoundingSphere(new THREE.Sphere());
    }

    /** Movable copies: set(i, matrix) then flush(). Only what was set since the last draw goes to the GPU. */
    swarm(name, count, { cast = true, far = false } = {}) {
        // three sends a buffer marked dynamic again for every pass of every frame, changed or not, so this one isn't.
        const group = new THREE.Group(), places = new THREE.InstancedBufferAttribute(new Float32Array(count * 16), 16);
        const meshes = this.nodes.get(name).map(({ geometry, material }) => {
            const mesh = new THREE.InstancedMesh(geometry, material, 0);
            mesh.instanceMatrix = places;
            mesh.frustumCulled = mesh.matrixAutoUpdate = false;
            mesh.castShadow = cast;
            mesh.receiveShadow = true;
            if (far) mesh.layers.set(FAR);
            group.add(mesh);
            return mesh;
        });
        let from = Infinity, to = 0;
        return {
            group, count,
            set(i, { elements }, at = 0) {
                for (let k = 0; k < 16; k++) places.array[i * 16 + k] = elements[at + k];
                from = Math.min(from, i);
                to = Math.max(to, i + 1);
            },
            // Out of reach of the sun's shadow map and the shading pass, a model costs one draw instead of three.
            reach(distance) { for (const m of meshes) { m.castShadow = cast && distance < 30; m.layers.set(far || distance > 34 ? FAR : 0); } },
            flush(n = count) {
                for (const m of meshes) { m.count = n; m.visible = n > 0; }
                if (from < to) { mark(places, from * 16, to * 16); from = Infinity; to = 0; }
            },
            dispose() { for (const m of meshes) m.dispose(); }
        };
    }

    single(name) {
        const group = new THREE.Group();
        for (const { geometry, material } of this.nodes.get(name)) {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.castShadow = mesh.receiveShadow = true;
            group.add(mesh);
        }
        return group;
    }
}

/** Send elements from up to to with the next draw, along with any still waiting. */
export function mark(attribute, from, to) {
    for (const { start, count } of attribute.updateRanges) { from = Math.min(from, start); to = Math.max(to, start + count); }
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(from, to - from);
    attribute.needsUpdate = true;
}

const frustum = new THREE.Frustum(), both = new THREE.Matrix4(), ball = new THREE.Sphere();

/** What the camera can see. */
export class Sight {
    constructor() {
        this.eye = new THREE.Vector3();
        this.planes = new Float64Array(24);
        this.last = new THREE.Matrix4().set(...Array(16).fill(0));
    }

    /** True when the view has changed since last time. */
    look(camera) {
        camera.updateMatrixWorld();
        both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        if (both.equals(this.last)) return false;
        this.last.copy(both);
        this.eye.setFromMatrixPosition(camera.matrixWorld);
        frustum.setFromProjectionMatrix(both, camera.coordinateSystem, camera.reversedDepth);
        frustum.planes.forEach(({ normal, constant }, i) => this.planes.set([normal.x, normal.y, normal.z, constant], i * 4));
        return true;
    }

    /** How far off a ball is, or Infinity when it is out of frame and more than near away: neighbours just out of frame can still throw a shadow into it. */
    reach(x, y, z, radius, near) {
        const { eye, planes } = this, distance = Math.sqrt((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2) - radius;
        if (distance > near) for (let i = 0; i < 24; i += 4) if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -radius) return Infinity;
        return distance;
    }
}

/** Everything standing still on a course. Only what the camera can see is drawn, and plainly from afar. */
export class Scenery {
    /** placed: [{ name, matrix }] */
    constructor(props, placed, { reach = 45 } = {}) {
        this.reach = reach;
        this.group = new THREE.Group();
        const kinds = new Map();
        for (const { name, matrix } of placed) {
            if (!props.has(name)) continue;
            if (!kinds.has(name)) kinds.set(name, []);
            kinds.get(name).push(matrix);
        }
        this.kinds = [...kinds].map(([name, list]) => {
            const small = /^(coral|grass|starfish|scallop|towel)/.test(name), near = props.swarm(name, list.length, { cast: !small, far: small }), plain = name + "-far";
            const far = props.has(plain) ? props.swarm(plain, list.length, { cast: false, far: true }) : null;
            this.group.add(near.group, ...(far ? [far.group] : []));
            const round = props.ball(name), balls = new Float64Array(list.length * 4), places = new Float32Array(list.length * 16);
            list.forEach((matrix, i) => {
                const { center, radius } = ball.copy(round).applyMatrix4(matrix);
                balls.set([center.x, center.y, center.z, radius], i * 4);
                matrix.toArray(places, i * 16);
            });
            // Which one each copy is showing, so that only the ones that change are sent.
            return { near, far, balls, places: { elements: places }, shown: new Int32Array(list.length).fill(-1), shownFar: new Int32Array(list.length).fill(-1) };
        });
    }

    /** Call when the view has changed. */
    settle(sight) {
        for (const { near, far, balls, places, shown, shownFar } of this.kinds) {
            let close = 0, away = 0, nearest = Infinity;
            for (let i = 0; i < shown.length; i++) {
                const distance = sight.reach(balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2], balls[i * 4 + 3], 14);
                if (distance === Infinity) continue;
                if (far && distance > this.reach) {
                    if (shownFar[away] !== i) { shownFar[away] = i; far.set(away, places, i * 16); }
                    away++;
                    continue;
                }
                if (shown[close] !== i) { shown[close] = i; near.set(close, places, i * 16); }
                close++;
                nearest = Math.min(nearest, distance);
            }
            near.reach(nearest);
            near.flush(close);
            far?.flush(away);
        }
    }

    /** Instance buffers go; the models stay for the next course. */
    dispose() { for (const { near, far } of this.kinds) { near.dispose(); far?.dispose(); } }
}
