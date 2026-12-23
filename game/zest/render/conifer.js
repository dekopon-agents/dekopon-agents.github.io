import * as THREE from "three/webgpu";

/** How many skirts of boughs a tree has and points round each, and the trees that stand together in one clump: [x, z, height, turn]. */
const SKIRTS = 7, POINTS = 11;
const CLUMPS = [
    [[0, 0, 5.6, 0.3], [1.05, 0.55, 4.1, 1.1], [-0.75, 0.95, 3.3, 2.0]],
    [[0.1, -0.1, 6.4, 0.9], [-1.1, 0.35, 4.6, 0.2]],
    [[0, 0.1, 4.9, 1.7], [0.95, -0.65, 3.6, 0.5], [-0.95, -0.45, 5.3, 2.6], [0.15, 1.15, 2.7, 1.2]]
];

/** Narrow northern firs, built here because a cone cut into points needs no model. like: a leafy part whose paint they borrow. */
export function conifers({ geometry, table }) {
    const { uv, part } = geometry.attributes, row = part.getX(0), paint = [uv.getX(0), uv.getY(0)];
    return CLUMPS.map(trees => {
        const position = [], sway = [], index = [];
        for (const [x, z, high, turn] of trees) for (let k = 0; k < SKIRTS; k++) {
            const f = k / SKIRTS, top = high * (0.22 + 0.78 * Math.min(1, f + 0.25)), foot = high * (0.05 + 0.80 * f), wide = high * 0.21 * (1 - f) ** 0.8 + 0.07, first = position.length / 3;
            const put = (px, py, pz, snow) => { position.push(x + px, py, z + pz); sway.push(0.03 * (py / high) ** 2 * high, 0, snow, 1); };
            // Boughs hang lowest at their points; between them the skirt is drawn in and up.
            for (let i = 0; i < POINTS * 2; i++) {
                const a = i / POINTS * Math.PI + turn + k * 0.7, point = i % 2 === 0, uneven = 1 + 0.13 * Math.sin(i * 2.3 + k * 1.9), r = wide * uneven * (point ? 1 : 0.70);
                put(Math.sin(a) * r * 0.34, foot + (top - foot) * 0.62, Math.cos(a) * r * 0.34, 0.6);
                put(Math.sin(a) * r, foot + (point ? 0 : high * 0.035), Math.cos(a) * r, point ? 1.55 : 1.15);
            }
            const tip = position.length / 3;
            put(0, top, 0, 1);
            for (let i = 0; i < POINTS * 2; i++) {
                const a = first + i * 2, b = first + (i + 1) % (POINTS * 2) * 2;
                index.push(a, a + 1, b + 1, a, b + 1, b, tip, a, b);
            }
        }
        const count = position.length / 3, out = new THREE.BufferGeometry();
        out.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
        out.setAttribute("uv", new THREE.Float32BufferAttribute(Array.from({ length: count }, () => paint).flat(), 2));
        out.setAttribute("part", new THREE.Float32BufferAttribute(Array(count).fill(row), 1));
        out.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 4));
        out.setIndex(index);
        out.computeVertexNormals();
        return [{ geometry: out, table }];
    });
}
