import * as THREE from "three/webgpu";
import {
    Fn, If, abs, cameraFar, cameraNear, cameraPosition, clamp, dot, exp, float, floor, fract, length, max, min, mix, normalize, perspectiveDepthToViewZ,
    positionGeometry, positionView, positionWorld, pow, reflect, saturate, screenUV, sin, cos, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
    viewportDepthTexture, viewportSharedTexture
} from "three/tsl";
import { ROLLER_FACE, SWELLS } from "../sim/waves.js";

export const WATERS = {
    bright: { deep: "#067c94", body: "#129fb0", crest: "#4fd2c4", shallow: "#86f0dd", foam: "#fbfdfc", clear: 0.34 },
    lagoon: { deep: "#0a8696", body: "#1ab8b8", crest: "#63e6ce", shallow: "#98f6e0", foam: "#fbfdfc", clear: 0.20 },
    dusk: { deep: "#0c4c78", body: "#147f98", crest: "#3cc6b0", shallow: "#72d6c8", foam: "#fff1e4", clear: 0.42 }
};

/** The same height field as sim/waves.js, as shader nodes. Returns (height, slope x, slope z, how much of it is breaker). */
export class SeaNodes {
    constructor() {
        this.time = uniform(0);
        this.swells = Array.from({ length: SWELLS }, () => ({ wave: uniform(new THREE.Vector4()), shape: uniform(new THREE.Vector3(0, 1, 1)) }));
        this.roller = { place: uniform(new THREE.Vector4()), size: uniform(new THREE.Vector4(0, 60, 5, 1)), front: uniform(0), window: uniform(0) };
        this.bed = { map: null, box: uniform(new THREE.Vector4(0, 0, 1, 1)), range: uniform(new THREE.Vector2(-30, 0)), on: uniform(0) };
        this.surface = Fn(([p]) => {
            const t = this.time;
            const total = vec3(0).toVar();
            for (const { wave, shape } of this.swells) {
                const angle = wave.x.mul(p.x).add(wave.y.mul(p.y)).sub(wave.z.mul(t)).add(wave.w);
                const crest = sin(angle).add(1).mul(0.5).max(0.0001);
                const lift = pow(crest, shape.y.sub(1));
                const slope = shape.x.mul(shape.y).mul(lift).mul(cos(angle));
                total.addAssign(vec3(shape.x.mul(lift.mul(crest).mul(2).sub(shape.z)), slope.mul(wave.x), slope.mul(wave.y)));
            }
            total.mulAssign(sin(p.x.mul(0.021).add(p.y.mul(0.017)).add(t.mul(0.11))).mul(0.24).add(0.76));
            const { place, size, front, window } = this.roller;
            const q = p.sub(place.xy);
            const u = dot(q, place.zw).sub(front).div(size.z);
            const across = q.x.mul(place.w).sub(q.y.mul(place.z)).abs();
            const strength = smoothstep(size.y.mul(0.30), size.y.mul(0.5), across).oneMinus().mul(window);
            const face = u.mul(u).mul(ROLLER_FACE).add(1);
            const hump = u.lessThan(0).select(exp(u.mul(u).mul(-0.22)), pow(face, -1.3)).mul(strength);
            const lean = hump.mul(size.x).mul(u).mul(u.lessThan(0).select(-0.44, face.reciprocal().mul(-2.6 * ROLLER_FACE))).div(size.z);
            total.addAssign(vec3(hump.mul(size.x), lean.mul(place.z), lean.mul(place.w)));
            return vec4(total.mul(smoothstep(0.15, 3.2, this.depth(p))), hump);
        });
    }

    /** Water depth over the bed, from the course's height map. */
    depth(p) {
        if (!this.bed.map) return float(30);
        const { box, range, map } = this.bed;
        const at = p.sub(box.xy).div(box.zw);
        const inside = at.x.greaterThan(0).and(at.x.lessThan(1)).and(at.y.greaterThan(0)).and(at.y.lessThan(1));
        return inside.select(texture(map, at).level(0).r.mul(range.y.sub(range.x)).add(range.x).negate(), 30);
    }

    load(waves) {
        waves.swells.forEach((s, i) => {
            this.swells[i].wave.value.set(s.kx, s.kz, s.omega, s.phase);
            this.swells[i].shape.value.set(s.amp, s.sharp, s.mean);
        });
        const r = this.waves = waves.roller;
        if (r) {
            this.roller.place.value.set(r.x, r.z, r.dx, r.dz);
            this.roller.size.value.set(r.height, r.width, r.crest, 1);
        } else this.roller.window.value = 0;
    }

    update(sea, t) {
        this.time.value = t;
        const r = this.waves;
        if (!r) return;
        const at = sea.rollerAt(r.x, r.z, t);
        this.roller.front.value = at.front;
        this.roller.window.value = at.strength;
    }
}

/** Rings of quads around the camera, dense near it and stretching past the horizon. */
function rings(inner = 0.35, outer = 2600, count = 190, spokes = 300) {
    const positions = [], index = [];
    for (let i = 0; i <= count; i++) {
        const f = i / count;
        const r = inner * (outer / inner) ** (f ** 0.86) - (i === 0 ? inner : 0);
        for (let s = 0; s < spokes; s++) {
            const a = (s + (i % 2) * 0.5) / spokes * Math.PI * 2;
            positions.push(Math.sin(a) * r, 0, Math.cos(a) * r);
        }
    }
    for (let i = 0; i < count; i++) for (let s = 0; s < spokes; s++) {
        const a = i * spokes + s, b = i * spokes + (s + 1) % spokes, c = a + spokes, d = b + spokes;
        if (i % 2) index.push(a, c, d, a, d, b); else index.push(a, c, b, b, c, d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    return geometry;
}

export class Water {
    constructor({ nodes, sky, maps, wake, quality }) {
        this.nodes = nodes;
        this.center = uniform(new THREE.Vector2());
        const c = this.colors = Object.fromEntries(["deep", "body", "crest", "shallow", "foam"].map(key => [key, uniform(new THREE.Color())]));
        this.clear = uniform(0.34);
        this.tall = uniform(1);
        const lamp = this.lamp = uniform(new THREE.Vector3(0, 1, 0));
        const t = nodes.time;
        const material = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, fog: false });
        material.depthWrite = true;

        const flat = positionGeometry.xz.add(this.center);
        const surface = nodes.surface(flat);
        const drop = wake ? wake.lift(flat) : float(0);
        material.positionNode = vec3(flat.x, surface.x.add(drop), flat.y);

        material.colorNode = Fn(() => {
            const p = positionWorld.xz;
            const toEye = cameraPosition.sub(positionWorld);
            const distance = length(toEye);
            const view = toEye.div(distance);
            const sea = nodes.surface(p).toVar();
            const far = smoothstep(30, 420, distance);

            // Painterly streaks, mid ripples and fine chop, calming with distance.
            const streaks = texture(maps.water, p.mul(1 / 24).add(vec2(t.mul(0.012), t.mul(0.007))));
            const chop = texture(maps.water, p.yx.mul(1 / 8.5).add(vec2(t.mul(-0.021), t.mul(0.016))));
            const fine = texture(maps.water, p.mul(1 / 2.7).add(vec2(t.mul(0.05), t.mul(-0.043))));
            const bumps = streaks.rg.sub(0.5).mul(0.55).add(chop.gr.sub(0.5).mul(0.80)).add(fine.rg.sub(0.5).mul(0.55).mul(far.oneMinus()));
            const slope = sea.yz.add(bumps.mul(mix(1.0, 0.35, far)));
            const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
            const facing = saturate(dot(normal, view));

            // What lies behind the surface, bent by it.
            const here = positionView.z.negate();
            const thickness = float(30).toVar();
            const behind = vec3(0).toVar();
            if (quality.refraction) {
                const bend = normal.xz.mul(0.085).div(here.mul(0.12).add(1));
                const bentUv = screenUV.add(vec2(bend.x, bend.y));
                const behindZ = uvw => perspectiveDepthToViewZ(viewportDepthTexture(uvw).r, cameraNear, cameraFar).negate();
                const straight = behindZ(screenUV).sub(here);
                const bent = behindZ(bentUv).sub(here);
                const ok = bent.greaterThan(0);
                thickness.assign(max(ok.select(bent, straight), 0));
                behind.assign(viewportSharedTexture(ok.select(bentUv, screenUV)).rgb);
            } else {
                thickness.assign(nodes.depth(p).mul(1.6).max(0));
                behind.assign(c.shallow);
            }

            // Faces turned to the eye show deep water; faces turned away pick up light.
            const wall = sea.w.toVar();
            const height = sea.x.sub(wall.mul(nodes.roller.size.x)).div(this.tall).toVar();
            const steepness = min(length(sea.yz), 1.2);
            const eye = normalize(view.xz);
            const turned = dot(slope, eye).negate();
            const tone = saturate(turned.mul(0.80).add(height.mul(0.42)).add(streaks.b.sub(0.5).mul(0.35)).add(0.42)).toVar();
            const body = mix(c.deep, c.body, smoothstep(0.0, 0.55, tone)).toVar();
            body.assign(mix(body, c.crest, smoothstep(0.55, 1.15, tone).mul(0.60)));
            const sunny = sky.uniforms.sun;
            const through = pow(saturate(dot(view.negate(), normalize(vec3(sunny.x, sunny.y.add(0.15), sunny.z)))), 3).mul(saturate(height.add(0.2)));
            body.assign(mix(body, c.crest, saturate(through)));

            // Light comes through the thin top of the breaker, streaked by water drawn up its face.
            const across = p.x.mul(nodes.roller.place.w).sub(p.y.mul(nodes.roller.place.z));
            const pull = texture(maps.water, vec2(across.mul(0.13).add(sea.x.mul(0.05)), sea.x.mul(0.040).sub(t.mul(0.05)))).b;
            const pull2 = texture(maps.water, vec2(across.mul(0.41), sea.x.mul(0.085).sub(t.mul(0.11)))).b;
            const glass = smoothstep(0.08, 0.80, wall);
            const drawn = saturate(wall.mul(0.62).add(pull.sub(0.5).mul(2.1)).add(pull2.sub(0.5).mul(1.1)).add(0.16));
            body.assign(mix(body, mix(mix(c.deep, c.body, 0.55), c.crest, drawn), glass.mul(0.95)));
            const lit = body.mul(float(0.84).add(saturate(dot(normal, lamp)).mul(0.30)));

            const murk = exp(thickness.mul(this.clear).negate());
            const tinted = behind.mul(mix(c.shallow, vec3(1), murk.mul(murk)));
            const under = mix(lit, tinted, murk);

            const bounce = reflect(view.negate(), normal).toVar();
            bounce.y.assign(max(bounce.y, 0).add(0.07));
            const mirror = mix(sky.color(normalize(bounce)), c.crest, 0.18);
            const fresnel = pow(facing.oneMinus(), 3).mul(0.50).mul(glass.mul(0.7).oneMinus());
            const color = mix(under, mirror, saturate(fresnel)).toVar();

            // Sun: a glowing path, plus hard little sparkles on both the sun and lamp sides.
            const toSun = saturate(dot(normalize(bounce), sunny));
            const toLamp = saturate(dot(normalize(bounce), lamp));
            const spark = smoothstep(0.60, 0.80, fine.b.mul(0.55).add(chop.b.mul(0.45)));
            color.addAssign(sky.uniforms.glow.mul(pow(toSun, 26).mul(0.10).add(pow(toSun, 150).mul(1.8))).mul(sky.uniforms.disc));
            color.addAssign(vec3(1, 0.97, 0.90).mul(pow(toLamp, 60).mul(0.45).add(pow(toLamp, 7).mul(spark).mul(0.55).mul(far.oneMinus()))));

            // Foam: crests, shoreline, and whatever the craft has stirred up.
            const lace = texture(maps.foam, p.mul(1 / 4.2).add(slope.mul(0.03)).add(vec2(t.mul(0.011), t.mul(-0.008))));
            const wide = texture(maps.foam, p.mul(1 / 11).sub(vec2(t.mul(0.006), t.mul(0.004))));
            const grain = lace.r.mul(0.65).add(wide.r.mul(0.35));
            const where = streaks.b.mul(0.6).add(chop.b.mul(0.4));
            const caps = smoothstep(0.34, 0.92, height.mul(0.80).add(where.sub(0.5).mul(1.9)).add(steepness.mul(0.45)));
            const crestFoam = max(caps.mul(0.60), smoothstep(0.80, 0.99, wall).mul(0.85));
            const bedDepth = nodes.depth(p);
            const surf = sin(bedDepth.mul(3.4).add(t.mul(1.15)).add(wide.r.mul(3))).mul(0.5).add(0.5);
            const edge = smoothstep(0.75, 0.0, min(bedDepth, thickness.mul(0.9)));
            const shore = max(edge.mul(0.95), smoothstep(2.4, 0.2, bedDepth).mul(pow(surf, 5)).mul(0.72));
            const stirred = wake ? wake.foam(p) : float(0);
            const amount = saturate(max(max(crestFoam, shore), stirred)).toVar();
            const thin = max(lace.g, wide.g.mul(0.8)).mul(smoothstep(0.10, 0.34, amount));
            const churned = lace.b.mul(smoothstep(0.42, 0.66, amount));
            const mask = saturate(max(max(thin, churned), smoothstep(amount.oneMinus(), amount.oneMinus().add(0.20), grain).mul(smoothstep(0.02, 0.16, amount))));
            const shade = float(0.88).add(saturate(dot(normal, lamp)).mul(0.20));
            color.assign(mix(color, mix(c.crest, c.foam, 0.5), amount.mul(0.22)));
            color.assign(mix(color, c.foam.mul(shade), mask.mul(0.96)));

            const haze = exp(distance.mul(-0.0011)).oneMinus().mul(0.82);
            return mix(color, sky.color(normalize(vec3(view.x.negate(), 0.012, view.z.negate()))), haze);
        })();

        this.mesh = new THREE.Mesh(rings(...quality.rings), material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 1;
    }

    apply(look, tall) {
        for (const [key, value] of Object.entries(this.colors)) value.value.set(look[key]);
        this.clear.value = look.clear;
        this.tall.value = tall;
    }

    update(camera, sky) {
        this.center.value.set(camera.position.x, camera.position.z);
        this.lamp.value.copy(sky.sunward);
    }
}
