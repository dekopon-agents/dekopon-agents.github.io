import * as THREE from "three/webgpu";
import { Fn, abs, attribute, max, mix, positionGeometry, saturate, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";

const STAMPS = 256, HULLS = 4;
/** How fast ripples run in open water, metres a second. */
const PACE = 3;
/** The furthest a ripple may go in one step, in cells. Past 0.7 the sums blow up. */
const STRIDE = 0.68;
/** Half the width and length of the patch a hull is drawn on. */
const BEAM = 0.62, REACH = 1.25;

/**
 * A square of water round the player that moves: a map that follows him. R is foam, G is how far the surface stands off
 * the sea's own height in metres, B is how fast that is rising, A is air under the surface. The rules never look in here.
 */
export class Wake {
    constructor(renderer, nodes, size = 768, span = 84) {
        this.renderer = renderer;
        this.size = size;
        this.span = span;
        const texel = this.texel = span / size;
        this.longest = STRIDE * texel / PACE;
        const target = () => new THREE.RenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
        this.targets = [target(), target()];
        this.center = uniform(new THREE.Vector2());
        this.shift = uniform(new THREE.Vector2());
        this.map = texture(this.targets[0].texture);
        this.previous = texture(this.targets[0].texture);
        // What one step does, worked out for its length: water moves the same however often it is drawn.
        const step = this.step = Object.fromEntries(["on", "ticks", "time", "pull", "calm", "sink", "even", "blend", "spread", "clear", "fade"].map(name => [name, uniform(0)]));

        const copy = new THREE.MeshBasicNodeMaterial({ fog: false, depthTest: false, depthWrite: false });
        copy.fragmentNode = Fn(() => {
            const at = uv().add(this.shift), e = 1 / size;
            const old = this.previous.sample(at).toVar();
            const around = this.previous.sample(at.add(vec2(e, 0))).add(this.previous.sample(at.sub(vec2(e, 0)))).add(this.previous.sample(at.add(vec2(0, e)))).add(this.previous.sample(at.sub(vec2(0, e)))).mul(0.25).toVar();
            const inside = smoothstep(0, 0.03, at.x).mul(smoothstep(1, 0.97, at.x)).mul(smoothstep(0, 0.03, at.y)).mul(smoothstep(1, 0.97, at.y)).mul(step.on);
            // Ripples slow down over the shallows, stand no higher than there is water to make them of, and never bare the bed.
            const deep = nodes.depth(uv().sub(0.5).mul(span).add(this.center)).max(0).toVar();
            const rising = old.b.add(around.g.sub(old.g).mul(step.pull).mul(saturate(deep))).add(around.b.sub(old.b).mul(step.even)).mul(step.calm).toVar();
            const height = old.g.add(rising.mul(step.time)).mul(step.sink).clamp(deep.mul(-0.9).max(-1.2), deep.mul(0.7).min(0.8));
            const air = mix(old.a, around.a, step.spread).mul(step.clear).sub(step.ticks.mul(0.0008)).max(0);
            // Air coming up turns to foam, and so does water thrown about hard.
            const foam = mix(old.r, around.r, step.blend).mul(step.fade).sub(step.ticks.mul(0.0006)).add(air.mul(0.010).add(saturate(abs(rising).sub(1.1)).mul(0.05)).mul(step.ticks)).max(0);
            return vec4(foam, height, rising, air).mul(inside);
        })();
        this.copy = new THREE.QuadMesh(copy);

        this.camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 20);
        this.camera.up.set(0, 0, -1);
        const place = attribute("place", "vec4"), power = attribute("power", "vec4");
        // place: x, z, radius, and 1 to push up a ring instead of a dome. power: foam, push, air, lift.
        this.stamps = layer(STAMPS, THREE.AddEquation, ink => {
            ink.positionNode = vec3(positionGeometry.x.mul(place.z).add(place.x), 0, positionGeometry.z.mul(place.z).add(place.y));
            const r = uv().sub(0.5).length().mul(2);
            const soft = smoothstep(1, 0.15, r), ring = smoothstep(0.45, 0.72, r).mul(smoothstep(1.0, 0.74, r));
            const shape = mix(soft, ring, place.w);
            ink.fragmentNode = vec4(power.x.mul(soft), power.w.mul(shape), power.y.mul(shape), power.z.mul(soft));
        });
        // Where a hull is, the surface can be no higher than its bottom, so water never stands inside the boat.
        // place: x, z, sine and cosine of the heading. power: keel above the sea, its slope along and across, extra trough at the stern.
        this.hulls = layer(HULLS, THREE.MinEquation, ink => {
            const across = positionGeometry.x.mul(BEAM), along = positionGeometry.z.mul(REACH);
            ink.positionNode = vec3(place.x.add(along.mul(place.z)).sub(across.mul(place.w)), 0, place.y.add(along.mul(place.w)).add(across.mul(place.z)));
            const q = uv().sub(0.5).mul(2), w = q.x.mul(BEAM), l = q.y.mul(REACH);
            const beam = max(l.sub(0.10), 0).div(0.76).pow(2).oneMinus().max(0).mul(0.45);
            const bottom = power.x.add(l.mul(power.y)).add(w.mul(power.z)).add(abs(w).mul(0.30)).add(max(l.sub(0.2), 0).pow(2).mul(0.35)).sub(power.w.mul(smoothstep(0.5, -0.6, l)));
            const edge = smoothstep(beam.sub(0.06), beam.add(0.10), abs(w)).mul(0.6);
            const off = abs(w).greaterThan(beam.add(0.10)).or(l.lessThan(-0.86)).select(1000, 0);
            ink.fragmentNode = vec4(1000, bottom.add(edge).add(off), 1000, 1000);
        });
        this.hulls.renderOrder = 1;
        this.scene = new THREE.Scene();
        this.scene.add(this.stamps, this.hulls);
        this.queue = [];
        this.under = [];
    }

    at(p) { return p.sub(this.center).div(this.span).add(0.5); }

    /** 1 over most of the map, 0 by its edge. */
    near(p) { return smoothstep(1, 0.86, saturate(p.sub(this.center).length().div(this.span * 0.5))); }

    /** How far the surface stands off the sea, for the mesh. */
    lift(p) { return this.map.sample(this.at(p)).level(0).g.mul(this.near(p)); }

    /** What the picture needs: foam, height, the slope that adds to the sea's, and air under the surface. */
    look(p) {
        const at = this.at(p).toVar(), e = 1 / this.size, near = this.near(p).toVar();
        const here = this.map.sample(at).level(0).toVar();
        const tap = (x, z) => this.map.sample(at.add(vec2(x, z))).level(0).g;
        const slope = vec2(tap(e, 0).sub(tap(-e, 0)), tap(0, e).sub(tap(0, -e))).div(2 * this.texel);
        return { foam: here.r.mul(-1.5).exp().oneMinus().mul(0.80).mul(near), height: here.g.mul(near).toVar(), slope: slope.mul(near), air: saturate(here.a).mul(near).toVar() };
    }

    /**
     * Leave a soft patch; everything is added, so repeated stamps build up. push is how fast it sets the water rising, in m/s,
     * and lift raises it at once; with ring they go round the rim instead of the middle.
     */
    stamp(x, z, radius, foam, { push = 0, air = 0, lift = 0, ring = 0 } = {}) { this.queue.push([x, z, radius, ring, foam, push, air, lift]); }

    /** Where a hull is this frame: how far its keel is above the sea, how it slopes against it, and the hollow it drags behind. */
    hull(x, z, sin, cos, keel, along, across, trough) { this.under.push([x, z, sin, cos, keel, along, across, trough]); }

    clear() { this.fresh = true; }

    update(dt, x, z) {
        const { renderer, step, span, texel } = this, c = this.center.value;
        const cx = Math.round(x / texel) * texel, cz = Math.round(z / texel) * texel;
        this.shift.value.set((cx - c.x) / span, (cz - c.y) / span);
        c.set(cx, cz);
        // Slow frames take the same time in more steps.
        const steps = Math.max(1, Math.ceil(dt / this.longest)), time = dt / steps, ticks = time * 60;
        step.on.value = this.fresh ? 0 : 1;
        step.time.value = time;
        step.ticks.value = ticks;
        step.pull.value = 4 * PACE * PACE * time / (texel * texel);
        step.calm.value = 0.985 ** ticks;
        step.sink.value = 0.994 ** ticks;
        step.even.value = 1 - 0.90 ** ticks;
        step.blend.value = 1 - 0.86 ** ticks;
        step.spread.value = 1 - 0.70 ** ticks;
        step.clear.value = 0.972 ** ticks;
        step.fade.value = Math.exp(-time / 2.4);
        this.fresh = false;
        const before = renderer.getRenderTarget(), auto = renderer.autoClear;
        for (let i = 0; i < steps; i++) {
            const [from, to] = this.targets;
            this.previous.value = from.texture;
            renderer.setRenderTarget(to);
            this.copy.render(renderer);
            this.map.value = to.texture;
            this.targets.reverse();
            this.shift.value.set(0, 0);
        }
        const inside = ([px, pz, r]) => Math.max(Math.abs(px - cx), Math.abs(pz - cz)) < span / 2 + Math.abs(r);
        const drawn = fill(this.stamps, this.queue.filter(inside), STAMPS) + fill(this.hulls, this.under.filter(inside), HULLS);
        this.queue.length = this.under.length = 0;
        if (drawn) {
            this.camera.position.set(cx, 10, cz);
            this.camera.lookAt(cx, 0, cz);
            this.camera.updateMatrixWorld();
            renderer.autoClear = false;
            renderer.render(this.scene, this.camera);
        }
        renderer.setRenderTarget(before);
        renderer.autoClear = auto;
    }
}

/** Flat quads drawn into the map, blended one way. */
function layer(count, equation, draw) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 2, 1, 0, 3, 2]);
    for (const name of ["place", "power"]) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const ink = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.CustomBlending, blendEquation: equation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquationAlpha: equation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide });
    ink.forceSinglePass = true;
    draw(ink);
    const mesh = new THREE.Mesh(geometry, ink);
    mesh.frustumCulled = false;
    return mesh;
}

/** Returns how many it will draw. */
function fill(mesh, rows, most) {
    const { place, power } = mesh.geometry.attributes, count = Math.min(rows.length, most);
    for (let i = 0; i < count; i++) {
        const [a, b, c, d, e, f, g, h] = rows[i];
        place.setXYZW(i, a, b, c, d);
        power.setXYZW(i, e, f, g, h);
    }
    if (count) place.needsUpdate = power.needsUpdate = true;
    mesh.geometry.instanceCount = count;
    mesh.visible = count > 0;
    return count;
}
