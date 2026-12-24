import * as THREE from "three/webgpu";
import {
    Break, Fn, If, Loop, abs, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, floor, fract, length, max, min, mix, normalize, perspectiveDepthToViewZ,
    positionGeometry, positionView, positionWorld, pow, reflect, saturate, screenUV, sin, cos, smoothstep, texture, uniform, varying, vec2, vec3, vec4
} from "three/tsl";
import { SWELLS } from "../sim/waves.js";
import { afloat, dark } from "./night.js";
export { WATERS } from "./look.js";

/** How far the two small layers of ripples are turned, in radians: laid square, their repeats line up into a grid. */
const RIPPLE = 0.62, WAVELET = 2.05;
const turned = (v, angle) => vec2(v.x.mul(Math.cos(angle)).sub(v.y.mul(Math.sin(angle))), v.x.mul(Math.sin(angle)).add(v.y.mul(Math.cos(angle))));

/** The same height field as sim/waves.js, as shader nodes. Returns (height, slope x, slope z, how much of it is breaker). */
export class SeaNodes {
    constructor() {
        this.time = uniform(0);
        this.swells = Array.from({ length: SWELLS }, () => ({ wave: uniform(new THREE.Vector4()), shape: uniform(new THREE.Vector3(0, 1, 1)) }));
        // size: height, width, crest length, distance between crests. form: how sharp its face and its back are, how much of half its width is at full height, how far it breaks along its crest.
        // snake: metres to each side, turns to the metre, how far along the crest the bends have come. front and window describe the crest nearest the eye.
        this.roller = {
            place: uniform(new THREE.Vector4()), size: uniform(new THREE.Vector4(0, 60, 5, 182)), form: uniform(new THREE.Vector4(9, 0.22, 0.6, 0)), snake: uniform(new THREE.Vector3(0, 1, 0)),
            run: uniform(182), rise: uniform(24), curl: uniform(1), grows: uniform(new THREE.Vector3(-2e6, -1e6, 1)), ragged: uniform(0), lip: uniform(new THREE.Vector2(0.3, 1)), front: uniform(0), window: uniform(0)
        };
        /** How much of its height a breaker has this far along its crest. */
        this.grown = across => { const { grows } = this.roller; return mix(grows.z, 1, smoothstep(grows.x, grows.y, across)); };
        /** Where along its crest it is breaking: 1 where the lip is coming down, 0 where it only feathers. */
        this.torn = across => {
            const run = across.sub(this.time.mul(9)), much = sin(run.mul(0.145)).add(sin(run.mul(0.083).add(this.time.mul(0.35))).mul(0.8)).add(sin(across.mul(0.41).add(this.time.mul(0.9))).mul(0.45));
            return mix(1, smoothstep(-0.55, 0.95, much), this.roller.ragged);
        };
        this.shoal = uniform(3.2);
        this.level = uniform(0);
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
            const { place, size, form, snake, front, run, rise } = this.roller;
            const q = p.sub(place.xy);
            const along = dot(q, place.zw);
            const across = q.x.mul(place.w).sub(q.y.mul(place.z)), bend = across.sub(snake.z).mul(snake.y).toVar();
            const behind = along.sub(front).sub(sin(bend).mul(snake.x)).add(size.w.mul(0.5));
            const gap = behind.sub(floor(behind.div(size.w)).mul(size.w)).sub(size.w.mul(0.5));
            const u = gap.div(size.z);
            const come = along.sub(gap).sub(sin(bend).mul(snake.x)).toVar();
            const strength = smoothstep(size.y.mul(form.z).mul(0.5), size.y.mul(0.5), across.sub(form.w.mul(come)).abs()).oneMinus().mul(smoothstep(run.mul(0.5).sub(rise), run.mul(0.5), abs(come)).oneMinus()).mul(this.grown(across));
            const face = u.mul(u).mul(form.x).add(1);
            const hump = u.lessThan(0).select(exp(u.mul(u).mul(form.y.negate())), pow(face, -1.3)).mul(strength);
            const lean = hump.mul(size.x).mul(u).mul(u.lessThan(0).select(form.y.mul(-2), face.reciprocal().mul(form.x).mul(-2.6))).div(size.z).toVar();
            // Where the crest line bends, the slope turns with it.
            const aside = lean.mul(cos(bend).mul(snake.x).mul(snake.y)).negate();
            total.addAssign(vec3(hump.mul(size.x), lean.mul(place.z).add(aside.mul(place.w)), lean.mul(place.w).sub(aside.mul(place.z))));
            return vec4(total.mul(smoothstep(0.15, this.shoal, this.depth(p))).add(vec3(this.level, 0, 0)), hump);
        });
    }

    /** Water depth over the bed, from the course's height map. */
    depth(p) {
        if (!this.bed.map) return float(30);
        const { box, range, map } = this.bed;
        const at = p.sub(box.xy).div(box.zw);
        const inside = at.x.greaterThan(0).and(at.x.lessThan(1)).and(at.y.greaterThan(0)).and(at.y.lessThan(1));
        return inside.select(texture(map, at).level(0).r.mul(range.y.sub(range.x)).add(range.x).negate().add(this.level), 30);
    }

    load(waves) {
        waves.swells.forEach((s, i) => {
            this.swells[i].wave.value.set(s.kx, s.kz, s.omega, s.phase);
            this.swells[i].shape.value.set(s.amp, s.sharp, s.mean);
        });
        this.shoal.value = waves.shoal;
        const r = this.waves = waves.roller;
        if (r) {
            this.roller.place.value.set(r.x, r.z, r.dx, r.dz);
            this.roller.size.value.set(r.height, r.width, r.crest, r.apart);
            this.roller.form.value.set(r.face, r.back, r.full, r.peel);
            this.roller.snake.value.set(r.snake, r.turn, 0);
            this.roller.run.value = r.run;
            this.roller.rise.value = r.rise;
            this.roller.lip.value.set(r.lip, r.throw);
            this.roller.curl.value = r.curl;
            this.roller.grows.value.set(r.grows.from, r.grows.to, r.grows.least);
            this.roller.ragged.value = r.ragged;
        } else {
            // Out of sight, or its foam would still cross the course.
            this.roller.place.value.set(0, 1e5, 0, 1);
            this.roller.size.value.x = 0;
            this.roller.window.value = 0;
        }
    }

    update(sea, t, eye) {
        this.time.value = t;
        this.level.value = sea.level;
        const r = this.waves;
        if (!r) return;
        this.roller.size.value.x = r.height;
        this.roller.size.value.z = r.crest;
        this.roller.snake.value.z = t * r.slither;
        const along = (eye.x - r.x) * r.dx + (eye.z - r.z) * r.dz, across = (eye.x - r.x) * r.dz - (eye.z - r.z) * r.dx;
        const inside = Math.max(-r.run / 2 + r.rise, Math.min(r.run / 2 - r.rise, along));
        const at = sea.rollerAt(r.x + r.dx * inside + r.dz * across, r.z + r.dz * inside - r.dx * across, t);
        this.roller.front.value = this.front = at.front;
        this.roller.window.value = this.window = at.up;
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

/** How many strides a mirrored ray takes, each three quarters longer than the last, and how high the tallest thing on a map stands. */
const STRIDES = 10, TALLEST = 26;

/** What stands where a ray from the water leads, read out of the small picture of the scene: colour, and how sure that is. */
const met = ({ color, depth }) => Fn(([from, ray]) => {
    const start = cameraViewMatrix.mul(vec4(from, 1)).xyz, way = cameraViewMatrix.mul(vec4(ray, 0)).xyz;
    // On the screen too the ray is a straight line, so it is projected once and only stepped along.
    const seen = cameraProjectionMatrix.mul(vec4(start, 1)).toVar(), along = cameraProjectionMatrix.mul(vec4(way, 0)).toVar();
    const spot = far => { const c = seen.add(along.mul(far)); return vec2(c.x.div(c.w).mul(0.5).add(0.5), c.y.div(c.w).mul(-0.5).add(0.5)); };
    const past = (far, at) => start.z.add(way.z.mul(far)).negate().add(perspectiveDepthToViewZ(depth.sample(at).level(0).r, cameraNear, cameraFar));
    const near = float(0).toVar(), far = start.z.negate().mul(0.03).add(0.4).toVar(), hit = float(0).toVar(), at = vec2(0).toVar();
    Loop(STRIDES, () => {
        at.assign(spot(far));
        If(abs(at.x.sub(0.5)).greaterThan(0.5).or(abs(at.y.sub(0.5)).greaterThan(0.5)).or(near.mul(ray.y).greaterThan(TALLEST)), () => { Break(); });
        const deep = past(far, at).toVar();
        If(deep.greaterThan(0).and(deep.lessThan(far.sub(near).mul(1.5).add(0.6))), () => { hit.assign(1); Break(); });
        near.assign(far);
        far.assign(far.mul(1.75).add(0.25));
    });
    If(hit.greaterThan(0), () => {
        Loop(5, () => {
            const middle = near.add(far).mul(0.5).toVar();
            If(past(middle, spot(middle)).greaterThan(0), () => { far.assign(middle); }).Else(() => { near.assign(middle); });
        });
        at.assign(spot(far));
        // Passing behind something thin is not meeting it.
        hit.assign(past(far, at).lessThan(far.mul(0.03).add(0.12)).select(1, 0));
        // It gives way before the edge of the frame, beyond which nothing is known.
        hit.mulAssign(smoothstep(0.5, 0.44, abs(at.x.sub(0.5))).mul(smoothstep(0.0, 0.07, at.y)));
    });
    return vec4(color.sample(at).level(0).rgb, hit);
});

export class Water {
    constructor({ nodes, sky, maps, wake, quality }) {
        this.nodes = nodes;
        this.center = uniform(new THREE.Vector2());
        const c = this.colors = Object.fromEntries(["deep", "body", "crest", "shallow", "off", "foam", "dab", "spray", "white", "road", "glowColor"].map(key => [key, uniform(new THREE.Color())]));
        this.clear = uniform(0.34);
        this.chop = uniform(1);
        this.tall = uniform(1);
        this.haze = uniform(0.0011);
        this.melt = uniform(0.82);
        /** How much it is a mirror, and how much calmer it looks than it is. */
        this.mirror = uniform(0);
        this.still = uniform(0);
        /** How brightly it lights up at night where it is stirred. */
        this.glow = uniform(0);
        const reflected = quality.refraction && met(quality.refraction);
        const lamp = this.lamp = uniform(new THREE.Vector3(0, 1, 0));
        const t = nodes.time;
        const material = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, fog: false });
        material.depthWrite = true;
        // It carries what is under it already, so the GPU can skip shading the bed twice.
        if (quality.refraction) material.blending = THREE.NoBlending;

        const flat = positionGeometry.xz.add(this.center);
        const surface = nodes.surface(flat);
        material.positionNode = vec3(flat.x, surface.x.add(wake.lift(flat)), flat.y);

        material.colorNode = Fn(() => {
            const p = positionWorld.xz;
            const toEye = cameraPosition.sub(positionWorld);
            const distance = length(toEye);
            const view = toEye.div(distance);
            const sea = nodes.surface(p).toVar();
            // Water the craft have pushed about is lit, mirrored and foamed like any other slope.
            const stir = wake.look(p);
            sea.xyz.addAssign(vec3(stir.height, stir.slope));
            const far = smoothstep(30, 420, distance);

            // Painterly streaks, mid ripples and fine chop, calming with distance.
            const streaks = texture(maps.water, p.mul(1 / 24).add(vec2(t.mul(0.012), t.mul(0.007))));
            // Turned against each other and pushed about, so their repeats never line up into a grid.
            const askew = vec2(p.x.mul(0.82).sub(p.y.mul(0.57)), p.x.mul(0.57).add(p.y.mul(0.82))).add(streaks.rg.sub(0.5).mul(2.4)).toVar();
            const chop = texture(maps.water, askew.mul(1 / 8.5).add(vec2(t.mul(-0.021), t.mul(0.016))));
            const fine = texture(maps.water, p.add(chop.rg.sub(0.5).mul(0.9)).mul(1 / 2.7).add(vec2(t.mul(0.05), t.mul(-0.043))));
            const bumps = streaks.rg.sub(0.5).mul(0.55).add(chop.gr.sub(0.5).mul(0.80)).add(fine.rg.sub(0.5).mul(0.55).mul(far.oneMinus())).mul(this.still.oneMinus());
            // Within a few boat lengths the surface breaks into small facets, long across the view.
            const close = smoothstep(60, 5, distance).mul(this.chop).toVar();
            const ripple = texture(maps.water, turned(p, RIPPLE).mul(1 / 2.3).add(chop.rg.mul(0.22)).add(vec2(t.mul(-0.09), t.mul(0.07))));
            const waveletAt = turned(p, WAVELET).mul(1 / 5.3).add(streaks.rg.mul(0.30)).add(vec2(t.mul(0.045), t.mul(0.05))).toVar();
            const wavelet = texture(maps.water, waveletAt);
            const facets = turned(ripple.rg.sub(0.5), -RIPPLE).mul(0.9).add(turned(wavelet.rg.sub(0.5), -WAVELET).mul(1.5)).mul(close).toVar();
            const slope = sea.yz.add(bumps.mul(mix(1.0, 0.35, far))).add(facets.mul(0.55));
            const normal = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
            const facing = saturate(dot(normal, view));

            // What lies behind the surface, bent by it.
            const here = positionView.z.negate();
            const thickness = float(30).toVar(), chart = nodes.depth(p).max(0).toVar();
            const behind = vec3(0).toVar();
            if (quality.refraction) {
                // Seen through long swells only: bent by every ripple, the bed would break up into speckle.
                const swirl = texture(maps.water, p.mul(1 / 16).add(vec2(t.mul(0.012), t.mul(0.02)))).level(5).rg.sub(0.5);
                const bend = sea.yz.add(swirl.mul(2.6)).negate().mul(0.085).div(here.mul(0.12).add(1));
                const bentUv = screenUV.add(vec2(bend.x, bend.y));
                const behindZ = uvw => perspectiveDepthToViewZ(quality.refraction.depth.sample(uvw).r, cameraNear, cameraFar).negate();
                const straight = behindZ(screenUV).sub(here);
                const bent = behindZ(bentUv).sub(here);
                const ok = bent.greaterThan(0);
                // Right along the edge of a hull the small picture shows the hull itself, so go by the chart there.
                const seen = max(bent, straight).greaterThan(0);
                thickness.assign(seen.select(ok.select(bent, straight), chart.mul(1.6)));
                behind.assign(seen.select(quality.refraction.color.sample(ok.select(bentUv, screenUV)).rgb, c.shallow));
                // Water standing up is too churned to see through, or bits of the hull would show in its sides.
                const torn = saturate(smoothstep(0.08, 0.26, abs(stir.height)).add(smoothstep(0.25, 0.70, length(stir.slope))).add(stir.air)).mul(smoothstep(0.4, 1.6, chart)).toVar();
                thickness.assign(mix(thickness, chart.mul(1.6), torn));
                behind.assign(mix(behind, c.shallow, torn));
            } else {
                thickness.assign(chart.mul(1.6));
                behind.assign(c.shallow);
            }

            // Faces turned to the eye show deep water; faces turned away pick up light.
            const wall = sea.w.toVar();
            const height = sea.x.sub(nodes.level).sub(wall.mul(nodes.roller.size.x)).div(this.tall).toVar();
            const steepness = min(length(sea.yz), 1.2);
            const eye = normalize(view.xz);
            const toward = dot(slope, eye).negate();
            const tone = saturate(toward.mul(0.80).add(height.mul(0.42)).add(streaks.b.sub(0.5).mul(0.35)).add(0.42)).toVar();
            const body = mix(c.deep, c.body, smoothstep(0.0, 0.55, tone)).toVar();
            body.assign(mix(body, c.crest, smoothstep(0.55, 1.15, tone).mul(0.60)));
            const sunny = sky.uniforms.sun;
            const through = pow(saturate(dot(view.negate(), normalize(vec3(sunny.x, sunny.y.add(0.15), sunny.z)))), 3).mul(saturate(height.add(0.2)));
            body.assign(mix(body, c.crest, saturate(through)));

            // Light comes through the thin top of the breaker, streaked by water drawn up its face.
            const across = p.x.mul(nodes.roller.place.w).sub(p.y.mul(nodes.roller.place.z));
            const strands = texture(maps.wall, vec2(across.mul(0.15), sea.x.mul(0.13).sub(t.mul(0.16))));
            const glass = smoothstep(0.08, 0.80, wall);
            const drawn = saturate(smoothstep(0.46, 1.0, strands.g).mul(0.50).add(wall.mul(0.04)));
            body.assign(mix(body, mix(mix(c.deep, c.body, 0.35), c.crest, drawn).add(vec3(1.0, 0.92, 0.72).mul(pow(strands.r, 5)).mul(0.45)), glass.mul(0.95)));
            body.mulAssign(mix(vec3(1), vec3(0.62, 1.02, 0.96), glass));
            const away = dot(facets, eye).toVar();
            body.assign(mix(body, c.deep.mul(vec3(0.72, 0.80, 0.92)), smoothstep(0.02, 0.60, away.negate()).mul(0.62)));
            // Open water keeps its own blue out to the haze.
            body.assign(mix(body, c.off, smoothstep(25, 260, distance).mul(0.70).mul(glass.oneMinus())));
            // Water full of air is pale and milky from inside, whatever the surface above it does.
            body.assign(mix(body, mix(c.shallow, c.foam, 0.35), stir.air.mul(0.62)));
            const lit = body.mul(float(0.84).add(saturate(dot(normal, lamp)).mul(0.30)));

            // A hand's breadth down, anything standing in open water has already gone partly to the colour of the sea.
            const murk = exp(thickness.mul(this.clear).negate()).mul(smoothstep(0.0, 0.7, thickness).mul(smoothstep(0.9, 1.8, chart)).mul(0.26).oneMinus());
            const tinted = behind.mul(mix(c.shallow, vec3(1), murk.mul(murk)));
            // Over sand there is too little water to hide the bed, so the air only clouds it.
            const under = mix(mix(lit, tinted, murk), mix(c.shallow, c.foam, 0.6), stir.air.mul(murk).mul(0.45));

            // Reflections use a calmer surface than the shading does, so the sky lands in soft bands, not speckle.
            const level = this.still.mul(0.92).oneMinus();
            const calm = normalize(vec3(sea.y.mul(level).add(bumps.x.mul(0.30)).negate(), 1, sea.z.mul(level).add(bumps.y.mul(0.30)).negate()));
            const bounce = reflect(view.negate(), calm).toVar();
            const upward = normalize(vec3(bounce.x, max(bounce.y, 0.01), bounce.z)).toVar();
            bounce.y.assign(max(bounce.y, 0).add(0.07));
            const grazing = saturate(dot(calm, view)).oneMinus().toVar(), above = vec3(0).toVar(), thing = vec4(0).toVar();
            // Whatever stands near, but not where he looks so far down into the water that it hardly mirrors.
            const clearly = smoothstep(0.30, 0.42, grazing);
            if (reflected) If(this.mirror.greaterThan(0).and(clearly.greaterThan(0)), () => { thing.assign(reflected(positionWorld, upward)); thing.a.mulAssign(clearly); });
            // The sky, and the painted land where it reaches that high, only where nothing hides them.
            If(thing.a.lessThan(0.99), () => {
                above.assign(sky.color(normalize(bounce)));
                If(this.mirror.greaterThan(0).and(upward.y.lessThan(sky.backdrop.top)), () => { const land = sky.backdrop.toward(upward, float(2)).toVar(); above.assign(mix(above, land.rgb, land.a)); });
            });
            above.assign(mix(above, thing.rgb, thing.a));
            const mirror = mix(above.mul(mix(vec3(0.80, 0.95, 1.0), vec3(0.64, 0.88, 0.83), this.mirror)), mix(c.crest, c.off, far), this.mirror.oneMinus().mul(0.42));
            const fresnel = mix(pow(grazing, 4).mul(0.62), pow(grazing, 2.2).mul(0.80).add(0.10), this.mirror).mul(glass.mul(0.95).oneMinus());
            const color = mix(under, mirror, saturate(fresnel)).toVar();
            // Facets leaning away carry dabs of plain sky.
            color.assign(mix(color, c.dab, smoothstep(0.04, 0.55, away).mul(0.50).mul(this.still.oneMinus()).mul(glass.oneMinus())));

            // Sun: a glowing path, plus hard little sparkles on both the sun and lamp sides.
            const toSun = saturate(dot(normalize(bounce), sunny));
            const toLamp = saturate(dot(normalize(bounce), lamp));
            const patches = smoothstep(0.30, 0.72, texture(maps.water, askew.mul(1 / 37).add(vec2(t.mul(0.004), t.mul(-0.006)))).b);
            const spark = smoothstep(0.60, 0.80, fine.b.mul(0.55).add(chop.b.mul(0.45))).mul(patches.mul(0.85).add(0.15));
            color.addAssign(sky.uniforms.glow.mul(pow(toSun, 26).mul(0.07).add(pow(toSun, 110).mul(spark.mul(2.6).add(0.55)))).mul(sky.uniforms.disc).mul(smoothstep(0.0, 0.35, wall).mul(0.85).oneMinus()));
            color.addAssign(vec3(1, 0.97, 0.90).mul(pow(toLamp, 60).mul(patches).mul(chop.b.mul(1.1)).mul(0.55).add(pow(toLamp, 7).mul(spark).mul(0.55).mul(far.oneMinus()))));

            // A low sun lays a road of light on the sea.
            const road = pow(saturate(dot(normalize(view.xz.negate()), normalize(sunny.xz))), 160).mul(smoothstep(0.35, 0.12, sunny.y)).mul(sky.uniforms.disc);
            const shimmer = smoothstep(0.44, 0.62, chop.b.mul(0.5).add(wavelet.b.mul(0.5))).mul(smoothstep(-0.10, 0.22, toward));
            color.addAssign(mix(sky.uniforms.glow, c.road, 0.55).mul(road).mul(shimmer.mul(1.5).add(far.mul(0.45)).add(0.06)).mul(glass.oneMinus()));

            // Glitter: a facet flashes while it tips just as far as it takes to mirror the sun, which most do right under it. A sun hung a little low draws the patch out toward the horizon.
            const between = vec3(sunny.x, sunny.y.mul(0.6), sunny.z).add(view), tip = sea.yz.add(chop.gr.sub(0.5).mul(0.8)).add(turned(texture(maps.water, waveletAt).bias(2).rg.sub(0.5), -WAVELET).mul(2.2)).add(between.xz.div(between.y));
            const glint = smoothstep(0.30, 0.80, exp(dot(tip, tip).mul(-52))).mul(smoothstep(0.42, 0.62, ripple.b.mul(0.6).add(fine.b.mul(0.4)))).mul(smoothstep(130, 8, distance)).mul(this.chop.mul(0.5).add(0.5));
            color.addAssign(sky.uniforms.glow.mul(glint).mul(1.15).mul(glass.oneMinus()));

            // Foam: crests, shoreline, and whatever the craft has stirred up.
            const lace = texture(maps.foam, p.mul(1 / 4.2).add(slope.mul(0.03)).add(vec2(t.mul(0.011), t.mul(-0.008))));
            const wide = texture(maps.foam, p.mul(1 / 11).sub(vec2(t.mul(0.006), t.mul(0.004))));
            const grain = lace.r.mul(0.65).add(wide.r.mul(0.35));
            const where = streaks.b.mul(0.6).add(chop.b.mul(0.4));
            const caps = smoothstep(0.46, 1.0, height.mul(0.80).add(where.sub(0.5).mul(1.9)).add(steepness.mul(0.45)));
            const crestFoam = max(caps.mul(0.42).mul(this.still.mul(0.9).oneMinus()), smoothstep(0.80, 0.99, wall).mul(0.85).mul(nodes.torn(dot(p.sub(nodes.roller.place.xy), vec2(nodes.roller.place.w, nodes.roller.place.z.negate()))).mul(0.8).add(0.2)));
            // Averaged, so the grid the ground is stored on never shows in the waterline.
            const bedDepth = chart.toVar(), lapped = float(0.14).toVar();
            If(chart.lessThan(3.5), () => {
                const [d0, d1, d2, d3] = [[0.9, 0.5], [-0.5, 0.9], [-0.9, -0.5], [0.5, -0.9]].map(([x, z]) => nodes.depth(p.add(vec2(x, z))).toVar());
                bedDepth.assign(d0.add(d1).add(d2).add(d3).mul(0.25));
                // A gentle beach gets the same few steps of foam as a steep one.
                lapped.assign(length(vec2(d0.sub(d2), d1.sub(d3))).mul(1.1).clamp(0.14, 0.75));
            });
            const surf = sin(bedDepth.mul(3.4).add(t.mul(1.15)).add(wide.r.mul(3))).mul(0.5).add(0.5);
            const edge = smoothstep(lapped, 0.0, min(bedDepth, thickness.mul(0.9)));
            const shore = max(edge.mul(wide.r.mul(0.35).add(0.42)), smoothstep(2.4, 0.2, bedDepth).mul(pow(surf, 5)).mul(0.72));
            // A ruffle of white round anything that breaks the surface in open water.
            const open = smoothstep(0.9, 1.8, bedDepth);
            const ruffle = quality.refraction ? smoothstep(0.62, 0.0, thickness.add(lace.r.sub(0.5).mul(0.9))).mul(open).mul(0.68) : float(0);
            if (quality.refraction) color.mulAssign(smoothstep(1.1, 0.0, thickness).mul(open).mul(0.30).oneMinus());
            const amount = saturate(max(max(crestFoam, shore), max(stir.foam, ruffle))).toVar();
            const thin = max(lace.g, wide.g.mul(0.8)).mul(smoothstep(0.10, 0.34, amount));
            const churned = lace.b.mul(smoothstep(0.42, 0.66, amount));
            const mask = saturate(max(max(thin, churned), smoothstep(amount.oneMinus(), amount.oneMinus().add(0.20), grain).mul(smoothstep(0.02, 0.16, amount))));
            const shade = float(0.80).add(saturate(dot(normal, lamp)).mul(0.18)).add(grain.mul(0.10));
            color.assign(mix(color, mix(c.crest, c.foam, 0.5), amount.mul(0.22)));
            color.assign(mix(color, c.foam.mul(shade), mask.mul(0.96)));

            If(dark.greaterThan(0), () => {
                color.addAssign(afloat(positionWorld, normalize(bounce), mix(color, c.white, 0.10).mul(mask.mul(0.9).add(0.75))));
                // Tiny creatures light up wherever the water is disturbed, and in the shallows that never lie quite still.
                const stirred = max(stir.foam, stir.air).mul(0.9).add(smoothstep(1.9, 0.2, bedDepth).mul(smoothstep(0.0, 0.25, bedDepth)).mul(lace.r.mul(0.8).add(0.25)).mul(0.55));
                color.addAssign(mix(c.glowColor, vec3(1), stirred.mul(mask).mul(0.4)).mul(stirred).mul(this.glow).mul(lace.b.mul(0.5).add(0.6)));
            });
            const haze = exp(distance.mul(this.haze.negate())).oneMinus().mul(this.melt);
            // The last film of water thins out over the sand, creeping in and out.
            const creep = sin(t.mul(0.9).add(p.x.add(p.y).mul(0.06))).mul(0.025).add(0.045).add(wide.r.mul(0.07));
            const film = smoothstep(0.0, 0.07, bedDepth.sub(creep)).mul(smoothstep(0.0, 0.10, thickness).max(smoothstep(0.3, 0.6, bedDepth)));
            const hazy = mix(color, sky.color(normalize(vec3(view.x.negate(), 0.012, view.z.negate()))), haze);
            return quality.refraction ? vec4(mix(quality.refraction.color.sample(screenUV).rgb, hazy, film), 1) : vec4(hazy, film);
        })();

        this.mesh = new THREE.Mesh(rings(...quality.rings), material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 1;
    }

    apply(look, tall) {
        for (const [key, value] of Object.entries(this.colors)) value.value.set(look[key]);
        this.clear.value = look.clear;
        this.chop.value = look.chop;
        for (const key of ["haze", "melt", "mirror", "still", "glow"]) this[key].value = look[key];
        this.tall.value = tall;
    }

    update(camera, sky) {
        this.center.value.set(camera.position.x, camera.position.z);
        this.lamp.value.copy(sky.sunward);
    }
}
