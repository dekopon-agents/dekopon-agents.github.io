import * as THREE from "three/webgpu";
import { attribute, cos, float, max, mix, positionLocal, pow, saturate, sin, uniform, vec3 } from "three/tsl";
import { Paints, merge } from "./materials.js";

/** What the fans of a model are painted with, made once however many crowds they stand in. */
const painted = new WeakMap();
function paintsOf(gltf) {
    if (painted.has(gltf)) return painted.get(gltf);
    const paints = new Paints(), excite = uniform(0.25), time = uniform(0);
    gltf.scene.traverse(o => { if (o.isMesh) paints.add(o.material); });
    const made = { paints, excite, time };
    painted.set(gltf, made);
    for (const table of paints.tables) {
        const material = paints.material(table);
        const beat = attribute("beat", "vec3"), t = time.mul(beat.y).mul(6.5).add(beat.x);
        const lift = saturate(excite.mul(1.6).sub(beat.z.mul(0.6)));
        const up01 = sin(t).mul(0.5).add(0.5);
        const waver = beat.z.greaterThan(0.55).select(1.0, 0.0);
        const cheer = mix(float(0.10).mul(up01), up01.mul(0.35).add(0.65), lift).mul(waver.mul(mix(1.0, 0.0, lift)).oneMinus());
        const wave = waver.mul(mix(sin(t.mul(0.8)).mul(0.25).add(0.75), 0.0, lift));
        const hop = pow(max(sin(t), 0), 1.5).mul(0.22).mul(lift);
        const sway = vec3(sin(t.mul(0.5)).mul(0.02), hop, 0);
        material.positionNode = material.place(positionLocal.add(attribute("cheer", "vec3").mul(cheer)).add(attribute("wave", "vec3").mul(wave)).add(sway));
    }
    return made;
}

const KINDS = ["pineapple", "strawberry", "banana", "grape", "watermelon", "lemon", "lime", "orange", "coconut", "tomato", "eggplant", "bell-pepper", "yellow-pepper", "pumpkin"];

/** The fans on the sand, all in one mesh. Each keeps their own beat. */
export class Crowd {
    constructor(gltf, places, seed = 11) {
        this.model = gltf;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const nodes = new Map();
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse(o => { if (o.isMesh) nodes.set(KINDS.find(kind => (o.name + o.parent.name).includes(kind)), o); });
        const kinds = KINDS.filter(kind => nodes.has(kind));
        const up = new THREE.Vector3(0, 1, 0), { paints, excite, time } = paintsOf(gltf), byTable = new Map();
        places.forEach(({ x, y, z, yaw, size = 1, kind }, i) => {
            const mesh = nodes.get(kind) ?? nodes.get(kinds[(i * 4 + Math.floor(random() * 3)) % kinds.length]);
            const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3().setScalar(size)).multiply(mesh.matrixWorld);
            const { table, row } = paints.add(mesh.material);
            if (!byTable.has(table)) byTable.set(table, []);
            byTable.get(table).push({ geometry: mesh.geometry, matrix, row, turn: new THREE.Matrix3().setFromMatrix4(matrix), beat: [random() * 6.28, 0.8 + random() * 0.5, random()], morphs: mesh.morphTargetDictionary ?? {} });
        });
        this.excite = excite;
        this.time = time;
        this.group = new THREE.Group();
        const d = new THREE.Vector3();
        const delta = name => ({
            size: 3,
            fill(out, at, item, i) {
                const morph = item.geometry.morphAttributes.position?.[item.morphs[name]];
                if (morph) d.fromBufferAttribute(morph, i).applyMatrix3(item.turn).toArray(out, at);
            }
        });
        for (const [table, items] of byTable) {
            const geometry = merge(items, { cheer: delta("cheer"), wave: delta("wave"), beat: { size: 3, fill: (out, at, item) => out.set(item.beat, at) } });
            const mesh = new THREE.Mesh(geometry, paints.material(table));
            mesh.castShadow = mesh.receiveShadow = true;
            this.group.add(mesh);
        }
    }

    /** Everybody made from one model keeps the same time, so only one crowd of them moves it on. */
    update(dt, excite) {
        this.time.value += dt;
        this.excite.value += (excite - this.excite.value) * Math.min(1, dt * 3);
    }

    /** The crowd's shape is its own; the fans it was made from stay loaded. */
    dispose() {
        this.group.removeFromParent();
        for (const mesh of this.group.children) { mesh.dispose(); mesh.geometry.dispose(); }
    }
}
