import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { dress } from "../../game/zest/render/land.js";
import { QUALITY } from "../../game/zest/render/stage.js";
import { measure, vertices } from "../../game/zest/tests/shapes.mjs";

const { outputFiles: [bundle] } = await build({
    stdin: {
        resolveDir: "game/zest", contents: `
            export { COURSES } from "./courses/index.js";
            export { World } from "./sim/world.js";
            export { LUMPS, lumps, turned } from "./sim/garden.js";
            export { SHAPES } from "./sim/shapes.js";
            export { Race } from "./sim/race.js";
            export { Driver } from "./sim/ai.js";
            export { newCraft, ride, STEP } from "./sim/craft.js";
            export { SLOTS, PRESETS, option, lock, cleanOutfit, layers, shuffle } from "./sim/wardrobe.js";
            export { courseOpen, settle } from "./sim/progress.js";
            export { FEATS, KEY, Save, fresh, tidy } from "./save.js";
            export { Ghost, Recorder } from "./ghost.js";`
    },
    bundle: true, write: false, format: "esm"
});
const zest = await import("data:text/javascript;base64," + Buffer.from(bundle.text).toString("base64"));
const { COURSES, World, Race, Driver, SLOTS, PRESETS, FEATS, option, lock, cleanOutfit, layers, shuffle, courseOpen, settle, fresh, tidy, Save, Ghost, Recorder, LUMPS, SHAPES, lumps, turned } = zest;
const WORLDS = COURSES.map(course => new World(course));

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
    const grey = byHand(world), tried = {};
    for (const [kind, wanted] of Object.entries(KINDS)) {
        const list = world.garden.filter(thing => thing.name in LUMPS && wanted(thing, grey)).map(thing => lumps(thing)[0]).filter(l => l.y + l.high > 0.5 && l.y - l.high < 0.3).map(l => ({ l, way: runUp(world, l) })).filter(({ way }) => way !== null);
        const every = Math.max(1, Math.floor(list.length / 12));
        tried[kind] = 0;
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
    assert.ok(tried.scattered >= 60, "tried " + JSON.stringify(tried));
    if (world.course.rocks?.length) assert.ok(tried.main && tried.second, "tried " + JSON.stringify(tried));
});

test("whoever ends up inside a rock is back on the water soon", () => {
    for (const world of WORLDS) {
        const wet = world.solids.all.filter(l => l.high && world.terrain.height(l.x, l.z) < 1.5 && l.y + l.high > 0.8);
        for (const l of wet.filter((_, i) => i % Math.ceil(wet.length / 40) === 0)) for (const y of [world.surface(l.x, l.z, 0), l.y + l.high + 0.4]) {
            const race = new Race(world, { mode: "free" }), c = race.player.craft;
            race.time = 1;
            Object.assign(c, { x: l.x, z: l.z, y, vy: -1, flying: y > l.y });
            let steps = 0;
            do race.step(REST); while (++steps < 300 && (c.flying || c.down > 0 || buried(world, c) > 0.2 || world.terrain.height(c.x, c.z) > 1));
            assert.ok(steps <= 105, world.course.id + " " + l.x.toFixed(1) + ", " + l.z.toFixed(1) + " from " + y.toFixed(1) + " took " + steps);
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
        const size = 300, seen = new Uint8Array(size * size), start = route.at(0), key = (x, z) => (Math.round(z) + size / 2) * size + Math.round(x) + size / 2, queue = [[Math.round(start.x), Math.round(start.z)]];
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
