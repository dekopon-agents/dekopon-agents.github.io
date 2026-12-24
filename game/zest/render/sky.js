import * as THREE from "three/webgpu";
import { Backdrop } from "./backdrop.js";
import { Rainbow } from "./rainbow.js";
import { SKIES } from "./look.js";
import { warmLight } from "./materials.js";
import { dark } from "./night.js";
import { Fn, attribute, cameraPosition, dot, float, floor, fract, length, max, mix, normalWorldGeometry, normalize, positionWorld, pow, saturate, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";

/** Three's own filter scatters its samples by pixel, which leaves dots along every soft edge. These seven stay put. */
const softShadow = Fn(({ depthTexture, shadowCoord, shadow }) => {
    const step = shadow.radius * 0.62 / shadow.mapSize.x, tap = (x, y) => texture(depthTexture, shadowCoord.xy.add(vec2(x * step, y * step))).compare(shadowCoord.z);
    let sum = tap(0, 0).mul(2);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.26; sum = sum.add(tap(Math.cos(a), Math.sin(a))); }
    return sum.div(8);
});

export const { DAY, GOLDEN, DUSK, STUDIO } = SKIES;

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
            sun: uniform(new THREE.Vector3(0, 1, 0)), disc: uniform(1), big: uniform(0.0002), warmth: uniform(1), stars: uniform(0)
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
            const rim = u.big.mul(1.1), soft = sqrt(u.big).mul(0.0028);
            // As sharp an edge on a sun that fills the bay as on a small one.
            return smoothstep(rim.add(soft), rim.sub(soft), float(1).sub(toSun)).mul(3.0).add(pow(toSun, 2600).mul(0.7)).mul(u.disc);
        });
        const look = normalize(normalWorldGeometry);
        // One star to a square of a grid laid over the dome, in most squares too faint to see.
        const over = look.xz.div(look.y.max(0).add(0.42)).mul(46), square = floor(over), chance = fract(sin(dot(square, vec2(127.1, 311.7))).mul(43758.5453)), place = vec2(fract(chance.mul(57.3)), fract(chance.mul(91.7))).sub(0.5).mul(0.7);
        const star = smoothstep(fract(chance.mul(13.7)).mul(0.055).add(0.035), 0.0, length(fract(over).sub(0.5).sub(place))).mul(smoothstep(0.62, 0.95, chance)).mul(smoothstep(0.03, 0.30, look.y)).mul(u.stars);
        scene.backgroundNode = vec4(this.color(look).add(u.core.mul(this.sunDisc(look))).add(vec3(0.85, 0.92, 1).mul(star)), 1);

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
        this.backdrop = new Backdrop(this);
        scene.add(this.clouds, this.backdrop.mesh);
        this.room = this.studio();
    }

    /** Put a rainbow up, or take it away. */
    arch(look) {
        this.rainbow?.dispose();
        this.rainbow = look ? new Rainbow(look) : null;
        if (look) this.scene.add(this.rainbow.mesh);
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
        this.uniforms.stars.value = look.stars;
        dark.value = look.stars ? 1 : 0;
        const lamp = look.light ?? look;
        this.sunward = direction(lamp.toward, lamp.up);
        this.light.color.set(look.sun);
        this.light.intensity = look.sunPower;
        this.placeClouds(sheets[look.clouds] ?? sheets.day, look);
        this.bakeEnvironment(renderer, look);
    }

    /** One material for every sky, so that changing the weather builds nothing new. */
    cloudy(sheet) {
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
        material.forceSinglePass = true;
        const sample = this.sheet = texture(sheet, uv().mul(0.5).add(attribute("cell", "vec2"))), tint = this.tint = uniform(new THREE.Color()), cover = this.cover = uniform(0.97);
        const ray = normalize(positionWorld.sub(cameraPosition));
        const haze = smoothstep(0.16, 0.0, ray.y).mul(0.55);
        // Undersides catch the glow; tops keep the paint.
        const warm = mix(vec3(1.0, 0.66, 0.44), vec3(1), smoothstep(0.25, 0.85, dot(sample.rgb, vec3(0.333))));
        material.colorNode = mix(sample.rgb.mul(tint).mul(mix(vec3(1), warm, this.uniforms.warmth.mul(0.85))).mul(1.10), this.color(ray), haze);
        material.opacityNode = sample.a.mul(cover);
        const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
        mesh.renderOrder = -5;
        mesh.frustumCulled = false;
        this.clouds.add(mesh);
        return mesh;
    }

    /** A ring of painted cutouts far behind everything, with drifts of long flat ones above and wisps low in between. */
    placeClouds(sheet, { banks, drifts, wisps, cover, cloudTint }) {
        const mesh = this.sheets ??= this.cloudy(sheet), laid = [banks, drifts, wisps].join();
        this.sheet.value = sheet;
        this.tint.value.set(cloudTint);
        this.cover.value = cover;
        if (this.laid === laid) return;
        this.laid = laid;
        let seed = 7;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const plane = [];
        for (let i = 0; i < banks; i++) {
            const kind = [0, 3, 2, 0, 1, 3, 2][i % 7];
            const around = (i + random() * 0.7) / banks * Math.PI * 2;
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
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        mesh.visible = plane.length > 0;
    }

    /** The bare sky as a scene of its own, for baking the light it gives. */
    studio() {
        const scene = new THREE.Scene(), material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), ground = uniform(new THREE.Color()), lamp = uniform(new THREE.Vector3(0, 1, 0)), bright = uniform(1);
        const ray = normalize(positionWorld), soft = pow(saturate(dot(ray, lamp)), 60).mul(9);
        material.colorNode = mix(ground.mul(0.75), this.color(ray), smoothstep(-0.12, 0.06, ray.y)).add(vec3(1, 0.93, 0.8).mul(soft).mul(bright));
        scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), material));
        return { scene, ground, lamp, bright };
    }

    bakeEnvironment(renderer, look) {
        const { scene, ground, lamp, bright } = this.room;
        ground.value.set(look.ground);
        lamp.value.copy(this.sunward);
        bright.value = look.stars ? 0.12 : 1;
        this.generator ??= new THREE.PMREMGenerator(renderer);
        this.target = this.generator.fromScene(scene, 0.02, 0.1, 100, { renderTarget: this.target ?? null });
        this.scene.environment = this.target.texture;
        warmLight.value = this.target.texture;
        this.scene.environmentIntensity = look.ambient;
    }

    /** Keep the shadow box and clouds with the action. */
    follow(point, camera) {
        this.light.target.position.copy(point);
        this.light.position.copy(point).addScaledVector(this.sunward, 60);
        this.clouds.position.set(camera.position.x, 0, camera.position.z);
        this.backdrop.follow(camera);
        this.rainbow?.follow(camera);
    }
}
