import * as THREE from "three/webgpu";
import { Fn, attribute, exp, float, max, positionGeometry, saturate, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";

const STAMPS = 192;

/** Foam and ripples left on the water: a map that follows the camera and fades. R is foam, G is lift. */
export class Wake {
    constructor(renderer, size = 768, span = 84) {
        this.renderer = renderer;
        this.size = size;
        this.span = span;
        const target = () => new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
        this.targets = [target(), target()];
        this.center = uniform(new THREE.Vector2());
        this.shift = uniform(new THREE.Vector2());
        this.fade = uniform(1);
        this.map = texture(this.targets[0].texture);
        this.previous = texture(this.targets[0].texture);

        const copy = new THREE.MeshBasicNodeMaterial({ fog: false, depthTest: false, depthWrite: false });
        copy.colorNode = Fn(() => {
            const at = uv().add(this.shift);
            const e = 1.1 / size;
            const around = this.previous.sample(at.add(vec2(e, 0))).add(this.previous.sample(at.sub(vec2(e, 0)))).add(this.previous.sample(at.add(vec2(0, e)))).add(this.previous.sample(at.sub(vec2(0, e)))).mul(0.25);
            const old = this.previous.sample(at).mul(0.86).add(around.mul(0.14));
            const inside = smoothstep(0, 0.01, at.x).mul(smoothstep(1, 0.99, at.x)).mul(smoothstep(0, 0.01, at.y)).mul(smoothstep(1, 0.99, at.y));
            return vec4(max(old.rgb.mul(vec3(this.fade, this.fade.mul(this.fade), 0)).sub(vec3(0.0006)), 0).mul(inside), 1);
        })();
        this.copy = new THREE.QuadMesh(copy);

        this.camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 20);
        this.camera.up.set(0, 0, -1);
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
        geometry.setIndex([0, 2, 1, 0, 3, 2]);
        this.place = new THREE.InstancedBufferAttribute(new Float32Array(STAMPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
        this.power = new THREE.InstancedBufferAttribute(new Float32Array(STAMPS * 2), 2).setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute("place", this.place);
        geometry.setAttribute("power", this.power);
        const ink = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
        ink.forceSinglePass = true;
        const place = attribute("place", "vec4"), power = attribute("power", "vec2");
        ink.positionNode = vec3(positionGeometry.x.mul(place.z).add(place.x), 0, positionGeometry.z.mul(place.w).add(place.y));
        const soft = smoothstep(1, 0.15, uv().sub(0.5).length().mul(2));
        ink.colorNode = vec3(power.x, power.y, 0).mul(soft);
        ink.opacityNode = float(1);
        this.stamps = new THREE.Mesh(geometry, ink);
        this.stamps.frustumCulled = false;
        this.scene = new THREE.Scene();
        this.scene.add(this.stamps);
        this.queue = [];
    }

    at(p) {
        return p.sub(this.center).div(this.span).add(0.5);
    }

    foam(p) {
        const at = this.at(p);
        const edge = saturate(p.sub(this.center).length().div(this.span * 0.5));
        return exp(this.map.sample(at).r.mul(-1.5)).oneMinus().mul(0.80).mul(smoothstep(1, 0.86, edge));
    }

    lift(p) {
        const at = this.at(p);
        const edge = saturate(p.sub(this.center).length().div(this.span * 0.5));
        return saturate(this.map.sample(at).level(0).g).mul(smoothstep(1, 0.86, edge)).mul(0.30);
    }

    /** Leave a soft patch of foam; strength is added, so repeated stamps build up. */
    stamp(x, z, radius, foam, lift = 0) {
        if (this.queue.length < STAMPS) this.queue.push([x, z, radius, foam, lift]);
    }

    clear() { this.fresh = true; }

    update(dt, x, z) {
        const texel = this.span / this.size;
        const cx = Math.round(x / texel) * texel, cz = Math.round(z / texel) * texel;
        const c = this.center.value;
        this.shift.value.set((cx - c.x) / this.span, (cz - c.y) / this.span);
        c.set(cx, cz);
        this.fade.value = this.fresh ? 0 : Math.exp(-dt / 2.4);
        this.fresh = false;
        const [from, to] = this.targets;
        this.previous.value = from.texture;
        const { renderer } = this;
        const before = renderer.getRenderTarget();
        const auto = renderer.autoClear;
        renderer.setRenderTarget(to);
        this.copy.render(renderer);
        const count = this.queue.length;
        if (count) {
            this.queue.forEach(([px, pz, r, foam, lift], i) => {
                this.place.setXYZW(i, px, pz, r, r);
                this.power.setXY(i, foam, lift);
            });
            this.place.needsUpdate = this.power.needsUpdate = true;
            this.stamps.geometry.instanceCount = count;
            this.camera.position.set(cx, 10, cz);
            this.camera.lookAt(cx, 0, cz);
            this.camera.updateMatrixWorld();
            renderer.autoClear = false;
            renderer.render(this.scene, this.camera);
            this.queue.length = 0;
        }
        renderer.setRenderTarget(before);
        renderer.autoClear = auto;
        this.map.value = to.texture;
        this.targets.reverse();
    }
}
