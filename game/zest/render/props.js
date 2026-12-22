import * as THREE from "three/webgpu";
import { attribute, positionLocal, sin, uniform, vec3 } from "three/tsl";
import { Paints, merge } from "./materials.js";
import { FAR } from "./stage.js";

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
        for (const file of files) this.files.add(file);
        const paints = new Paints(0.2), fresh = [];
        for (const gltf of (await Promise.all(files.map(file => this.stage.model("props/" + file).catch(() => null)))).filter(Boolean)) for (const node of gltf.scene.children) {
            const tables = new Map();
            node.updateMatrixWorld(true);
            node.traverse(o => {
                if (!o.isMesh) return;
                const { table, row } = paints.add(o.material, "", node.name.startsWith("coral") ? 0.75 : undefined);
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

    /** Movable copies: set(i, matrix) then flush(). */
    swarm(name, count, { cast = true, far = false } = {}) {
        const group = new THREE.Group();
        const meshes = this.nodes.get(name).map(({ geometry, material }) => {
            const mesh = new THREE.InstancedMesh(geometry, material, count);
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            mesh.frustumCulled = false;
            mesh.castShadow = cast;
            mesh.receiveShadow = true;
            if (far) mesh.layers.set(FAR);
            group.add(mesh);
            return mesh;
        });
        return {
            group, count,
            set: (i, matrix) => { for (const m of meshes) m.setMatrixAt(i, matrix); },
            // Out of reach of the sun's shadow map and the shading pass, a model costs one draw instead of three.
            reach: distance => { for (const m of meshes) { m.castShadow = cast && distance < 30; m.layers.set(far || distance > 34 ? FAR : 0); } },
            flush: (n = count) => { for (const m of meshes) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; } }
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

const eye = new THREE.Vector3(), frustum = new THREE.Frustum(), both = new THREE.Matrix4(), ball = new THREE.Sphere();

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
            const bounds = new THREE.Box3();
            for (const { geometry } of props.nodes.get(name)) { geometry.computeBoundingBox(); bounds.union(geometry.boundingBox); }
            const round = bounds.getBoundingSphere(new THREE.Sphere());
            return { near, far, list: list.map(matrix => ({ matrix, ball: round.clone().applyMatrix4(matrix) })) };
        });
    }

    settle(camera) {
        camera.updateMatrixWorld();
        eye.setFromMatrixPosition(camera.matrixWorld);
        frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
        for (const { near, far, list } of this.kinds) {
            let close = 0, away = 0, nearest = Infinity;
            for (const { matrix, ball: { center, radius } } of list) {
                const distance = eye.distanceTo(center) - radius;
                // Neighbours just out of frame can still throw a shadow into it.
                if (distance > 14 && !frustum.intersectsSphere(ball.set(center, radius))) continue;
                if (far && distance > this.reach) { far.set(away++, matrix); continue; }
                near.set(close++, matrix);
                nearest = Math.min(nearest, distance);
            }
            near.reach(nearest);
            near.flush(close);
            far?.flush(away);
        }
    }

    /** Instance buffers go; the models stay for the next course. */
    dispose() { this.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); }
}
