import * as THREE from "three/webgpu";

/** How round the tube is drawn, and metres between two of its rings. */
const SIDES = 14, STEP = 3;

/** The blown-up rim of a paddling pool: `path` is the middle of the tube, `r` its radius, `y` how high its middle is, `stripe` metres a stripe. */
export class Rim {
    constructor({ path, r, y, stripe = 9, colors = ["#8e5bff", "#fff6f0"] }) {
        const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, y, z)), true), long = curve.getLength();
        const stripes = Math.round(long / stripe / 2) * 2, per = Math.max(2, Math.round(long / stripes / STEP)), rings = stripes * per;
        const spots = [], normals = [], tints = [], index = [], pair = colors.map(c => new THREE.Color(c));
        const at = new THREE.Vector3(), way = new THREE.Vector3();
        // A stripe has rings of its own at both ends, so that its colour stops where it stops.
        for (let k = 0; k < stripes; k++) for (let i = 0; i <= per; i++) {
            const u = (k * per + i) / rings % 1, first = spots.length / 3;
            curve.getPointAt(u, at);
            curve.getTangentAt(u, way);
            // Pinched a little at each seam, as such things are.
            const wide = r * (i === 0 || i === per ? 0.955 : 1), { r: red, g, b } = pair[k % 2];
            for (let j = 0; j <= SIDES; j++) {
                const a = j / SIDES * Math.PI * 2, out = Math.cos(a), up = Math.sin(a);
                spots.push(at.x + way.z * out * wide, at.y + up * wide, at.z - way.x * out * wide);
                normals.push(way.z * out, up, -way.x * out);
                tints.push(red, g, b);
                if (i < per && j < SIDES) { const n = first + j, m = n + SIDES + 1; index.push(n, n + 1, m, m, n + 1, m + 1); }
            }
        }
        const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(spots, 3)).setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3)).setAttribute("color", new THREE.Float32BufferAttribute(tints, 3)).setIndex(index);
        const material = new THREE.MeshPhysicalNodeMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.25 });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.receiveShadow = true;
    }

    dispose() {
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
