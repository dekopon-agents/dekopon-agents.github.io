import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Half as wide as a gate is modelled, and about how high it stands. */
export const HALF = 16, HIGH = 16;
/** How deep its feet go, so that no wave shows their ends. */
const DEEP = -5;
/** What a part does: nothing, a lamp in a running row, a flame, a steady glow, round its own post, round its own face, cloth in the wind. */
export const STILL = 0, LAMP = 1, FLAME = 2, GLOW = 3, TURN = 4, WHEEL = 5, CLOTH = 6;

/** Collects parts. x is stretched to the width of the gate where a part stands, and all along it if it spans the gate; nothing else is stretched. */
class Kit {
    constructor() { this.parts = []; }

    add(geometry, { x = 0, y = 0, color = "#ffffff", own = 0, kind = STILL, phase = 0, spans = false }) {
        const { position, normal } = geometry.attributes, { r, g, b } = new THREE.Color(color), at = [], bump = [], tone = [];
        for (let i = 0; i < position.count; i++) {
            const px = position.getX(i);
            at.push(spans ? x + px : x, y, kind);
            bump.push(spans ? 0 : px, position.getY(i), position.getZ(i), phase);
            tone.push(r, g, b, own);
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
        out.setAttribute("normal", new THREE.Float32BufferAttribute([...normal.array], 3));
        out.setAttribute("bump", new THREE.Float32BufferAttribute(bump, 4));
        out.setAttribute("tone", new THREE.Float32BufferAttribute(tone, 4));
        out.setIndex(geometry.index ? [...geometry.index.array] : [...position.array.keys()].slice(0, position.count));
        geometry.dispose();
        this.parts.push(out);
        return this;
    }

    merge() {
        const whole = mergeGeometries(this.parts);
        for (const p of this.parts) p.dispose();
        return whole;
    }
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), ball = r => new THREE.IcosahedronGeometry(r, 2), disc = (r, deep, n = 28) => new THREE.CylinderGeometry(r, r, deep, n).rotateX(Math.PI / 2);
/** A post that starts at a height. */
const post = (top, foot, high, from = 0, n = 12) => new THREE.CylinderGeometry(top, foot, high, n).translate(0, from + high / 2, 0);
const flag = (wide, long) => new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-wide / 2, 0), new THREE.Vector2(wide / 2, 0), new THREE.Vector2(0, -long)]));
const SIDES = [-1, 1];

/** A row of lamps that run from both ends to the middle, on both faces. */
function lamps(kit, count, height, { reach = HALF, out = 0.4, size = 0.3, color = "#ffc85a" } = {}) {
    for (let i = 0; i < count; i++) for (const face of SIDES) {
        const x = (i + 0.5) / count * 2 - 1;
        kit.add(ball(size).translate(0, 0, face * out), { x: x * reach, y: height(x), color, kind: LAMP, phase: Math.abs(x) * 5 });
    }
}

/** Sunny Side Up: two pier-heads, an iron arch full of bulbs between them, bunting, and the sun coming up on top. */
function pier(kit) {
    const arc = up => x => up + 3.2 * Math.cos(x * Math.PI / 2), low = arc(10.4), high = arc(12);
    for (const side of SIDES) {
        const x = side * HALF;
        for (const a of SIDES) for (const z of SIDES) kit.add(post(0.34, 0.42, 12.6 - DEEP, DEEP).translate(side * 1.3 + a * 1.1, 0, z * 1.1), { x, color: "#fdf6e6" });
        for (const y of [2.4, 6.4, 10.4]) kit.add(box(3.2, 0.45, 3.2).translate(side * 1.3, y, 0), { x, color: y === 2.4 ? "#b98350" : "#22a7b5" });
        for (const y of [4.4, 8.4]) for (const face of SIDES) for (const way of SIDES) kit.add(box(4.1, 0.2, 0.16).rotateZ(way * 0.98).translate(side * 1.3, y, face * 1.1), { x, color: "#22a7b5" });
        kit.add(new THREE.ConeGeometry(2.9, 3.2, 8).translate(side * 1.3, 14.2, 0), { x, own: 1 });
        kit.add(new THREE.CylinderGeometry(3, 3, 0.3, 8).translate(side * 1.3, 12.6, 0), { x, color: "#fdf6e6" });
        kit.add(ball(0.5).translate(side * 1.3, 16, 0), { x, color: "#ffd23f", kind: GLOW });
    }
    for (const [curve, r] of [[low, 0.3], [high, 0.36]]) for (let i = 0; i < 24; i++) {
        const a = i / 12 - 1, b = (i + 1) / 12 - 1;
        kit.add(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(a * HALF, curve(a), 0), new THREE.Vector3(b * HALF, curve(b), 0)), 1, r, 8), { own: curve === high ? 1 : 0, color: "#fdf6e6", spans: true });
        kit.add(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(a * HALF, (i % 2 ? low : high)(a), 0), new THREE.Vector3(b * HALF, (i % 2 ? high : low)(b), 0)), 1, 0.13, 5), { color: "#fdf6e6", spans: true });
    }
    lamps(kit, 25, high, { out: 0.42 });
    const colors = ["#ffd23f", "#22a7b5", "#fdf6e6"];
    for (let i = 0; i < 18; i++) { const x = (i + 0.5) / 9 - 1; kit.add(flag(1.15, 1.6), { x: x * HALF, y: low(x) - 0.25, color: colors[i % 4] ?? "#ffffff", own: i % 4 === 3 ? 1 : 0, kind: CLOTH, phase: i }); }
    for (let i = 0; i < 12; i++) kit.add(new THREE.ConeGeometry(0.62, 1.9, 4).translate(0, 3.5, 0).rotateZ(i * Math.PI / 6), { y: 16.6, color: i % 2 ? "#ffd23f" : "#ff9a2e", kind: WHEEL });
    kit.add(disc(2.4, 0.9), { y: 16.6, color: "#ffc21a", kind: GLOW });
}

/** Cedar Cove: a gate of whole logs with snow on it, lanterns under the beam, and a little cedar on top. */
function logs(kit) {
    const bark = ["#8a4527", "#74381f", "#9a5230"], tree = (x, dx, y, size, shine) => {
        kit.add(post(0.22 * size, 0.28 * size, 1.4 * size, y).translate(dx, 0, 0), { x, color: "#5c321c" });
        for (let i = 0; i < 3; i++) {
            kit.add(new THREE.ConeGeometry((1.9 - i * 0.5) * size, 1.9 * size, 9).translate(dx, y + (1.9 + i * 1.05) * size, 0), { x, color: "#1f6b45" });
            kit.add(new THREE.ConeGeometry((1.25 - i * 0.34) * size, 1.2 * size, 9).translate(dx, y + (2.28 + i * 1.05) * size, 0), { x, color: "#f4f9ff" });
        }
        if (shine) kit.add(new THREE.OctahedronGeometry(0.75), { x, y: y + 5.6 * size, color: "#ffd866", kind: TURN });
    };
    const snow = (wide, y, r, spans) => new THREE.CylinderGeometry(r, r, wide, 10).rotateZ(Math.PI / 2).scale(1, 0.55, 1).translate(0, y, 0);
    for (const side of SIDES) {
        const x = side * HALF;
        kit.add(post(0.95, 1.15, 13.4 - DEEP, DEEP), { x, color: bark[0] });
        kit.add(post(0.7, 0.85, 8.6 - DEEP, DEEP).translate(side * 2.3, 0, 0), { x, color: bark[1] });
        kit.add(ball(1.1).scale(1, 0.55, 1).translate(0, 13.5, 0), { x, color: "#f4f9ff" });
        kit.add(ball(0.9).scale(1, 0.55, 1).translate(side * 2.3, 8.7, 0), { x, color: "#f4f9ff" });
        for (const y of [7.4, 8, 10.6]) kit.add(new THREE.TorusGeometry(1.02, 0.17, 6, 14).rotateX(Math.PI / 2).translate(0, y, 0), { x, own: 1 });
        kit.add(new THREE.CylinderGeometry(0.42, 0.42, 5.2, 8).rotateZ(side * -0.8).translate(side * -1.9, 9.1, 0), { x, color: bark[2] });
        kit.add(new THREE.PlaneGeometry(1.5, 4.2, 2, 6).translate(0, -2.1, 1.25), { x, y: 7.2, own: 1, kind: CLOTH, phase: side });
        tree(x, side * 4.6, -1, 1.15);
    }
    kit.add(new THREE.CylinderGeometry(0.95, 0.95, HALF * 2 + 5, 14).rotateZ(Math.PI / 2).translate(0, 11.6, 0), { color: bark[2], spans: true });
    kit.add(snow(HALF * 2 + 4.6, 12.4, 0.8), { color: "#f4f9ff", spans: true });
    kit.add(new THREE.CylinderGeometry(0.5, 0.5, HALF * 2, 10).rotateZ(Math.PI / 2).translate(0, 9.7, 0), { own: 1, spans: true });
    for (let i = 0; i < 7; i++) {
        const x = (i - 3) / 3.7 * HALF;
        kit.add(box(0.1, 1.2, 0.1).translate(0, -0.6, 0), { x, y: 9.4, color: "#2b2422" });
        kit.add(box(0.95, 1.25, 0.95).translate(0, -1.8, 0), { x, y: 9.4, color: "#ffb648", kind: LAMP, phase: Math.abs(i - 3) * 1.1 });
        for (const up of [-1.1, -2.5]) kit.add(new THREE.ConeGeometry(0.95, up === -1.1 ? 0.5 : 0.25, 4).rotateY(Math.PI / 4).translate(0, up, 0), { x, y: 9.4, color: "#2b2422" });
    }
    tree(0, 0, 11.9, 1.05, true);
}

/** Sandbox Shoals: stacked toy blocks with a bucket on one tower and a ball on the other, and paper windmills that turn. */
function blocks(kit) {
    const paint = ["#ef4136", "#ffc524", "#2f8fe0", "#3fb56a"], block = (geometry, more) => kit.add(geometry, more);
    for (const side of SIDES) {
        const x = side * HALF;
        for (let i = -1; i < 4; i++) {
            const turn = [0.1, -0.16, 0.2, -0.08, 0.06][i + 1] * side, color = paint[(i + 5 + (side > 0 ? 2 : 0)) % 4], y = 1.7 + i * 3.1, dx = side * (1.2 + [0, 0.2, -0.15, 0.15, 0][i + 1]);
            block(box(3.1, 3.1, 3.1).rotateY(turn).translate(dx, y, 0), { x, color });
            // A raised panel on each face, like the letters on a real one.
            block(box(2.1, 2.1, 3.34).rotateY(turn).translate(dx, y, 0), { x, color: "#fff4dc" });
            block(box(3.34, 2.1, 2.1).rotateY(turn).translate(dx, y, 0), { x, color: "#fff4dc" });
            block(i % 2 ? disc(0.72, 3.5, 20).rotateY(turn).translate(dx, y, 0) : box(1.15, 1.15, 3.5).rotateZ(Math.PI / 4).rotateY(turn).translate(dx, y, 0), { x, color });
        }
        for (let i = 0; i < 4; i++) block(new THREE.ConeGeometry(0.7, 1.7, 3).scale(1, 1, 0.3).translate(0.4, 1.0, 0).rotateZ(i * Math.PI / 2), { x: x - side * 0.3, y: 9.2, color: paint[i], kind: WHEEL, phase: side });
    }
    for (let i = 0; i < 9; i++) block(box(HALF * 2 / 9 + 0.3, 2.3, 2.7).translate((i - 4) * (HALF * 2 / 9 + 0.35), 13.4 + (i % 2) * 0.12, 0), { color: paint[i % 4], own: i % 2, spans: true });
    lamps(kit, 18, () => 13.4, { out: 1.45, size: 0.34, reach: HALF * 1.02 });
    const left = { x: -HALF, color: "#ef4136" };
    block(new THREE.CylinderGeometry(1.75, 1.25, 2.9, 20, 1, true).translate(-1.4, 16.1, 0), left);
    block(new THREE.CylinderGeometry(1.7, 1.7, 0.4, 20).translate(-1.4, 17.3, 0), { x: -HALF, color: "#f3d08a" });
    block(new THREE.TorusGeometry(1.75, 0.16, 6, 20, Math.PI).translate(-1.4, 17.5, 0), { x: -HALF, color: "#fff4dc" });
    block(ball(1.75).translate(1.4, 16.3, 0), { x: HALF, color: "#2f8fe0" });
    block(new THREE.TorusGeometry(1.72, 0.22, 6, 24).rotateY(0.5).translate(1.4, 16.3, 0), { x: HALF, color: "#fff4dc" });
    block(post(0.2, 0.2, 3, 14.4), { color: "#fff4dc" });
    for (let i = 0; i < 6; i++) block(new THREE.ConeGeometry(1.25, 3.1, 3).scale(1, 1, 0.3).translate(0.6, 1.8, 0).rotateZ(i * Math.PI / 3), { y: 17.6, color: paint[i % 4], own: i % 2, kind: WHEEL });
    block(ball(0.7).translate(0, 0, 0.3), { y: 17.6, color: "#fff4dc" });
}

/** Sunset Zest: columns of basalt with fire between them, a bowl of flame on each side, and the sun going down in the middle. */
function basalt(kit) {
    const stone = ["#4b4450", "#3c3642", "#5a505c"], fire = "#f24a08";
    for (const side of SIDES) {
        const x = side * HALF;
        [[0, 0, 13.2], [1.75, 0.95, 10.6], [1.75, -0.95, 11.8], [0, 1.9, 7.4], [0, -1.9, 8.6], [3.5, 0, 7.2], [3.5, 1.9, 3.6], [1.75, 2.85, 4.2], [1.75, -2.85, 5.2], [3.5, -1.9, 4.8]].forEach(([dx, z, top], i) => {
            kit.add(new THREE.CylinderGeometry(1.02, 1.08, top - DEEP, 6).translate(side * dx, (top + DEEP) / 2, z), { x, color: stone[i % 3] });
            kit.add(new THREE.CylinderGeometry(0.9, 1.02, 0.22, 6).translate(side * dx, top + 0.1, z), { x, color: "#8b7d86" });
        });
        // What glows down between the stones.
        for (const [dx, z, top] of [[0.6, 1.0, 9], [0.6, -1.0, 10], [2.4, 1.6, 5.4], [2.4, -1.6, 6.2], [-0.5, 1.2, 5.6], [-0.5, -1.2, 6.8]]) kit.add(box(0.62, top - DEEP, 0.62).translate(side * dx, (top + DEEP) / 2, z), { x, color: fire, own: 0.6, kind: GLOW, phase: dx + z });
        kit.add(new THREE.CylinderGeometry(1.9, 0.8, 1.3, 12).translate(0, 14.6, 0), { x, color: "#2e2933" });
        for (const [r, high, dx, z, color] of [[1.35, 4.2, 0, 0, "#e83c06"], [0.95, 3.1, 0.5, 0.4, "#ff7a10"], [0.6, 2.2, -0.4, 0.3, "#ffc030"], [0.8, 2.8, -0.6, -0.4, "#f25a0a"]]) kit.add(new THREE.ConeGeometry(r, high, 9).translate(dx, high / 2, z), { x, y: 15.1, color, kind: FLAME, phase: dx * 5 + z });
    }
    for (let i = 0; i < 13; i++) {
        const x = i / 6 - 1, up = 11.4 + 2.2 * Math.cos(x * Math.PI / 2), wide = HALF * 2 / 13;
        kit.add(box(wide * 1.04, 1.9 + (i * 5 % 3) * 0.35, 2.1 + (i * 7 % 3) * 0.3).translate(x * (HALF - wide / 2), up, 0), { color: stone[i % 3], spans: true });
        kit.add(box(wide * 0.9, 0.34, 1.2).translate(x * (HALF - wide / 2), up - 1.25, 0), { own: 1, kind: LAMP, phase: Math.abs(x) * 5, spans: true });
    }
    kit.add(disc(2.7, 0.7, 36), { y: 16.6, color: "#ff8412", own: 0.2, kind: GLOW });
    for (let i = 0; i < 10; i++) kit.add(new THREE.CylinderGeometry(0.62, 0.62, 1.3, 6).rotateX(Math.PI / 2).translate(0, 3.25, 0).rotateZ(i * Math.PI / 5), { y: 16.6, color: stone[i % 3], kind: WHEEL });
}

/** A roof with its corners turned up. */
function roof(wide, deep, high, lift) {
    const g = new THREE.PlaneGeometry(wide, deep, 24, 8).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const out = Math.abs(p.getZ(i)) / (deep / 2), along = Math.abs(p.getX(i)) / (wide / 2);
        p.setY(i, high * (1 - out) ** 1.5 + lift * along ** 5 * (0.4 + out * 0.6));
    }
    g.computeVertexNormals();
    return g;
}

/** Yangzest: a red river gate under tiled roofs, with gold on its beams and a row of lanterns. */
function paifang(kit) {
    const red = "#c4261d", gold = "#f0b429", tile = "#1f8a63";
    for (const side of SIDES) {
        const x = side * HALF;
        for (const [dx, r, top] of [[0, 0.85, 14], [3.6, 0.65, 9.4]]) {
            kit.add(post(r, r, top - DEEP, DEEP, 16).translate(side * dx, 0, 0), { x, color: red });
            kit.add(box(r * 3, 2.4 - DEEP, r * 3).translate(side * dx, (1.2 + DEEP) / 2 + 0.2, 0), { x, color: "#d9d2c3" });
            for (const y of [2, top - 1.6]) kit.add(new THREE.CylinderGeometry(r * 1.16, r * 1.16, 0.5, 16).translate(side * dx, y, 0), { x, color: gold });
        }
        for (const [y, h, color] of [[8.6, 0.9, red], [7.2, 0.5, tile]]) kit.add(box(3.8, h, 0.8).translate(side * 1.8, y, 0), { x, color });
        kit.add(roof(6.4, 4.6, 1.7, 1.3).translate(side * 2.6, 9.6, 0), { x, color: tile });
        kit.add(box(4.6, 0.36, 0.5).translate(side * 2.6, 11.3, 0), { x, own: 1 });
    }
    kit.add(box(HALF * 2 + 2.4, 1.2, 1.1).translate(0, 10.4, 0), { color: red, spans: true });
    kit.add(box(HALF * 2, 1.3, 0.6).translate(0, 11.7, 0), { color: "#176b86", spans: true });
    kit.add(box(HALF * 2 + 2.4, 1.0, 1.2).translate(0, 12.9, 0), { own: 1, spans: true });
    for (let i = 0; i < 15; i++) for (const face of SIDES) kit.add(box(0.9, 0.9, 0.14).rotateZ(Math.PI / 4).translate(0, 0, face * 0.36), { x: (i - 7) / 7.6 * HALF, y: 11.7, color: gold });
    kit.add(roof(HALF * 2 + 6, 6.4, 2.4, 2.2).translate(0, 13.6, 0), { color: tile, spans: true });
    kit.add(box(HALF * 2 + 2, 0.5, 0.6).translate(0, 16.1, 0), { own: 1, spans: true });
    kit.add(roof(12, 5, 2, 1.7).translate(0, 17.4, 0), { color: tile });
    kit.add(box(9, 1.9, 1.4).translate(0, 16.7, 0), { color: red });
    kit.add(box(8, 0.4, 0.6).translate(0, 19.4, 0), { own: 1 });
    for (const face of SIDES) kit.add(disc(0.95, 0.4).translate(0, 0, face * 0.75), { y: 16.8, color: "#ffc21a", kind: GLOW });
    for (let i = 0; i < 7; i++) {
        const more = { x: (i - 3) / 3.7 * HALF, y: 9.8, phase: Math.abs(i - 3) * 1.1 };
        kit.add(box(0.08, 0.9, 0.08).translate(0, -0.45, 0), { ...more, color: gold });
        kit.add(ball(0.95).scale(1, 0.86, 1).translate(0, -1.6, 0), { ...more, color: "#ff4a2b", own: 0.5, kind: LAMP });
        for (const y of [-0.8, -2.4]) kit.add(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 12).translate(0, y, 0), { ...more, color: gold });
        kit.add(flag(0.5, 1.3).translate(0, -2.5, 0), { ...more, color: gold, kind: CLOTH });
    }
}

/** What each course builds its gates of, and the color that is theirs. */
const KINDS = {
    "sunny-side-up": [pier, "#ff5a4a"], "cedar-cove": [logs, "#c8283c"], "sandbox-shoals": [blocks, "#ff6fae"], "sunset-zest": [basalt, "#ff4a1c"], yangzest: [paifang, "#e8402a"]
};

/** The model of a course's gate, with all it needs in a few attributes, and its color. */
export function gate({ id }) {
    const [build, color] = KINDS[id] ?? KINDS["sunny-side-up"], kit = new Kit();
    build(kit);
    return { geometry: kit.merge(), color };
}
