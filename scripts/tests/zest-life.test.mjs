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
            export { castOf, CROWDS, LINES, PAINT, field } from "./sim/casts.js";
            export { RIVALS } from "./sim/ai.js";
            export { crabsOf, scuttle } from "./sim/crabs.js";
            export { ANIMALS, lengthOf, pose } from "./sim/leap.js";`
    },
    bundle: true, write: false, format: "esm"
});
const { castOf, CROWDS, LINES, PAINT, RIVALS, field, COURSES, World, Race, crabsOf, scuttle, ANIMALS, lengthOf, pose } = await import("data:text/javascript;base64," + Buffer.from(bundle.text).toString("base64"));
const WORLDS = COURSES.map(course => new World(course));
const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };
// Nobody has drawn this one: one round island in an empty sea.
const ISLAND = { id: "island", laps: 1, route: [[0, -80], [60, -40], [60, 40], [0, 80], [-60, 40], [-60, -40]], buoys: [{ s: 60, color: "red" }], waves: {}, land: { size: 400, cells: 128, deep: 10, islands: [{ x: 0, z: 0, rx: 34, rz: 26, height: 1.6 }] } };
const steps = (race, seconds, each = () => {}) => { const seen = []; for (let i = 0; i < seconds * 60; i++) { each(race, i); race.step(REST); seen.push(...race.drain()); } return seen; };

for (const world of [...WORLDS, new World(ISLAND)]) test("crabs live on the sand of " + world.course.id + " and stay on it", () => {
    const homes = crabsOf(world);
    assert.ok(homes.length >= 6, homes.length + " crabs");
    assert.deepEqual(crabsOf(new World(world.course)), homes, "the same ones every time");
    for (const home of homes) for (let t = 0; t < 12; t += 0.7) {
        const { x, z } = scuttle(home, t), h = world.terrain.height(x, z);
        assert.ok(h > -0.4 && h < 1.6, "a crab at height " + h);
    }
});

/** Free Ride with the craft on the sand beside a crab. */
function parked(world) {
    const race = new Race(world, { mode: "free" }), home = crabsOf(world).find(h => !h.follows), { craft: c } = race.player;
    steps(race, 3.1);
    Object.assign(c, { x: home.x + Math.sin(home.yaw) * 3, z: home.z + Math.cos(home.yaw) * 3, vx: 0, vy: 0, vz: 0 });
    c.y = world.surface(c.x, c.z, race.clock);
    return race;
}

test("whoever parks by a crab is pinched, hops, and loses nothing", () => {
    for (const world of WORLDS) {
        const race = parked(world), { player } = race, { craft: c } = player;
        c.level = 3;
        const { x, z } = c;
        let highest = 0;
        const rest = c.y, seen = steps(race, 4, () => { highest = Math.max(highest, c.y - rest); });
        assert.equal(seen.filter(e => e.type === "pinch").length, 1, world.course.id + ": one pinch and then some peace");
        assert.ok(highest > 0.35 && highest < 1.6, "hopped " + highest);
        // Where the engine builds by riding, parking is what costs him.
        if (!world.flow) assert.equal(c.level, 3);
        assert.equal(player.wipeouts, 0);
        // Wet sand at low water slides him off, so he is held where he parked.
        assert.ok(steps(race, 9, () => Object.assign(c, { x, z, vx: 0, vz: 0 })).some(e => e.type === "pinch"), "but not for ever");
    }
});

test("a crab leaves a rider alone who only passes by, and goes home when he rides off", () => {
    const race = parked(WORLDS[0]), { craft: c } = race.player;
    assert.ok(!steps(race, 3, () => { c.vx = 6; c.vz = 0; c.x = crabsOf(WORLDS[0])[0].x; c.z = crabsOf(WORLDS[0])[0].z; }).some(e => e.type === "pinch"));
    const other = parked(WORLDS[0]);
    steps(other, 0.8);
    assert.equal(other.crabs.out.size, 1);
    other.player.craft.x += 60;
    steps(other, 8);
    assert.equal(other.crabs.out.size, 0);
});

test("every course has an animal with a model, and it stays beside the rider and off his line", () => {
    for (const { animal } of COURSES) assert.ok(ANIMALS[animal], animal);
    for (const [name, kind] of Object.entries(ANIMALS)) {
        assert.ok(existsSync("game/zest/assets/life/" + name + ".glb"), name + " has a model");
        for (const side of [1, -1]) for (let i = 0; i < kind.many; i++) {
            let top = -9, shown = 0;
            for (let t = 0; t < lengthOf(kind); t += 0.02) {
                const p = pose(kind, side, i, t);
                if (!p) continue;
                top = Math.max(top, p.up);
                shown++;
                assert.ok(p.across * side - kind.room * kind.big > 0.9, name + " would touch him");
                assert.ok(Math.hypot(p.across, p.along) < 11, name + " is too far off to grin at");
                for (const key of ["along", "across", "up", "yaw", "pitch", "roll", "beat", "bend"]) assert.ok(Number.isFinite(p[key]), key);
            }
            assert.ok(top > 1 && shown > 40, name + " leaps");
        }
        assert.equal(pose(kind, 1, 0, 0), null);
        assert.equal(pose(kind, 1, 0, lengthOf(kind) + 1), null);
    }
});

/** Riding round the line at speed, with a combo landed at s. */
function shown(world, s, paid = 2500, times = 4) {
    const race = new Race(world, { mode: "free" }), { player } = race, { craft: c } = player;
    steps(race, 3.1);
    const at = world.route.at(s);
    Object.assign(c, { x: at.x, z: at.z, yaw: at.yaw, vx: Math.sin(at.yaw) * 20, vz: Math.cos(at.yaw) * 20, y: world.surface(at.x, at.z, race.clock), vy: 0 });
    Object.assign(player, { s, next: Math.max(0, world.buoys.findIndex(b => b.s > s)) });
    race.leaps.combo(player, { times, paid });
    return race;
}

test("a big combo brings sparklers and mostly the animal, in deep water and clear of the buoys", () => {
    for (const world of WORLDS) {
        let leapt = 0, asked = 0;
        for (let s = 10; s < world.route.length; s += 40) {
            const race = shown(world, s), seen = steps(race, 0.6);
            assert.deepEqual(seen.filter(e => e.type === "show").map(e => e.grand), [true]);
            asked++;
            const [leap] = race.leaps.list;
            if (!leap) continue;
            leapt++;
            const { craft: c } = race.player, p = pose(ANIMALS[world.course.animal], leap.side, 0, 0.7), sin = Math.sin(leap.yaw), cos = Math.cos(leap.yaw);
            assert.ok(world.terrain.height(c.x + sin * p.along - cos * p.across, c.z + cos * p.along + sin * p.across) < 0, "in the water");
        }
        // Straight away, that is. It waits a while for a better place.
        assert.ok(leapt > asked * 0.35, world.course.id + ": " + leapt + " of " + asked);
    }
});

test("a small combo is just a combo, and one show at a time is enough", () => {
    const race = shown(WORLDS[0], 100, 1000, 2);
    assert.ok(!steps(race, 0.1).some(e => e.type === "show"));
    race.leaps.combo(race.player, { times: 3, paid: 1500 });
    race.leaps.combo(race.player, { times: 4, paid: 2000 });
    const seen = steps(race, 0.1).filter(e => e.type === "show");
    assert.deepEqual(seen.map(e => e.grand), [false]);
});

test("a friend's big combo is seen without being told", () => {
    const riders = [{ seat: 0, name: "One", mine: true }, { seat: 1, name: "Two" }];
    const race = new Race(WORLDS[0], { riders, tick: 1000, start: 700 }), friend = race.racers[1], { craft: c } = friend;
    // What is heard of him: two whole tricks in one flight.
    const heard = i => {
        const at = i % 40;
        c.flying = i < 80;
        c.y = i < 80 ? 6 : c.y;
        c.vy = i < 80 ? 0 : c.vy;
        c.trick = i < 80 && at < 38 ? { name: i < 40 ? "peel-flip" : "leaf-spin", time: at / 60, length: 38 / 60, way: 1 } : null;
    };
    const seen = steps(race, 2.5, (_, i) => heard(i));
    assert.ok(seen.some(e => e.type === "show" && e.racer === friend), "sparklers beside the friend");
});

test("botanical mode changes who races and nothing else", () => {
    const met = new Set(), paces = Object.values(RIVALS).map(r => r.swift);
    for (const world of WORLDS) {
        const plain = new Race(world), green = new Race(world, { botanical: true });
        assert.deepEqual([castOf(plain), castOf(green)], ["fruit", "vegetables"]);
        assert.deepEqual(plain.racers.map(r => r.who), ["deke", "pip", "berry", "limey"]);
        assert.deepEqual(green.racers.slice(1).map(r => r.driver.taste.swift), paces, "a place on the grid is as fast as ever");
        assert.deepEqual(green.racers.map(r => [r.craft.x, r.craft.z]), plain.racers.map(r => [r.craft.x, r.craft.z]));
        for (const { who } of green.racers.slice(1)) met.add(who);
        assert.equal(new Race(world, { mode: "attack", botanical: true }).racers.length, 1, "alone against the clock, as always");
    }
    assert.equal(met.size, 4, "all four are met on the tour");
    for (const who of [...met, ...Object.keys(RIVALS)]) assert.ok(PAINT[who] && existsSync("game/zest/assets/cast/" + who + ".glb"), who);
    for (const who of met) assert.equal(LINES[who].length, 3);
    for (const { file, party } of Object.values(CROWDS)) assert.ok(existsSync("game/zest/assets/" + file + ".glb") && party.length === 6);
});

test("the vegetables ride as well as the fruit", () => {
    const home = (world, botanical, seed) => {
        const race = new Race(world, { botanical, seed });
        while (race.racers.slice(1).some(r => r.finish === null) && race.time < 200) race.step(REST);
        return race.racers.slice(1).map(r => r.finish);
    };
    // Which fast water each fancies is chance, so one race says little.
    const world = WORLDS[0], races = botanical => [1, 2, 3, 4].map(seed => home(world, botanical, seed)), best = list => list.reduce((sum, times) => sum + Math.min(...times), 0) / list.length;
    const plain = races(false), green = races(true);
    assert.ok(green.flat().every(Boolean), "all of them finish");
    assert.ok(Math.abs(best(green) - best(plain)) < best(plain) * 0.05, best(green) + " against " + best(plain));
});
