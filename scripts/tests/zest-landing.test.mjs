import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { newCraft, ride, STEP } from "../../game/zest/sim/craft.js";
import { PLUNGE } from "../../game/zest/sim/plunge.js";
import { Race } from "../../game/zest/sim/race.js";
import { perform } from "../../game/zest/sim/tricks.js";
import { World } from "../../game/zest/sim/world.js";
import { Driver } from "../../game/zest/sim/ai.js";

const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false }, GO = { ...REST, throttle: 1 };
const read = id => JSON.parse(readFileSync("game/zest/courses/" + id + ".json", "utf8"));
const COURSES = readdirSync("game/zest/courses").filter(name => name.endsWith(".json")).map(name => read(name.slice(0, -5)));
const PILOT = { drift: 0, wide: 0, boost: 0.3, hops: 0.4, tricks: ["peel-flip", "leaf-spin", "cedar-roll"], swift: 1 };
const FLOP = 0.6, DIVE = -0.5;

/** Open water that is one long slope: climb metres up for each metre along +z, with so much water under it. */
const sloped = (climb = 0, room = 9) => ({
    sea: { waves: {}, rollerAt: () => null }, depth: () => 9, packed: () => 0,
    surface: (x, z) => climb * z, room: () => room
});

/**
 * Drop him so that he meets the water at a speed. pitch pins his nose until he touches; act says what is held, given
 * the seconds since he touched, or null before that.
 */
function drop({ hit = 11, climb = 0, room = 9, pitch = null, act = () => GO, seconds = 1.6, speed = 18 }) {
    const world = sloped(climb, room), c = newCraft({ vz: speed, throttle: 1, flying: true, air: 0.6 }), rows = [], events = [], lead = 0.6, g = 9.2;
    c.vy = speed * climb - hit + g * lead;
    c.y = 0.02 + hit * lead - g * lead * lead / 2;
    c.pitch = c.vy * 0.035;
    let land = null, held = {};
    for (let i = 0; i < 400 && rows.length < seconds / STEP; i++) {
        if (pitch !== null && !land) c.pitch = pitch + Math.atan(climb);
        const input = act(land ? rows.length * STEP : null, c), pressed = { hop: input.hop && !held.hop, down: input.brake > 0.5 && !(held.brake > 0.5) };
        held = { ...input };
        const emit = (type, data) => { events.push(type); if (type === "land") land ??= data; };
        perform(c, input, pressed, emit);
        ride(c, input, world, i * STEP, emit);
        if (land) rows.push({ under: c.deep, deep: climb * c.z + 0.02 - c.y, speed: Math.hypot(c.vx, c.vz), flying: c.flying, pitch: c.pitch, yaw: c.yaw });
    }
    const deepest = Math.max(...rows.map(r => r.deep));
    return { c, land, rows, events, deepest, back: (rows.findLastIndex(r => r.under > 0.05) + 1) * STEP, later: rows[Math.round(1 / STEP)]?.speed, flew: rows.some(r => r.flying) };
}

test("however hard he lands he stays within his depth, comes back up, and isn't thrown into the air", () => {
    for (const hit of [3, 5, 8, 11, 15, 24, 40]) for (const climb of [-0.6, -0.3, 0, 0.3, 0.6]) for (const pitch of [null, FLOP, DIVE]) {
        const fell = drop({ hit, climb, pitch }), how = JSON.stringify({ hit, climb, pitch });
        assert.ok(fell.deepest <= PLUNGE.deepest + 0.01, how + " went " + fell.deepest);
        assert.ok(fell.back < 0.8, how + " was back after " + fell.back);
        assert.ok(!fell.flew, how + " flew again");
        assert.ok(fell.rows.every(r => Math.abs(r.pitch - Math.atan(climb)) < 0.9), how + " tipped over");
    }
});

test("bigger falls go deeper, and everyday hops stay light", () => {
    const [hop, middling, big, huge] = [3.5, 7, 11, 15].map(hit => drop({ hit }));
    assert.ok(hop.deepest < 0.1 && hop.back < 0.25);
    assert.ok(middling.deepest > 0.12 && middling.deepest < 0.3, "middling " + middling.deepest);
    assert.ok(big.deepest > 0.45 && huge.deepest > big.deepest);
    for (const pitch of [FLOP, DIVE]) assert.ok(drop({ hit: 3.5, pitch }).later > 17.7, "a bad hop costs next to nothing");
});

test("a clean landing gains speed, a flop or a dive loses it", () => {
    for (const hit of [7, 11, 15]) {
        const lean = drop({ hit, act: t => ({ ...GO, brake: t === null ? 1 : 0 }) }), flop = drop({ hit, pitch: FLOP }), dive = drop({ hit, pitch: DIVE });
        // Coming down hard any other way than nose up sinks him, and costs him speed.
        if (hit > 10) assert.ok(drop({ hit }).later < drop({ hit: 0.5 }).later - 0.4 && lean.later > drop({ hit: 0.5 }).later);
        assert.ok(lean.land.grade > 0.95 && flop.land.grade < 0.3 && dive.land.grade < 0.3);
        assert.ok(lean.later > 19.6, hit + " clean " + lean.later);
        for (const bad of [flop, dive]) assert.ok(bad.later < 18.6 && bad.later < lean.later - hit * 0.15, hit + " bad " + bad.later);
    }
});

test("a wave met out of step stops him for a moment, along its back or leaning he flows over it", () => {
    const lurches = more => drop({ hit: 7, ...more });
    const face = lurches({ climb: 0.12 }), back = lurches({ climb: -0.12 }), flat = lurches({}), dug = lurches({ climb: 0.12, pitch: DIVE }), leaning = lurches({ climb: 0.12, act: t => ({ ...GO, brake: t === null ? 1 : 0 }) }), slow = lurches({ climb: 0.12, speed: 5 });
    const jolts = ({ events }) => events.filter(type => type === "lurch").length, least = ({ rows }) => Math.min(...rows.slice(0, 20).map(r => r.speed)), nod = ({ rows }) => Math.max(...rows.map(r => r.pitch)) - Math.min(...rows.map(r => r.pitch));
    assert.deepEqual([face, dug].map(jolts), [1, 1]);
    assert.deepEqual([back, flat, slow].map(jolts), [0, 0, 0]);
    assert.ok(least(dug) < least(back) - 2 && least(face) < least(back) - 0.5, "it costs speed: " + [dug, face, back].map(least));
    assert.ok(least(leaning) > least(face) + 0.5, "leaning back saves it");
    assert.ok(nod(dug) > nod(back) + 0.2, "he is thrown about " + [dug, back].map(nod));
    // A moment only.
    assert.ok(dug.later > 14.5, "still slow after a second: " + dug.later);
});

test("hopping along flat water never beats riding", () => {
    const world = sloped(), after = wait => {
        const c = newCraft({ vz: 18, throttle: 1 });
        let down = 0;
        for (let i = 0; i < 1800; i++) {
            down = c.flying ? 0 : down + STEP;
            ride(c, { ...GO, hop: !c.flying && !c.held && down >= wait }, world, i * STEP, () => {});
        }
        return c.z;
    };
    const riding = after(Infinity);
    for (const wait of [0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4]) assert.ok(after(wait) < riding * 1.005, "a hop " + wait + " s after each landing");
});

test("boosting off the flat again and again uses up the meter", () => {
    const race = new Race(new World(COURSES[0]), { mode: "stunt" }), { player } = race, c = player.craft;
    const launches = [], flat = { ...sloped(), surface: () => 0 };
    Object.assign(c, { boosting: true, meter: 1, x: 0, z: 0, y: 0.4, vy: 5, vx: 0, vz: 18, yaw: 0, flying: false, hopped: true });
    ride(c, { ...GO, boost: true }, flat, 0, (type, data) => launches.push([type, data.big]));
    assert.deepEqual(launches, [["launch", false]]);
    Object.assign(c, { y: 0.4, vy: 5, flying: false, hopped: false });
    ride(c, { ...GO, boost: true }, flat, 0, (type, data) => launches.push([type, data.big]));
    assert.deepEqual(launches[1], ["launch", true]);
    // A jump by itself fills nothing, however clean.
    for (const hopped of [true, false]) {
        c.meter = 0.2;
        c.tricks = [];
        race.happened(player, "land", { air: 1, clean: true, hopped });
        assert.equal(c.meter, 0.2);
    }
});

test("the vault's floor holds him", () => {
    const world = new World(read("cedar-cove")), race = new Race(world, { mode: "free" }), c = race.player.craft, { spot, sill } = world.finale;
    race.time = 1;
    Object.assign(c, { ...spot.at(0, 0), yaw: spot.yaw, y: sill + 1.5, vx: 0, vz: 0, vy: -10, flying: true, air: 1 });
    for (let i = 0; i < 60; i++) {
        const { x, z } = c;
        race.step(REST);
        assert.ok(Math.hypot(c.x - x, c.z - z) < 0.5 && c.y > sill - 0.3, "thrown out at step " + i);
    }
});

test("he can steer and hop his way out", () => {
    const turn = drop({ hit: 15, act: t => ({ ...GO, steer: t === null ? 0 : 1 }), seconds: 0.5 });
    assert.ok(Math.abs(turn.c.yaw) > 0.4, "turned " + turn.c.yaw);
    // Asked for at the bottom, the hop comes when he is up, and is an ordinary hop.
    let top = 0;
    const hop = drop({ hit: 15, act: (t, c) => { if (t > 0.6) top = Math.max(top, c.y); return { ...GO, hop: t > 0.1 && t < 0.2 }; }, seconds: 2 });
    assert.equal(hop.events.filter(type => type === "hop").length, 1);
    assert.ok(hop.flew && top > 0.8 && top < 2.2, "hopped " + top);
});

test("leaning back and tricks keep out of each other's way", () => {
    const usual = drop({ hit: 11 }), lean = drop({ hit: 11, act: t => ({ ...GO, brake: t === null ? 1 : 0 }) });
    assert.ok(lean.land.grade > usual.land.grade + 0.1);
    assert.ok(!lean.events.includes("trick-start"), "leaning alone starts nothing");
    const jump = act => {
        const world = sloped(), c = newCraft({ vz: 16, flying: true, air: 0.1, y: 6, vy: 3 }), seen = [], pitches = [];
        let held = {};
        for (let i = 0; i < 70 && c.flying; i++) {
            const input = act(i, c), pressed = { hop: input.hop && !held.hop, down: input.brake > 0.5 && !(held.brake > 0.5) };
            held = input;
            perform(c, input, pressed, (type, data) => seen.push(type + ":" + data.name));
            ride(c, input, world, i * STEP, () => {});
            pitches.push(c.pitch);
        }
        return { c, seen, pitches };
    };
    // A brake already held to lean back still makes the same flip, and one held through a flip doesn't tilt him.
    const flip = jump(i => ({ ...REST, brake: 1, hop: i === 10 })), plain = jump(i => ({ ...REST, brake: i === 0 ? 1 : 0, hop: i === 0 }));
    assert.deepEqual(flip.seen, ["trick-start:peel-flip", "trick:peel-flip"]);
    assert.deepEqual(plain.seen, flip.seen);
    const held = jump(i => ({ ...REST, brake: 1, hop: i === 0 }));
    assert.deepEqual(held.pitches.slice(0, 40), plain.pitches.slice(0, 40));
});

test("a brake held to lean back gives him a moment to let go, and then it is a brake", () => {
    const hold = seconds => drop({ hit: 9, act: t => ({ ...GO, brake: t === null || t < seconds ? 1 : 0 }) });
    assert.ok(Math.abs(hold(0.2).later - hold(0).later) < 0.3);
    assert.ok(hold(1).later < hold(0).later - 5);
});

test("he only sinks as far as there is water", () => {
    for (const room of [0, 0.2, 0.6, 1]) {
        const fell = drop({ hit: 15, room });
        assert.ok(fell.deepest <= Math.max(0.12, room - 0.2), room + " m of water, sank " + fell.deepest);
        assert.ok(!fell.flew);
    }
});

test("ramps, dry sand and rocks are landed on, not in", () => {
    const at = (world, x, z, up) => {
        const race = new Race(world, { mode: "free" }), c = race.player.craft, lands = [];
        race.time = 1;
        Object.assign(c, { x, z, y: world.surface(x, z, 0) + up, vx: 0, vz: 0, vy: -10, flying: true, air: 1 });
        let deepest = 0;
        for (let i = 0; i < 60; i++) { race.step(REST); lands.push(...race.drain().filter(e => e.type === "land")); if (!c.flying && c.down <= 0) deepest = Math.max(deepest, world.surface(c.x, c.z, race.clock) - c.y); }
        return { lands, deepest };
    };
    let ramps = 0;
    for (const course of COURSES) {
        const world = new World(course);
        for (const ramp of world.ramps) {
            ramps++;
            const { lands, deepest } = at(world, ramp.x + Math.sin(ramp.yaw) * 1.5, ramp.z + Math.cos(ramp.yaw) * 1.5, 1.5);
            assert.equal(lands[0].plunge, 0, course.id + " ramp");
            assert.ok(deepest < 0.35, course.id + " ramp let him in " + deepest);
        }
        for (const { x, z } of world.rocks.filter(rock => !rock.post)) assert.ok(world.room(x, z, 0) < 0.3, course.id + " water over a rock");
    }
    assert.ok(ramps);
    const bar = new World({ id: "bar", laps: 1, route: [[0, -80], [60, -40], [60, 40], [0, 80], [-60, 40], [-60, -40]], buoys: [], waves: {}, land: { size: 400, cells: 256, deep: 10, islands: [{ x: 30, z: 0, rx: 14, rz: 14, height: 0.6, beach: 2, shelf: 8, wobble: 0 }] } });
    assert.equal(at(bar, 30, 0, 1.5).lands[0].plunge, 0);
    assert.ok(at(bar, 0, -80, 1.5).lands[0].plunge > 0.9, "open water is not");
});

test("in whole races nobody goes too deep, most landings are light, and everyone starts afloat", () => {
    let landings = 0, full = 0;
    for (const course of COURSES) {
        const world = new World(course), race = new Race(world, { player: new Driver(PILOT, 3), seed: 3 });
        while (!race.done && race.time < 160) {
            race.step(null);
            for (const e of race.drain()) if (e.type === "land") { landings++; full += e.plunge >= 1; }
            for (const { craft: c } of race.racers) {
                assert.ok(c.deep <= PLUNGE.deepest && Number.isFinite(c.y + c.pitch + c.vx), course.id + " at " + race.time);
                if (race.time < 0) assert.equal(c.plunge, 0);
            }
        }
    }
    assert.ok(full > 0 && full / landings < 0.3, full + " of " + landings);
});

test("putting him back leaves no landing behind", () => {
    const race = new Race(new World(COURSES[0]), { mode: "free" }), c = race.player.craft;
    race.time = 1;
    Object.assign(c, { flying: true, air: 1, vy: -14, y: 1 });
    for (let i = 0; i < 12; i++) race.step(GO);
    assert.ok(c.plunge > 0.5 && c.deep > 0.2);
    race.recover();
    assert.deepEqual([c.plunge, c.deep, c.tip, c.rock], [0, 0, 0, 0]);
});

test("a hop he never landed is forgotten, and nothing scores after time", () => {
    const race = new Race(new World(COURSES[0]), { mode: "stunt" }), { player } = race;
    race.time = 1;
    player.craft.hopped = true;
    race.recover();
    assert.equal(player.craft.hopped, false);
    const land = () => { player.craft.tricks = ["leaf-spin"]; race.happened(player, "land", { air: 2, hit: 5, clean: true }); return player.score; };
    const before = land();
    assert.ok(before > 0);
    race.done = true;
    assert.equal(land(), before);
});
