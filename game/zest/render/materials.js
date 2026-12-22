import * as THREE from "three/webgpu";
import { color, dot, float, mix, normalView, pmremTexture, positionViewDirection, pow, saturate, texture, uniform, uv, vec2, vec3 } from "three/tsl";

// Blender names every material "kind:role@atlas". Kind picks the shading here; role is what the
// customizer tints.

/** Sky light for fruit skin. Blue skylight on orange turns olive, so skin sees it warmed. */
export const warmLight = pmremTexture(new THREE.Texture());
const skinLight = warmLight.mul(vec3(1.12, 0.86, 0.72));

const rim = power => pow(saturate(dot(normalView, positionViewDirection)).oneMinus(), power);

const KINDS = {
    peel: m => {
        m.envNode = skinLight;
        m.clearcoat = 0.30;
        m.clearcoatRoughness = 0.24;
        m.normalScale.set(1.25, 1.25);
        m.specularIntensity = 0.55;
        m.emissiveNode = color("#ff7a00").mul(rim(2.0).mul(0.30).add(0.075)).mul(m.color.r > 0.5 ? 1 : 0.2);
    },
    leaf: m => {
        m.side = THREE.DoubleSide;
        m.clearcoat = 0.35;
        m.clearcoatRoughness = 0.3;
        m.emissiveNode = color("#6fae0c").mul(0.10);
    },
    cloth: m => {
        m.sheen = 0.5;
        m.sheenRoughness = 0.55;
        m.sheenColor = m.color.clone().lerp(new THREE.Color("#ffffff"), 0.35);
        m.side = THREE.DoubleSide;
    },
    gloss: m => {
        m.clearcoat = 0.8;
        m.clearcoatRoughness = 0.12;
    },
    glow: m => {
        m.emissive = m.color.clone();
        m.emissiveMap = m.map;
        m.emissiveIntensity = 0.85;
        m.clearcoat = 1;
    },
    lens: m => {
        m.clearcoat = 1;
        m.clearcoatRoughness = 0.03;
    },
    eye: m => {
        m.clearcoat = 1;
        m.clearcoatRoughness = 0.06;
        m.emissive = new THREE.Color("#ffffff");
        m.emissiveMap = m.map;
        m.emissiveIntensity = 0.10;
    }
};

const made = new WeakMap();

/** Turn a loaded glTF material into the game's version of it, once. */
export function dress(source) {
    if (made.has(source)) return made.get(source);
    const [name] = source.name.split("@");
    const [kind, role = kind] = name.split(":");
    const m = new THREE.MeshPhysicalNodeMaterial({
        color: source.color, map: source.map, normalMap: source.normalMap, roughness: source.roughness, roughnessMap: source.roughnessMap,
        metalness: source.metalness, aoMap: source.aoMap, aoMapIntensity: 1, side: THREE.FrontSide, transparent: source.transparent, opacity: source.opacity
    });
    m.name = source.name;
    m.userData = { kind, role, tint: source.color.clone() };
    KINDS[kind]?.(m);
    made.set(source, m);
    return m;
}

export function dressAll(root, { cast = true, receive = true } = {}) {
    root.traverse(object => {
        if (!object.isMesh) return;
        object.castShadow = cast;
        object.receiveShadow = receive;
        object.material = Array.isArray(object.material) ? object.material.map(dress) : dress(object.material);
    });
    return root;
}

/** Private copies of the tintable materials, so one racer's colours never reach another's. */
export function own(root) {
    const copies = new Map();
    root.traverse(object => {
        if (!object.isMesh) return;
        const copy = m => copies.get(m) ?? copies.set(m, Object.assign(m.clone(), { emissiveNode: m.emissiveNode, userData: m.userData })).get(m);
        object.material = Array.isArray(object.material) ? object.material.map(copy) : copy(object.material);
    });
    return [...copies.values()];
}

/** colors: { role: "#rrggbb" }; roles left out return to the colour they were modelled in. */
export function tint(materials, colors = {}) {
    for (const m of materials) {
        const { role, tint: original, kind } = m.userData;
        if (colors[role]) m.color.set(colors[role]); else m.color.copy(original);
        if (kind === "cloth") m.sheenColor.copy(m.color).lerp(new THREE.Color("#ffffff"), 0.35);
        if (kind === "glow") m.emissive.copy(m.color);
    }
}
