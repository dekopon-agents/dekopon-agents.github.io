import * as THREE from "three/webgpu";
import { warmLight } from "./materials.js";
import { Fn, attribute, cameraPosition, clamp, dot, float, max, mix, normalWorldGeometry, normalize, positionWorld, pow, saturate, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";

export const DAY = {
    zenith: "#1a72dd", middle: "#4fa8f0", horizon: "#c4e8fb", glow: "#fff1c9", sun: "#fff3d6", sunPower: 2.5,
    toward: 128, up: 46, disc: 0.2, warmth: 0.25, clouds: "day", cloudTint: "#ffffff", ambient: 0.62, ground: "#a8b8ac"
};
export const GOLDEN = {
    zenith: "#2f86e6", middle: "#4fa6f3", horizon: "#cfe0ee", glow: "#ffdc9a", sun: "#fff0cf", sunPower: 3.9,
    toward: 158, up: 8.5, light: { toward: -38, up: 44 }, disc: 1.0, warmth: 1.0, clouds: "day", cloudTint: "#fff0dc", ambient: 0.80, ground: "#b9b39c"
};
export const DUSK = {
    zenith: "#6a57ad", middle: "#c07fb8", horizon: "#ffb56b", glow: "#ff9a3d", sun: "#ffc58a", sunPower: 2.6,
    toward: 14, up: 9, light: { toward: -40, up: 34 }, disc: 1.0, warmth: 1.0, clouds: "dusk", cloudTint: "#ffffff", ambient: 0.6, ground: "#8d7a86"
};

/** Even, warm light for the wardrobe screen and the turnaround boards. */
export const STUDIO = {
    zenith: "#fff6ea", middle: "#fdeedd", horizon: "#f6dfc6", glow: "#ffffff", sun: "#fff4e2", sunPower: 1.9,
    toward: -32, up: 42, disc: 0, warmth: 0, clouds: "day", cloudTint: "#ffffff", ambient: 0.46, ground: "#d8bfa6"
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
            zenith: color(), middle: color(), horizon: color(), glow: color(),
            sun: uniform(new THREE.Vector3(0, 1, 0)), disc: uniform(1), warmth: uniform(1)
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
            return mix(base, u.glow, saturate(warm.add(pow(toSun, 70).mul(0.45))));
        });
        this.sunDisc = Fn(([ray]) => {
            const toSun = saturate(dot(ray, u.sun));
            return smoothstep(0.99974, 0.99986, toSun).mul(3.0).add(pow(toSun, 2600).mul(0.7)).mul(u.disc);
        });
        const look = normalize(normalWorldGeometry);
        scene.backgroundNode = vec4(this.color(look).add(vec3(1.0, 0.93, 0.74).mul(this.sunDisc(look))), 1);

        this.light = new THREE.DirectionalLight(0xffffff, 3);
        this.light.castShadow = true;
        this.light.shadow.mapSize.set(2048, 2048);
        this.light.shadow.bias = -0.0004;
        this.light.shadow.normalBias = 0.02;
        this.light.shadow.radius = 3;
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
        this.uniforms.sun.value.copy(direction(look.toward, look.up));
        this.uniforms.disc.value = look.disc;
        this.uniforms.warmth.value = look.warmth;
        const lamp = look.light ?? look;
        this.sunward = direction(lamp.toward, lamp.up);
        this.light.color.set(look.sun);
        this.light.intensity = look.sunPower;
        this.placeClouds(sheets[look.clouds], new THREE.Color(look.cloudTint));
        this.bakeEnvironment(renderer, look);
    }

    /** A ring of painted cutouts far behind everything. */
    placeClouds(sheet, tint) {
        this.clouds.clear();
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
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
        plane.sort((a, b) => b.y - a.y);
        for (const { kind, around, wide, y } of plane) {
            const geometry = new THREE.PlaneGeometry(wide, wide / 2);
            const cells = new Float32Array(8);
            for (let v = 0; v < 4; v++) cells.set([kind % 2 * 0.5, kind < 2 ? 0.5 : 0], v * 2);
            geometry.setAttribute("cell", new THREE.BufferAttribute(cells, 2));
            const cloud = new THREE.Mesh(geometry, material);
            cloud.position.set(Math.sin(around) * 1500, y, Math.cos(around) * 1500);
            cloud.lookAt(0, y * 0.6, 0);
            cloud.renderOrder = -5;
            this.clouds.add(cloud);
        }
    }

    bakeEnvironment(renderer, look) {
        const room = new THREE.Scene();
        const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
        const ray = normalize(positionWorld);
        const ground = new THREE.Color(look.ground);
        const lamp = uniform(this.sunward);
        const soft = pow(saturate(dot(ray, lamp)), 60).mul(9);
        material.colorNode = mix(vec3(ground.r, ground.g, ground.b).mul(0.75), this.color(ray), smoothstep(-0.12, 0.06, ray.y)).add(vec3(1, 0.93, 0.8).mul(soft));
        room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), material));
        const generator = new THREE.PMREMGenerator(renderer);
        this.target = generator.fromScene(room, 0.02, 0.1, 100, { renderTarget: this.target ?? null });
        this.scene.environment = this.target.texture;
        warmLight.value = this.target.texture;
        this.scene.environmentIntensity = look.ambient;
        generator.dispose();
        material.dispose();
    }

    /** Keep the shadow box and clouds with the action. */
    follow(point, camera) {
        this.light.target.position.copy(point);
        this.light.position.copy(point).addScaledVector(this.sunward, 60);
        this.clouds.position.set(camera.position.x, 0, camera.position.z);
    }
}
