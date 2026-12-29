import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { ORDINAL, PLACE, SEATS as COLORS, colorOf } from "../../game/zest/ui/dom.js";
import { Driver } from "../../game/zest/sim/ai.js";
import { STEP, newCraft, ride } from "../../game/zest/sim/craft.js";
import { WATERS, leave, wash } from "../../game/zest/sim/wash.js";
import { Race, SEATS } from "../../game/zest/sim/race.js";
import { World } from "../../game/zest/sim/world.js";
import { shares } from "../../game/zest/render/emit.js";

const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false }, GO = { ...REST, throttle: 1 };
const PILOT = { drift: 0, wide: 0, boost: 0.3, hops: 0.4, tricks: ["peel-flip"], swift: 1 };
const world = id => new World(JSON.parse(readFileSync("game/zest/courses/" + id + ".json", "utf8")));
/** The front of the grid is seat 3. */
const GRID = [3, 0, 7, 1, 5, 2, 6, 4];
const riders = mine => GRID.map(seat => ({ seat, name: "Rider " + seat, mine: seat === mine }));
const race = (mine, more) => new Race(world("sunny-side-up"), { riders: riders(mine), tick: 760, start: 1000, lastLap: null, ...more });

test("eight friends line up the same on every screen", () => {
    const screens = [0, 4, 7].map(mine => race(mine));
    for (const { racers, player } of screens) {
        assert.equal(racers.length, SEATS);
        assert.deepEqual(racers.map(r => r.seat), [0, 1, 2, 3, 4, 5, 6, 7]);
        assert.deepEqual(racers.filter(r => !r.guest), [player]);
        assert.deepEqual(racers.map(r => [r.craft.x, r.craft.z, r.travelled]), screens[0].racers.map(r => [r.craft.x, r.craft.z, r.travelled]));
        for (const a of racers) for (const b of racers) assert.ok(a === b || Math.hypot(a.craft.x - b.craft.x, a.craft.z - b.craft.z) > 3);
    }
    const [{ racers }] = screens;
    assert.equal(Math.max(...racers.map(r => r.travelled)), racers[3].travelled);
    for (let place = 1; place <= SEATS; place++) assert.ok(ORDINAL[place] && PLACE[place]);
    assert.equal(new Set(racers.map(colorOf)).size, SEATS);
    assert.equal(COLORS.length, SEATS);
});

test("the shared tick is the clock, and Go is the same for a late screen", () => {
    const early = race(0), late = race(0, { tick: 900 });
    assert.equal(early.time, -4);
    const heard = screen => { const list = []; while (screen.tick < 1010) { screen.step(REST); for (const e of screen.drain()) if (e.type === "go" || e.type === "count") list.push([e.type, e.left, screen.tick]); } return list; };
    assert.deepEqual(heard(early), [["count", 3, 820], ["count", 2, 880], ["count", 1, 940], ["go", undefined, 1000]]);
    assert.deepEqual(heard(late), [["count", 1, 940], ["go", undefined, 1000]]);
    assert.equal(early.clock, 1010 * STEP);
});

test("a guest is carried along and never judged", () => {
    const screen = race(0, { tick: 1000 }), guest = screen.racers[3], driver = new Driver(PILOT, 3), told = [];
    for (let i = 0; i < 60 * 50; i++) {
        guest.act = { ...driver.steer(guest, screen.world, screen.clock) };
        screen.step(REST);
        told.push(...screen.drain().filter(e => e.racer === guest).map(e => e.type));
    }
    assert.ok(guest.travelled > screen.world.gates[2], "rode " + guest.travelled);
    assert.deepEqual([guest.lap, guest.gate, guest.score, guest.finish, guest.segments, guest.buoysMissed], [0, 0, 0, null, 0, 0]);
    // What the water does to him shows. Nothing he does counts.
    assert.deepEqual(told.filter(type => !["bump", "land", "lurch", "rush"].includes(type)), []);
});

test("a pass between friends takes a metre or a moment", () => {
    const screen = race(0, { tick: 1000 }), [a, b] = [screen.racers[0], screen.racers[1]];
    const places = () => { screen.rank(); return [a.place, b.place]; };
    for (const r of screen.racers) r.travelled = -r.seat * 10;
    for (let i = 0; i < 60; i++) places();
    assert.deepEqual(places(), [1, 2]);
    // Side by side, a hand's breadth either way.
    for (let i = 0; i < 300; i++) { b.travelled = a.travelled + (Math.floor(i / 10) % 2 ? 0.2 : -0.2); assert.deepEqual(places(), [1, 2]); }
    b.travelled = a.travelled - 0.2;
    places();
    b.travelled = a.travelled + 0.2;
    let ticks = 0;
    while (places()[0] === 1) ticks++;
    assert.ok(Math.abs(ticks * STEP - 0.3) < 0.05, "after " + ticks);
    a.travelled = b.travelled + 1.1;
    assert.deepEqual(places(), [1, 2]);
    // Home first is first, however far the others have come.
    b.finish = 60;
    a.travelled += 500;
    assert.deepEqual(places(), [2, 1]);
});

test("whoever is behind gets more speed and the front waits a little, when the host wants it", () => {
    for (const catchUp of [true, false]) {
        const screen = race(0, { tick: 1000, catchUp }), [last, first, ...rest] = screen.racers;
        first.travelled = 100; last.travelled = 0;
        for (const r of rest) r.travelled = 40;
        screen.rank();
        if (!catchUp) assert.deepEqual([screen.swift(first), screen.swift(last)], [1, 1]);
        else {
            assert.ok(screen.swift(first) < 1 && screen.swift(first) > 0.85);
            assert.ok(screen.swift(last) > 1.2 && screen.swift(last) > screen.swift(rest[0]) && screen.swift(rest[0]) > 1.05);
            // Side by side nobody is helped or held.
            for (const r of screen.racers) r.travelled = 100;
            screen.rank();
            for (const r of screen.racers) assert.equal(screen.swift(r), 1);
        }
    }
});

test("whoever sits in a wake is slowed and rocked, a wave at its side lifts and shoves him out, and more so behind a boost and in bigger water", () => {
    const sit = (right, back, { boosting = false, strength = 1, loose = false } = {}) => {
        const [a, b] = [0, 1].map(() => ({ craft: newCraft(), trail: [], washedBy: null, loose: false }));
        b.loose = loose;
        for (let i = 0; i < 180; i++) {
            const t = i / 60, z = 18 * t;
            Object.assign(a.craft, { x: right, z: z - back, vz: 18 });
            Object.assign(b.craft, { x: 0, z, vz: 18, boosting });
            for (const r of [a, b]) leave(r, t);
            wash(a, [a, b], t, strength);
        }
        return a.craft;
    };
    const behind = sit(0, 8), far = sit(0, 50), beside = sit(9, 8), side = sit(-2.4, 8);
    assert.ok(behind.churn > 0.5 && behind.churn > far.churn + 0.3 && beside.churn < 0.05);
    assert.ok(side.swell > 0.15 && Math.abs(side.shoveX) > 3 && Math.sign(side.shoveX) === -1, "outwards");
    assert.ok(sit(0, 8, { boosting: true }).churn > behind.churn && sit(0, 8, { strength: WATERS.super.wash }).churn > behind.churn && sit(0, 8, { strength: WATERS.glassy.wash }).churn < behind.churn);
    assert.equal(sit(0, 8, { loose: true }).churn, 0);
    assert.equal(sit(0, -8).churn, 0, "nothing in front of a hull");
    // It costs him, and he crosses his own as well once he has gone round.
    const flat = { sea: { waves: {}, height: () => 0, rollerAt: () => null }, surface: () => 0, depth: () => 9, room: () => 9, packed: () => 0 }, go = churn => { const c = newCraft({ vz: 18 }); for (let i = 0; i < 180; i++) { c.churn = churn; ride(c, { steer: 0, throttle: 1, brake: 0, hop: false, boost: false }, flat, i / 60, () => {}); } return c.vz; };
    assert.ok(go(0) - go(0.7) > 1.5, go(0) + " and " + go(0.7));
    const own = { craft: newCraft({ vz: 18 }), trail: [], loose: false };
    for (let i = 0; i < 60; i++) { own.craft.z = i * 0.3; leave(own, i / 60); }
    Object.assign(own.craft, { x: 0, z: 0.5 });
    for (let i = 60; i < 80; i++) wash(own, [own], i / 60);
    assert.ok(own.craft.churn > 0.3);
});

test("slices are shared: what one screen takes or knocks out of somebody is the same on the others", () => {
    const [a, b] = [race(0, { tick: 1000 }), race(1, { tick: 1000 })], loot = a.world.pickups.find(p => p.kind === "zest-segment");
    b.gone(loot.id);
    assert.ok(b.taken.get(loot.id) > b.clock);
    const c = a.player.craft;
    c.meter = 0.6;
    a.spill(a.player);
    const { n, count, x, z, yaw } = a.drain().find(e => e.type === "spill");
    b.scatter({ id: a.player.seat + ":" + n, count, x, z, yaw });
    assert.deepEqual(b.spilt.map(s => s.id), a.spilt.map(s => s.id));
    for (const [i, slice] of a.spilt.entries()) assert.deepEqual(b.drift(b.spilt[i], 1000), a.drift(slice, 1000));
    a.gone(a.spilt[0].id);
    assert.equal(a.spilt.length, count - 1);
});

test("a good rider and a clumsier one stay in sight of each other, and the better one mostly still wins", () => {
    let near = 0, all = 0, won = 0;
    for (let n = 0; n < 6; n++) {
        const screen = new Race(world("sunny-side-up"), { riders: [0, 1].map(seat => ({ seat, name: "R" + seat, mine: seat === 0 })), tick: 1000 + n * 777, lastLap: null, catchUp: true }), [good, poor] = screen.racers;
        good.guest = poor.guest = false;
        good.driver = new Driver(PILOT, n + 1);
        // Slower off every line and on no boost: about an eighth down on his own.
        poor.driver = new Driver({ ...PILOT, drift: 3, boost: 9, hops: 0, tricks: [], swift: 0.999 }, n + 9);
        const steer = poor.driver.steer.bind(poor.driver);
        poor.driver.steer = (...a) => { const act = steer(...a); return screen.tick % 240 < 50 ? { ...act, throttle: 0 } : act; };
        while (screen.time < 200 && screen.racers.some(r => r.finish === null)) {
            screen.step(REST);
            if (screen.time > 5 && screen.racers.every(r => r.finish === null)) { all++; near += Math.abs(good.travelled - poor.travelled) < 100; }
        }
        won += good.finish < poor.finish;
    }
    assert.ok(near / all > 0.8, "in sight " + near / all);
    assert.ok(won >= 4, "won " + won);
});

test("the last lap's surprise comes at its tick for everybody, and late news of it leaves nobody inside it", () => {
    for (const id of ["cedar-cove", "sandbox-shoals", "sunny-side-up", "sunset-zest"]) {
        const place = world(id), on = lastLap => new Race(place, { riders: riders(0), tick: 2000, start: 1000, lastLap });
        const told = on(2060);
        for (let i = 0; i < 59; i++) told.step(REST);
        assert.equal(told.finale.k, 0);
        for (let i = 0; i < 120; i++) told.step(REST);
        assert.ok(told.finale.k > 0);
        const { since } = told.finale, late = on(null);
        while (late.tick < told.tick) late.step(REST);
        // In the way of whatever comes up.
        const { spot } = place.finale;
        Object.assign(late.player.craft, { x: spot.x, z: spot.z, y: 0, vx: 0, vz: 0 });
        late.lastLap = 2060;
        late.step(REST);
        assert.equal(late.finale.since, since + STEP);
        assert.ok(!place.finale.touch?.(late.player.craft, late.finale.k, {}) && !place.solids.touch(late.player.craft, {}), id);
        late.finale.rest();
    }
});

test("the lock is open or shut on every friend's screen alike, whenever they joined", () => {
    const place = world("yangzest"), on = tick => new Race(place, { riders: riders(0), tick, start: 1000, lastLap: null }), early = on(1000), seen = new Set();
    for (let tick = 1000; tick < 1000 + 60 * 90; tick++) {
        early.step(REST);
        if (tick % 97) continue;
        const late = on(tick);
        late.step(REST);
        assert.deepEqual(late.finale.both, early.finale.both);
        seen.add(early.finale.open);
    }
    assert.equal(seen.size, 2, "it does both");
});

test("only riders in the race shove each other", () => {
    for (const loose of [false, true]) {
        const screen = new Race(world("sunny-side-up"), { riders: [{ seat: 0, mine: true }, { seat: 1, loose }], tick: 1000 }), [me, them] = screen.racers;
        Object.assign(them.craft, { x: me.craft.x + 1, z: me.craft.z, y: me.craft.y });
        screen.bump();
        assert.equal(them.shoves.length, loose ? 0 : 1);
        assert.equal(Math.hypot(them.craft.x - me.craft.x, them.craft.z - me.craft.z) > 1.5, !loose);
    }
});

test("when there is too much water for one screen, everybody gets some", () => {
    assert.deepEqual(shares([10, 200, 40], 400), [10, 200, 40]);
    assert.deepEqual(shares([10, 200, 200], 210), [10, 100, 100]);
    const many = shares(Array(8).fill(86), 288);
    assert.deepEqual(many, Array(8).fill(36));
    assert.deepEqual(shares([], 9), []);
});

test("friends come and go", () => {
    const screen = new Race(world("sunny-side-up"), { mode: "free", riders: [{ seat: 2, mine: true, name: "Me" }], tick: 50 });
    const friend = screen.admit({ seat: 1, name: "You" });
    for (let i = 0; i < 30; i++) screen.step(GO);
    assert.deepEqual(screen.racers.map(r => r.seat), [1, 2]);
    assert.equal(screen.player.name, "Me");
    screen.dismiss(friend);
    screen.step(GO);
    assert.deepEqual(screen.racers, [screen.player]);
    assert.equal(screen.player.place, 1);
});

test("whoever rode on while the line was down keeps every metre, and a page that starts afresh goes on from the last gate", async () => {
    const { outputFiles: [bundle] } = await build({ entryPoints: ["game/zest/net/friends.js"], bundle: true, write: false, format: "esm", target: "es2022" });
    const { Friends } = await import("data:text/javascript;base64," + Buffer.from(bundle.text).toString("base64"));
    const back = (screen, told, mine) => { const friends = { race: screen, movedAt: null }; Friends.prototype.restore.call(friends, told, mine); return friends.movedAt; };
    const told = { lap: 0, at: 40, away: 20 * 60, keep: JSON.stringify({ gate: 1, score: 300, meter: 50 }) };
    const on = race(0, { tick: 1000 });
    for (let i = 0; i < 60 * 25; i++) on.step(on.player.driver?.steer(on.player, on.world, on.clock) ?? GO);
    on.player.travelled = Math.max(on.player.travelled, 90);
    const { x, z } = on.player.craft, { travelled, gate, score } = on.player;
    assert.equal(back(on, told), null);
    assert.deepEqual([on.player.craft.x, on.player.craft.z, on.player.travelled, on.player.gate, on.player.score], [x, z, travelled, gate, score]);
    const afresh = race(0, { tick: 2500 });
    assert.equal(back(afresh, told), 2500);
    assert.equal(afresh.player.gate, 1);
    assert.equal(afresh.player.score, 300);
    // Home while he was away.
    const home = race(0, { tick: 5000 });
    back(home, told, { finish: 4000 });
    assert.equal(home.player.finish, 3000 * STEP);
});
