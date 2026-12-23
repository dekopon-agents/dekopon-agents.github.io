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
            export { Beat, Judge, steps } from "./pace.js";`
    },
    bundle: true, write: false, format: "esm"
});
const zest = await import("data:text/javascript;base64," + Buffer.from(bundle.text).toString("base64"));
const { COURSES, World, Race, Driver, SLOTS, PRESETS, FEATS, option, lock, cleanOutfit, layers, shuffle, courseOpen, settle, fresh, tidy, Save, Ghost, Recorder, Beat, Judge, steps } = zest;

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
    assert.ok(play(steady(1000 / 30, 20)) >= 5, "keeps going while it stays slow");
    assert.equal(play(steady(200, 4)), 1, "very slow");
    assert.equal(play(steady(1000 / 45, 20), 1000 / 45), 0, "45 is right on a 90 Hz screen");
});

test("Auto only gives up what the level has", () => {
    const names = quality => steps(quality).map(step => Object.keys(step)[0]);
    assert.deepEqual(names({ occlusion: true, bloom: true }), ["sharp", "occlusion", "sharp", "bloom", "sharp"]);
    assert.deepEqual(names({ occlusion: false, bloom: false }), ["sharp", "sharp", "sharp"]);
});
