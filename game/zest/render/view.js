import * as THREE from "three/webgpu";
import { mx_noise_float, positionWorld, screenUV, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { Stage } from "./stage.js";
import { RIDING, VEILED } from "./ready.js";
import { STUDIO, Sky } from "./sky.js";
import { SeaNodes, Water } from "./water.js";
import { lookOf, skyOf, waterOf } from "./look.js";
import { Lights, strung } from "./lights.js";
import { torch } from "./night.js";
import { Weather } from "./weather.js";
import { Breaker } from "./breaker.js";
import { Wake } from "./wake.js";
import { Sparks, Spray } from "./spray.js";
import { Props, Scenery, Sight } from "./props.js";
import { Drip } from "./emit.js";
import { Boats } from "./boats.js";
import { Rides } from "./rides.js";
import { Rim } from "./rim.js";
import { Crowd } from "./crowd.js";
import { Froth, feet } from "./froth.js";
import { Strips } from "./strips.js";
import { FallsView } from "./falls.js";
import { Guide } from "./guide.js";
import { ONCE } from "../sim/race.js";
import { piers } from "./pier.js";
import { Land, Soil, dress, shoreline, standIn } from "./land.js";
import { RacerView } from "./racer.js";
import { Chase } from "./camera.js";
import { staged } from "./finale.js";
import { Life, wild } from "./life.js";
import { Markers, pointer } from "./markers.js";
import { Auras } from "./aura.js";
import { noise } from "../sim/terrain.js";
import { shape } from "../sim/raise.js";
import { ARCH } from "../sim/world.js";
import { CROWDS, PAINT, castOf } from "../sim/casts.js";

const BED = 512;
/** Fruit further off than this belongs to another part of the lap, and would lead him the wrong way. */
const LURE = 85;
/** How high up the beach the fans' rope runs. */
const FENCE = 0.6;
/** How big each hangs over the water, where that isn't 1.1. */
const SIZES = { "golden-dekopon": 1.25, "dekopon-seed": 0.9 };
const PICKUPS = ["zest-segment", "golden-dekopon", "dekopon-seed", "leaf-shield", "rubber-duck", "token-mustache", "token-sunglasses", "token-boot"];
/** What stands on the bed with its feet in the sea. */
const ROOTED = ["cedar-arch", "start-banner", "basalt-arch"];
/** Froth further off than this is too small to see, and how far under the surface a thing that floats is drawn. */
const FRINGE = 65, DIP = 0.12;
/** What stands round the results where the course doesn't say: a name, how far to the right, how far toward the camera, and how. */
const PARTY = [
    ["palm-1", -3.5, -1.2, { yaw: 100 }], ["palm-2", 5.0, -1.6, { yaw: 200, size: 1.05 }],
    ...[-9.4, -4.4, 3.4, 8.4].map(across => ["bunting-pole", across, -3.2, { up: -0.2 }]), ...[-9.4, 3.4].map(across => ["bunting", across, -3.2, { up: 2.95 }])
];
const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), euler = new THREE.Euler(), screen = new THREE.Vector2(), ahead = new THREE.Vector3(), color = new THREE.Color();

/** Everything on screen. The rules live in sim/ and never look in here. */
/** Whitecaps belong on crests, so the shader needs to know how big this sea runs. */
export const tall = course => Math.max(1, (course.waves.swells ?? []).reduce((sum, s) => sum + (s.height ?? 0) / 2, 0) * 1.55);

/** Lets the page catch its breath between two pieces of work. */
const breath = () => new Promise(done => setTimeout(done));
/** Until something has been put on screen, or a moment later on a page nobody can see. */
const frame = () => new Promise(done => { requestAnimationFrame(() => setTimeout(done)); setTimeout(done, 100); });
/** Milliseconds he may be kept waiting for the picture to be whole. The rest comes while he rides. */
const LONGEST = 8000;

export class View {
    constructor(canvas, options = {}) {
        this.stage = new Stage(canvas, options.quality ?? "high", options);
        this.quality = this.stage.quality;
        this.calm = false;
        /** Whether the trail to the next arch lies on the water. */
        this.trailing = true;
        /** Whether courses are shown after dark. */
        this.dark = false;
        /** Whether the vegetables are out instead of the fruit. */
        this.botanical = false;
        this.time = 0;
        this.racers = [];
        this.cast = new Map();
        this.sight = new Sight();
        this.torn = new Drip();
        this.coming = new Map();
        this.watch = new THREE.Vector3();
    }

    get camera() { return this.stage.camera; }

    async load() {
        const { stage } = this;
        await stage.init();
        const paint = (name, options) => stage.texture(name, options);
        const color = { color: true }, flat = { color: true, repeat: false };
        const names = { water: {}, wall: {}, foam: {}, caustics: {}, lip: color, spray: flat, sheet: {}, sand: color, seabed: color, grass: color, rock: color, canopy: color };
        const maps = this.maps = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([name, options]) => [name, await paint(name, options)])));
        this.sheets = {};
        /** Pictures a course can ask for by name. Only these two come with the game. */
        this.pictures = { sand: maps.sand, seabed: maps.seabed };
        await this.painted("day");
        const { scene } = stage;
        this.sky = new Sky(scene);
        this.sky.light.castShadow = this.quality.shadow > 0;
        this.sky.light.shadow.mapSize.setScalar(this.quality.shadow || 512);
        this.sky.setShadow(20);
        this.nodes = new SeaNodes();
        this.bed = new THREE.DataTexture(new Uint16Array(BED * BED).fill(THREE.DataUtils.toHalfFloat(-30)), BED, BED, THREE.RedFormat, THREE.HalfFloatType);
        this.bed.minFilter = this.bed.magFilter = THREE.LinearFilter;
        this.bed.needsUpdate = true;
        this.nodes.bed.map = this.bed;
        this.nodes.bed.range.value.set(0, 1);
        this.wake = new Wake(stage.renderer, this.nodes, this.quality.wake, this.quality.span);
        this.water = new Water({ nodes: this.nodes, sky: this.sky, maps, wake: this.wake, quality: this.quality });
        this.breaker = new Breaker({ nodes: this.nodes, sky: this.sky, maps, colors: this.water.colors });
        this.spray = new Spray({ sheet: maps.spray, map: maps.sheet, foam: maps.foam, nodes: this.nodes, wake: this.wake, colors: this.water.colors, scale: this.quality.spray });
        this.surfaced = { maps, nodes: this.nodes, wake: this.wake, colors: this.water.colors };
        this.froth = new Froth(this.surfaced);
        this.soil = new Soil({ maps, time: this.nodes.time, level: this.nodes.level });
        this.weather = new Weather(this.nodes.time, this.quality.spray);
        this.lights = new Lights(this.nodes.time);
        this.auras = new Auras(this.nodes.time);
        this.place = new THREE.Group();
        scene.add(this.water.mesh, this.froth.mesh, this.breaker.mesh, this.place, this.weather.mesh, this.lights.mesh, this.auras.mesh);
        this.spray.add(scene);
        this.sparks = new Sparks();
        this.marker = pointer();
        scene.add(this.sparks.mesh);
        this.props = new Props(stage);
        this.chase = new Chase(stage.camera);
        return this;
    }

    /** Load a set of painted clouds. */
    async painted(name) { return this.sheets[name] ??= await this.asked("clouds-" + name, { color: true, repeat: false }); }

    /** One of a course's own pictures. */
    async picture(name, options = { color: true }) { return this.pictures[name] ??= await this.asked(name, options); }

    /** Two who want the same picture wait for one download. One that failed is asked for again next time. */
    asked(name, options) {
        const { coming } = this;
        if (!coming.has(name)) coming.set(name, this.stage.texture(name, options).finally(() => coming.delete(name)));
        return coming.get(name);
    }

    /** Everything a look needs from the server. */
    async fetch({ sky, ground, backdrop }) {
        await Promise.all([this.painted(sky.clouds), this.picture(ground.shore), this.picture(ground.floor), backdrop && this.picture("far/" + backdrop.picture, { color: true, repeat: false })]);
    }

    setLook(sky, water, tall = 1) {
        const look = skyOf(sky);
        this.sky.apply(look, this.sheets, this.stage.renderer);
        this.water.apply(waterOf(water), tall);
        this.sky.backdrop.tint.value.set(look.far);
        this.stage.haze(this.sky, look);
    }

    /** The course's own look, by day or after dark. */
    relight() {
        const { world, look: { sky, water, ground, backdrop, weather, lights } } = this;
        this.setLook(sky, water, tall(world.course));
        this.soil.apply(ground, this.pictures, water.light);
        this.sky.backdrop.apply(backdrop, backdrop && this.pictures["far/" + backdrop.picture], sky.far);
        this.weather.apply(weather, this.look.dark ? 0.5 : 1);
        this.props.snow.value = ground.snow;
        this.props.snowColor.value.set(ground.snowColor);
        for (const key of ["leaf", "stone"]) { const { r, g, b } = color.set(ground[key] ?? "#000000"); this.props[key].value.set(r, g, b, ground[key] ? 0.85 : 0); }
        if (lights) this.lights.lay(strung(world, lights)); else this.lights.clear();
    }

    /** Day to night or back, for the course that is out there already. */
    async nightfall() {
        if (this.look.dark === this.dark) return;
        const { world } = this, look = lookOf(world.course, this.dark);
        await this.fetch(look);
        if (this.world !== world || look.dark !== this.dark) return;
        this.look = look;
        this.relight();
    }

    /** The other cast's fans on the same sand, for the course that is out there already. */
    async turnout() {
        const { world, botanical } = this;
        if (this.crowded === botanical) return;
        const fans = await this.stage.model(CROWDS[castOf(this)].file).catch(() => null);
        if (this.world !== world || this.botanical !== botanical || this.crowded === botanical) return;
        this.gather(fans);
    }

    gather(fans) {
        this.crowd?.dispose();
        this.crowded = this.botanical;
        this.crowd = fans && this.ashore.length ? new Crowd(fans, this.ashore) : null;
        if (this.crowd) this.place.add(this.crowd.group);
        const aboard = fans && this.boats.board(fans);
        this.crowd ??= aboard ?? null;
    }

    /** Swap the sea under everything. */
    setSea(sea) {
        this.sea = sea;
        this.nodes.load(sea.waves);
        this.chop = sea.waves.swells.reduce((sum, s) => sum + s.amp * (2 - s.mean), 0);
    }

    /** Everything a course is made of, from the server and ready to stand. Resolves to its fans, or null. */
    async prepare(course, dark = this.dark, stocked = true, botanical = this.botanical) {
        const kits = new Set(course.kits ?? ["course", "beach", "land"]);
        if (stocked) kits.add("pickups").add("seeds"); else kits.delete("pickups");
        if (stocked) void this.wildlife(course);
        const [fans] = await Promise.all([this.stage.model(CROWDS[castOf({ botanical })].file).catch(() => null), this.fetch(lookOf(course, dark)), this.props.load(...kits)]);
        return fans;
    }

    /** A race goes on without any that won't load. */
    wildlife(course) { return Promise.all(wild(course).map(file => this.stage.model(file).catch(() => null))); }

    /** Build a course's ground, plants, buoys, pickups and fans. stocked: false leaves out what only a race needs, until stock(). */
    async enter(world, { stocked = true, fans } = {}) {
        const { course, terrain } = world, { props, place } = this;
        const look = lookOf(course, this.dark);
        if (fans === undefined) fans = await this.prepare(course, this.dark, stocked);
        this.leave();
        this.world = world;
        this.look = look;
        const { ground, bed } = world.shape ?? shape(terrain, this.quality.land);
        // A grid of another size needs a texture of another size.
        if (this.bed.image.width !== terrain.cells) this.bed.dispose();
        this.bed.image = { data: bed, width: terrain.cells, height: terrain.cells };
        this.bed.needsUpdate = true;
        this.nodes.bed.box.value.set(-terrain.size / 2, -terrain.size / 2, terrain.size, terrain.size);
        this.setSea(world.sea);
        this.relight();
        this.land = new Land(ground, this.soil);
        await breath();
        const { placed, put } = dress(world, { density: this.quality.density, instead: look.ground.instead });
        this.crowds(world, put, fans);
        for (const arch of world.arches) placed.push({ name: "cedar-arch", matrix: new THREE.Matrix4().makeRotationY(arch.yaw).scale(new THREE.Vector3().setScalar(ARCH.scale)).setPosition(arch.x, 0, arch.z) });
        const start = world.route.at(0);
        placed.push({ name: "start-banner", matrix: new THREE.Matrix4().makeRotationY(start.yaw + Math.PI).setPosition(start.x, 0, start.z) });
        this.placed = placed;
        await breath();
        this.whole = stocked;
        this.scenery = new Scenery(props, placed, { reach: this.quality.reach });
        place.add(this.land.mesh, this.scenery.group);
        this.root(placed);
        this.markers = new Markers(this, world);
        const buoy = color => world.buoys.filter(b => b.color === color);
        this.buoys = [["buoy-red", buoy("red")], ["buoy-yellow", buoy("yellow")], ["slice-ramp", world.ramps.filter(r => !r.finale)], ...["buoy-cedar", "checkpoint-left", "checkpoint-right"].map(name => [name, world.adrift.filter(f => f.name === name)]), ["buoy-nowake", world.zones.flatMap(z => [0, 1, 2, 3].map(i => ({ x: z.x + Math.sin(i * Math.PI / 2) * z.r, z: z.z + Math.cos(i * Math.PI / 2) * z.r, yaw: i })))], ...this.markers.floating]
            .filter(([name, list]) => list.length && props.has(name)).map(([name, list, options]) => this.afloat(name, list, options));
        for (const { swarm } of this.buoys) place.add(swarm.group);
        place.add(this.marker, this.markers.group);
        this.strips = world.strips.length ? new Strips(this.surfaced, world.strips) : null;
        if (this.strips) place.add(this.strips.mesh);
        this.guide = new Guide(this, world);
        this.falls = world.falls.map(falls => new FallsView(this.surfaced, falls));
        place.add(this.guide.group, ...this.falls.map(falls => falls.group));
        this.stocked = false;
        await breath();
        if (stocked) await this.stock();
        this.fresh = true;
        this.wake.clear();
        this.spray.clear();
    }

    /** Draw everything there is until none of it is new, while nobody is looking: readied all at once it would freeze the page, and in the race it would freeze him. */
    async unveil(hidden = true) {
        const { world, stage } = this, { ready } = stage, was = [], from = performance.now();
        await breath();
        // Also what is out of sight (except in the wardrobe, where that is a whole course), or comes up later in the race: spray, sparks and fireworks have nothing to draw yet, but can be made ready.
        if (hidden) stage.scene.traverse(o => { if (o.isLight) return; was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
        const { gentle } = ready;
        Object.assign(ready, { gentle: true, pace: VEILED, until: -Infinity });
        try {
            do {
                stage.render();
                await frame();
            } while (ready.missing && ready.busy && this.world === world && performance.now() - from < LONGEST);
        } finally {
            Object.assign(ready, { gentle, pace: RIDING });
            for (const [o, visible, culled] of was) { o.visible = visible; o.frustumCulled = culled; }
        }
    }

    /** Froth round whatever of this stands in the sea, and stone from the arches down to the bed. things: [{ name, matrix }] */
    root(things) {
        const { props, world: { terrain } } = this, posts = [];
        for (const { name, matrix } of things) {
            if (!ROOTED.includes(name) || !props.has(name)) continue;
            matrix.decompose(pos, quat, size);
            const yaw = euler.setFromQuaternion(quat, "YXZ").y, sin = Math.sin(yaw), cos = Math.cos(yaw), big = size.x;
            for (const { x, z, a, b, square } of this.feet(name, -pos.y / big)) {
                const foot = { x: pos.x + (x * cos + z * sin) * big, z: pos.z + (z * cos - x * sin) * big, yaw, a: a * big, b: b * big, square };
                if (terrain.height(foot.x, foot.z) > -0.1) continue;
                this.rooted.push(foot);
                if (name === "cedar-arch") posts.push(foot);
            }
        }
        const stone = posts.length && piers(posts, terrain, this.maps.rock);
        if (stone) { this.place.add(stone); this.stones.push(stone); }
    }

    /** Where a model cuts the water, worked out once. */
    feet(name, high) {
        const key = name + high.toFixed(2);
        this.soles ??= new Map();
        if (!this.soles.has(key)) this.soles.set(key, feet(this.props.nodes.get(name), high));
        return this.soles.get(key);
    }

    /** A friend comes onto the water as soon as his clothes are here. */
    async board(race, racer) {
        const { who, outfit } = racer, look = JSON.stringify(outfit), { scene } = this.stage;
        let rider = this.cast.get(who);
        if (!rider) this.cast.set(who, rider = new RacerView(this, who));
        if (rider.dressed !== look) {
            const pieces = await rider.fetch(outfit);
            // Only the latest clothes, and only if he is still here.
            if (racer.outfit !== outfit || this.cast.get(who) !== rider) return;
            rider.apply(outfit, pieces);
            rider.dressed = look;
        }
        if (this.riding !== race || !race.racers.includes(racer) || this.racers.includes(rider)) return;
        rider.reset().jump(racer.shown ?? racer.craft);
        if (racer === race.player) this.own = rider;
        this.racers.push(rider);
        scene.add(rider.root);
        rider.root.visible = !this.inside;
    }

    unboard(racer, gone = false) {
        const rider = this.rider(racer);
        if (!rider) return;
        rider.reset();
        rider.root.removeFromParent();
        this.racers = this.racers.filter(r => r !== rider);
        if (gone) { rider.dispose(); this.cast.delete(racer.who); }
    }

    /** Everybody on the water for a race with friends. Whoever is dressed already is there at once. */
    muster(race) {
        for (const rider of this.racers) rider.root.removeFromParent();
        this.racers = [];
        this.riding = race;
        this.star = race.player;
        return Promise.all(race.racers.map(racer => this.board(race, racer)));
    }

    /** Somebody's duck: far too big, and right where he was going. */
    decoy({ x, z, yaw, until }) {
        this.duck ??= this.props.has("rubber-duck") && this.props.single("rubber-duck");
        if (!this.duck) return;
        this.duck.userData.decoy = { x, z, yaw, until };
        this.stage.scene.add(this.duck);
    }

    bobDuck(time) {
        const { x, z, yaw, until } = this.duck.userData.decoy, left = until - time;
        if (left <= 0) return this.duck.removeFromParent();
        this.duck.position.set(x, this.sea.height(x, z, time) - 0.3, z);
        this.duck.rotation.set(Math.sin(time * 5) * 0.14, yaw + Math.PI, Math.sin(time * 3.7) * 0.12);
        this.duck.scale.setScalar(4.5 * Math.min(1, left * 2, (4 - left) * 4 + 0.05));
    }

    afloat(name, list, options) {
        const { center, radius } = this.props.ball(name);
        return { name, list, swarm: this.props.swarm(name, list.length, options), wide: center.length() + radius };
    }

    /** Put out the pickups, and whatever else on the course comes in their kit. */
    async stock() {
        const { world, props, place } = this;
        if (this.stocked) return;
        const [wildlife] = await Promise.all([this.wildlife(world.course), props.load("pickups", "seeds")]);
        if (this.stocked || this.world !== world) return;
        this.stocked = true;
        // Some of what stands on a course comes with the pickups.
        if (!this.whole) {
            this.scenery.group.removeFromParent();
            this.scenery.dispose();
            this.scenery = new Scenery(props, this.placed, { reach: this.quality.reach });
            place.add(this.scenery.group);
        }
        this.pickups = PICKUPS.map(kind => ({ kind, list: world.pickups.filter(p => p.kind === kind) })).filter(({ kind, list }) => list.length && props.has(kind)).map(({ kind, list }) => ({ kind, ...this.afloat(kind, list, { far: true }) }));
        this.floats = ["beach-ball", "crate"].map(kind => ({ kind, list: world.floats.filter(f => f.kind === kind) })).filter(({ kind, list }) => list.length && props.has(kind)).map(({ kind, list }) => ({ kind, ...this.afloat(kind, list, { far: true }) }));
        for (const { swarm } of [...this.pickups, ...this.floats]) place.add(swarm.group);
        this.life = new Life(this, world, wildlife);
        place.add(this.life.group);
        this.finale = staged(this, world);
        if (this.finale) place.add(this.finale.group);
        this.fresh = true;
    }

    /** What the garage needs from the server. */
    async furnish() { [this.plate] = await Promise.all([this.picture("../art/garage", { color: true, repeat: false }), this.props.load("garage")]); }

    /** The garage is one painted plate behind a turntable; the sea waits outside. */
    indoors(on) {
        const { stage: { scene }, sky } = this;
        if (Boolean(this.inside) === on) return;
        if (on) {
            // Nobody still on his way to the water comes in here.
            this.riding = null;
            this.shape ??= uniform(new THREE.Vector2(1, 1));
            this.outside = scene.backgroundNode;
            scene.backgroundNode = this.backdrop ??= vec4(texture(this.plate, vec2(screenUV.x, screenUV.y.oneMinus()).sub(vec2(0.5, 0.5)).mul(this.shape).add(0.5)).rgb, 1);
            this.table ??= this.props.has("turntable") ? this.props.single("turntable") : new THREE.Group();
            this.table.scale.set(0.84, 1, 0.84);
            this.set(STUDIO_WARM);
            scene.add(this.table);
        } else {
            scene.backgroundNode = this.outside;
            scene.remove(this.table, this.model?.root);
            this.model = null;
            this.sky.setShadow(20);
        }
        this.inside = on;
        for (const o of [this.water.mesh, this.froth.mesh, this.breaker.mesh, this.place, sky.clouds, sky.backdrop.mesh, this.weather.mesh, this.lights.mesh, this.auras.mesh, ...this.spray.meshes, ...this.racers.map(r => r.root)]) o.visible = !on;
        if (!on && this.world) this.relight();
    }

    set(look) {
        const sky = skyOf(look);
        this.sky.apply(sky, this.sheets, this.stage.renderer);
        this.stage.haze(this.sky, sky);
        this.sky.setShadow(2.6);
    }

    show(model) {
        this.model = model;
        this.stage.scene.add(model.root);
    }

    showroom(dt, model, { yaw, zoom, high, craft }) {
        const { camera } = this;
        this.time += dt;
        this.slide = (this.slide ?? 0) + (craft - (this.slide ?? 0)) * Math.min(1, dt * 6);
        const wide = camera.aspect > 1.15;
        model.show(dt, this.time, craft);
        model.root.rotation.y = yaw;
        this.table.rotation.y = yaw;
        const plate = 1536 / 1024, ratio = camera.aspect / plate;
        this.shape.value.set(Math.min(1, ratio), Math.min(1, 1 / ratio));
        this.chase.orbit({ x: 0, y: 0, z: 0 }, { yaw: 0, up: 0.05, back: ((wide ? 5.1 : 5.6) + this.slide * 0.9) / zoom, high, fov: 30, side: 0 });
        const { width, height } = this.stage.renderer.getSize(screen), shift = wide ? 0.075 : 0, drop = wide ? 0.152 : 0.165;
        camera.setViewOffset(width, height, width * shift, height * drop, width, height);
        this.sky.follow(model.root.position, camera);
    }

    /** A see-through copy of a best run. */
    async haunt(ghost, outfit) {
        this.ghost = ghost;
        if (!ghost) {
            this.spirit?.dispose();
            this.spirit = null;
            return;
        }
        const spirit = this.spirit = this.spirit?.reset() ?? new RacerView(this, "ghost");
        await spirit.wear(outfit);
        if (this.ghost !== ghost) return;
        spirit.fade(0.38);
        this.stage.scene.add(spirit.root);
    }

    /** Line everything up with a craft that has just been put somewhere. */
    place3d(c) {
        this.focus = null;
        this.wake.clear();
        this.spray.clear();
        this.camera.clearViewOffset();
        this.watch.set(c.x, 0, c.z);
        this.strike();
    }

    /** Clear the results away. */
    strike() {
        this.friends?.dispose();
        this.trophy?.removeFromParent();
        this.trophy?.traverse(o => { if (o.isMesh) o.dispose(); });
        this.friends = this.trophy = null;
    }

    /** Results: pulled up in the shallows with friends, a trophy and whatever the course puts round him. Returns where he and the camera go. */
    podium(from, place) {
        const { world: { terrain, fans, course }, props } = this, { look = fans[0]?.look ?? 270, set: pieces = PARTY } = course.results ?? {}, toLand = look * Math.PI / 180;
        const inX = Math.sin(toLand), inZ = Math.cos(toLand), sand = shoreline(terrain, from.x, from.z, inX, inZ, 0.35) ?? from;
        let out = 5.6;
        while (out < 14 && terrain.height(sand.x - inX * out, sand.z - inZ * out) > -0.3) out += 0.25;
        const x = sand.x - inX * out, z = sand.z - inZ * out;
        // across is to the right as the camera sees it, near is toward the camera.
        const spot = (across, near, deep = 0.3) => { const px = x + inZ * across + inX * near, pz = z - inX * across + inZ * near; return { x: px, z: pz, y: Math.max(terrain.height(px, pz), -deep) }; };
        const set = this.trophy = new THREE.Group();
        const put = (asked, across, near, { yaw = 0, size = 1, up = 0 } = {}) => {
            const name = standIn(this.look.ground.instead, asked);
            if (!name || !props.has(name)) return;
            const prop = props.single(name), at = spot(across, near);
            prop.position.set(at.x, at.y + up, at.z);
            prop.rotation.y = toLand + yaw * Math.PI / 180;
            prop.scale.setScalar(size);
            set.add(prop);
        };
        put("trophy-stump", 1.62, -0.9);
        put(place === 1 && this.world.course.id === "sunset-zest" ? "trophy-cup" : place <= 3 ? "trophy" : "rubber-duck", 1.62, -0.9, { up: 0.72, size: place <= 3 ? 1.0 : 0.8 });
        for (const [name, across, near, how] of pieces) put(name, across, near, how);
        const friends = CROWDS[castOf(this)].party.map(([kind, across, near, size]) => ({ kind, size, ...spot(across, near), yaw: toLand + Math.atan2(across * -0.8, 2.4 - near) }));
        if (this.friends = this.crowd && new Crowd(this.crowd.model, friends)) set.add(this.friends.group);
        this.stage.scene.add(set);
        return { x, z, yaw: toLand + 0.9, sun: toLand * 180 / Math.PI + 180, camera: { yaw: -51.5, back: 4.45, up: 0.07, high: 0.74, side: 0.46, fov: 35 } };
    }

    sparkle({ kind, x, z, racer }) {
        const colors = { "golden-dekopon": [0, 0, 1, 5], "zest-segment": [0, 1], "leaf-shield": [4, 5], "rubber-duck": [0, 5], "dekopon-seed": [0, 1] }[kind] ?? [0, 5];
        this.sparks.glint(x, racer.craft.y + 0.8, z, colors, kind === "golden-dekopon" ? 34 : 9);
    }

    /** Fans, fence, umbrellas, palms and bunting along each stretch of beach. */
    crowds(world, put, fans) {
        const people = [];
        let seed = 77;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const { terrain } = world;
        for (const { from, to, look, rows = 2, gap = 1.7, sparse = 0, up, size: big = 1 } of world.fans) {
            const dx = to[0] - from[0], dz = to[1] - from[1], long = Math.hypot(dx, dz), a = look * Math.PI / 180;
            // On a pier or a rim they stand on what is built there, in a line.
            if (up !== undefined) {
                for (let d = gap / 2; d < long; d += gap * (0.8 + random() * 0.5)) if (random() >= sparse) people.push({ x: from[0] + dx * d / long, z: from[1] + dz * d / long, y: up, yaw: a + Math.PI + (random() - 0.5) * 0.5, size: (0.95 + random() * 0.35) * big });
                continue;
            }
            // look: compass way toward land from the water.
            const inX = Math.sin(a), inZ = Math.cos(a), yaw = Math.atan2(-inX, -inZ);
            const along = Math.atan2(dx, dz);
            const shore = (d, back = 0, high = FENCE) => {
                const p = shoreline(terrain, from[0] + dx * d / long, from[1] + dz * d / long, inX, inZ, high);
                return p && { x: p.x + inX * back, z: p.z + inZ * back };
            };
            // Rope, bunting and lights are strung from post to post, each stretched to reach the next.
            const string = (name, post, span, back, lift) => {
                for (let d = 0, a = shore(0, back); d + span <= long; d += span) {
                    const b = shore(d + span, back);
                    if (a && b && (lift || random() >= sparse)) {
                        const reach = Math.hypot(b.x - a.x, b.z - a.z), ya = terrain.height(a.x, a.z), yb = terrain.height(b.x, b.z);
                        put(name, a.x, a.z, { yaw: Math.atan2(a.z - b.z, b.x - a.x), size: [reach / span, 1, 1], y: ya + lift, roll: Math.atan2(yb - ya, reach) });
                        if (post) put(post, a.x, a.z, {});
                    }
                    a = b;
                }
            };
            string("rope-fence", null, 2, 0, 0);
            const lit = world.course.garden?.lights;
            string(lit ? "string-lights" : "bunting", lit ? "string-pole" : "bunting-pole", 5, 4.4, lit ? 3.5 : 3.15);
            for (let row = 0; row < rows; row++) for (let d = row * 0.6; d < long; d += gap * (0.8 + random() * 0.5)) {
                if (random() < sparse) continue;
                const p = shoreline(terrain, from[0] + dx * d / long, from[1] + dz * d / long, inX, inZ, FENCE);
                if (!p) continue;
                const back = 1.0 + row * 1.35 + random() * 0.35, x = p.x + inX * back, z = p.z + inZ * back;
                people.push({ x, z, y: terrain.height(x, z) - 0.02, yaw: yaw + (random() - 0.5) * 0.5, size: 0.95 + random() * 0.35 });
            }
            for (let d = 4; d < long; d += 8.5) {
                const p = shoreline(terrain, from[0] + dx * d / long, from[1] + dz * d / long, inX, inZ, FENCE);
                if (!p) continue;
                const b = 5.2 + random() * 2.5;
                put(random() < 0.7 ? "umbrella-coral" : "umbrella-teal", p.x + inX * b, p.z + inZ * b, { size: 1.15, yaw: random() * 6 });
                const by = random();
                if (by < 0.8) put(by < 0.5 ? "beach-chair" : "towel", p.x + inX * (b + 0.4) + dx / long * 1.3, p.z + inZ * (b + 0.4) + dz / long * 1.3, { yaw: yaw + 0.3 });
                put("palm-" + (random() < 0.5 ? 1 : 2), p.x + inX * (b + 3.5) + dx / long * 3.5, p.z + inZ * (b + 3.5) + dz / long * 3.5, { yaw: random() * 6, size: 1.1 + random() * 0.4 });
            }
        }
        for (const own of [this.boats, this.rides, this.rim]) own?.dispose();
        this.boats = new Boats(this, world.boats);
        this.rides = new Rides(this, world.course.rides);
        this.place.add(this.boats.group, this.rides.group);
        if (world.course.rim) this.place.add((this.rim = new Rim(world.course.rim)).mesh);
        this.ashore = people;
        this.fanSpots = [...people, ...this.boats.spots];
        this.gather(fans);
    }

    leave() {
        this.crowd?.dispose();
        for (const own of [this.boats, this.rides, this.rim]) own?.dispose();
        this.crowd = this.boats = this.rides = this.rim = null;
        for (const { swarm } of [...this.buoys ?? [], ...this.pickups ?? [], ...this.floats ?? []]) swarm.dispose();
        this.buoys = this.pickups = this.floats = [];
        this.markers?.dispose();
        this.finale?.dispose?.();
        this.strips?.dispose();
        this.guide?.dispose();
        for (const falls of this.falls ?? []) falls.dispose();
        this.strips = this.guide = null;
        this.falls = [];
        this.life?.dispose();
        this.finale = this.life = null;
        this.scenery?.dispose();
        this.scenery = null;
        this.land?.mesh.geometry.dispose();
        this.place.clear();
        for (const stone of this.stones ?? []) stone.geometry.dispose();
        this.stones = [];
        this.rooted = [];
        this.stage.scene.remove(...this.racers.map(r => r.root));
        this.racers = [];
        this.own = this.riding = null;
    }

    /** What a racer looks like. Everyone keeps their body, paint and craft from one race to the next. */
    rider(racer) { return this.cast.get(racer.who); }

    async seatRacers(race, outfit) {
        this.riding = race;
        const racers = await Promise.all(race.racers.map(async racer => {
            const known = this.rider(racer), view = known?.reset() ?? new RacerView(this, racer.who);
            if (racer === race.player) await outfit(view);
            else if (racer.outfit) await view.wear(racer.outfit);
            else if (!known) {
                const [body, craft] = await Promise.all([this.stage.model("cast/" + racer.who).catch(() => this.stage.model("deke")), this.stage.model("craft/zest-runner")]);
                view.seat(body);
                view.mount(craft, PAINT[racer.who]);
            }
            this.cast.set(racer.who, view);
            view.jump(racer.craft);
            return view;
        }));
        // By now somebody else may be on the water.
        if (this.riding !== race) return;
        this.stage.scene.remove(...this.racers.map(r => r.root));
        this.racers = racers;
        this.star = race.player;
        this.own = this.rider(race.player);
        this.stage.scene.add(...this.racers.map(r => r.root));
    }

    /** A sandbar landing: sand everywhere, and the crater he sits in. */
    crumble(x, y, z, facing) {
        this.sparks.sand(x, y, z, this.calm ? 50 : 200);
        if (!this.crater) {
            const rings = 34, around = 120, positions = [], index = [];
            for (let i = 0; i <= rings; i++) for (let j = 0; j < around; j++) {
                const r = i / rings * 1.45, a = j / around * Math.PI * 2, lump = noise(Math.cos(a) * r * 2.4 + 9, Math.sin(a) * r * 2.4) + 0.55 * noise(Math.cos(a) * r * 6.5, Math.sin(a) * r * 6.5 + 4) + 0.3 * noise(Math.cos(a) * r * 14 + 2, Math.sin(a) * r * 14);
                positions.push(Math.sin(a) * r, 0.30 * Math.exp(-(((r - 0.88) / 0.30) ** 2)) * (1 + lump * 0.65) * (0.62 - Math.cos(a) * 0.42) + lump * 0.05 - 0.02 - Math.max(0, r - 1.15) * 0.45, Math.cos(a) * r);
                const next = (j + 1) % around;
                if (i < rings) index.push(i * around + j, (i + 1) * around + j, i * around + next, i * around + next, (i + 1) * around + j, (i + 1) * around + next);
            }
            const heap = new THREE.BufferGeometry();
            heap.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
            heap.setIndex(index);
            heap.computeVertexNormals();
            const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
            // Freshly dug: damp clods and grain, and shade warmed by the beach round it.
            const p = positionWorld, grain = mx_noise_float(p.mul(55)).mul(0.24).add(mx_noise_float(p.mul(17)).mul(0.20));
            material.colorNode = texture(this.maps.sand, p.xz.mul(1 / 3)).rgb.mul(grain.add(0.86)).mul(vec3(0.92, 0.84, 0.72));
            material.emissiveNode = material.colorNode.mul(vec3(0.20, 0.14, 0.08));
            const heaped = new THREE.Mesh(heap, material);
            heaped.receiveShadow = heaped.castShadow = true;
            this.crater = new THREE.Group().add(heaped);
            // Somebody was digging here.
            for (const [name, px, py, pz, turn] of [["bucket-yellow", -1.08, 0.08, 0.36, 0.4], ["spade", -0.40, 0.04, 1.08, 2.2]]) if (this.props.has(name)) {
                const toy = this.props.single(name);
                toy.position.set(px, py, pz);
                toy.rotation.set(0.12, turn, 0.08);
                toy.scale.setScalar(name === "spade" ? 0.62 : 0.5);
                this.crater.add(toy);
            }
        }
        this.crater.position.set(x, y, z);
        this.crater.rotation.y = facing;
        this.stage.scene.add(this.crater);
        this.dug = 1.6;
    }

    /** 1 beside the camera, 0 where spray would be wasted. */
    near(x, z) {
        const p = this.camera.position;
        return Math.max(0, Math.min(1, 1.6 - Math.hypot(x - p.x, z - p.z) / 34));
    }

    splash(x, z, amount) {
        const near = this.near(x, z);
        if (!near) return;
        const y = this.sea.height(x, z, this.time), n = Math.round(7 * amount * near * (this.calm ? 0.4 : 1));
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 0.5;
            this.spray.burst(x + Math.sin(a) * r, y + 0.1, z + Math.cos(a) * r, Math.sin(a) * 2.4 * amount, 2.4 + Math.random() * 2.2 * amount, Math.cos(a) * 2.4 * amount, 0.9, 0.7);
        }
        if (amount > 0.7) for (let i = 0; i < 4; i++) this.spray.crown(x + (Math.random() - 0.5) * 1.2, y, z + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.5 * amount);
        this.knock(x, z, amount);
    }

    /** A blow knocks a hole in the water, as far as there is any over the sand, a ramp or a rock. */
    knock(x, z, amount) {
        amount *= Math.min(1, this.world.room(x, z, this.time) * 2);
        if (amount) this.wake.stamp(x, z, 1.0 + 0.35 * amount, 0.35, { push: -1.6 * amount, air: 0.5 * amount });
    }

    /** One frame. ease is how far between simulation ticks we are; time is the simulation's clock. */
    update(dt, { race, ease = 1, time = this.time + dt }) {
        const { sea, world, camera, wake } = this;
        this.time = time;
        this.nodes.update(sea, time, camera.position);
        /** No wave stands higher than this. The breakers can grow during a race. */
        this.top = this.chop + (sea.waves.roller?.height ?? 0);
        this.props.time.value = time;
        // The nearest riders throw all the water there is to see; the fifth and after make do with less.
        this.racers.map(rider => ({ rider, away: rider.root.position.distanceToSquared(camera.position) })).sort((a, b) => a.away - b.away).forEach(({ rider, away }, i) => { rider.rank = i; rider.plain(i > 3 && away > 400); });
        for (const racer of race?.racers ?? []) { const rider = this.rider(racer); if (rider?.root.visible && this.racers.includes(rider)) rider.update(dt, ease, racer, time); }
        for (const { craft: c } of race?.racers ?? []) if (c.cough > 0 && Math.random() < dt * (this.calm ? 8 : 22)) {
            // Out of both sides of the stern, and nearly as fast as he is, or it all blows into the camera.
            const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), side = Math.random() < 0.5 ? -0.5 : 0.5;
            this.sparks.smoke(c.x - sin * 0.95 - cos * side, c.y + 0.35, c.z - cos * 0.95 + sin * side, c.vx * 0.9, c.vz * 0.9);
        }
        this.spray.turn();
        if (world) this.fringe();
        this.froth.flush();
        const focus = this.focus ?? this.own?.root.position ?? this.watch;
        if (world) this.dressing(dt, race, focus);
        if (this.duck?.parent) this.bobDuck(time);
        // Where the map is small, more of it goes where he is heading.
        const { vx = 0, vz = 0 } = race?.player.craft ?? {}, { lead } = this.quality;
        wake.update(dt, focus.x + vx * lead, focus.z + vz * lead);
        this.spray.update(dt, (x, z) => sea.height(x, z, time), this.top);
        if (this.party && !this.calm && Math.random() < dt * 14) this.sparks.paper(focus.x, focus.y + 3.6, focus.z, 3);
        this.sparks.update(dt);
        if (this.ghost && race) {
            this.spirit.root.visible = race.time > 0 && race.time < this.ghost.length;
            if (this.spirit.root.visible) this.spirit.drift(dt, this.ghost, race);
        }
        this.roar = Math.max(0, (this.roar ?? 0) - dt);
        if (this.dug > 0 && (this.dug -= dt) <= 0) this.crater.removeFromParent();
        this.sky.follow(focus, camera);
        this.water.update(camera, this.sky);
        this.weather.update(dt);
        if (this.lights.points.length) this.lit(focus);
        this.breaker.update(sea.waves);
        for (let due = this.torn.due(dt * 60); due > 0; due--) this.breaker.shed(this.spray, sea, time, camera, 2.2 * this.quality.spray * (this.calm ? 0.4 : 1));
    }

    /** The player's beam, and the lamps nearest ahead of the camera. */
    lit(focus) {
        const { own, camera } = this, yaw = own?.root.rotation.y ?? 0;
        torch.at.value.set(focus.x, focus.y + 0.6, focus.z);
        torch.toward.value.set(Math.sin(yaw), 0, Math.cos(yaw));
        this.lights.update(camera.position, camera.getWorldDirection(ahead));
    }

    /** Froth round everything that floats or stands near the camera. */
    fringe() {
        const { froth, world: { terrain }, sea, time, camera: { position: eye }, race } = this, near = (x, z) => Math.hypot(x - eye.x, z - eye.z) < FRINGE;
        for (const foot of this.rooted) if (near(foot.x, foot.z)) froth.ring(foot.x, foot.z, foot.yaw, foot, { wide: 0.85, seed: foot.x % 1 });
        for (const { name, list } of this.buoys) for (const b of list) {
            const big = b.big ?? 1;
            if (big < 0.05 || !near(b.x, b.z) || b.sunk > 0.1 || terrain.height(b.x, b.z) > sea.level - 0.1) continue;
            const yaw = b.yaw + (b.ramp ? 0 : Math.PI), sin = Math.sin(yaw), cos = Math.cos(yaw);
            for (const { x, z, a, b: long, square } of this.feet(name, b.ramp ? 0 : DIP)) froth.ring(b.x + (x * cos + z * sin) * big, b.z + (z * cos - x * sin) * big, yaw, { a: a * big, b: long * big, square }, { wide: b.ramp ? 0.5 : 0.32 * big + (b.kick ?? 0) * 0.4, seed: b.x % 1 });
        }
        for (const f of race?.floats ?? []) if (near(f.x, f.z) && this.floats.length && Math.abs(f.y - sea.height(f.x, f.z, time)) < 0.3) froth.ring(f.x, f.z, f.yaw, f.kind === "crate" ? { a: 0.42, square: 0.2 } : { a: 0.34 }, { wide: 0.26, seed: f.x % 1 });
    }

    /** What the course does by itself. Where things float is settled in render, once the camera has moved. */
    dressing(dt, race, focus) {
        const { wake, world } = this;
        this.adrift = true;
        this.race = race;
        for (const { list } of this.buoys) for (const b of list) {
            const close = Math.abs(b.x - focus.x) < 38 && Math.abs(b.z - focus.z) < 38;
            if (b.ramp) {
                if (close && Math.hypot(b.x - focus.x, b.z - focus.z) < 38) for (let k = -1; k <= 1; k++) wake.stamp(b.x + Math.sin(b.yaw) * k * 3, b.z + Math.cos(b.yaw) * k * 3, 3.1, 0.35 * dt);
                continue;
            }
            b.kick = Math.max(0, (b.kick ?? 0) - dt * 0.7);
            if (close) wake.stamp(b.x, b.z, 1.25 * (b.big ?? 1), 0.36 * dt);
        }
        for (const rock of world.rocks) if (Math.abs(rock.x - focus.x) < 40 && Math.abs(rock.z - focus.z) < 40) wake.stamp(rock.x, rock.z, rock.r * 1.5, 0.45 * dt);
        for (const { kind, list } of this.pickups) for (const p of list) {
            const until = race?.taken.get(p.id);
            const gone = this.chase.parted || until !== undefined && (ONCE.has(kind) || until > race.clock);
            if (kind === "rubber-duck" && !(race && race.fooled(race.player))) { p.shown = 0; continue; }
            p.shown = Math.max(0, Math.min(1, (p.shown ?? 1) + (gone ? -dt * 7 : dt * 3)));
        }
        if (this.crowd) {
            let close = Infinity;
            for (let i = 0; i < this.fanSpots.length; i += this.fanSpots.length > 60 ? 6 : 1) close = Math.min(close, Math.hypot(this.fanSpots[i].x - focus.x, this.fanSpots[i].z - focus.z));
            this.fansClose = close;
            this.crowd.update(dt, this.party || this.roar ? 1 : close < 45 ? 0.6 : 0.25);
        }
        this.finale?.update(dt, race, focus);
        this.life?.update(dt, race, focus);
        if (this.party) this.friends?.update(0, 1);
        this.markers.update(dt, race);
        this.guide.update(dt, race);
        for (const falls of this.falls) falls.update(dt, this);
    }

    /** Set everything that floats on the water, leaving out what the camera can't see. */
    float() {
        const { sea, sight, time, world, top, camera: { position: eye } } = this;
        // Shadows reach no further than the sun's map, 20 m round the player.
        const seen = (x, y, z, radius) => sight.reach(x, y, z, radius + top, 30) !== Infinity;
        this.boats?.float(sea, time);
        this.rides?.update(time);
        for (const { list, swarm, wide } of this.buoys) {
            let n = 0;
            for (let i = 0; i < list.length; i++) {
                const b = list[i], big = b.big ?? 1, lean = b.lean ?? 0.7;
                if (!big || !seen(b.x, 0, b.z, wide * big)) continue;
                if (b.ramp) { swarm.set(n++, m4.makeRotationY(b.yaw).setPosition(b.x, world.lift(b, time), b.z)); continue; }
                const e = 0.8, y = Math.max(sea.height(b.x, b.z, time), b.ground ?? -Infinity);
                const sx = (sea.height(b.x + e, b.z, time) - sea.height(b.x - e, b.z, time)) / (2 * e), sz = (sea.height(b.x, b.z + e, time) - sea.height(b.x, b.z - e, time)) / (2 * e);
                const rock = (b.kick ?? 0) * Math.sin(time * 13) * lean;
                euler.set(sz * lean + rock, b.yaw + Math.PI, -sx * lean + Math.sin(time * 1.3 + i) * 0.07 * lean);
                swarm.set(n++, m4.compose(pos.set(b.x, y - DIP * big, b.z), quat.setFromEuler(euler), size.setScalar(big)));
            }
            swarm.flush(n);
        }
        for (const { kind, list, swarm, wide } of this.pickups) {
            let n = 0;
            for (let i = 0; i < list.length; i++) {
                const p = list[i], shown = (p.shown ?? 1) * (kind === "zest-segment" ? Math.max(0, Math.min(1, (LURE - Math.hypot(p.x - eye.x, p.z - eye.z)) / 15)) : 1);
                if (!shown || !seen(p.x, p.lift ?? 0, p.z, wide * 1.25 + 2)) continue;
                const y = (p.lift ? p.lift + 0.6 + sea.level : sea.height(p.x, p.z, time) + 0.75) + Math.sin(time * 2.2 + i * 0.7) * 0.09;
                euler.set(0, time * 1.9 + i * 0.5, 0);
                swarm.set(n++, m4.compose(pos.set(p.x, y + (1 - shown) * 1.2, p.z), quat.setFromEuler(euler), size.setScalar(shown * (SIZES[kind] ?? 1.1))));
            }
            swarm.flush(n);
        }
        for (const { kind, swarm, wide } of this.floats) {
            let n = 0, i = -1;
            for (const f of this.race?.floats ?? []) {
                if (f.kind !== kind) continue;
                i++;
                if (!seen(f.x, f.y, f.z, wide)) continue;
                euler.set(f.spin * 0.9 + Math.sin(time + i) * 0.08, f.yaw + f.spin * 0.3, 0);
                swarm.set(n++, m4.compose(pos.set(f.x, f.y, f.z), quat.setFromEuler(euler), size.setScalar(1)));
            }
            swarm.flush(n);
        }
    }

    render() {
        if (!this.inside) this.auras.update(this, this.race);
        if (this.scenery && !this.inside) {
            const moved = this.sight.look(this.camera) || this.fresh;
            if (moved) this.scenery.settle(this.sight);
            if (moved || this.adrift) this.float();
            this.fresh = this.adrift = false;
            this.markers?.near(this.camera);
        }
        this.stage.render();
    }
}

/** The wardrobe's light: the plate's warm afternoon. */
const STUDIO_WARM = { ...STUDIO, sunPower: 2.1, toward: -40, up: 48, ambient: 0.55, zenith: "#ffe9cf", horizon: "#ffdcae", ground: "#c9a58c" };
