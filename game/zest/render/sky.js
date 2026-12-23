import * as THREE from "three/webgpu";
import { warmLight } from "./materials.js";
import { Fn, attribute, cameraPosition, clamp, dot, float, max, mix, normalWorldGeometry, normalize, positionWorld, pow, saturate, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";

/** Three's own filter scatters its samples by pixel, which leaves dots along every soft edge. These seven stay put. */
const softShadow = Fn(({ depthTexture, shadowCoord, shadow }) => {
    const step = shadow.radius * 0.62 / shadow.mapSize.x, tap = (x, y) => texture(depthTexture, shadowCoord.xy.add(vec2(x * step, y * step))).compare(shadowCoord.z);
    let sum = tap(0, 0).mul(2);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.26; sum = sum.add(tap(Math.cos(a), Math.sin(a))); }
    return sum.div(8);
});

export const DAY = {
    zenith: "#2b86f2", middle: "#63b4fb", horizon: "#cdebfc", glow: "#fff1c9", sun: "#fff1d2", sunPower: 3.5,
    toward: 38, up: 40, disc: 0.2, warmth: 0.25, clouds: "day", cloudTint: "#ffffff", ambient: 0.84, ground: "#7fc0b8"
};
export const GOLDEN = {
    zenith: "#2f88f0", middle: "#5cadf6", horizon: "#d6dde2", glow: "#ffce7a", sun: "#fff0cf", sunPower: 3.9,
    toward: 158, up: 4.2, light: { toward: -38, up: 44 }, disc: 1.0, warmth: 1.0, clouds: "dusk", cloudTint: "#fff4e4", ambient: 0.84, ground: "#86bfae"
};
export const DUSK = {
    zenith: "#6a69bd", middle: "#d08fb0", horizon: "#ffb56b", glow: "#ff9a3d", sun: "#ffbe7c", sunPower: 3.9,
    toward: 14, up: 8, light: { toward: -62, up: 24 }, disc: 0.80, big: 0.0010, core: "#ffd23a", drifts: 22, warmth: 1.0, clouds: "dusk", cloudTint: "#ffffff", ambient: 0.62, ground: "#8f7f92", haze: 0.0048, mist: "#6d5f86"
};

/** Even, warm light for the wardrobe screen and the turnaround boards. */
export const STUDIO = {
    zenith: "#fffaf4", middle: "#fbf4ec", horizon: "#f3e9df", glow: "#ffffff", sun: "#fff8ee", sunPower: 2.1,
    toward: -32, up: 42, disc: 0, warmth: 0, clouds: "day", cloudTint: "#ffffff", ambient: 0.50, ground: "#dccdbf"
};

const direction = (toward, up) => {
    const a = toward * Math.PI / 180, b = up * Math.PI / 180;
    return new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
};

export class Sky {
    constructor(scene) {
        this.scene = scene;
        const color = () => uniform(new THREE.Color());
        this.uniforms = {
            zenith: color(), middle: color(), horizon: color(), glow: color(), core: color(),
            sun: uniform(new THREE.Vector3(0, 1, 0)), disc: uniform(1), big: uniform(0.0002), warmth: uniform(1)
        };
        const u = this.uniforms;

        /** Sky colour in a direction; water reflections and haze use the same function. */
        this.color = Fn(([ray]) => {
            const up = max(ray.y, 0);
            const low = mix(u.horizon, u.middle, smoothstep(0.0, 0.26, up));
            const base = mix(low, u.zenith, smoothstep(0.16, 0.85, up));
            const toSun = saturate(dot(ray, u.sun));
            const flat = saturate(dot(normalize(vec3(ray.x, 0.001, ray.z)), normalize(vec3(u.sun.x, 0.001, u.sun.z))));
            const near = smoothstep(0.90, 1.0, flat);
            const warm = near.mul(smoothstep(0.30, 0.0, up)).mul(0.9).add(pow(flat, 3).mul(smoothstep(0.13, 0.0, up)).mul(0.35)).mul(u.warmth);
            return mix(base, u.glow, saturate(warm)).add(u.glow.mul(pow(toSun, 60).mul(0.22)));
        });
        this.sunDisc = Fn(([ray]) => {
            const toSun = saturate(dot(ray, u.sun));
            return smoothstep(u.big.mul(1.3), u.big.mul(0.9), float(1).sub(toSun)).mul(3.0).add(pow(toSun, 2600).mul(0.7)).mul(u.disc);
        });
        const look = normalize(normalWorldGeometry);
        scene.backgroundNode = vec4(this.color(look).add(u.core.mul(this.sunDisc(look))), 1);

        this.light = new THREE.DirectionalLight(0xffffff, 3);
        this.light.castShadow = true;
        this.light.shadow.mapSize.set(2048, 2048);
        this.light.shadow.bias = -0.0004;
        this.light.shadow.normalBias = 0.02;
        this.light.shadow.radius = 3;
        this.light.shadow.filterNode = softShadow;
        this.setShadow(9);
        scene.add(this.light, this.light.target);
        this.clouds = new THREE.Group();
        scene.add(this.clouds);
    }

    setShadow(reach) {
        const c = this.light.shadow.camera;
        [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-reach, reach, reach, -reach, 1, 120];
        c.updateProjectionMatrix();
    }

    apply(look, sheets, renderer) {
        this.look = look;
        for (const key of ["zenith", "middle", "horizon", "glow"]) this.uniforms[key].value.set(look[key]);
        this.uniforms.core.value.set(look.core ?? "#fff7e0");
        this.uniforms.sun.value.copy(direction(look.toward, look.up));
        this.uniforms.disc.value = look.disc;
        this.uniforms.big.value = look.big ?? 0.0002;
        this.uniforms.warmth.value = look.warmth;
        const lamp = look.light ?? look;
        this.sunward = direction(lamp.toward, lamp.up);
        this.light.color.set(look.sun);
        this.light.intensity = look.sunPower;
        this.placeClouds(sheets[look.clouds] ?? sheets.day, new THREE.Color(look.cloudTint), look);
        this.bakeEnvironment(renderer, look);
    }

    /** A ring of painted cutouts far behind everything, with drifts of long flat ones above and wisps low in between. */
    placeClouds(sheet, tint, { drifts = 0, wisps = 0 }) {
        for (const old of this.clouds.children) { old.geometry.dispose(); old.material.dispose(); }
        this.clouds.clear();
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        material.forceSinglePass = true;
        const cell = attribute("cell", "vec2");
        const sample = texture(sheet, uv().mul(0.5).add(cell));
        const ray = normalize(positionWorld.sub(cameraPosition));
        const haze = smoothstep(0.16, 0.0, ray.y).mul(0.55);
        // Undersides catch the glow; tops keep the paint.
        const warm = mix(vec3(1.0, 0.66, 0.44), vec3(1), smoothstep(0.25, 0.85, dot(sample.rgb, vec3(0.333))));
        material.colorNode = mix(sample.rgb.mul(vec3(tint.r, tint.g, tint.b)).mul(mix(vec3(1), warm, this.uniforms.warmth.mul(0.85))).mul(1.10), this.color(ray), haze);
        material.opacityNode = sample.a.mul(0.97);
        let seed = 7;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const plane = [];
        const count = 26;
        for (let i = 0; i < count; i++) {
            const kind = [0, 3, 2, 0, 1, 3, 2][i % 7];
            const around = (i + random() * 0.7) / count * Math.PI * 2;
            const wide = (kind === 1 ? 210 : 330) * (0.55 + random() * 0.85);
            plane.push({ kind, around, wide, y: 40 + random() ** 2.2 * 240 * (kind === 3 ? 1.2 : 0.7) });
        }
        for (let i = 0; i < drifts; i++) {
            const y = 230 + random() * 620;
            plane.push({ kind: 3, around: (i + random() * 0.8) / drifts * Math.PI * 2 * 3, wide: 420 + random() * 520, y, flat: 0.30 + random() * 0.25 });
        }
        for (let i = 0; i < wisps; i++) plane.push({ kind: random() < 0.3 ? 0 : 3, around: (i + random()) / wisps * Math.PI * 2, wide: 90 + random() ** 2 * 330, y: 80 + random() * 380, flat: 0.45 + random() * 0.35 });
        plane.sort((a, b) => b.y - a.y);
        const position = [], at = [], cells = [], index = [], corner = new THREE.Vector3(), stand = new THREE.Object3D();
        for (const { kind, around, wide, y, flat = 1 } of plane) {
            stand.position.set(Math.sin(around) * 1500, y, Math.cos(around) * 1500);
            stand.lookAt(0, y * 0.6, 0);
            stand.updateMatrix();
            const first = position.length / 3;
            for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
                position.push(...corner.set((u - 0.5) * wide, (v - 0.5) * wide / 2 * flat, 0).applyMatrix4(stand.matrix));
                at.push(u, v);
                cells.push(kind % 2 * 0.5, kind < 2 ? 0.5 : 0);
            }
            index.push(first, first + 1, first + 2, first, first + 2, first + 3);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute(at, 2));
        geometry.setAttribute("cell", new THREE.Float32BufferAttribute(cells, 2));
        geometry.setIndex(index);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.renderOrder = -5;
        mesh.frustumCulled = false;
        this.clouds.add(mesh);
    }

    bakeEnvironment(renderer, look) {
        const room = new THREE.Scene();
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
        const ray = normalize(positionWorld);
        const ground = new THREE.Color(look.ground);
        const lamp = uniform(this.sunward);
        const soft = pow(saturate(dot(ray, lamp)), 60).mul(9);
        material.colorNode = mix(vec3(ground.r, ground.g, ground.b).mul(0.75), this.color(ray), smoothstep(-0.12, 0.06, ray.y)).add(vec3(1, 0.93, 0.8).mul(soft));
        const ball = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), material);
        room.add(ball);
        const generator = new THREE.PMREMGenerator(renderer);
        this.target = generator.fromScene(room, 0.02, 0.1, 100, { renderTarget: this.target ?? null });
        this.scene.environment = this.target.texture;
        warmLight.value = this.target.texture;
        this.scene.environmentIntensity = look.ambient;
        generator.dispose();
        ball.geometry.dispose();
        material.dispose();
    }

    /** Keep the shadow box and clouds with the action. */
    follow(point, camera) {
        this.light.target.position.copy(point);
        this.light.position.copy(point).addScaledVector(this.sunward, 60);
        this.clouds.position.set(camera.position.x, 0, camera.position.z);
    }
}
