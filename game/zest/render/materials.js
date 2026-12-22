import * as THREE from "three/webgpu";
import { attribute, dot, float, mix, normalMap, normalView, pmremTexture, positionLocal, positionViewDirection, pow, saturate, texture, uniformArray, uv, varying, vec2, vec3, vec4 } from "three/tsl";

// Blender names every material "kind:role@atlas". Kind picks the shading here; role is what the
// customizer tints. A whole model shares one atlas, so its materials become rows of a table that
// one shader reads: one draw per model instead of one per material, and one shader for everything.

/** Sky light for fruit skin. Blue skylight on orange turns olive, so skin sees it warmed. */
export const warmLight = pmremTexture(new THREE.Texture());
/** Off on the lightest setting: varnish and rim light go, and shaders build in a fraction of the time. */
export const detail = { full: true };

const ROWS = 32;
// coat: varnish and its roughness; lit: colour that glows by itself, evenly and at the rim;
// own: how much of its own colour it gives off; warm: 1 for fruit skin; shine: specular strength.
const KINDS = {
    peel: { coat: [0.30, 0.24], bump: 1.25, warm: 1, shine: 0.55, lit: c => ["#ff7a00", c.r > 0.5 ? 0.075 : 0.015, c.r > 0.5 ? 0.30 : 0.06] },
    fruit: { coat: [0.22, 0.30], shine: 0.7 },
    hair: { coat: [0.25, 0.4], own: 0.10 },
    leaf: { coat: [0.35, 0.3], own: 0.16, lit: () => ["#6fae0c", 0.10, 0] },
    cloth: { lit: c => [c.clone().lerp(new THREE.Color("#ffffff"), 0.35), 0, 0.14] },
    gloss: { coat: [0.8, 0.12] },
    // Light bounced off a bright sea keeps the shaded side of scenery from going black.
    stone: { own: 0.26 },
    sand: { own: 0.42 },
    glow: { coat: [1, 0.05], own: 0.85 },
    lens: { coat: [1, 0.03] },
    eye: { coat: [1, 0.06], own: 0.10 }
};

const NAMES = ["paint", "skin", "lit", "more", "shown"];

function write(table, i, part) {
    const { kind, color, rough, metal, textured, shown, own = 0.06 } = part, k = KINDS[kind] ?? {};
    const [glow, even, edge] = k.lit?.(color) ?? ["#000000", 0, 0], lit = new THREE.Color(glow);
    table.paint.array[i].set(color.r, color.g, color.b, textured ? k.bump ?? 1 : 0);
    table.skin.array[i].set(rough, metal, ...(k.coat ?? [0, 0]));
    table.lit.array[i].set(lit.r, lit.g, lit.b, edge);
    table.more.array[i].set(even, Math.max(k.own ?? 0, own), k.warm ?? 0, k.shine ?? 1);
    table.shown.array[i].set(shown ? 1 : 0, part.opacity, 0, 0);
}

/** parts: what each row stands for. maps: the atlas, any of which may be missing. */
export function build(parts, maps) {
    const table = Object.fromEntries(NAMES.map(name => [name, uniformArray(Array.from({ length: ROWS }, () => new THREE.Vector4()))]));
    parts.forEach((part, i) => write(table, i, part));
    const row = attribute("part", "float"), at = varying(row).add(0.5).toInt();
    const paint = table.paint.element(at), skin = table.skin.element(at), more = table.more.element(at);
    const mapped = paint.a.greaterThan(0).select(1.0, 0.0);
    const m = new THREE[detail.full ? "MeshPhysicalNodeMaterial" : "MeshStandardNodeMaterial"]({ side: THREE.DoubleSide });
    const base = maps.map ? paint.rgb.mul(mix(vec3(1), texture(maps.map).rgb, mapped)) : paint.rgb;
    m.colorNode = vec4(base, 1);
    const surface = maps.rough ? mix(vec3(1), texture(maps.rough).rgb, mapped) : vec3(1);
    m.roughnessNode = skin.x.mul(surface.g);
    m.metalnessNode = skin.y.mul(surface.b);
    if (maps.normal) m.normalNode = normalMap(mix(vec3(0.5, 0.5, 1), texture(maps.normal).rgb, mapped), vec2(paint.a.max(0.01)));
    if (maps.shade) m.aoNode = mix(float(1), texture(maps.shade).r, mapped);
    m.envNode = warmLight.mul(mix(vec3(1), vec3(1.12, 0.86, 0.72), more.z));
    const lit = table.lit.element(at);
    let glow = lit.rgb.mul(more.x).add(base.mul(more.y));
    if (detail.full) {
        glow = glow.add(lit.rgb.mul(lit.a).mul(pow(saturate(dot(normalView, positionViewDirection)).oneMinus(), 2)));
        m.clearcoatNode = skin.z;
        m.clearcoatRoughnessNode = skin.w;
        m.specularIntensityNode = more.w;
    }
    m.emissiveNode = glow;
    if (parts.some(part => part.clear)) {
        m.transparent = true;
        m.depthWrite = false;
        m.opacityNode = varying(table.shown.element(row.add(0.5).toInt()).y).mul(maps.map ? mix(float(1), texture(maps.map).a, mapped) : 1);
    }
    // Hidden rows fold away to nothing.
    m.place = p => p.mul(table.shown.element(row.add(0.5).toInt()).x);
    m.positionNode = m.place(positionLocal);
    m.userData = { parts, maps, table };
    return m;
}

const describe = source => {
    const [kind, role = kind] = source.name.split("@")[0].split(":");
    return { kind, role, color: source.color.clone(), first: source.color.clone(), rough: source.roughness, metal: source.metalness, textured: Boolean(source.map), shown: true, clear: source.transparent, opacity: source.opacity };
};
const atlas = source => ({ map: source.map, normal: source.normalMap, rough: source.roughnessMap, shade: source.aoMap });

/** Gather loaded materials into shared tables. Returns, for each source, its material and row. */
export class Paints {
    /** own: how much of its own colour everything keeps in the shade. */
    constructor(own) { this.own = own; this.tables = []; this.rows = new Map(); }

    add(source, node = "", own = this.own) {
        const key = source.uuid + node + own;
        if (this.rows.has(key)) return this.rows.get(key);
        const part = { ...describe(source), node, own }, maps = atlas(source);
        let table = this.tables.find(t => t.parts.length < ROWS && t.clear === part.clear && (!maps.map || !t.maps.map || t.maps.map === maps.map));
        if (!table) this.tables.push(table = { parts: [], maps, clear: part.clear });
        if (maps.map) table.maps = maps;
        const place = { table, row: table.parts.push(part) - 1 };
        this.rows.set(key, place);
        return place;
    }

    material(table) { return table.material ??= build(table.parts, table.maps); }
}

/** One triangle soup from many meshes. items: { geometry, matrix, row, bones }. more adds attributes. */
export function merge(items, more = {}) {
    let vertices = 0, indices = 0;
    for (const { geometry } of items) { vertices += geometry.attributes.position.count; indices += geometry.index?.count ?? geometry.attributes.position.count; }
    const skinned = Boolean(items[0].geometry.attributes.skinIndex);
    const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), uvs = new Float32Array(vertices * 2), part = new Float32Array(vertices);
    const joints = skinned && new Uint16Array(vertices * 4), weights = skinned && new Float32Array(vertices * 4);
    const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const extra = Object.entries(more).map(([name, { size, fill }]) => ({ name, size, fill, data: new Float32Array(vertices * size) }));
    const v = new THREE.Vector3(), turn = new THREE.Matrix3();
    let at = 0, next = 0;
    for (const item of items) {
        const { geometry, matrix, row = 0, bones } = item, { part: rows, position: p, normal: n, uv: t, skinIndex, skinWeight } = geometry.attributes;
        turn.getNormalMatrix(matrix);
        for (let i = 0; i < p.count; i++) {
            v.fromBufferAttribute(p, i).applyMatrix4(matrix).toArray(position, (at + i) * 3);
            v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize().toArray(normal, (at + i) * 3);
            if (t) { uvs[(at + i) * 2] = t.getX(i); uvs[(at + i) * 2 + 1] = t.getY(i); }
            part[at + i] = rows ? rows.getX(i) : row;
            if (skinned) for (let k = 0; k < 4; k++) { const joint = skinIndex.getComponent(i, k); joints[(at + i) * 4 + k] = bones?.[joint] ?? joint; weights[(at + i) * 4 + k] = skinWeight.getComponent(i, k); }
            for (const e of extra) e.fill(e.data, (at + i) * e.size, item, i);
        }
        const flip = matrix.determinant() < 0, count = geometry.index?.count ?? p.count;
        for (let i = 0; i < count; i++) {
            const j = flip ? i - i % 3 + 2 - i % 3 : i;
            index[next + i] = at + (geometry.index ? geometry.index.getX(j) : j);
        }
        next += count;
        at += p.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(position, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    out.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    out.setAttribute("part", new THREE.BufferAttribute(part, 1));
    if (skinned) { out.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4)); out.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4)); }
    for (const { name, size, data } of extra) out.setAttribute(name, new THREE.BufferAttribute(data, size));
    out.setIndex(new THREE.BufferAttribute(index, 1));
    return out;
}

/** Collapse a loaded model to one mesh per atlas, once. */
export function fuse(gltf) {
    if (gltf.fused) return gltf;
    gltf.fused = true;
    const { scene } = gltf, paints = new Paints(), meshes = [], groups = new Map();
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o.isMesh) meshes.push(o); });
    // Meshes with an atlas claim the tables first; plain ones then share.
    meshes.sort((a, b) => Boolean(b.material.map) - Boolean(a.material.map));
    const home = meshes.find(o => o.isSkinnedMesh)?.skeleton;
    for (const o of meshes) {
        const node = o.parent.isGroup && o.parent !== scene ? o.parent.name : o.name;
        const { table, row } = paints.add(o.material, node);
        const key = [paints.tables.indexOf(table), o.isSkinnedMesh ? 1 : 0].join();
        // Packed skins each hide their own unpacking step in the bind pose; bring them all to the first one's.
        const bones = o.isSkinnedMesh ? o.skeleton.bones.map(bone => home.bones.indexOf(bone)) : null;
        const matrix = bones ? home.boneInverses[bones[0]].clone().invert().multiply(o.skeleton.boneInverses[0]) : o.matrixWorld.clone();
        if (!groups.has(key)) groups.set(key, { table, skinned: o.isSkinnedMesh, items: [] });
        groups.get(key).items.push({ geometry: o.geometry, matrix, row, bones });
    }
    for (const o of meshes) o.removeFromParent();
    for (const { table, skinned, items } of groups.values()) {
        const mesh = new THREE[skinned ? "SkinnedMesh" : "Mesh"](merge(items), paints.material(table));
        mesh.name = "fused";
        // Glass and blusher go on last, over the sea behind them, and throw no shadow.
        mesh.castShadow = !table.clear;
        mesh.receiveShadow = true;
        mesh.renderOrder = table.clear ? 2 : 0;
        scene.add(mesh);
        if (skinned) mesh.bind(home, new THREE.Matrix4());
    }
    return gltf;
}

/** Draw his trunk and shoulders in a touch, so no skin shows through a shirt when he bends. */
export function tuck(gltf, by = 0.024) {
    if (gltf.tucked) return gltf;
    gltf.tucked = true;
    const rest = new THREE.Matrix4(), back = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3();
    fuse(gltf).scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
        if (!o.isSkinnedMesh) return;
        const { skeleton, geometry: { attributes: { position, normal, skinIndex, skinWeight } } } = o;
        rest.multiplyMatrices(skeleton.bones[0].matrixWorld, skeleton.boneInverses[0]);
        back.setFromMatrix4(rest.clone().invert());
        const trunk = skeleton.bones.map(bone => ["hips", "chest", "armL", "armR"].includes(bone.name));
        for (let i = 0; i < position.count; i++) {
            let share = 0;
            for (let k = 0; k < 4; k++) if (trunk[skinIndex.getComponent(i, k)]) share += skinWeight.getComponent(i, k);
            p.fromBufferAttribute(position, i).applyMatrix4(rest);
            const here = by * share * THREE.MathUtils.smoothstep(p.y, 0.44, 0.52) * (1 - THREE.MathUtils.smoothstep(Math.abs(p.x), 0.25, 0.33));
            if (!here) continue;
            n.fromBufferAttribute(normal, i).transformDirection(rest).multiplyScalar(-here).applyMatrix3(back);
            position.setXYZ(i, position.getX(i) + n.x, position.getY(i) + n.y, position.getZ(i) + n.z);
        }
        position.needsUpdate = true;
    });
    return gltf;
}

export const twin = ({ userData: { parts, maps } }) => build(parts.map(part => ({ ...part, color: part.color.clone() })), maps);

/** Private copies of the paint tables, so one racer's colours never reach another's. */
export function own(root) {
    const copies = new Map();
    root.traverse(object => {
        if (!object.isMesh) return;
        const { material: m } = object;
        if (!copies.has(m)) copies.set(m, twin(m));
        object.material = copies.get(m);
    });
    return [...copies.values()];
}

const each = (materials, change) => {
    for (const { userData: { parts, table } } of materials) parts.forEach((part, i) => { change(part); write(table, i, part); });
};

/** colors: { role: "#rrggbb" }; roles left out return to the colour they were modelled in. */
export const tint = (materials, colors = {}) => each(materials, part => { if (colors[part.role]) part.color.set(colors[part.role]); else part.color.copy(part.first); });

/** Show or hide the rows that match. */
export const reveal = (materials, match, on) => each(materials, part => { if (match(part)) part.shown = on; });
