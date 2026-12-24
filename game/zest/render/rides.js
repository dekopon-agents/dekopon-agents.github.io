import * as THREE from "three/webgpu";
import { attribute, cameraProjectionMatrix, cameraViewMatrix, cos, float, fract, length, max, mix, positionGeometry, sin, smoothstep, uniform, varying, vec3, vec4 } from "three/tsl";

const m4 = new THREE.Matrix4(), turn = new THREE.Euler(0, 0, 0, "YXZ"), quat = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3();
/** The big wheel: its radius, how high its axle is, its cars, and seconds a turn. */
const WHEEL = { radius: 11, axle: 13.5, cars: 12, turn: 70 };

/** Things on a course that move by themselves, from its `rides`. */
export class Rides {
    constructor(view, rides = []) {
        this.group = new THREE.Group();
        this.list = rides.filter(({ kind }) => KINDS[kind].needs.every(name => view.props.has(name))).map((ride, i) => new KINDS[ride.kind](view, ride, i));
        for (const ride of this.list) this.group.add(ride.group);
    }

    update(time, eye) { for (const ride of this.list) ride.update(time, eye); }

    dispose() {
        for (const ride of this.list) ride.dispose();
        this.group.removeFromParent();
    }
}

class Wheel {
    static needs = ["wheel-rim", "wheel-stand", "wheel-car"];

    constructor({ props }, { x, y, z, yaw = 0, size: big = 1 }) {
        this.group = new THREE.Group();
        this.rim = props.single("wheel-rim");
        this.cars = props.swarm("wheel-car", WHEEL.cars, { far: true, cast: false });
        this.rim.position.y = WHEEL.axle;
        this.group.add(props.single("wheel-stand"), this.rim, this.cars.group);
        this.group.position.set(x, y, z);
        this.group.rotation.y = yaw * Math.PI / 180;
        this.group.scale.setScalar(big);
    }

    update(time) {
        const a = time / WHEEL.turn * Math.PI * 2;
        this.rim.rotation.z = a;
        for (let i = 0; i < WHEEL.cars; i++) {
            const at = a + i / WHEEL.cars * Math.PI * 2;
            this.cars.set(i, m4.makeRotationZ(Math.sin(time * 1.1 + i * 2) * 0.05).setPosition(Math.cos(at) * WHEEL.radius, WHEEL.axle + Math.sin(at) * WHEEL.radius, 0));
        }
        this.cars.flush(WHEEL.cars);
    }

    dispose() { this.cars.dispose(); }
}

/** Kites of one colour on their strings, each over its own patch of beach. */
class Kites {
    static needs = [];

    constructor({ props }, { model, at, look }) {
        this.at = at;
        this.look = look && look * Math.PI / 180;
        this.kites = props.swarm(model, at.length, { far: true, cast: false });
        const line = new THREE.BufferGeometry().setAttribute("position", this.ends = new THREE.BufferAttribute(new Float32Array(at.length * 6), 3));
        this.strings = new THREE.LineSegments(line, new THREE.LineBasicNodeMaterial({ color: "#ffffff", transparent: true, opacity: 0.45 }));
        this.strings.frustumCulled = false;
        this.group = new THREE.Group().add(this.kites.group, this.strings);
    }

    update(time) {
        this.at.forEach(([x, y, z, big, low = 1.4, dx = -14, dz = 10], i) => {
            const t = time * 0.5 + i * 2.4;
            pos.set(x + Math.sin(t) * 3.2, y + Math.sin(t * 1.7) * 1.6, z + Math.cos(t * 0.8) * 2.4);
            turn.set(-0.5 + Math.sin(t * 1.3) * 0.12, this.look ?? Math.atan2(x + dx - pos.x, z + dz - pos.z), Math.cos(t) * 0.42);
            this.kites.set(i, m4.compose(pos, quat.setFromEuler(turn), size.setScalar(big)));
            this.ends.setXYZ(i * 2, pos.x, pos.y, pos.z);
            this.ends.setXYZ(i * 2 + 1, x + dx, low, z + dz);
        });
        this.kites.flush(this.at.length);
        this.ends.needsUpdate = true;
    }

    dispose() {
        this.kites.dispose();
        this.strings.geometry.dispose();
        this.strings.material.dispose();
    }
}

/** The arcs of water off a garden sprinkler, as drops that the shader throws. */
class Jets {
    static needs = [];

    constructor(view, { x, y, z, reach = 34, high = 12, turn: around = 11, arms = 3, count = 420, size: big = 0.16 }) {
        const geometry = new THREE.InstancedBufferGeometry(), seeds = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) seeds.set([i * 0.618034 % 1, i % arms / arms, i * 0.7548777 % 1, i * 0.5698403 % 1], i * 4);
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
        geometry.setIndex([0, 1, 2, 0, 2, 3]);
        geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
        geometry.instanceCount = count;
        this.time = uniform(0);
        this.tint = uniform(1);
        // Each drop flies for two seconds and starts again; where its arm pointed when it left decides where it goes.
        const s = attribute("seed", "vec4"), air = 2.1, clock = this.time.div(air).add(s.x), age = fract(clock), left = this.time.sub(age.mul(air));
        const way = left.div(around).add(s.y).mul(Math.PI * 2).add(s.z.sub(0.5).mul(0.10)), out = age.mul(reach).mul(s.w.mul(0.45).add(0.6));
        const up = age.mul(float(1).sub(age)).mul(4 * high).mul(s.w.mul(0.3).add(0.75)).sub(age.mul(y));
        const seen = cameraViewMatrix.mul(vec4(vec3(sin(way).mul(out).add(x), up.add(y), cos(way).mul(out).add(z)), 1));
        const grown = max(age.mul(1.8).add(0.5).mul(big).mul(s.z.add(0.6)), seen.z.negate().mul(0.0011));
        const material = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
        material.vertexNode = cameraProjectionMatrix.mul(seen.add(vec4(positionGeometry.x.mul(grown), positionGeometry.y.mul(grown).mul(1.5), 0, 0)));
        material.colorNode = vec3(0.90, 0.97, 1).mul(this.tint);
        material.opacityNode = smoothstep(1, 0.2, length(varying(positionGeometry.xy))).mul(varying(smoothstep(0, 0.05, age).mul(mix(0.85, 0.35, age))));
        this.view = view;
        this.group = new THREE.Group();
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        this.group.add(mesh);
    }

    update(time) {
        this.time.value = time;
        this.tint.value = this.view.dark ? 0.35 : 1;
    }

    dispose() {
        this.group.children[0].geometry.dispose();
        this.material.dispose();
    }
}

const KINDS = { wheel: Wheel, kites: Kites, jets: Jets };
