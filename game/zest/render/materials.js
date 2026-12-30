import * as THREE from "three/webgpu";
import { Fn, If, attribute, dot, float, max, mix, mx_noise_float, normalMap, normalLocal, normalView, pmremTexture, positionGeometry, positionLocal, positionViewDirection, pow, reflect, saturate, sin, smoothstep, texture, uniform, uniformArray, uv, varying, vec2, vec3, vec4 } from "three/tsl";

// Blender names every material "kind:role@atlas". Kind picks the shading here; role is what the
// customizer tints. A whole model shares one atlas, so its materials become rows of a table that
// one shader reads: one draw per model instead of one per material, and one shader for everything.

/** Sky light for fruit skin. Blue skylight on orange turns olive, so skin sees it warmed. */
export const warmLight = pmremTexture(new THREE.Texture());
/** Off on the lightest setting: varnish and rim light go, and shaders build in a fraction of the time. */
export const detail = { full: true };

const SANDY = new Set(["peel", "cloth", "rubber"]);

const ROWS = 32;
// coat: varnish and its roughness; lit: colour that glows by itself, evenly and at the rim;
// own: how much of its own colour it gives off; warm: 1 for fruit skin; shine: specular strength.
const KINDS = {
    peel: { coat: [1, 0.2], bump: 1.45, warm: 1, shine: 0.1, lit: c => c.r > 0.5 ? ["#ff7a00", 0.075, 0.30] : c.r > c.g * 2 ? ["#ff8600", 0.52, 0.05] : ["#ff7a00", 0.015, 0.06] },
    // The skin of a tomato or an aubergine: as shiny, but nothing orange shines through it.
    rind: { coat: [1, 0.2], bump: 1.45, own: 0.20, shine: 0.3, lit: () => ["#ffffff", 0, 0.05] },
    fruit: { coat: [0.22, 0.30], shine: 0.7 },
    hair: { coat: [0.25, 0.4], own: 0.10 },
    leaf: { coat: [0.35, 0.3], own: 0.16, lit: () => ["#6fae0c", 0.10, 0] },
    cloth: { lit: c => [c.clone().lerp(new THREE.Color("#ffffff"), 0.35), 0, 0.14] },
    gloss: { coat: [0.8, 0.12] },
    metal: { coat: [0.6, 0.10] },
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
    table.shown.array[i].set(shown ? 1 : 0, part.opacity, kind === "cloth" ? 2 : SANDY.has(kind) ? 1 : 0, kind === "eye" || kind === "peel" ? 0 : 1);
}

/** Both eyes are one picture, side by side. Moving a half under its eye turns that iris, and past the edge of the half there is only white. gaze: his right eye's move, then his left's. */
function eyes(map, gaze) {
    const at = uv(), left = at.x.greaterThan(0.5), from = at.sub(left.select(gaze.zw, gaze.xy)), half = left.select(0.5, 0.0), across = from.x.sub(half);
    const white = across.lessThan(0.006).or(across.greaterThan(0.494));
    return mix(texture(map, vec2(from.x, from.y.clamp(0.01, 0.99))).rgb, vec3(1, 0.955, 0.92), white.select(1.0, 0.0));
}

/** parts: what each row stands for. maps: the atlas, any of which may be missing. */
export function build(parts, maps) {
    const table = Object.fromEntries(NAMES.map(name => [name, uniformArray(Array.from({ length: ROWS }, () => new THREE.Vector4()))]));
    parts.forEach((part, i) => write(table, i, part));
    const row = attribute("part", "float"), at = varying(row).add(0.5).toInt();
    const paint = table.paint.element(at), skin = table.skin.element(at), more = table.more.element(at);
    const mapped = paint.a.greaterThan(0).select(1.0, 0.0);
    const m = new THREE[detail.full ? "MeshPhysicalNodeMaterial" : "MeshStandardNodeMaterial"]({ side: THREE.DoubleSide });
    const gaze = parts.some(part => part.kind === "eye" && part.textured) ? uniform(new THREE.Vector4()) : null;
    const plain = maps.map ? paint.rgb.mul(mix(vec3(1), gaze ? eyes(maps.map, gaze) : texture(maps.map).rgb, mapped)) : paint.rgb;
    // 1 while Deke sits where he landed, with half the beach still stuck to him.
    const sandy = uniform(0), dusty = detail.full && parts.some(part => part.kind === "peel");
    const cake = Fn(() => {
        const out = vec2(0, 1).toVar();
        If(sandy.greaterThan(0), () => {
            const p = positionGeometry, grain = mx_noise_float(p.mul(120));
            const clump = mx_noise_float(p.mul(5.2)).add(mx_noise_float(p.mul(19)).mul(0.40)).add(grain.mul(0.10));
            out.assign(vec2(smoothstep(0.27, 0.33, clump).mul(sandy).mul(table.shown.element(at).z.min(1)), grain.mul(0.5).add(smoothstep(0.27, 0.55, clump).mul(0.35)).add(0.82)));
        });
        return out;
    });
    const stuck = dusty ? cake().toVar() : null, caked = dusty ? stuck.x : float(0);
    // Soaked, whatever takes up water is darker and shines.
    const soaked = uniform(0), damp = parts.some(part => SANDY.has(part.kind)) ? soaked.mul(table.shown.element(at).z.min(1)) : float(0), wet = plain.mul(damp.mul(-0.40).add(1));
    const base = dusty ? mix(wet, vec3(0.80, 0.56, 0.29).mul(stuck.y), caked).toVar() : wet;
    const surface = maps.rough ? mix(vec3(1), texture(maps.rough).rgb, mapped) : vec3(1);
    m.roughnessNode = mix(mix(skin.x.mul(surface.g), 0.14, damp.mul(0.75)), 1, caked);
    m.metalnessNode = skin.y.mul(surface.b);
    // glTF pictures run downward, so green points the other way; without this every bump is a dent and every seam shows.
    if (maps.normal) m.normalNode = normalMap(mix(vec3(0.5, 0.5, 1), texture(maps.normal).rgb, mapped), vec2(paint.a.max(0.01)).mul(vec2(1, -1)));
    const mirrored = reflect(positionViewDirection.negate(), m.normalNode ?? normalView).toVar();
    // Polished metal needs something dark to reflect; an open sky has nothing. A dark warm shore, then sky, then the sun's own patch.
    const above = mirrored.y, polish = mix(vec3(0.50, 0.32, 0.20), vec3(1.10), max(smoothstep(-0.16, 0.20, above), smoothstep(-0.35, -0.95, above).mul(0.7))).add(smoothstep(0.24, 0.42, above).mul(smoothstep(0.42, 0.70, above).oneMinus()).mul(0.55)).add(smoothstep(0.72, 0.90, above).mul(0.8)), burnish = mix(vec3(1), polish, saturate(m.metalnessNode.mul(2.0))).toVar();
    // Full sun burns bright yellow out to cream, so hold it back.
    const lemon = saturate(base.g.div(base.r.max(0.05)).sub(0.42).mul(3)).mul(saturate(base.b.div(base.r.max(0.05)).mul(1.6).oneMinus())).toVar();
    m.colorNode = vec4(base.mul(mix(vec3(1), vec3(0.72, 0.62, 0.30), lemon)).mul(burnish), 1);
    if (maps.shade) m.aoNode = mix(float(1), texture(maps.shade).r, mapped);
    // Blue skylight turns yellow olive and orange mustard, so the warmer the paint, the less it takes on the sky's hue.
    const warm = saturate(max(more.z, base.r.sub(base.b).mul(1.3).sub(0.2))).mul(0.8);
    m.envNode = mix(warmLight, vec3(dot(warmLight, vec3(0.2126, 0.7152, 0.0722))).mul(mix(vec3(1.30, 1.02, 0.64), vec3(1.18, 1.16, 0.50), lemon)), warm);
    const lit = table.lit.element(at);
    let glow = lit.rgb.mul(more.x).add(base.mul(burnish).mul(more.y.add(warm.mul(more.z.oneMinus()).mul(0.14)).add(lemon.mul(0.05))));
    // Glass shows itself at its edge. A dome too clear to see also needs the window it mirrors; on a flat lens that only breaks up.
    const clarity = varying(table.shown.element(row.add(0.5).toInt()).y);
    let sheen = pow(dot(normalView, positionViewDirection).abs().oneMinus(), 2.5).mul(0.75);
    if (detail.full) {
        glow = glow.add(lit.rgb.mul(lit.a).mul(pow(saturate(dot(normalView, positionViewDirection)).oneMinus(), 2)));
        m.clearcoatNode = skin.z.mul(caked.oneMinus());
        if (m.normalNode) m.clearcoatNormalNode = m.normalNode;
        m.clearcoatRoughnessNode = skin.w;
        m.specularIntensityNode = more.w;
        // Varnish wants a bright window to mirror, which a real sky has no room for.
        const pane = smoothstep(0.84, 0.93, dot(mirrored, vec3(-0.30, 0.80, 0.52)));
        sheen = max(sheen, pane.mul(smoothstep(0.10, 0.16, clarity).oneMinus()).mul(0.45));
        glow = glow.add(vec3(1, 0.98, 0.94).mul(pane.mul(smoothstep(0.35, 0.8, skin.z)).mul(table.shown.element(at).w).mul(caked.oneMinus()).mul(0.42)));
    }
    m.emissiveNode = glow;
    if (parts.some(part => part.clear)) {
        m.transparent = true;
        m.depthWrite = false;
        m.opacityNode = max(clarity.mul(maps.map ? mix(float(1), texture(maps.map).a, mapped) : 1), sheen.mul(skin.z));
    }
    // Hidden rows fold away to nothing.
    m.place = p => p.mul(table.shown.element(row.add(0.5).toInt()).x);
    // Cloth ripples in the wind of his own ride, only ever outwards, or his skin would show through. breeze: how much, and how far it has run.
    const breeze = uniform(new THREE.Vector2()), blown = parts.some(part => part.kind === "cloth") && detail.full;
    const run = breeze.y, p = positionGeometry, wave = sin(p.y.mul(34).add(p.x.mul(13)).add(run)).add(sin(p.y.mul(19).sub(p.z.mul(23)).add(run.mul(1.37)))).mul(0.25).add(0.5);
    m.positionNode = m.place(blown ? positionLocal.add(normalLocal.mul(wave.mul(breeze.x).mul(table.shown.element(row.add(0.5).toInt()).z.greaterThan(1.5).select(0.020, 0)))) : positionLocal);
    m.userData = { parts, maps, table, sandy, soaked, breeze, gaze };
    return m;
}

const describe = source => {
    const [kind, role = kind] = source.name.split("@")[0].split(":");
    // "peel.limb" is peel with a finer grain: same tint.
    return { kind, role: role.split(".")[0], color: source.color.clone(), first: source.color.clone(), rough: source.roughness, metal: source.metalness, textured: Boolean(source.map), shown: true, clear: source.transparent, opacity: source.opacity };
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

export const STARTLED = "startled ";
function startled(geometry) {
    const out = geometry.clone(), from = new THREE.Vector3(), by = new THREE.Vector3(), { count } = geometry.attributes.position, moved = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) from.fromBufferAttribute(geometry.attributes.position, i).add(by.fromBufferAttribute(geometry.morphAttributes.position[0], i)).toArray(moved, i * 3);
    return out.setAttribute("position", new THREE.BufferAttribute(moved, 3));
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
        // A shape key is what this part does in surprise: a second copy, shown in its place.
        if (o.morphTargetDictionary) {
            const other = paints.add(o.material, STARTLED + node);
            other.table.parts[other.row].shown = false;
            if (other.table === table) groups.get(key).items.push({ geometry: startled(o.geometry), matrix, row: other.row, bones });
        }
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

const ease = THREE.MathUtils.smoothstep;
const TRUNK = new Set(["hips", "chest", "armL", "armR", "foreL", "foreR", "coatL", "coatR", "coatB"]);

/** Slope his shoulders and slim his trunk: where a point at (x, y) in the rest pose ends up. */
function slope(x, y, out) {
    const far = Math.abs(x), in01 = ease(far, 0.05, 0.21) * ease(y, 0.42, 0.56) * (1 - ease(far, 0.36, 0.44));
    out[0] = x - Math.sign(x) * 0.026 * in01;
    out[1] = y - 0.024 * ease(far, 0.11, 0.25) * ease(y, 0.50, 0.70) * (1 - ease(far, 0.37, 0.45));
    return out;
}

/** Reshape him, or something he wears, once. draw pulls skin in so none shows through a shirt when he bends. */
export function drape(gltf, draw = 0) {
    if (gltf.draped) return gltf;
    gltf.draped = true;
    const rest = new THREE.Matrix4(), into = new THREE.Matrix4(), p = new THREE.Vector3(), n = new THREE.Vector3(), E = 0.002;
    const here = [0, 0], right = [0, 0], above = [0, 0];
    fuse(gltf).scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
        if (!o.isSkinnedMesh) return;
        const { skeleton, geometry: { attributes: { position, normal, skinIndex, skinWeight } } } = o;
        rest.multiplyMatrices(skeleton.bones[0].matrixWorld, skeleton.boneInverses[0]);
        into.copy(rest).invert();
        const trunk = skeleton.bones.map(bone => TRUNK.has(bone.name));
        for (let i = 0; i < position.count; i++) {
            let share = 0;
            for (let k = 0; k < 4; k++) if (trunk[skinIndex.getComponent(i, k)]) share += skinWeight.getComponent(i, k);
            if (share < 0.01) continue;
            p.fromBufferAttribute(position, i).applyMatrix4(rest);
            // What hangs off his back or floats in front keeps its shape.
            share *= 1 - ease(Math.abs(p.z), 0.23, 0.30);
            n.fromBufferAttribute(normal, i).transformDirection(rest);
            p.addScaledVector(n, -draw * share * ease(p.y, 0.44, 0.52) * (1 - ease(Math.abs(p.x), 0.25, 0.33)));
            slope(p.x, p.y, here); slope(p.x + E, p.y, right); slope(p.x, p.y + E, above);
            // Normals turn with the inverse transpose of the bend.
            const a = (right[0] - here[0]) / E, c = (right[1] - here[1]) / E, b = (above[0] - here[0]) / E, d = (above[1] - here[1]) / E, det = a * d - b * c;
            const nx = (d * n.x - c * n.y) / det, ny = (a * n.y - b * n.x) / det;
            p.x += (here[0] - p.x) * share;
            p.y += (here[1] - p.y) * share;
            n.set(n.x + (nx - n.x) * share, n.y + (ny - n.y) * share, n.z).transformDirection(into);
            p.applyMatrix4(into);
            position.setXYZ(i, p.x, p.y, p.z);
            normal.setXYZ(i, n.x, n.y, n.z);
        }
        position.needsUpdate = normal.needsUpdate = true;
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
