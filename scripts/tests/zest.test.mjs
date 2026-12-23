import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles: [bundle] } = await build({
    stdin: {
        resolveDir: "game/zest", contents: `
            export { COURSES } from "./courses/index.js";
            export { World } from "./sim/world.js";
            export { Race } from "./sim/race.js";
            export { Driver } from "./sim/ai.js";
            export { newCraft, ride, STEP } from "./sim/craft.js";
            export { SLOTS, PRESETS, option, lock, cleanOutfit, layers, shuffle } from "./sim/wardrobe.js";
            export { courseOpen, settle } from "./sim/progress.js";
            export { FEATS, KEY, Save, fresh, tidy } from "./save.js";
            export { Ghost, Recorder } from "./ghost.js";
            export * as guide from "./sim/guide.js";
            export * as emit from "./render/emit.js";
            export { Audio } from "./audio.js";`
    },
    bundle: true, write: false, format: "esm"
});
const zest = await import("data:text/javascript;base64," + Buffer.from(bundle.text).toString("base64"));
const { COURSES, World, Race, Driver, SLOTS, PRESETS, FEATS, option, lock, cleanOutfit, layers, shuffle, courseOpen, settle, fresh, tidy, Save, Ghost, Recorder, guide, emit, Audio } = zest;

const PILOT = { drift: 0, wide: 0, boost: 0.3, hops: 0.4, tricks: ["peel-flip", "leaf-spin", "cedar-roll"], swift: 1 };
const CALM = { id: "calm", laps: 1, route: [[0, -80], [60, -40], [60, 40], [0, 80], [-60, 40], [-60, -40]], buoys: [{ s: 60, color: "red" }, { s: 160, color: "yellow" }], waves: {}, land: { size: 400, cells: 64, deep: 10, islands: [] } };
const finish = (over = {}) => ({ mode: "tour", course: "sunny-side-up", finished: true, time: 90, place: 4, laps: [46, 44], score: 0, best: 0, bestChain: [], golden: [], ...over });
const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };

for (const course of COURSES) test("a rider can finish " + course.name + " in a coffee break", () => {
    const world = new World(course);
    const run = () => {
        const race = new Race(world, { player: new Driver(PILOT, 3), seed: 3 });
        while (!race.done && race.time < 200) race.step(null);
        return race.results();
    };
    const result = run();
    assert.ok(result.finished);
    assert.ok(result.time > 75 && result.time < 100, "took " + result.time);
    assert.deepEqual(run(), result, "the same ride twice");
    for (const thing of [...world.buoys, ...world.arches, ...world.gates.map(s => world.route.at(s))]) assert.ok(world.terrain.depth(thing.x, thing.z) > 1.2, "water at " + thing.x + ", " + thing.z);
    for (const p of world.pickups) assert.ok(world.terrain.height(p.x, p.z) < 0.75, p.kind + " can be reached at " + p.x + ", " + p.z);
    assert.equal(world.pickups.filter(p => p.kind === "golden-dekopon").length, 3);
});

test("red buoys are passed on the right, yellow on the left", () => {
    const world = new World(CALM);
    const pass = (index, offset) => {
        const race = new Race(world, { mode: "attack" });
        race.time = 1;
        const racer = race.player, buoy = world.buoys[index];
        racer.next = index;
        racer.craft.level = 2;
        racer.travelled = 10;
        for (const by of [-3, 3]) {
            Object.assign(racer.craft, world.route.at(buoy.s + by, buoy.offset + offset));
            racer.s = by < 0 ? buoy.s + by : racer.s;
            race.track(racer);
        }
        return racer.craft.level;
    };
    assert.equal(pass(0, 4), 3);
    assert.equal(pass(0, -4), 1);
    assert.equal(pass(1, -4), 3);
    assert.equal(pass(1, 4), 1);
});

test("Zest Boost is faster and runs out", () => {
    const world = new World(CALM);
    const go = boost => {
        const race = new Race(world, { mode: "free" }), c = race.player.craft;
        c.meter = 1;
        let top = 0;
        for (let i = 0; i < 480; i++) { race.step({ ...REST, throttle: 1, boost }); top = Math.max(top, Math.hypot(c.vx, c.vz)); }
        return { top, meter: c.meter };
    };
    const plain = go(false), hot = go(true);
    assert.ok(hot.top > plain.top + 3);
    assert.equal(plain.meter, 1);
    assert.ok(hot.meter < 0.1);
});

test("finished tricks chain and pay; half a flip ends in the water", () => {
    const world = new World(CALM);
    const fly = (height, trick) => {
        const race = new Race(world, { mode: "free" }), racer = race.player, c = racer.craft, seen = [];
        race.time = 1;
        const jump = act => {
            Object.assign(c, { flying: true, air: 0.1, y: height, vy: 3, vx: Math.sin(c.yaw) * 14, vz: Math.cos(c.yaw) * 14 });
            for (let i = 0; i < 240 && (c.flying || i < 5); i++) { race.step(i === 0 ? act : REST); seen.push(...race.drain()); }
        };
        for (const act of trick) jump(act);
        return { racer, seen: type => seen.filter(e => e.type === type) };
    };
    const flip = { ...REST, brake: 1, hop: true }, spin = { ...REST, steer: 1, hop: true }, roll = { ...REST, steer: 1, boost: true };
    const good = fly(6, [flip, spin, roll]);
    assert.equal(good.seen("wipeout").length, 0);
    assert.deepEqual(good.seen("combo").map(e => e.paid), [500, 1000, 1500]);
    assert.ok(good.racer.craft.meter > 0.5);
    const low = new Race(world, { mode: "free" });
    low.time = 1;
    Object.assign(low.player.craft, { flying: true, air: 0.1, y: 0.8, vy: 0, vx: 0, vz: 12 });
    const events = [];
    for (let i = 0; i < 60; i++) { low.step(i === 0 ? flip : REST); events.push(...low.drain()); }
    assert.equal(events.filter(e => e.type === "wipeout").length, 1);
    for (let i = 0; i < 90; i++) { low.step(REST); events.push(...low.drain()); }
    assert.equal(events.filter(e => e.type === "recover").length, 1);
    assert.equal(low.player.craft.down, 0);
});

test("everything in the wardrobe exists and can be opened", () => {
    const save = fresh();
    COURSES.forEach((course, i) => {
        assert.ok(courseOpen(i, save), course.name + " opens in turn");
        if (i + 1 < COURSES.length) assert.ok(!courseOpen(i + 1, save));
        const news = settle(save, finish({ course: course.id }));
        assert.equal(news.opened, COURSES[i + 1]?.id ?? null);
    });
    save.feats = Object.keys(FEATS);
    for (const slot of SLOTS) for (const item of slot.options) {
        const shut = lock({ ...item, slot: slot.id }, save);
        assert.ok(!shut || shut.price > 0, slot.id + ":" + item.id + " can't be opened by " + item.unlock);
        if (["emote", "craft", "face"].includes(slot.id) || item.id === "none") continue;
        for (const kind of ["wear/" + item.id + ".glb", "cards/" + item.id + ".webp"]) assert.ok(existsSync("game/zest/assets/" + kind), kind);
        if (item.over) assert.ok(existsSync("game/zest/assets/wear/" + item.over + ".glb"), item.over);
    }
    for (const craft of SLOTS.find(slot => slot.id === "craft").options) assert.ok(existsSync("game/zest/assets/craft/" + craft.id + ".glb"), craft.id);
    for (const preset of PRESETS) for (const [slot, id] of Object.entries(preset.outfit)) if (slot !== "tints") assert.ok(option(slot, id), preset.id + " wants " + slot + ":" + id);
    const twirl = SLOTS.find(slot => slot.id === "emote").options.find(o => o.requiresAny);
    assert.notEqual(cleanOutfit({ emote: twirl.id }).emote, twirl.id);
    for (let i = 0; i < 200; i++) {
        const outfit = shuffle(fresh(), { chaos: i % 2 === 0 });
        assert.deepEqual(cleanOutfit(outfit, fresh()), outfit, "a shuffle only picks open pieces");
        assert.ok(layers(outfit).pieces.length > 0);
    }
});

test("bad saves and blocked storage never stop the game", () => {
    const shelf = value => ({ getItem: () => value, setItem: () => {} });
    for (const junk of [null, "", "{", "[]", "7", '{"version":99}', '{"version":1,"outfit":7,"medals":[1],"bought":{},"settings":null}']) {
        const { data } = new Save(shelf(junk));
        assert.equal(data.points, 0);
        assert.equal(data.outfit.craft, "zest-runner");
    }
    const rigged = tidy({ version: 1, points: -5, medals: { "sunny-side-up": "platinum", nowhere: "gold" }, best: { "sunny-side-up": "fast" }, outfit: { head: "propeller-beanie", torso: "<b>" } });
    assert.deepEqual([rigged.points, rigged.medals, rigged.best, rigged.outfit.head], [0, {}, {}, "none"]);
    const shut = new Save({ getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } });
    shut.data.points = 50;
    assert.equal(shut.commit(), false);
    assert.equal(shut.data.points, 50);
    const kept = {}, real = { getItem: key => kept[key] ?? null, setItem: (key, value) => { kept[key] = value; } };
    const first = new Save(real);
    settle(first.data, finish({ place: 1, golden: [4] }), ["duck-decoy"]);
    first.commit();
    assert.deepEqual(new Save(real).data, first.data);
    assert.equal(first.data.medals["sunny-side-up"], "gold");
    const other = new Save(shelf(null));
    assert.ok(other.import(first.export()));
    assert.deepEqual(other.data, first.data);
    assert.equal(other.import("nope"), false);
});

test("a ghost comes back where it went", () => {
    const world = new World(COURSES[0]), race = new Race(world, { mode: "attack", player: new Driver(PILOT, 3) }), recorder = new Recorder(), path = [];
    while (race.time < 12) { race.step(null); recorder.add(race); if (race.time >= 0) path.push([race.time, race.player.craft.x, race.player.craft.z]); }
    const ghost = Ghost.read(recorder.write());
    for (const [time, x, z] of path.filter((_, i) => i % 60 === 0 && i < path.length - 12)) {
        const at = ghost.at(time);
        assert.ok(Math.hypot(at.x - x, at.z - z) < 0.6, time + "s");
    }
    assert.equal(Ghost.read("not a ghost"), null);
});

// A flat bar of dry sand with a skirt of wet, in open water.
const BAR = { ...CALM, land: { size: 400, cells: 256, deep: 10, islands: [{ x: 30, z: 0, rx: 14, rz: 14, height: 0.6, beach: 2, shelf: 8, wobble: 0 }] } };

/** Hold the hull at a spot, moving at a speed, and collect what happens. */
function hold(race, at, seconds, { speed = 0, flying = false } = {}) {
    const events = [], c = race.player.craft;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        Object.assign(c, { x: at.x, z: at.z, vx: speed, vz: 0, vy: 0, y: flying ? 4 : race.world.surface(at.x, at.z, 0), flying });
        race.step(REST);
        events.push(...race.drain());
        if (events.some(e => e.type === "recover")) break;
    }
    return events;
}
const moved = events => events.filter(e => e.type === "recover").length;
const afloat = (world, c) => world.terrain.depth(c.x, c.z) > 1;

test("dry sand moves him on after a count, at any speed", () => {
    const world = new World(BAR), sand = { x: 30, z: 0 };
    assert.ok(world.terrain.height(30, 0) > guide.DRY);
    for (const mode of ["tour", "attack", "stunt"]) for (const speed of [0, 9]) {
        const race = new Race(world, { mode, rivals: [] });
        race.time = 1;
        assert.equal(moved(hold(race, sand, 2.9, { speed })), 0);
        assert.equal(guide.sandNotice(race.player.beached, mode), null);
        const counts = [];
        for (let i = 0; i < 3; i++) { hold(race, sand, i ? 1 : 0.6, { speed }); counts.push(guide.sandNotice(race.player.beached, mode).count); }
        assert.deepEqual(counts, [3, 2, 1]);
        assert.equal(moved(hold(race, sand, 0.6, { speed })), 1);
        const c = race.player.craft;
        assert.ok(afloat(world, c), mode + " puts him in the water");
        assert.deepEqual([race.player.beached, race.player.stuck, race.player.lost], [0, 0, 0]);
        const after = [];
        for (let i = 0; i < 120; i++) { race.step(REST); after.push(...race.drain()); }
        assert.equal(moved(after), 0, "and not again straight away");
    }
});

test("Free Ride leaves him on the sand and says how to get off it", () => {
    const world = new World(BAR), race = new Race(world, { mode: "free" });
    race.time = 1;
    assert.equal(moved(hold(race, { x: 30, z: 0 }, 30, { speed: 6 })), 0);
    assert.deepEqual(guide.sandNotice(race.player.beached, "free"), { prompt: true });
    race.recover();
    assert.equal(race.player.beached, 0);
    assert.ok(afloat(world, race.player.craft));
});

test("wet sand and jumps over a sandbar are not being stranded", () => {
    const world = new World(BAR), race = new Race(world, { mode: "tour", rivals: [] });
    race.time = 1;
    let wet = 30;
    while (world.terrain.height(wet, 0) > guide.DRY) wet += 0.1;
    assert.ok(world.terrain.height(wet + 0.1, 0) > 0, "still sand");
    assert.equal(moved(hold(race, { x: wet + 0.1, z: 0 }, 10, { speed: 5 })), 0);
    assert.equal(race.player.beached, 0);
    assert.equal(moved(hold(race, { x: 30, z: 0 }, 8, { speed: 9, flying: true })), 0);
    assert.equal(race.player.beached, 0);
    // A trick hop on the sand holds the clock; the water clears it.
    assert.equal(guide.sandClock(2, { dry: true, flying: true }, 1), 2);
    assert.equal(guide.sandClock(2, { dry: false, flying: false }, 1), 0);
});

test("no racing line runs over dry sand", () => {
    for (const course of COURSES) {
        const world = new World(course);
        for (let s = 0; s < world.route.length; s += 2) {
            const at = world.route.at(s);
            assert.ok(world.terrain.height(at.x, at.z) < guide.DRY, course.name + " at " + s);
        }
    }
});

test("the compass, the edge arrow and the way back point the right way", () => {
    for (const [dx, dz, point, degrees] of [[0, -1, "N", 0], [1, 0, "E", 90], [0, 1, "S", 180], [-1, 0, "W", 270]]) {
        assert.equal(guide.bearing(dx, dz), degrees);
        assert.equal(guide.cardinal(degrees), point);
        assert.equal(guide.strip(degrees).find(mark => mark.name === point).at, 0);
        // A camera turned about the upright axis, looking level.
        const turn = -degrees * Math.PI / 180;
        const heading = guide.headingOf({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) });
        assert.ok(Math.abs(Math.sin((heading - degrees) * Math.PI / 360)) < 1e-6, point + " camera reads " + heading);
    }
    assert.equal(guide.cardinal(359), "N");
    const box = { minX: -100, minZ: -50, maxX: 100, maxZ: 50 };
    assert.deepEqual(guide.onMap(20, 10, box, 10), { x: 20, z: 10, away: false, turn: 0 });
    assert.deepEqual(guide.onMap(500, 0, box, 10), { x: 90, z: 0, away: true, turn: 0 });
    assert.deepEqual(guide.onMap(0, -500, box, 10), { x: 0, z: -40, away: true, turn: -90 });
    const corner = guide.onMap(-900, 900, box, 10);
    assert.ok(corner.x >= -90 && corner.z <= 40 && corner.turn > 90 && corner.turn < 180);
    const { route } = new World(CALM);
    assert.equal(guide.wayBack(route, route.x[0], route.z[0]), null);
    const back = guide.wayBack(route, -240, 240);
    assert.equal(back.point, "NE");
    assert.ok(back.distance > 200);
});

test("waving pays once a race and never against the clock", () => {
    const world = new World(CALM);
    for (const mode of ["tour", "stunt", "free", "attack"]) {
        const race = new Race(world, { mode, rivals: [] }), c = race.player.craft, before = c.meter;
        assert.equal(race.payWave(), mode !== "attack");
        assert.equal(race.payWave(), false);
        assert.ok(Math.abs(c.meter - before - (mode === "attack" ? 0 : 0.1)) < 1e-9);
    }
});

test("a ghost from under older rules is ignored and the best time kept", () => {
    const old = btoa("\0".repeat(200));
    assert.equal(Ghost.read(old), null);
    const save = tidy({ version: 1, attack: { "sunny-side-up": 80 }, ghosts: { "sunny-side-up": old } });
    assert.equal(save.attack["sunny-side-up"], 80);
    assert.equal(Ghost.read(save.ghosts["sunny-side-up"]), null);
});

/** Enough of Web Audio to see which nodes are still wired up. */
class FakeContext {
    constructor() { Object.assign(this, { currentTime: 0, state: "suspended", sampleRate: 100, destination: {}, wired: new Set(), stopping: [], made: 0, resumes: 0 }); }
    node(extra) {
        const context = this, param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
        const node = {
            gain: param(), frequency: param(), Q: param(),
            connect(to) { context.wired.add(node); return to; },
            disconnect() { context.wired.delete(node); },
            start() {},
            stop(at) { context.stopping.push({ at, node }); },
            ...extra
        };
        context.made++;
        return node;
    }
    createGain() { return this.node(); }
    createOscillator() { return this.node(); }
    createBiquadFilter() { return this.node(); }
    createBufferSource() { return this.node(); }
    createDynamicsCompressor() { return this.node(); }
    createBuffer(_, length) { const data = new Float32Array(length); return { getChannelData: () => data }; }
    resume() { this.resumes++; this.state = "running"; return Promise.resolve(); }
    pass(seconds) {
        this.currentTime += seconds;
        const due = this.stopping.filter(s => s.at <= this.currentTime);
        this.stopping = this.stopping.filter(s => s.at > this.currentTime);
        for (const { node } of due) node.onended?.();
    }
}

test("sounds leave the graph when done, and silence makes none", () => {
    globalThis.window = { AudioContext: FakeContext };
    const audio = new Audio();
    audio.wake();
    audio.wake();
    const context = audio.context;
    assert.equal(context.resumes, 1);
    const bare = context.wired.size;
    const craft = { vx: 9, vz: 0, throttle: 1, level: 2, boosting: false, flying: false, down: 0, lean: 0 };
    const play = seconds => { for (let i = 0; i < seconds * 60; i++) { audio.ride(craft, i / 60); audio.tick(2); context.pass(1 / 60); } };
    audio.play("title");
    play(4);
    for (const cue of ["cheer", "wipeout", "combo", "squeak"]) audio.cue(cue, { times: 2 });
    audio.squeak();
    assert.ok(context.wired.size > bare);
    audio.ride(null, 0);
    audio.play(null);
    context.pass(8);
    assert.equal(context.wired.size, bare);
    audio.play("title");
    for (const quiet of [{ muted: true }, { muted: false, music: 0 }]) {
        audio.set(quiet);
        const made = context.made;
        for (let i = 0; i < 120; i++) { audio.tick(0); context.pass(1 / 60); }
        assert.equal(context.made, made, JSON.stringify(quiet));
    }
    audio.set({ music: 0.6, sound: 0 });
    context.pass(8);
    const made = context.made;
    audio.ride(craft, 0);
    assert.equal(context.made, made, "no motor at zero volume");
    audio.tick(0);
    assert.ok(context.made > made, "music comes back");
    audio.set({ sound: 0.8 });
    audio.ride(craft, 0);
    assert.ok(audio.engine);
    delete globalThis.window;
});

test("a faster screen throws no more spray", () => {
    const { Drip, rolls } = emit, seconds = 60;
    for (const fps of [30, 60, 120, 144]) {
        const drip = new Drip();
        let seed = 7, drops = 0, bursts = 0, sure = 0;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let i = 0; i < seconds * fps; i++) {
            const ticks = 60 / fps;
            drops += drip.due(ticks * 3);
            bursts += rolls(0.4, ticks, random);
            sure += rolls(2.5, ticks, random);
        }
        assert.ok(Math.abs(drops - seconds * 180) <= 1, fps + " fps trails " + drops);
        assert.ok(Math.abs(bursts / (seconds * 24) - 1) < 0.08, fps + " fps bursts " + bursts);
        assert.ok(Math.abs(sure / (seconds * 60) - 1) < 0.03, fps + " fps at full tilt " + sure);
    }
    // At 60 fps it is the plain once-a-frame roll.
    const drip = new Drip();
    for (let i = 0; i < 600; i++) assert.equal(drip.due(1 / 60 * 60 * 3), 3);
    for (const [odds, roll, thrown] of [[0.4, 0.39, 1], [0.4, 0.41, 0], [1.7, 0.99, 1]]) assert.equal(rolls(odds, 1, () => roll), thrown);
});
