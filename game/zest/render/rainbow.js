import * as THREE from "three/webgpu";
import { attribute, mix, normalize, positionWorld, cameraPosition, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";

/** Just in front of the painted land, so that a foot of it stands before the hills. */
const AWAY = 1250, RAD = Math.PI / 180, STEPS = 96;
const COLORS = ["#ff4f4a", "#ff8a35", "#ffd23a", "#fff07a", "#7fe06a", "#35d0c8", "#3f93f0", "#6a63e6", "#a857d8"];

/** The colours from the outside in, each running into the next, fading at both edges. */
function band() {
    const wide = 128, data = new Uint8Array(wide * 4), color = new THREE.Color(), next = new THREE.Color();
    for (let i = 0; i < wide; i++) {
        const f = i / (wide - 1) * (COLORS.length - 1), k = Math.min(COLORS.length - 2, Math.floor(f));
        color.set(COLORS[k]).lerp(next.set(COLORS[k + 1]), f - k).convertLinearToSRGB();
        const edge = Math.min(1, i / (wide - 1) * 5, (1 - i / (wide - 1)) * 3.2);
        data.set([color.r * 255, color.g * 255, color.b * 255, edge * edge * (3 - 2 * edge) * 255], i * 4);
    }
    const made = new THREE.DataTexture(data, wide, 1);
    made.colorSpace = THREE.SRGBColorSpace;
    made.minFilter = made.magFilter = THREE.LinearFilter;
    made.needsUpdate = true;
    return made;
}

let colors = null;
export const rainbowBand = () => colors ??= band();

/** A rainbow in the sky, opposite the sun, with a second one outside it that can come up. By moonlight it is nearly silver. */
export class Rainbow {
    constructor({ toward, up, wide, thick = 5, much = 0.8, pale = 0, twice = 0 }) {
        this.much = uniform(much);
        /** How much of the second one there is. */
        this.twice = uniform(this.usual = twice);
        const a = toward * RAD, b = up * RAD;
        const middle = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)), side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), over = new THREE.Vector3().crossVectors(middle, side).normalize(), at = new THREE.Vector3();
        const position = [], bow = [], index = [];
        // The second stands nine degrees further out, half as wide again, with its colours the other way round.
        for (const [k, [outer, inner]] of [[wide + thick / 2, wide - thick / 2], [wide + 8.5, wide + 8.5 + thick * 1.6]].entries()) for (let i = 0; i <= STEPS; i++) {
            const round = (i / STEPS - 0.5) * 2 * Math.PI, first = position.length / 3;
            for (const [v, far] of [[0, outer], [1, inner]]) {
                at.copy(over).multiplyScalar(Math.cos(round)).addScaledVector(side, Math.sin(round)).multiplyScalar(Math.sin(far * RAD)).addScaledVector(middle, Math.cos(far * RAD)).multiplyScalar(AWAY);
                position.push(at.x, at.y, at.z);
                bow.push(v, k);
            }
            if (i < STEPS) index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute("bow", new THREE.Float32BufferAttribute(bow, 2));
        geometry.setIndex(index);
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        const which = attribute("bow", "vec2"), paint = texture(rainbowBand(), vec2(which.x, 0.5)), rise = normalize(positionWorld.sub(cameraPosition)).y;
        material.colorNode = mix(paint.rgb.mul(1.12), vec3(0.72, 0.80, 0.95), pale);
        material.opacityNode = paint.a.mul(this.much).mul(mix(1, this.twice.mul(0.55), which.y)).mul(smoothstep(-0.004, 0.10, rise).mul(0.55).add(0.45)).mul(smoothstep(-0.006, 0.002, rise));
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.renderOrder = -3;
        this.mesh.frustumCulled = false;
    }

    follow({ position: { x, y, z } }) { this.mesh.position.set(x, y, z); }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
