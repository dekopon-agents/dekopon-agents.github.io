import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { dress } from "../../game/zest/render/land.js";
import { ripple, split } from "../../game/zest/render/ripple.js";
import { QUALITY } from "../../game/zest/render/stage.js";
import { measure, vertices } from "../../game/zest/tests/shapes.mjs";
import { Thumbs } from "./zest/fake-link.mjs";

const { outputFiles: [bundle] } = await build({
    stdin: {
        resolveDir: "game/zest", contents: `
            export { COURSES } from "./courses/index.js";
            export { World } from "./sim/world.js";
            export { LUMPS, lumps, turned } from "./sim/garden.js";
            export { SHAPES } from "./sim/shapes.js";
            export { Race, STREAK } from "./sim/race.js";
            export { gatesAt } from "./sim/finale.js";
            export { Driver } from "./sim/ai.js";
            export { BURN, SLICES, fill, newCraft, ride, slices, STEP } from "./sim/craft.js";
            export { SLOTS, PRESETS, option, lock, cleanOutfit, layers, shuffle, tryOn, shown, buy } from "./sim/wardrobe.js";
            export { courseOpen, settle } from "./sim/progress.js";
            export { FEATS, KEY, Save, fresh, tidy } from "./save.js";
            export { Ghost, Recorder } from "./ghost.js";
            export { Beat, Judge, steps } from "./pace.js";
            export * as guide from "./sim/guide.js";
            export * as posts from "./sim/signs.js";
            export * as emit from "./render/emit.js";
            export { Audio } from "./audio.js";`
    },
    bundle: true, write: false, format: "esm"
});
const zest = await import("data:text/javascript;base64," + Buffer.from(bundle.text).toString("base64"));
const { COURSES, World, Race, gatesAt, Driver, SLOTS, PRESETS, FEATS, option, lock, cleanOutfit, layers, shuffle, tryOn, shown, buy, courseOpen, settle, fresh, tidy, Save, Ghost, Recorder, guide, emit, Beat, Judge, steps, Audio, posts, LUMPS, SHAPES, lumps, turned, BURN, SLICES, STREAK, fill, slices } = zest;
const { between, coming, leg } = zest;
const WORLDS = COURSES.map(course => new World(course));

const PILOT = { drift: 0, wide: 0, boost: 0.3, hops: 0.4, tricks: ["peel-flip", "leaf-spin", "cedar-roll"], swift: 1 };
const CALM = { id: "calm", laps: 1, route: [[0, -80], [60, -40], [60, 40], [0, 80], [-60, 40], [-60, -40]], buoys: [{ s: 60, side: 1 }, { s: 160, side: -1 }], waves: {}, land: { size: 400, cells: 64, deep: 10, islands: [] } };
const finish = (over = {}) => ({ mode: "tour", course: "sunny-side-up", finished: true, time: 90, place: 4, laps: [46, 44], score: 0, best: 0, bestChain: [], golden: [], ...over });
/** What saves call the three golden dekopons of each course, and may never change. */
const GOLDEN = { "sunny-side-up": [53, 54, 55], "cedar-cove": [57, 58, 59], "sandbox-shoals": [51, 52, 53], "sunset-zest": [61, 62, 63], yangzest: [63, 64, 65] };
const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };

for (const course of COURSES) test("a rider can finish " + course.name + " in a coffee break", () => {
    const world = new World(course);
    const run = () => {
        const race = new Race(world, { player: new Driver(PILOT, 3), seed: 3 });
        while (!race.done && race.time < 400) race.step(null);
        return race.results();
    };
    const result = run();
    assert.ok(result.finished);
    assert.ok(world.route.open ? result.time > 80 && result.time < 120 : result.time > 130 && result.time < 215, "took " + result.time);
    assert.ok(world.route.length > 1000, "longer than a minute's lap was");
    assert.deepEqual(run(), result, "the same ride twice");
    for (const thing of [...world.buoys, ...world.arches, ...world.gates.map(s => world.route.at(s))]) assert.ok(world.terrain.depth(thing.x, thing.z) > 1.2, "water at " + thing.x + ", " + thing.z);
    for (const p of world.pickups) assert.ok(world.terrain.height(p.x, p.z) < 0.75, p.kind + " can be reached at " + p.x + ", " + p.z);
    assert.deepEqual(world.pickups.filter(p => p.kind === "golden-dekopon").map(p => p.id), GOLDEN[course.id], "saves know them by these numbers");
    assert.ok(world.pickups.every(p => ["zest-segment", "golden-dekopon"].includes(p.kind)));
});

test("a newer game's save is not written over, and two tabs keep each other's medals", () => {
    const shelf = stored => ({ getItem: () => stored, setItem: (_, value) => { stored = value; } });
    const newer = JSON.stringify({ version: 99, medals: { "sunny-side-up": "gold" } }), kept = shelf(newer);
    const old = new Save(kept);
    assert.equal(old.commit(), false);
    assert.equal(old.import(JSON.stringify(fresh())), true);
    assert.equal(kept.getItem(), newer);
    assert.equal(new Save(shelf(null)).import(newer), false);
    old.erase();
    assert.equal(JSON.parse(kept.getItem()).version, 1, "erasing is asked for");

    const both = shelf(null), a = new Save(both), b = new Save(both);
    a.data.medals["sunny-side-up"] = "gold";
    a.commit();
    b.read();
    b.data.settings.sound = 0.1;
    b.commit();
    assert.deepEqual(new Save(both).data.medals, { "sunny-side-up": "gold" });
});

test("a wave with a full meter keeps its reward for later", () => {
    const race = new Race(new World(CALM), { mode: "tour" });
    race.player.craft.meter = 1;
    assert.equal(race.payWave(), false);
    race.player.craft.meter = 0.4;
    assert.equal(race.payWave(), true);
    assert.ok(Math.abs(race.player.craft.meter - 0.6) < 1e-9);
});

test("a beginner gets round the first course, and hardly ever falls off", () => {
    const world = WORLDS[0];
    for (let seat = 0; seat < 8; seat++) {
        const race = new Race(world, { mode: "tour", player: new Thumbs(seat, 5) });
        while (!race.done && race.time < 400) race.step(null);
        assert.ok(race.player.finish < 260 && race.player.wipeouts <= 1, seat + " took " + race.player.finish + " and fell " + race.player.wipeouts);
    }
});

test("a buoy says which side to pass, and five in a row on the right side earn a slice", () => {
    const world = new World(CALM);
    const pass = (index, offset, streak = 0) => {
        const race = new Race(world, { mode: "attack" });
        race.time = 1;
        const racer = race.player, buoy = world.buoys[index];
        Object.assign(racer, { next: index, streak, travelled: 10 });
        for (const by of [-3, 3]) {
            Object.assign(racer.craft, world.route.at(buoy.s + by, buoy.offset + offset));
            racer.s = by < 0 ? buoy.s + by : racer.s;
            race.track(racer);
        }
        return [racer.streak, slices(racer.craft)];
    };
    assert.deepEqual([pass(0, 4), pass(0, -4), pass(1, -4), pass(1, 4)], [[1, 1], [0, 1], [1, 1], [0, 1]]);
    assert.deepEqual([pass(0, 4, STREAK - 1), pass(0, -4, STREAK - 1)], [[STREAK, 2], [0, 1]]);
});

test("hitting a buoy knocks every slice out of him, and whoever gets there first has them", () => {
    const world = new World(CALM), buoy = world.buoys[0], race = new Race(world, { mode: "tour" }), { player } = race, [, rival] = race.racers, c = player.craft, sin = Math.sin(buoy.yaw), cos = Math.cos(buoy.yaw);
    race.time = 1;
    fill(c, 3);
    const had = slices(c);
    Object.assign(c, { x: buoy.x - sin * 2, z: buoy.z - cos * 2, yaw: buoy.yaw, vx: sin * 20, vz: cos * 20 });
    player.s = buoy.s - 2;
    for (let i = 0; i < 20 && !race.spilt.length; i++) race.step(REST);
    assert.deepEqual([had, slices(c), race.spilt.length], [4, 0, 4]);
    // They have to come down first, or he would ride straight into them.
    const [slice] = race.spilt, at = race.drift(slice, race.clock + 2);
    Object.assign(rival.craft, { x: at.x, z: at.z, meter: 0, down: 0, flying: false, y: world.surface(at.x, at.z, race.clock) });
    race.collect(rival, slice.born + 0.3);
    assert.equal(slices(rival.craft), 0);
    race.collect(rival, slice.born + 2);
    assert.ok(slices(rival.craft) >= 1 && !race.spilt.includes(slice));
    // Whatever nobody wants is gone after a while.
    for (let i = 0; i < 60 * 16; i++) { race.step(REST); race.racers.forEach(racer => { racer.craft.meter = 1; }); }
    assert.equal(race.spilt.filter(left => left.id.startsWith(slice.id.slice(0, -2))).length, 0);
});

test("a slice on the course is one rider's: gone for all the others until another one floats up", () => {
    const [world] = WORLDS, race = new Race(world, { mode: "tour" }), [one, two] = race.racers, slice = world.pickups.find(p => p.kind === "zest-segment" && !p.lift);
    race.time = 1;
    const comes = (racer, t) => { Object.assign(racer.craft, { x: slice.x, z: slice.z, y: world.surface(slice.x, slice.z, t), meter: 0 }); race.collect(racer, t); return slices(racer.craft); };
    assert.deepEqual([comes(one, 5), comes(two, 6), comes(two, 24), comes(two, 26)], [1, 0, 0, 1]);
    // With a full meter he leaves it for the next one.
    Object.assign(one.craft, { x: slice.x, z: slice.z, y: world.surface(slice.x, slice.z, 60), meter: 1 });
    race.collect(one, 60);
    assert.equal(comes(two, 60), 1);
});

test("a golden dekopon fills the whole meter, once a race", () => {
    const [world] = WORLDS, race = new Race(world, { mode: "tour" }), { player } = race, gold = world.pickups.find(p => p.kind === "golden-dekopon" && p.x === 30);
    race.time = 1;
    for (const t of [5, 90]) { Object.assign(player.craft, { x: gold.x, z: gold.z, y: world.surface(gold.x, gold.z, t), meter: 0 }); race.collect(player, t); if (t === 5) assert.equal(slices(player.craft), SLICES); }
    assert.deepEqual([slices(player.craft), player.golden], [0, [gold.id]]);
});

test("a slice burns whole, for as long as a slice lasts", () => {
    const race = new Race(new World(CALM), { mode: "free" }), c = race.player.craft, on = [];
    race.time = 1;
    c.meter = 0.4;
    for (let i = 0; i < 60 * 4; i++) { race.step({ ...REST, throttle: 1, boost: i < 3 }); on.push(c.boosting); }
    const lasted = on.filter(Boolean).length / 60;
    assert.ok(Math.abs(lasted - BURN) < 0.1, "burns for " + lasted);
    assert.equal(slices(c), 1);
    // The brake stops it, and what was left of the slice is still his.
    c.meter = 0.4;
    for (let i = 0; i < 30; i++) race.step({ ...REST, throttle: 1, boost: i < 3 });
    const { meter } = c;
    race.step({ ...REST, brake: 1 });
    assert.deepEqual([c.boosting, c.meter], [false, meter]);
    assert.ok(meter > 0.3);
});

test("fast water pays only for riding along it", () => {
    const world = new World({ ...CALM, buoys: [], strips: [{ s: 60, long: 20 }] }), [strip] = world.strips;
    const rush = (along, right) => world.rush({ x: strip.x, z: strip.z, vx: strip.sin * along - strip.cos * right, vz: strip.cos * along + strip.sin * right });
    assert.deepEqual([rush(16, 0).way, rush(4, 0).way, rush(0, 16).way, rush(-16, 0).way, rush(0, 0)], [1, -1, 0, 0, null]);
    const go = (speed, act) => {
        const race = new Race(world, { mode: "free" }), c = race.player.craft;
        race.time = 1;
        Object.assign(c, { x: strip.x - strip.sin * 9, z: strip.z - strip.cos * 9, yaw: strip.yaw, vx: strip.sin * speed, vz: strip.cos * speed });
        let top = 0;
        for (let i = 0; i < 60; i++) { race.step({ ...REST, ...act }); top = Math.max(top, Math.hypot(c.vx, c.vz)); }
        return top;
    };
    assert.ok(go(18, { throttle: 1 }) > 22.5, "carried along");
    assert.ok(go(18, { brake: 1 }) < 18.5 && go(5, {}) < 6, "neither with the brake on nor drifting over it");
});

test("the recover button never takes him back along the course", () => {
    for (const world of WORLDS) {
        const race = new Race(world, { mode: "tour" }), { player } = race;
        race.time = 1;
        player.s = 300;
        for (let i = 0; i < 10; i++) race.recover(player);
        const { s } = world.route.nearest(player.craft.x, player.craft.z, 300);
        assert.ok(s > 296 && s < 304, world.course.name + " puts him at " + s);
    }
});

test("a course can end somewhere else than it begins: one way, one lap, and nothing wraps", () => {
    const { route, course } = RIVER, race = new Race(RIVER, { laps: 3, player: new Driver(PILOT, 2) }), last = route.at(route.length);
    assert.ok(course.open && route.open && race.laps === 1);
    assert.deepEqual([last.x, last.z], course.route.at(-1));
    assert.ok(Math.hypot(route.at(-20).x - route.at(0).x, route.at(-20).z - route.at(0).z) > 19.9, "straight on behind the start");
    assert.equal(route.ahead(route.length - 10, 10), 20 - route.length);
    assert.ok(route.nearest(route.at(0).x, route.at(0).z).s < 1);
    const gates = [];
    while (!race.done && race.time < 300) { race.step(null); gates.push(...race.drain().filter(e => e.racer === race.player && ["gate", "lap", "finish"].includes(e.type)).map(e => e.type)); }
    assert.deepEqual(gates, ["gate", "gate", "gate", "gate", "finish"]);
    assert.deepEqual(race.results().laps, []);
    // With time on the clock he starts again at the top.
    const free = new Race(RIVER, { mode: "free" }), { player } = free;
    free.time = 1;
    Object.assign(player.craft, route.at(route.length + 40));
    player.s = player.travelled = route.length + 25;
    free.track(player);
    assert.ok(player.s === 0 && route.nearest(player.craft.x, player.craft.z).s < 2);
});
test("a missed buoy makes the engine cough: seconds lost, never the race", () => {
    const world = new World(CALM), buoy = world.buoys[0];
    const go = offset => {
        const race = new Race(world, { mode: "attack" }), { player } = race, c = player.craft, by = [];
        race.time = 1;
        Object.assign(c, world.route.at(buoy.s - 3, buoy.offset + offset), { meter: 0 });
        c.vx = Math.sin(c.yaw) * 19; c.vz = Math.cos(c.yaw) * 19;
        Object.assign(player, { s: buoy.s - 3, travelled: 10, next: 0 });
        for (let i = 0; i < 60 * 5; i++) { race.step({ ...REST, throttle: 1 }); by.push({ cough: c.cough, speed: Math.hypot(c.vx, c.vz) }); }
        return { by, coughed: by.filter(at => at.cough > 0).length / 60, slowest: Math.min(...by.map(at => at.speed)), gone: by.reduce((sum, at) => sum + at.speed / 60, 0) };
    };
    const right = go(4), wrong = go(-4);
    assert.equal(right.coughed, 0);
    assert.ok(Math.abs(wrong.coughed - 1.5) < 0.05, "coughs for " + wrong.coughed);
    const lost = (right.gone - wrong.gone) / (right.gone / 5);
    assert.ok(lost > 0.4 && lost < 1.2, "costs " + lost + " s");
    assert.ok(wrong.slowest > 11, "down to " + wrong.slowest);
});

test("a buoy sends him spinning on the way he was going, slower but nowhere near stopped", () => {
    const world = new World(CALM), buoy = world.buoys[0], race = new Race(world, { mode: "free" }), { player } = race, c = player.craft, sin = Math.sin(buoy.yaw), cos = Math.cos(buoy.yaw);
    race.time = 1;
    Object.assign(c, { x: buoy.x - sin * 6 - cos * 0.3, z: buoy.z - cos * 6 + sin * 0.3, yaw: buoy.yaw, vx: sin * 20, vz: cos * 20, meter: 0.6 });
    player.s = buoy.s - 6;
    let hit = false, slowest = 99, turned = 0;
    for (let i = 0; i < 120; i++) {
        race.step({ ...REST, throttle: 1 });
        hit ||= race.drain().some(e => e.type === "buoy-hit");
        if (hit) { slowest = Math.min(slowest, Math.hypot(c.vx, c.vz)); turned = Math.max(turned, c.twist); }
    }
    assert.ok(hit && slowest > 14, "down to " + slowest);
    assert.ok(turned > 5 && c.twist === 0 && c.whirl === 0, "once round, and done with it");
    assert.ok(c.vx * sin + c.vz * cos > 14, "still going that way");
    assert.equal(c.meter, 0);
});

const RIVER = WORLDS.find(world => world.course.guides);

test("fast water carries whoever goes its way, and saves him time", () => {
    const strip = RIVER.strips[0], over = way => {
        const race = new Race(RIVER, { mode: "free" }), c = race.player.craft, yaw = strip.yaw + way;
        race.time = 1;
        Object.assign(c, { x: strip.x - Math.sin(yaw) * 9, z: strip.z - Math.cos(yaw) * 9, yaw, vx: Math.sin(yaw) * 18, vz: Math.cos(yaw) * 18 });
        let top = 0;
        const seen = [];
        for (let i = 0; i < 70; i++) { race.step({ ...REST, throttle: 1 }); seen.push(...race.drain().filter(e => e.type === "rush")); top = Math.max(top, Math.hypot(c.vx, c.vz)); }
        return { top, told: seen.length };
    };
    const with_ = over(0), against = over(Math.PI);
    assert.equal(with_.told, 1);
    assert.equal(against.told, 0);
    assert.ok(with_.top > against.top + 2, with_.top + " and " + against.top);
    for (const o of RIVER.strips) for (let d = -o.long / 2; d <= o.long / 2; d += 2) assert.ok(RIVER.terrain.depth(o.x + o.sin * d, o.z + o.cos * d) > 1, "deep enough");
});

test("over the line he rides on along the course by himself, whatever is held", () => {
    for (const world of WORLDS) {
        const race = new Race(world, { mode: "tour", player: null }), { player } = race, pilot = new Driver({ ...PILOT, boost: 9, hops: 0, tricks: [] }, 1);
        while (player.finish === null && race.time < 400) race.step(pilot.steer(player, world, race.clock));
        const from = player.travelled, places = race.results().order;
        for (let i = 0; i < 60 * 5; i++) race.step({ throttle: 0, brake: 1, steer: 1, hop: true, boost: false });
        assert.ok(player.travelled - from > 30 && player.craft.down === 0, world.course.name + ": " + (player.travelled - from));
        for (const r of places) assert.ok(r.time >= player.finish - 0.01 || r.place < player.place, "nobody behind him is given a better time");
    }
});

test("Zest Boost is faster and runs out", () => {
    const world = new World(CALM);
    const go = boost => {
        const race = new Race(world, { mode: "free" }), c = race.player.craft;
        c.meter = 1;
        let top = 0;
        for (let i = 0; i < 600; i++) { race.step({ ...REST, throttle: 1, boost }); top = Math.max(top, Math.hypot(c.vx, c.vz)); }
        return { top, meter: c.meter };
    };
    const plain = go(false), hot = go(true);
    assert.ok(hot.top > plain.top + 3);
    assert.equal(plain.meter, 1);
    assert.ok(hot.meter < 0.01);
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
    assert.deepEqual(good.seen("combo").map(e => [e.paid, e.earned]), [[500, 1], [1000, 1], [1500, 1]]);
    assert.equal(slices(good.racer.craft), 4);
    assert.deepEqual(fly(6, [flip, flip]).seen("combo").map(e => e.earned), [1, 0], "the same again earns nothing");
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

test("trying something on costs nothing, and only paying for it keeps it", () => {
    const save = fresh();
    Object.assign(save, { points: 420 });
    const worn = save.outfit, before = structuredClone(save);
    const hat = tryOn(option("head", "cowboy-hat"), worn);
    hat.tints.primary = "#06b6c6";
    assert.equal(shown(worn, hat).head, "cowboy-hat");
    assert.equal(shown(worn, hat).tints.head.primary, "#06b6c6");
    assert.equal(shown(worn, null), worn);
    assert.deepEqual(save, before, "neither the points nor what he wears has moved");
    assert.equal(tidy({ ...save, outfit: shown(worn, hat) }).outfit.head, "none", "a save can't hold what isn't paid for");

    assert.equal(buy(tryOn(option("feet", "robot-boxes"), worn), worn, save), null, "180 short");
    assert.equal(buy(tryOn(option("back", "cedar-tree-backpack"), worn), worn, save), null, "points don't open what is won");
    assert.deepEqual(save, before);

    const bought = buy(hat, worn, save);
    assert.deepEqual([bought.head, bought.tints.head.primary, save.points, save.bought], ["cowboy-hat", "#06b6c6", 170, ["head:cowboy-hat"]]);
    assert.equal(buy(hat, worn, save).head, "cowboy-hat");
    assert.equal(save.points, 170, "nothing is paid for twice");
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
    // Nothing but a plain yes makes it night, or brings on the vegetables.
    assert.deepEqual([undefined, "true", true].map(botanical => tidy({ version: 1, settings: { botanical } }).settings.botanical), [false, false, true]);
    assert.deepEqual([undefined, "true", 1, true].map(dark => tidy({ version: 1, settings: { dark } }).settings.dark), [false, false, false, true]);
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

test("frames are evenly spaced on every kind of screen, about 60 a second", () => {
    for (const [screen, fps] of [[60, 60], [75, 75], [90, 45], [120, 60], [144, 72], [165, 55], [240, 60]]) {
        const beat = new Beat(), drawn = [];
        // Timestamps rounded to the millisecond, as some browsers hand them out.
        for (let i = 0; i < screen * 3; i++) if (beat.due(Math.round(i * 1000 / screen)) && i > screen) drawn.push(i);
        const gaps = new Set(drawn.slice(1).map((at, i) => at - drawn[i]));
        assert.deepEqual([...gaps], [screen / fps], screen + " Hz");
        assert.ok(Math.abs(beat.frame - 1000 / Math.min(fps, screen === 75 ? 60 : fps)) < 1.5, screen + " Hz frame of " + beat.frame);
    }
});

test("a screen that turns out faster is noticed, and a missed refresh is made up", () => {
    const beat = new Beat();
    let now = 0;
    for (let i = 0; i < 60; i++) beat.due(now += 1000 / 60);
    for (let i = 0; i < 60; i++) beat.due(now += 1000 / 120);
    assert.equal(beat.every, 2);
    while (!beat.due(now += 1000 / 120));
    assert.ok(beat.due(now + 3000 / 120), "draws straight away after a late one");
    beat.half = true;
    assert.equal(beat.every, 4);
    assert.equal(Math.round(1000 / beat.frame), 30);
});

test("Auto steps down for a slow machine, never for a hitch", () => {
    const play = (gaps, frame = 1000 / 60) => { const judge = new Judge(); return gaps.filter(gap => judge.add(gap, frame)).length; };
    const steady = (gap, seconds) => Array(Math.round(seconds * 1000 / gap)).fill(gap);
    const smooth = steady(1000 / 60, 30);
    assert.equal(play(smooth), 0);
    assert.equal(play(smooth.map((gap, i) => i % 200 === 100 ? 180 : gap)), 0, "a hitch now and then");
    assert.equal(play(smooth.map((gap, i) => i === 400 ? 5000 : gap)), 0, "a tab left in the background");
    assert.equal(play(steady(1000 / 30, 0.9)), 0, "the first second is for building");
    assert.equal(play(steady(1000 / 30, 3.2)), 1);
    assert.equal(play(steady(1000 / 30, 40)), 2, "stops when giving things up doesn't help, as in low power mode");
    const judge = new Judge();
    let gap = 45, given = 0;
    for (let i = 0; i < 1500; i++) if (judge.add(gap, 1000 / 60)) { gap *= 0.85; given++; }
    assert.ok(given >= 5, "keeps going while it helps");
    assert.equal(play(steady(200, 4)), 1, "very slow");
    // One frame in seven late: hardly to be seen yet, and it only gets worse.
    const warm = smooth.map((gap, i) => i % 7 === 3 ? gap * 2 : gap);
    assert.equal(play(warm.slice(0, 60 * 5)), 0);
    assert.ok(play(warm.slice(0, 60 * 9)) === 1);
    assert.equal(play(steady(1000 / 45, 20), 1000 / 45), 0, "45 is right on a 90 Hz screen");
});

test("Auto only gives up what the level has", () => {
    const names = quality => steps(quality).map(step => Object.keys(step)[0]);
    assert.deepEqual(names({ occlusion: true, bloom: true }), ["sharp", "occlusion", "sharp", "bloom", "sharp", "half"]);
    assert.deepEqual(names({ occlusion: false, bloom: false }), ["sharp", "sharp", "sharp", "half"]);
});

/** How far the outline of a hull is inside the rocks, worked out apart from the rules' own check. */
const buried = (world, c) => {
    let deep = 0;
    const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    for (const [along, right] of [[1, 0], [-0.95, 0], [0, 0.58], [0, -0.58], [0.5, 0.5], [0.5, -0.5], [-0.5, 0.5], [-0.5, -0.5], [0, 0]]) {
        const x = c.x + sin * along - cos * right, z = c.z + cos * along + sin * right;
        for (const lump of world.solids.near(x, z) ?? []) {
            const up = lump.high ? Math.max(0, (c.y + 0.1 - lump.y) / lump.high, (lump.y - c.y - 1.2) / lump.high) : 0;
            if (up < 1) deep = Math.max(deep, lump.r * Math.sqrt(1 - up * up) - Math.hypot(x - lump.x, z - lump.z));
        }
    }
    return deep;
};
const KINDS = { "scattered": (thing, grey) => !grey.has(thing), "main": (thing, grey) => grey.get(thing) === 0, "second": (thing, grey) => grey.get(thing) === 1 };
/** The rocks laid out by hand and the smaller one beside each. */
const byHand = world => {
    const grey = new Map();
    for (const { x, z, r } of world.rocks.filter(rock => !rock.post)) for (const thing of world.garden) {
        if (thing.x === x && thing.z === z) grey.set(thing, 0);
        if (thing.x === x + 0.9 * r && thing.z === z + 0.5 * r) grey.set(thing, 1);
    }
    return grey;
};
/** A clear run of water at a rock: the heading, or null. */
const runUp = (world, { x, z, r }) => {
    for (let k = 0; k < 16; k++) {
        const yaw = k * Math.PI / 8;
        let open = true;
        for (let d = r + 2.5; d < r + 9 && open; d++) {
            const at = { x: x - Math.sin(yaw) * d, z: z - Math.cos(yaw) * d, y: 0, yaw };
            open = world.terrain.height(at.x, at.z) < 0.2 && !buried(world, at);
        }
        if (open) return yaw;
    }
    return null;
};

for (const world of WORLDS) test("nothing solid can be ridden through on " + world.course.name, () => {
    const grey = byHand(world), tried = {}, there = {};
    for (const [kind, wanted] of Object.entries(KINDS)) {
        const list = world.garden.filter(thing => thing.name in LUMPS && wanted(thing, grey)).map(thing => lumps(thing)[0]).filter(l => l.y + l.high > 0.5 && l.y - l.high < 0.3).map(l => ({ l, way: runUp(world, l) })).filter(({ way }) => way !== null);
        const every = Math.max(1, Math.floor(list.length / 12));
        tried[kind] = 0;
        there[kind] = list.length;
        for (const { l, way } of list.filter((_, i) => i % every === 0)) for (const speed of [3, 16, 26]) for (const twist of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
            const race = new Race(world, { mode: "free" }), c = race.player.craft, from = l.r + 8;
            race.time = 1;
            Object.assign(c, { x: l.x - Math.sin(way) * from, z: l.z - Math.cos(way) * from, yaw: way + twist });
            c.y = world.surface(c.x, c.z, 0);
            let met = false, back = false;
            // Held at speed until he meets it, then left on the throttle.
            for (let i = 0; i < 260 && !back; i++) {
                if (!met) Object.assign(c, { vx: Math.sin(way) * speed, vz: Math.cos(way) * speed });
                race.step({ ...REST, throttle: met ? 1 : 0 });
                for (const event of race.drain()) { met ||= event.type === "bump" || event.type === "wipeout"; back ||= event.type === "recover"; }
                met ||= Math.hypot(c.x - l.x, c.z - l.z) < l.r + 1.7;
                if (!back && !c.perched) assert.ok(buried(world, c) < 0.3, kind + " rock at " + l.x.toFixed(1) + ", " + l.z.toFixed(1) + " let him in " + buried(world, c).toFixed(2) + " at " + speed);
            }
            // Sand or a neighbour may have stopped him short.
            if (met) tried[kind]++;
        }
    }
    // A pool or a pier has few boulders in the water, or none.
    assert.ok(tried.scattered >= Math.min(60, there.scattered * 5), "tried " + JSON.stringify(tried));
    if (world.course.rocks?.length) assert.ok(tried.main && tried.second, "tried " + JSON.stringify(tried));
});

test("whoever ends up inside a rock is out of it soon", () => {
    for (const world of WORLDS) {
        const wet = world.solids.all.filter(l => l.high && world.terrain.height(l.x, l.z) < 1.5 && l.y + l.high > 0.8);
        for (const l of wet.filter((_, i) => i % Math.ceil(wet.length / 40) === 0)) for (const y of [world.surface(l.x, l.z, 0), l.y + l.high + 0.4]) {
            const race = new Race(world, { mode: "free" }), c = race.player.craft;
            race.time = 1;
            Object.assign(c, { x: l.x, z: l.z, y, vy: -1, flying: y > l.y });
            let steps = 0;
            // Thrown clear of it, or on a long way down into a gorge, he isn't in the rock.
            do { race.step(REST); steps += !(c.flying && c.down <= 0 && buried(world, c) <= 0.2); } while (steps < 300 && (c.flying || c.down > 0 || buried(world, c) > 0.2));
            assert.ok(steps <= 130, world.course.id + " " + l.x.toFixed(1) + ", " + l.z.toFixed(1) + " from " + y.toFixed(1) + " took " + steps);
        }
    }
});

test("a high enough jump clears a rock", () => {
    const world = WORLDS[0], [rock] = world.rocks, race = new Race(world, { mode: "free" }), c = race.player.craft, way = runUp(world, rock), seen = [];
    race.time = 1;
    Object.assign(c, { x: rock.x - Math.sin(way) * 7, z: rock.z - Math.cos(way) * 7, y: 3.4, vy: 3, vx: Math.sin(way) * 18, vz: Math.cos(way) * 18, yaw: way, flying: true });
    for (let i = 0; i < 45; i++) { race.step(REST); seen.push(...race.drain().map(e => e.type)); }
    assert.ok(Math.hypot(c.x - rock.x, c.z - rock.z) > 5);
    assert.ok(!seen.some(type => ["bump", "wipeout", "recover"].includes(type)), seen.join());
});

test("steep ground stops the whole hull", () => {
    for (const world of WORLDS) for (let s = 0; s < world.route.length; s += 40) for (const side of [-1, 1]) for (const speed of [3, 16, 26]) {
        const race = new Race(world, { mode: "free" }), c = race.player.craft, at = world.route.at(s), yaw = at.yaw + side * Math.PI / 2;
        race.time = 1;
        Object.assign(c, { x: at.x, z: at.z, yaw });
        for (let i = 0; i < 400; i++) {
            Object.assign(c, { vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed });
            race.step(REST);
            if (race.drain().some(e => ["bump", "wipeout", "recover"].includes(e.type))) break;
        }
        for (const along of [1, -0.95]) assert.ok(c.flying || c.down > 0 || world.terrain.height(c.x + Math.sin(c.yaw) * along, c.z + Math.cos(c.yaw) * along) < 1.4, world.course.id + " " + s);
    }
});

test("every rock and plant is rooted in the ground, however finely it is drawn", async () => {
    assert.deepEqual(SHAPES, await measure(), "a prop changed shape: run node game/zest/tests/shapes.mjs");
    const models = Object.assign({}, ...["cove", "greens", "land", "wild", "beach"].map(vertices)), feet = {};
    for (const name of Object.keys(models)) {
        const low = Math.min(...models[name].map(p => p[1])), high = Math.max(...models[name].map(p => p[1]));
        feet[name] = models[name].filter(p => p[1] <= low + Math.min(0.12, (high - low) * 0.08));
        for (const [x, y, z] of name in LUMPS ? models[name] : []) assert.ok(LUMPS[name].some(([a, b, c, r, h]) => Math.hypot((x - a) / r, y > b ? (y - b) / h : 0, (z - c) / r) < 1.22), name + " sticks out of its lumps");
    }
    for (const world of WORLDS) {
        const { terrain } = world, grey = byHand(world), given = new Set((world.course.props ?? []).filter(p => p.y !== undefined).map(p => p.x + "," + p.z));
        for (const thing of world.garden) {
            if (!/^(boulder|tree|cedar-tree|bush|flower|grass|palm|coral)/.test(thing.name) || given.has(thing.x + "," + thing.z)) continue;
            const place = p => { const [x, y, z] = turned(thing.turn, p.map((v, k) => v * thing.size[k])); return [x + thing.x, y + thing.y, z + thing.z]; };
            const others = grey.has(thing) ? world.garden.filter(o => o !== thing && o.name in LUMPS && Math.hypot(o.x - thing.x, o.z - thing.z) < 6).flatMap(lumps) : [];
            for (const far of ["", "-far"]) for (const p of feet[thing.name + far] ?? []) {
                const [x, y, z] = place(p), rests = others.some(l => Math.hypot((x - l.x) / l.r, (y - l.y) / l.high, (z - l.z) / l.r) < 1.05);
                for (const step of [1, 2]) assert.ok(rests || y < terrain.ground(x, z, step) + 0.2, world.course.id + " " + thing.name + " hangs " + (y - terrain.ground(x, z, step)).toFixed(2) + " over the ground at " + x.toFixed(1) + ", " + z.toFixed(1));
            }
            const [x, y, z] = place([0, SHAPES[thing.name].top, 0]);
            const show = Math.min(0.15, SHAPES[thing.name].top * thing.size[1] * 0.2);
            assert.ok([1, 2].every(step => y > terrain.ground(x, z, step) + show) || others.length || thing.name in LUMPS && y < 0, world.course.id + " " + thing.name + " is under the ground");
        }
    }
});

test("every quality level has the same garden and the same solid things", () => {
    for (const world of WORLDS) {
        const full = dress(world, QUALITY.high).placed.map(p => JSON.stringify([p.name, p.matrix.elements])), all = new Set(full);
        assert.deepEqual(new World(world.course).garden, world.garden);
        assert.equal(full.length, world.garden.length);
        for (const level of ["medium", "low"]) {
            const here = new Set(dress(world, QUALITY[level]).placed.map(p => JSON.stringify([p.name, p.matrix.elements])));
            full.forEach((thing, i) => assert.ok(here.has(thing) || /^(coral|grass|flower|bush)/.test(world.garden[i].name), level + " leaves out a " + world.garden[i].name));
            assert.ok(here.size <= full.length && [...here].every(thing => all.has(thing)));
        }
    }
});

test("nothing solid stands on the line, a ramp's path, a pickup or a place he is put down", () => {
    for (const world of WORLDS) {
        const { route, solids, terrain } = world, scattered = world.garden.filter(thing => thing.name in LUMPS && !byHand(world).has(thing)).flatMap(lumps).filter(l => l.y + l.high > 0);
        const room = (x, z, list) => list.reduce((near, l) => Math.min(near, Math.hypot(x - l.x, z - l.z) - l.r), Infinity);
        for (let s = 0; s < route.length; s += 2) {
            const at = route.at(s), back = world.safe(s);
            assert.ok(room(at.x, at.z, scattered) > 6, world.course.id + " line at " + s);
            assert.ok(room(back.x, back.z, solids.all.filter(l => l.y + l.high > -1)) > 1.8, world.course.id + " recovery at " + s);
        }
        for (const ramp of world.ramps) for (let d = -14; d <= 30; d++) assert.ok(room(ramp.x + Math.sin(ramp.yaw) * d, ramp.z + Math.cos(ramp.yaw) * d, scattered) > 3.4, world.course.id + " ramp");
        // Flood the water a hull fits through, from the start line.
        const size = 640, seen = new Uint8Array(size * size), start = route.at(0), key = (x, z) => (Math.round(z) + size / 2) * size + Math.round(x) + size / 2, queue = [[Math.round(start.x), Math.round(start.z)]];
        const mine = solids.all.filter(l => l.y + l.high > 0);
        const fits = (x, z) => Math.abs(x) < size / 2 - 1 && Math.abs(z) < size / 2 - 1 && terrain.height(x, z) < 0.7 && (solids.near(x, z) ?? []).every(l => !mine.includes(l) || Math.hypot(x - l.x, z - l.z) > l.r + 0.6);
        while (queue.length) {
            const [x, z] = queue.pop();
            if (seen[key(x, z)] || !fits(x, z)) continue;
            seen[key(x, z)] = 1;
            queue.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
        }
        for (const p of world.pickups) {
            if (Math.abs(p.x) > size / 2 - 2 || Math.abs(p.z) > size / 2 - 2) { assert.ok(room(p.x, p.z, solids.all) > 2, world.course.id + " " + p.kind); continue; }
            assert.ok([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => seen[key(p.x + a, p.z + b)]), world.course.id + " " + p.kind + " can't be reached at " + p.x.toFixed(1) + ", " + p.z.toFixed(1));
        }
    }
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

test("from anywhere on the racing line something says where to go next", () => {
    for (const world of WORLDS) {
        const { turns } = posts.signs(world), { length } = world.route;
        for (let s = 0; s < length; s += 2) assert.ok(posts.blind(world, turns, s) <= posts.look(world), world.course.name + " at " + s);
        for (const turn of turns) {
            // An arrow points round the bend it stands on, and he passes on the inside of it.
            const turning = world.route.at(turn.s + 25).yaw - world.route.at(turn.s - 25).yaw, bend = Math.atan2(Math.sin(turning), Math.cos(turning));
            assert.ok(Math.sign(bend) === -turn.way, world.course.name + " arrow at " + turn.s);
            assert.equal(Math.sign(world.route.nearest(turn.x, turn.z).offset), -turn.way);
        }
    }
});

test("signs and pins stay off the course and out of the way", () => {
    for (const world of WORLDS) {
        const { route, terrain, course, ramps, pickups } = world, { turns, pins, backs, rim } = posts.signs(world), name = course.name, bounds = course.bounds ?? posts.FAR;
        const line = ({ x, z }) => route.nearest(x, z).distance;
        assert.ok(turns.length <= route.length / 50 && pins.length <= route.length / 5, name + " is cluttered");
        for (const turn of turns) assert.ok(line(turn) > 7 && line(turn) < guide.OFF, name + " arrow in the lane");
        for (const pin of pins) assert.ok(line(pin) > 9 && line(pin) < guide.OFF && terrain.depth(pin.x, pin.z) > 1, name + " pin");
        // Seen before he is put back, and never from the line.
        for (const back of backs) assert.ok(line(back) > guide.OFF && line(back) < bounds, name + " turn-back sign");
        for (const post of [...turns, ...pins]) {
            for (const ramp of ramps) assert.ok(Math.hypot(post.x - ramp.x, post.z - ramp.z) > ramp.long / 2, name + " ramp");
            for (const p of pickups) assert.ok(Math.hypot(post.x - p.x, post.z - p.z) > 2, name + " " + p.kind);
        }
        for (const post of rim) assert.ok(Math.max(Math.abs(post.x), Math.abs(post.z)) === posts.SHORE && terrain.height(post.x, post.z) < 0, name + " rim");
    }
});

test("riding the wrong way is told once it is meant, and pointed on round the course", () => {
    const { route } = new World(CALM), at = route.at(100), go = (yaw, v) => ({ vx: Math.sin(yaw) * v, vz: Math.cos(yaw) * v });
    assert.equal(guide.wrongClock(0, go(at.yaw + Math.PI, 12), at.yaw, 0.5), 0.5);
    assert.equal(guide.wrongClock(0.9, go(at.yaw + 1.5, 12), at.yaw, 0.5), 0, "across the course is fine");
    assert.equal(guide.wrongClock(0.9, go(at.yaw + Math.PI, 1), at.yaw, 0.5), 0.9, "drifting settles nothing");
    assert.equal(guide.wayBack(route, at.x, at.z, 100, 0.5), null);
    const back = guide.wayBack(route, at.x, at.z, 100, guide.AGAINST), on = route.at(125);
    assert.equal(back.lost, false);
    assert.ok(Math.hypot(back.x - on.x, back.z - on.z) < 1);
});

test("waving pays once a race and never against the clock", () => {
    const world = new World(CALM);
    for (const mode of ["tour", "stunt", "free", "attack"]) {
        const race = new Race(world, { mode, rivals: [] }), c = race.player.craft, before = c.meter;
        assert.equal(race.payWave(), mode !== "attack");
        assert.equal(race.payWave(), false);
        assert.ok(Math.abs(c.meter - before - (mode === "attack" ? 0 : 0.2)) < 1e-9);
    }
});

test("once the clock has run out, crossing the line counts for nothing", () => {
    const race = new Race(new World(COURSES[0]), { mode: "attack" }), { player, world } = race;
    race.time = 10;
    race.left = 0;
    race.end();
    player.lap = race.laps - 1;
    player.gate = world.gates.length - 1;
    player.travelled = race.laps * world.route.length + 1;
    race.sectors(player);
    assert.ok(player.finish === null && !race.results().finished);
});

test("a ghost from under older rules is ignored and the best time kept", () => {
    const old = btoa("\0".repeat(200));
    for (const words of [old, "2:" + old, "3:" + old, "4:" + old, "5:" + old, "6:" + old]) assert.equal(Ghost.read(words), null);
    const save = tidy({ version: 1, lines: { "cedar-cove": COURSES.find(c => c.id === "cedar-cove").revision }, attack: { "cedar-cove": 80, "sunny-side-up": 70 }, ghosts: { "sunny-side-up": old } });
    assert.equal(save.attack["cedar-cove"], 80);
    assert.equal(save.attack["sunny-side-up"], undefined, "that course has been laid out again since");
    assert.equal(tidy({ ...save, attack: { "sunny-side-up": 70 } }).attack["sunny-side-up"], 70);
    assert.equal(save.ghosts["sunny-side-up"], undefined);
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
    // Down into the water and up again.
    const landing = { hit: 12, plunge: 1, grade: 0.2 }, dive = () => { audio.cue("land", landing); for (const deep of [0.3, 0.6, 0.4, 0.1, 0]) audio.ride({ ...craft, deep }, 1); };
    const before = context.made;
    dive();
    assert.ok(context.made - before > 12, "a landing is heard, and so is coming up");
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
    dive();
    assert.equal(context.made, made, "no motor and no landings at zero volume");
    audio.tick(0);
    assert.ok(context.made > made, "music comes back");
    audio.set({ sound: 0.8 });
    audio.ride(craft, 0);
    assert.ok(audio.engine);
    delete globalThis.window;
});

test("ripples die away on every size of cell, however slow the frame", () => {
    for (const { wake, span } of Object.values(QUALITY)) for (let ms = 5; ms <= 50; ms += 0.25) {
        const texel = span / wake, count = split(ms / 1000, texel), { time, pull, even, calm, sink } = ripple(ms / 1000 / count, texel);
        // mean is how the four cells around one compare with it: 1 for level water, -1 for a checkerboard. Every pattern lies in between.
        for (let mean = -1; mean <= 1; mean += 0.05) for (const deep of [0.1, 0.5, 1]) {
            const off = 1 - mean, push = -calm * pull * deep * off, keep = calm * (1 - even * off);
            // One step takes (height, rise) to (sink * (height + time * rise'), rise') with rise' = push * height + keep * rise.
            const trace = sink * (1 + time * push) + keep, area = sink * keep, root = trace * trace / 4 - area;
            const most = root < 0 ? Math.sqrt(area) : Math.abs(trace / 2) + Math.sqrt(root);
            assert.ok(most <= 1, wake + " cells, " + ms + " ms, " + mean.toFixed(2) + ": grows " + most.toFixed(2) + " times a step");
        }
    }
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

test("brushing a rock on the way down is a bump, landing on it is not, and he never leaves the world", () => {
    for (const world of WORLDS) for (const rock of world.solids.all.slice(0, 60)) for (const speed of [4, 14]) for (const from of [0, 0.7, 1.4]) {
        const race = new Race(world, { mode: "free" }), c = race.player.craft;
        race.time = 0;
        Object.assign(c, { x: rock.x - rock.r - 2, z: rock.z, yaw: Math.PI / 2, vx: speed, vz: 0, vy: -1, flying: true, y: rock.y + rock.high * from });
        for (let i = 0; i < 90; i++) {
            race.step(REST);
            assert.ok(Number.isFinite(c.y) && c.y > -20, world.course.id + " y " + c.y);
        }
    }
});

test("riding hard up a beach gets the full sand count, and Free Ride never puts him back", () => {
    for (const world of WORLDS) for (let s = 0; s < world.route.length; s += 45) for (const side of [-1, 1]) for (const mode of ["tour", "free"]) {
        const race = new Race(world, { mode, rivals: [] }), c = race.player.craft, at = world.route.at(s), yaw = at.yaw + side * Math.PI / 2;
        Object.assign(c, { x: at.x, z: at.z, yaw, vx: Math.sin(yaw) * 18, vz: Math.cos(yaw) * 18 });
        race.time = 0; race.player.s = s;
        for (let i = 0; i < 900; i++) {
            const sand = race.player.beached;
            race.step({ ...REST, throttle: 1 });
            const back = race.drain().find(e => e.type === "recover");
            if (!back) continue;
            if (back.asked && sand > 0) assert.ok(mode !== "free" && sand > 5.9, [world.course.id, mode, s, side, sand].join(" "));
            break;
        }
    }
});


/** Ride a whole session, with or without a go at the last lap's surprise. */
const play = (world, { mode = "tour", seed = 3, dare = true, rivals } = {}) => {
    const race = new Race(world, { mode, seed, rivals, player: new Driver({ ...PILOT, dare }, seed) }), told = [];
    while (!race.done && race.time < 400) {
        race.step(null);
        for (const e of race.drain()) if (e.type === "finale" && e.racer === race.player) told.push({ ...e, lap: race.player.lap, s: race.player.s });
    }
    return { race, told, results: race.results() };
};
const SURPRISES = WORLDS.filter(world => world.finale && !world.finale.gates), LOCKED = WORLDS.find(world => world.finale?.gates);

for (const world of SURPRISES) test("the last lap of " + world.course.name + " has a surprise that is announced, optional and pays once", () => {
    const rides = [1, 2, 3, 4, 5, 6].map(seed => play(world, { seed })), won = rides.filter(ride => ride.results.finale.paid), [{ race, told, results }] = won;
    assert.ok(won.length >= 2, "a rider who goes for it can get it: " + won.length + " of 6");
    const stages = told.map(e => e.stage), at = stage => told.find(e => e.stage === stage);
    assert.deepEqual(stages, ["soon", "open", "near", "paid"]);
    assert.equal(at("soon").lap, race.laps - 2, "a lap ahead");
    assert.ok(at("open").lap === race.laps - 1 && at("open").s < 3, "as the last lap starts");
    assert.ok(at("paid").lap === race.laps - 1);
    assert.equal(results.finale.paid, 10000);
    assert.deepEqual(play(world, { seed: 1 }).results, rides[0].results, "the same ride twice");
    // Without it he still finishes in good time, and hardly ever stumbles into it.
    const shy = [3, 4, 5, 6, 7].map(seed => play(world, { seed, dare: false }).results);
    for (const { finished, time } of shy) assert.ok(finished && time < 215, "without it: " + time);
    assert.ok(shy.filter(r => r.finale.paid).length <= 1);
    const save = fresh();
    settle(save, finish({ finale: { name: "x", paid: 10000 } }));
    const plain = fresh();
    settle(plain, finish({ finale: { name: "x", paid: 0 } }));
    assert.equal(save.points - plain.points, 150);
});

test("a river runs where its route does, and nobody can ride out of it", () => {
    for (const { course, route, terrain } of WORLDS) for (const { river } of course.land.islands) {
        if (!river) continue;
        const from = river.path.findIndex(([x, z]) => x === course.route[0][0] && z === course.route[0][1]);
        assert.deepEqual(river.path.slice(from, from + course.route.length).map(([x, z]) => [x, z]), course.route);
        for (let s = 0; s < route.length; s += 5) assert.ok(terrain.height(route.at(s).x, route.at(s).z) < -3, course.id + " is shallow at " + s);
        // All the water that joins up with the start, two metres at a time.
        const { x, z } = route.at(0), start = [Math.round(x / 2), Math.round(z / 2)], seen = new Set([start.join()]), next = [start];
        while (next.length) {
            const [i, j] = next.pop();
            // Past the finish is its mouth, and the sea.
            if (route.open && route.nearest(i * 2, j * 2).s > route.length + 20) continue;
            assert.ok(Math.max(Math.abs(i), Math.abs(j)) * 2 < terrain.size / 2 - 6, course.id + " runs out to sea at " + i * 2 + ", " + j * 2);
            for (const to of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (!seen.has(to.join()) && terrain.height(to[0] * 2, to[1] * 2) < 0.9) { seen.add(to.join()); next.push(to); }
        }
        assert.ok(seen.has([Math.round(course.secret.x / 2), Math.round(course.secret.z / 2)].join()), "and its secret can be reached");
    }
});

test("a river's wall turns back whoever grazes it, and throws off whoever rides straight at it", () => {
    const world = WORLDS.find(w => w.course.guides), { route } = world;
    const thrown = turn => {
        let falls = 0, rides = 0;
        for (let s = 20; s < route.length; s += 40) for (const side of [-1, 1]) {
            const race = new Race(world, { mode: "free" }), { player } = race, c = player.craft, at = route.at(s), yaw = at.yaw + side * turn;
            race.time = 1;
            Object.assign(c, { x: at.x, z: at.z, yaw, vx: Math.sin(yaw) * 20, vz: Math.cos(yaw) * 20 });
            const seen = [];
            for (let i = 0; i < 300 && !seen.length; i++) { race.step({ ...REST, throttle: 1 }); seen.push(...race.drain().map(e => e.type).filter(type => ["bump", "wipeout"].includes(type))); }
            if (seen.length) { rides++; if (seen[0] === "wipeout") falls++; }
        }
        return falls / rides;
    };
    assert.ok(thrown(0.35) < 0.35, "grazing: " + thrown(0.35));
    assert.ok(thrown(1.5) > 0.6, "head-on: " + thrown(1.5));
});

test("the lock's gates stop a craft while they are shut and let it through when they are open", () => {
    const { finale: site } = LOCKED, out = {};
    for (const gate of site.gates) for (const across of [-4, -2, 0, 2, 4]) {
        const hit = k => [-3, -2, -1, 0, 1, 2, 3].some(along => site.touch({ ...gate.at(along, across), y: 0, yaw: gate.yaw }, [k, k], out));
        assert.ok(hit(0), "shut, " + across + " across");
        assert.ok(!hit(1), "open, " + across + " across");
    }
});

test("the lock opens and shuts by chance, for long enough to use, and never shuts anybody in", () => {
    const patterns = new Set();
    for (let seed = 0; seed < 40; seed++) {
        let open = 0, since = null, shut = null;
        const starts = [];
        for (let i = 0; i < 1200; i++) {
            const time = i / 10, near = gatesAt(seed, time, 4) > 0.95, far = gatesAt(seed, time, 4, true) > 0.95;
            open += near;
            if (near) assert.ok(far, "the far gates are open whenever the near ones are");
            if (near && since === null) { since = time; starts.push(i); }
            if (!near && since !== null) { if (since > 0) assert.ok(time - since > 10, "open for " + (time - since)); since = null; shut = time; }
            if (shut !== null && time - shut < 5.5) assert.ok(far, "time to get out");
        }
        assert.ok(open / 1200 > 0.3 && open / 1200 < 0.75, "open " + open / 1200);
        patterns.add(starts.join());
    }
    assert.ok(patterns.size > 35, "no two races alike");
});

test("the lock is a way round like any other: open by chance, paid once, and nothing in it says he is off the course", () => {
    const { finale: site, route } = LOCKED, { pins, backs } = posts.signs(LOCKED);
    for (const post of [...pins, ...backs]) assert.ok(site.on(post).off > site.wide, "a keep-out sign in the lock");
    let through = 0;
    for (let seed = 1; seed <= 24; seed++) {
        const race = new Race(LOCKED, { seed, player: new Driver({ ...PILOT, dare: true }, seed) }), { player } = race;
        let paid = 0;
        while (!race.done && race.time < 400) {
            const missed = player.buoysMissed;
            race.step(null);
            if (player.cut) { assert.equal(player.lost, 0); assert.equal(player.buoysMissed, missed); }
            for (const e of race.drain()) if (e.stage === "paid") paid++;
        }
        assert.ok(player.finish && paid <= 1 && player.bonus === paid * 10000);
        through += paid;
    }
    assert.ok(through >= 8 && through < 24, through + " of 24");
    // Shut behind him, he is still where he should be.
    const race = new Race(LOCKED, { mode: "tour", rivals: [] }), { player } = race, { spot } = site.part(60), [x, z] = site.at(60);
    Object.assign(player, { s: site.s + 60, travelled: site.s + 60, next: 0 });
    race.time = 1;
    race.finale.rest();
    Object.assign(player.craft, { x, z, yaw: spot.yaw, vx: 0, vz: 0 });
    for (let i = 0; i < 60 * 5; i++) race.step(REST);
    assert.ok(player.cut && !player.lost && route.nearest(player.craft.x, player.craft.z).distance > guide.OFF);
    assert.ok(!race.drain().some(e => ["lost", "recover"].includes(e.type)));
});

test("the surprise is open from the start for practice, and Free Ride pays nothing", () => {
    for (const world of SURPRISES) {
        for (const mode of ["free", "stunt"]) assert.equal(new Race(world, { mode }).finale.k, 1);
        for (const mode of ["tour", "attack"]) assert.equal(new Race(world, { mode }).finale.k, 0);
        const race = new Race(world, { mode: "free" }), { player } = race;
        race.time = 0;
        for (let i = 0; i < 3; i++) race.finale.pay(player);
        assert.equal(player.score, 0);
        assert.equal(race.drain().filter(e => e.stage === "paid").length, 3, "but it cheers every time");
        const stunt = new Race(world, { mode: "stunt" });
        for (let i = 0; i < 3; i++) stunt.finale.pay(stunt.player);
        assert.equal(stunt.player.score, 10000);
        stunt.finale.rest();
        assert.equal(stunt.finale.k, 0);
        const tour = new Race(world, { mode: "tour" }), [, rival] = tour.racers;
        tour.finale.pay(rival);
        assert.ok(!rival.score && !tour.drain().length, "it is his, not theirs");
    }
});

/** Put him `along` and `across` from a spot, moving the way `turn` degrees off its heading points. */
const place = (racer, spot, along, across, { turn = 0, speed = 18, y = 0, flying = false, vy = 0 } = {}) => {
    const { x, z } = spot.at(along, across), yaw = spot.yaw + turn * Math.PI / 180;
    Object.assign(racer.craft, { x, z, yaw, y, vy, flying, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed });
};

test("the vault is solid until it opens, and whoever hits it is back on the line soon", () => {
    const world = WORLDS.find(w => w.course.finale?.kind === "vault"), { spot, ramp, deep, half, wide } = world.finale;
    for (const open of [false, true]) for (const turn of [0, 25, 180, 90, -90]) for (const across of [-6, -4.5, -3, 0, 1.5, 3, 4.5, 6]) for (const y of [0, 2.5, 6]) {
        const race = new Race(world, { mode: "tour" }), { player } = race, c = player.craft;
        race.time = 0;
        player.s = 140;
        race.finale.open = open;
        race.finale.since = open ? 9 : 0;
        const from = turn === 180 ? 14 : turn === 90 || turn === -90 ? 0 : -11;
        place(player, spot, from, Math.abs(turn) === 90 ? -Math.sign(turn) * -14 : across, { turn, y, flying: y > 0, vy: 2 });
        let since = 0;
        for (let i = 0; i < 420; i++) {
            race.step({ ...REST, throttle: 1 });
            const u = spot.along(c.x, c.z), v = spot.across(c.x, c.z);
            if (!open && c.down <= 0) assert.ok(Math.abs(u) > deep - 0.6 || Math.abs(v) > half || turn === 180, ["went in", turn, across, y].join(" "));
            const inWall = c.down <= 0 && c.y < 6 && Math.abs(u) < deep - 0.5 && Math.abs(v) > half + 0.4 && Math.abs(v) < wide - 0.4;
            since = inWall ? since + 1 : 0;
            assert.ok(since < 12, ["stuck in the wall", open, turn, across, y].join(" "));
        }
        assert.ok(!race.drain().some(e => e.stage === "paid"), "only from the ramp: " + [open, turn, across, y].join(" "));
    }
    const race = new Race(world, { mode: "tour" });
    assert.ok(ramp.sunk > ramp.high, "the ramp waits under water");
    assert.ok(world.surface(ramp.x, ramp.z, 0) < 0.8);
    race.finale.open = true;
    for (let i = 0; i < 300; i++) race.step(REST);
    assert.equal(ramp.sunk, 0);
    race.finale.rest();
});

test("the golden dekopon rides the crest, and only going over the top beside it and landing pays", () => {
    const world = WORLDS.find(w => w.course.finale?.kind === "wave"), { roller } = world.sea.waves, small = roller.height;
    const race = new Race(world, { mode: "stunt" }), site = world.finale;
    assert.equal(roller.height, small * world.course.finale.over);
    for (let t = 0; t < 40; t += 0.7) for (const { x, z, along } of site.riders(t)) {
        const { gap } = world.sea.rollerAt(x, z, t);
        assert.ok(Math.abs(gap) < 0.5, "on the crest at " + t + ", off by " + gap);
        assert.ok(Math.abs(along) <= roller.run / 2);
    }
    const { player } = race;
    for (const [air, bad, paid] of [[0.3, false, 0], [1.2, true, 0], [1.2, false, 10000]]) {
        player.leap = { until: race.clock + 4 };
        race.finale.happened(player, "land", { air, bad });
        assert.equal(player.bonus, paid);
    }
    // Past it and riding on, a later hop is only a hop.
    player.leap = { by: race.clock + 1, until: race.clock + 4 };
    race.clock += 1.5;
    player.craft.flying = false;
    race.finale.watch(player);
    assert.equal(player.leap, null);
    race.finale.rest();
    assert.equal(roller.height, small);
});

test("the tide bares a bar that is wet all the way, rides fast only when it is out, and saves time", () => {
    const world = WORLDS.find(w => w.course.finale?.kind === "tide"), site = world.finale, { route } = world;
    const cross = mode => {
        const race = new Race(world, { mode, rivals: [] }), { player } = race, c = player.craft;
        race.time = 0;
        const [x, z] = site.at(2), yaw = site.parts[0].spot.yaw;
        Object.assign(c, { x, z, yaw, vx: Math.sin(yaw) * 18, vz: Math.cos(yaw) * 18 });
        player.s = site.s;
        for (let t = 0; t < 40; t += 1 / 60) {
            const { along } = site.on(c);
            if (along > site.long - 3) return t;
            const [tx, tz] = site.at(along + 12), turn = Math.atan2(tx - c.x, tz - c.z) - c.yaw;
            race.step({ ...REST, throttle: 1, steer: Math.max(-1, Math.min(1, -2.5 * Math.atan2(Math.sin(turn), Math.cos(turn)))) });
            assert.ok(!race.drain().some(e => e.type === "recover"), "never put back");
        }
        return 40;
    };
    const low = cross("stunt"), high = cross("tour");
    assert.ok(high > low * 1.2, "low water " + low + ", high water " + high);
    const race = new Race(world, { mode: "stunt" });
    assert.equal(world.sea.level, -site.drop);
    let bare = 0;
    for (let along = 0; along <= site.long; along += 1) {
        const [x, z] = site.at(along);
        assert.ok(world.terrain.height(x, z) < guide.DRY, "dry at " + along);
        if (world.depth(x, z) < 0) bare++;
    }
    assert.ok(bare > 25, "a bar to see: " + bare);
    // The racing line still floats a hull at low water, and what is drawn, ridden and measured is the same sea.
    for (let s = 0; s < route.length; s += 2) { const { x, z } = route.at(s); assert.ok(world.depth(x, z) > 0.1, "aground at " + s); }
    let sum = 0;
    for (let i = 0; i < 400; i++) sum += world.sea.height(150 + i * 0.7, -10 + i * 0.3, i * 0.31);
    assert.ok(Math.abs(sum / 400 + site.drop) < 0.15, "mean level " + sum / 400);
    race.finale.rest();
    assert.equal(world.sea.level, 0);
});

test("the mega ramp gives the longest jump there is", () => {
    const longest = (world, dare) => Math.max(...[1, 2, 3, 5, 6].map(seed => play(world, { seed, dare }).race.player.longest));
    const world = WORLDS.find(w => w.course.finale?.kind === "jump"), mega = longest(world, true);
    for (const other of WORLDS.filter(w => w !== world)) assert.ok(longest(other, true) < mega, other.course.name);
    const race = new Race(world, { mode: "tour" });
    assert.ok(world.finale.ramp.sunk > world.finale.ramp.high && !world.finale.shun.length, "under water until then");
    race.finale.rest();
});

test("something waits far out to sea on every course, and only Free Ride tells him", () => {
    for (const world of WORLDS.filter(w => w.finale)) for (const mode of ["free", "tour"]) {
        const { secret } = world.course, race = new Race(world, { mode, rivals: [] }), c = race.player.craft;
        assert.ok(world.route.nearest(secret.x, secret.z).distance > 45, world.course.name + "'s is well off the course");
        race.time = 0;
        const found = [];
        for (let i = 0; i < 200; i++) {
            if (!i) Object.assign(c, { x: secret.x - secret.r + 2, z: secret.z, vx: 0, vz: 0 });
            race.step(REST);
            found.push(...race.drain().filter(e => e.type === "secret"));
        }
        assert.equal(found.length, mode === "free" ? 1 : 0);
    }
});

test("a buoy stands at the inside of each real bend, never far to the next, and there are few of them", () => {
    for (const { course, route, buoys, ways, terrain, rocks } of WORLDS) {
        assert.ok(buoys.length <= route.length / 62, course.name + " has " + buoys.length);
        buoys.forEach((b, i) => {
            const next = buoys[i + 1] ?? (route.open ? { s: route.length } : buoys[0]), ahead = route.ahead(b.s, next.s), name = course.name + " buoy at " + b.s, bend = Math.sin(route.at(b.s + 16).yaw - route.at(b.s - 16).yaw);
            assert.ok(ahead > 28 && ahead < (course.guides ? 212 : 142), name + " is " + ahead.toFixed(0) + " m before the next");
            // A bend to the left is ridden round to the right of its buoy, and the other way round.
            if (Math.abs(bend) > 0.5) assert.equal(Math.sign(bend), b.side, name + " is on the outside");
            for (let out = 1.5; out < 9; out += 1.5) { const p = route.at(b.s, b.offset + b.side * out); assert.ok(terrain.height(p.x, p.z) < -0.9, name + " has land beside it"); }
            assert.ok(!rocks.some(r => Math.hypot(r.x - b.x, r.z - b.z) < r.r + 2), name + " in a rock");
            assert.ok(!ways.some(way => { const on = way.on(b.x, b.z); return on.off < way.wide && on.along > 12 && on.along < way.long - 12; }), name + " in the shortcut");
        });
    }
});
test("pins mark the edge only where the water is wide open", () => {
    for (const world of WORLDS) {
        const { pins } = posts.signs(world), { route, course, terrain } = world;
        if (course.guides) { assert.equal(pins.length, 0, "walls say it already"); continue; }
        for (const { x, z } of pins) for (let a = 0; a < 6; a++) assert.ok(terrain.height(x + Math.cos(a) * 8, z + Math.sin(a) * 8) < 0, course.name + " has a shore beside a pin at " + route.nearest(x, z).s);
    }
    assert.ok(posts.signs(WORLDS[0]).pins.length > 20 && posts.signs(WORLDS[3]).pins.length > 20, "the sea has some");
});
test("a shortcut goes round buoys without missing them", () => {
    for (const world of WORLDS) {
        const race = new Race(world, { mode: "attack", player: new Driver({ ...PILOT, hops: 0, tricks: [], ways: 1 }, 3), seed: 3 }), { player } = race, [way] = world.ways;
        let told = 0, ridden = 0;
        while (player.lap < 1 && race.time < 100) {
            race.step(null);
            for (const e of race.drain()) if (e.racer === player) { ridden += e.type === "through"; if (/^buoy/.test(e.type) && player.way) told++; }
        }
        assert.ok(world.buoys.some(b => b.s > way.s + 10 && b.s < way.to), world.course.name + " has some to go round");
        assert.equal(told, 0, world.course.name);
        assert.equal(ridden, 1, world.course.name);
    }
});

for (const world of WORLDS) test("the shortcut on " + world.course.name + " can be ridden, counts, and pays", () => {
    const [way] = world.ways, far = way.at(way.long), back = world.route.at(way.to);
    assert.ok(Math.hypot(far.x - back.x, far.z - back.z) < 1, "it ends on the line");
    for (let along = 0; along <= way.long; along += 1) for (const across of [-3, 0, 3]) {
        const { x, z } = way.at(along, across);
        assert.ok(world.terrain.height(x, z) < -0.6, "land in it at " + along);
        assert.ok(!world.rocks.some(r => Math.hypot(r.x - x, r.z - z) < r.r + 1), "rock in it at " + along);
    }
    const lap = ways => {
        // Only the stretch the shortcut stands in for, and a little after it: what he does on the rest of a lap is chance.
        const from = way.s - 10, to = way.to + 40, times = [];
        let ridden = 0, longest = 0;
        for (const seed of [1, 2, 3]) {
            const race = new Race(world, { mode: "attack", player: new Driver({ ...PILOT, hops: 0, tricks: [], ways }, seed), seed });
            let began = null;
            while (!race.done && race.time < 400) {
                race.step(null);
                const { s, finish } = race.player, inside = s > from && s < to;
                if (inside && s < way.s) began ??= race.time;
                else if (!inside && began !== null) { if (finish === null && s < to + 30 && s > to - 1) times.push(race.time - began); began = null; }
                for (const e of race.drain()) if (e.racer === race.player) {
                    if (e.type === "through") ridden++;
                    if (e.type === "wipeout") assert.ok(!race.player.way, "falls off in it");
                }
                if (race.player.way) longest = Math.max(longest, race.player.craft.air);
            }
            assert.ok(race.player.finish !== null, "finishes");
        }
        assert.ok(times.length >= 3, "timed " + times.length);
        return { time: times.reduce((a, b) => a + b, 0) / times.length, ridden, longest };
    };
    const line = lap(0), cut = lap(1), won = line.time - cut.time;
    assert.equal(line.ridden, 0, "nobody is put on it by riding the line");
    assert.ok(cut.ridden >= 3, "ridden " + cut.ridden);
    assert.ok(won > 0 && won < 5, "saves " + won.toFixed(2) + " s");
    if (way.falls) assert.ok(cut.longest > 1, "a waterfall throws him");
});

test("riding back up a waterfall ends at the rock under it", () => {
    for (const world of WORLDS) for (const falls of world.falls) {
        const race = new Race(world, { mode: "free", seed: 1 }), { player } = race, foot = falls.spot(falls.long + 6);
        race.step(REST);
        race.time = 5;
        Object.assign(player.craft, { x: foot.x, z: foot.z, yaw: falls.yaw + Math.PI, speed: 12, vx: -falls.sin * 12, vz: -falls.cos * 12 });
        let hit = false;
        for (let i = 0; i < 120 && !hit; i++) { race.step({ ...REST, throttle: 1 }); hit = race.drain().some(e => e.racer === player && (e.type === "wipeout" || e.type === "bump")); }
        assert.ok(hit, world.course.name);
    }
});
