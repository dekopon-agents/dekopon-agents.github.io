import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Driver, RIVALS } from "../../game/zest/sim/ai.js";
import { STEP, speedOf } from "../../game/zest/sim/craft.js";
import { GRACE, ITEMS, JUICE, NETTED, WARNING, kitchen, looksOf, read, write } from "../../game/zest/sim/items.js";
import { Race } from "../../game/zest/sim/race.js";
import { wrap } from "../../game/zest/sim/route.js";
import { World } from "../../game/zest/sim/world.js";
import { hear, settle } from "../../game/zest/net/guests.js";
import { pack, unpack } from "../../game/zest/net/wire.js";
import { REST, chance, screens, together, world } from "./zest/fake-link.mjs";

const GO = { ...REST, throttle: 1 }, sea = world("sunny-side-up"), COURSES = ["sunny-side-up", "cedar-cove", "sandbox-shoals", "sunset-zest"];
const [, SEEDS, FRUIT, BANANA, NET, MINE, REAMER, JUICER] = ITEMS.keys();
/** Hands that follow the course so many metres to the right of its line. */
const follow = (right = 0) => ({ taste: { swift: 1 }, steer(racer, { route }) { const { craft: c } = racer, to = route.at(racer.s + 14, right); return { ...GO, steer: Math.max(-1, Math.min(1, -2.6 * wrap(Math.atan2(to.x - c.x, to.z - c.z) - c.yaw))) }; } });

/**
 * Racers on open water going the same way, each so many metres ahead of the first and to its right, with nothing on the
 * course. They all just follow the line, and nobody but the first throws.
 */
function open(places = [[12, 0]], { mode = "tour", at = 560 } = {}) {
    const race = new Race(sea, { mode }), { route } = race.world;
    race.racers.length = places.length + 1;
    race.items.crates = [];
    race.items.juicer = null;
    race.items.think = () => null;
    race.time = 1;
    race.racers.forEach((racer, i) => {
        const [along, right] = i ? places[i - 1] : [0, 0], p = route.at(at + along, right);
        if (i) racer.driver = follow(right);
        Object.assign(racer.craft, { x: p.x, z: p.z, yaw: p.yaw, vx: Math.sin(p.yaw) * 16, vz: Math.cos(p.yaw) * 16, y: race.world.surface(p.x, p.z, race.clock), throttle: 1 });
        racer.s = racer.travelled = at + along;
    });
    race.rank();
    race.drain();
    return race;
}
/** Ride on for so many seconds, or until something happens; the events. */
function ride(race, seconds, { until, input = GO } = {}) {
    const all = [], hands = follow();
    for (let i = 0; i < seconds * 60; i++) {
        race.step({ ...hands.steer(race.player, race.world), ...typeof input === "function" ? input(i) : {} });
        for (const e of race.drain()) { all.push(e); if (e.type === until) return all; }
    }
    return all;
}
const give = (racer, kind) => { racer.food.held = kind; };
/** Press once and ride on. */
const use = (race, kind, seconds, more) => { give(race.player, kind); return ride(race, seconds, { ...more, input: i => ({ item: i === 0 }) }); };
const hits = events => events.filter(e => e.type === "hit");

test("on for tours, Free Ride and friends, and never against the clock or for a score", () => {
    const place = sea;
    for (const mode of ["tour", "free"]) assert.ok(new Race(place, { mode }).items);
    for (const mode of ["attack", "stunt"]) {
        const race = new Race(place, { mode });
        assert.equal(race.items, null);
        assert.equal("netted" in race.player.craft, false);
    }
    assert.ok(new Race(place, { riders: [{ seat: 0, mine: true }] }).items);
    assert.equal(new Race(place, { riders: [{ seat: 0, mine: true }], items: false }).items, null);
});

test("every course has crates on clear water and a juicer at a narrow spot", () => {
    for (const id of COURSES) {
        const place = world(id), { crates, juicer } = kitchen(place);
        assert.ok(crates.length >= 9, id);
        for (const { x, z } of crates) {
            assert.ok(place.depth(x, z) > 0.9);
            for (const thing of [...place.pickups, ...place.buoys, ...place.ramps]) assert.ok(Math.hypot(thing.x - x, thing.z - z) > 3, id + " crate in the way");
            assert.ok(!place.solids.touch({ x, z, y: 0, yaw: 0, deep: 0 }, {}));
        }
        for (const { x, z } of juicer.posts) assert.ok(place.depth(x, z) > 0.5, id + " post on dry land");
        assert.ok(juicer.s > 40 && Math.abs(place.route.ahead(juicer.s, 0)) > 30);
    }
    // A course can put them where it likes, or have no juicer.
    const course = JSON.parse(readFileSync("game/zest/courses/sunny-side-up.json", "utf8"));
    const own = kitchen(new World({ ...course, crates: [{ s: 500, offsets: [1] }], juicer: { s: 300 } }));
    assert.deepEqual([own.crates.length, own.juicer.s], [1, 300]);
    assert.equal(kitchen(new World({ ...course, juicer: null })).juicer, null);
});

test("a crate gives one thing, comes back, and gives a little Zest to whoever has his hands full", () => {
    const race = open([]), { items, player } = race, p = race.world.route.at(566);
    items.crates = [{ id: 0, row: 0, s: 566, offset: 0, x: p.x, z: p.z, yaw: 0 }];
    const got = ride(race, 2).filter(e => e.type === "crate");
    assert.equal(got.length, 1);
    assert.equal(ITEMS[player.food.held], got[0].item);
    assert.equal(items.full(items.crates[0]), false);
    assert.equal(items.full(items.crates[0], items.tick + 60 * 3), true);
    const { held } = player.food, meter = player.craft.meter;
    items.broken.clear();
    Object.assign(player.craft, { x: p.x, z: p.z });
    ride(race, 0.1);
    assert.equal(player.food.held, held);
    assert.ok(player.craft.meter > meter);
});

test("only the back half finds a reamer, and the front mostly finds things to leave behind", () => {
    const race = new Race(sea), { items, player } = race, found = place => { player.place = place; const n = Array(8).fill(0); for (let i = 0; i < 4000; i++) { player.food.last = 0; n[items.pick(player)]++; } return n.map(v => v / 4000); };
    const first = found(1), last = found(4);
    assert.equal(first[REAMER] + found(2)[REAMER], 0);
    assert.ok(last[REAMER] > 0.08);
    assert.ok(first[BANANA] + first[MINE] > 0.45 && last[BANANA] + last[MINE] < 0.35);
    for (const kind of [SEEDS, FRUIT, BANANA, NET, MINE]) assert.ok(first[kind] > 0.05 && last[kind] > 0.05, ITEMS[kind]);
});

test("seeds: he chews, spits three times, and whoever is ahead wobbles and loses a level", () => {
    const race = open([[12, 0]]), [, rival] = race.racers;
    rival.craft.level = 3;
    const all = use(race, SEEDS, 3), thrown = all.filter(e => e.type === "throw");
    assert.equal(thrown.length, 3);
    const [hit, ...more] = hits(all);
    assert.equal(hit.item, "seeds");
    assert.equal(hit.racer, rival);
    assert.equal(hit.by, race.player);
    assert.equal(more.length, 0, "three bursts are one hit");
    assert.equal(rival.craft.level, 2);
    assert.ok(rival.craft.down === 0 && rival.craft.spinout === 0);
});

test("fruit: lobbed ahead, it splats and shoves whoever it lands on or beside", () => {
    const race = open([[24, 0]]), [, rival] = race.racers;
    const [hit] = hits(use(race, FRUIT, 3, { until: "hit" }));
    assert.equal(hit.racer, rival);
    assert.ok(rival.craft.wobble > 1 && speedOf(rival.craft) < 17);
    // Nobody there: it comes down in the water ahead.
    const alone = open([]), [plop] = use(alone, FRUIT, 3).filter(e => e.type === "plop");
    assert.equal(plop.item, "fruit");
});

test("banana: dropped behind, it spins out whoever comes along, but not whoever hops over it", () => {
    for (const over of [false, true]) {
        const race = open([[-22, 0]]), [, rival] = race.racers;
        use(race, BANANA, 0.6);
        const [skin] = race.items.things;
        rival.driver = { taste: { swift: 1 }, steer: (...a) => ({ ...follow().steer(...a), hop: over && Math.hypot(rival.craft.x - skin.ex, rival.craft.z - skin.ez) < 8 }) };
        // It lies on his line.
        const { x, z } = race.world.route.at(rival.s + 14);
        Object.assign(skin, { ex: x, ez: z, born: skin.born - 60 });
        const [hit] = hits(ride(race, 1.6));
        assert.equal(hit?.item, over ? undefined : "banana");
        if (!over) assert.equal(race.items.things.length, 0, "a skin is slipped on once");
    }
});

test("net: half speed for two seconds, and pulling at it with the hop button gets him out sooner", () => {
    const free = mash => {
        const race = open([[14, 0]]), [, rival] = race.racers;
        const [hit] = hits(use(race, NET, 2, { until: "hit" }));
        assert.equal(hit.item, "net");
        assert.equal(rival.craft.netted, NETTED);
        assert.equal(race.swift(rival), race.swift({ ...rival, craft: { ...rival.craft, netted: 0 } }) / 2);
        let i = 0;
        rival.driver = { taste: { swift: 1 }, steer: (...a) => ({ ...follow().steer(...a), hop: mash && i++ % 12 < 6 }) };
        let ticks = 0;
        while (rival.craft.netted > 0 && ticks < 300) { race.step(GO); ticks++; }
        return ticks * STEP;
    };
    assert.ok(Math.abs(free(false) - NETTED) < 0.05);
    assert.ok(free(true) < 1.1);
});

test("mine: it draws hulls in, bursts, and gets everybody close to it", () => {
    const race = open([[-26, 5.4], [-26, 7.6]], { at: 280 }), [, near, far] = race.racers, { items } = race;
    use(race, MINE, 0.7);
    const [mine] = items.things, { x, z } = race.world.route.at(near.s + 20, 6.5);
    Object.assign(mine, { ex: x, ez: z, born: mine.born - 60 });
    const caught = hits(ride(race, 3)).map(e => [e.racer, e.item]);
    assert.equal(caught.length, 2);
    assert.ok(caught.some(([racer]) => racer === near) && caught.some(([racer]) => racer === far));
    assert.ok(caught.every(([, item]) => item === "mine"));
    assert.equal(items.things.length, 0);
});

test("reamer: two seconds' warning over whoever is ahead, about three seconds lost, and a hop at the right moment dodges it", () => {
    for (const hop of [false, true]) {
        const race = open([[30, 0], [60, 0]]), [me, prey, leader] = race.racers;
        use(race, REAMER, 0.5);
        const [thing] = race.items.things;
        assert.equal(thing.to, prey.food.slot, "the next one ahead, not the leader");
        assert.ok(thing.span >= WARNING + 50);
        const from = race.items.tick, land = thing.born + thing.span;
        assert.ok(race.items.where(thing, land - WARNING).over < 0.01);
        prey.driver = { taste: { swift: 1 }, steer: (...a) => ({ ...follow().steer(...a), hop: hop && land - race.items.tick < 24 }) };
        const all = ride(race, (land - from) / 60 + 0.1);
        assert.equal(hits(all).length, hop ? 0 : 1);
        assert.equal(all.filter(e => e.type === "dodge").length, hop ? 1 : 0);
        assert.ok(me.food.safe === 0 && leader.food.safe === 0);
    }
});

test("juicer: whoever hits the lever goes through, and the next one is squeezed", () => {
    const race = open([[-16, 0]], { at: 540 }), { items, player } = race, [, rival] = race.racers;
    items.juicer = kitchen(race.world).juicer;
    const { juicer } = items, set = (racer, along, across) => Object.assign(racer.craft, { x: juicer.x + juicer.sin * along - juicer.cos * across, z: juicer.z + juicer.cos * along + juicer.sin * across, yaw: juicer.yaw, vx: juicer.sin * 16, vz: juicer.cos * 16, y: 0, vy: 0, flying: false });
    const settleAt = racer => { racer.s = race.world.route.nearest(racer.craft.x, racer.craft.z).s; };
    set(player, -10, JUICE.lever.across); set(rival, -30, 0);
    settleAt(player); settleAt(rival);
    const all = ride(race, 3);
    assert.equal(all.filter(e => e.type === "lever")[0].racer, player);
    assert.deepEqual(hits(all).map(e => [e.racer, e.item, e.by]), [[rival, "juicer", player]]);
    assert.equal(items.press.by, null, "and then it rests");
});

test("whatever hits him, he keeps his seat", () => {
    for (const [name, kind] of ITEMS.entries().filter(([kind]) => kind).map(([kind, name]) => [name, kind])) for (let turn = 0; turn < 6; turn++) {
        const race = open([[60, 0]]), { player, items } = race;
        ride(race, turn * 0.15);
        items.hit(player, { kind, from: 1, id: turn }, turn % 2 ? 1 : 0, turn % 2 ? 0 : 1);
        ride(race, 2, { input: i => ({ hop: player.craft.netted > 0 && i % 12 < 6, steer: turn % 3 - 1 }) });
        assert.equal(player.wipeouts, 0, name + " threw him off");
    }
});

test("a leaf shield stops any one hit, and nothing hits twice within three seconds", () => {
    for (const kind of [SEEDS, FRUIT, BANANA, NET, MINE, REAMER, JUICER]) {
        const race = open([]), { items, player } = race, before = { ...player.craft };
        const hit = id => items.hit(player, { kind, from: 3, id }, 1, 0);
        player.shield = true;
        assert.ok(hit(1));
        assert.equal(player.shield, false);
        assert.deepEqual({ ...player.craft }, before, ITEMS[kind] + " got through the shield");
        assert.equal(hit(2), false);
        assert.deepEqual({ ...player.craft }, before);
        const [shield, told] = race.drain();
        assert.deepEqual([shield.type, told.type, told.blocked], ["shield", "hit", true]);
        ride(race, GRACE - 0.1);
        assert.equal(hit(3), false);
        ride(race, 0.2);
        assert.ok(hit(4));
        assert.equal(player.food.struck.blocked, false);
        // Whatever it was, he is on his way again before long.
        ride(race, 4);
        assert.ok(speedOf(player.craft) > 12 && !player.craft.spinout && !player.craft.netted, ITEMS[kind]);
    }
});

test("in whole races nobody is hit twice within three seconds, and everybody gets home", () => {
    for (const [i, id] of COURSES.entries()) {
        const race = new Race(world(id), { seed: i + 1 }), last = new Map();
        race.player.driver = new Driver({ ...RIVALS.limey, swift: 0.96 }, i + 9);
        let struck = 0;
        while (race.time < 200 && race.racers.some(r => r.finish === null)) {
            race.step(REST);
            for (const e of race.drain()) if (e.type === "hit") { struck++; assert.ok(!(race.time - last.get(e.racer) < GRACE - 0.02)); last.set(e.racer, race.time); }
        }
        assert.ok(race.racers.every(r => r.finish !== null) && struck > 0, id);
    }
});

test("in botanical mode a tomato is lobbed, and only the look of it is different", () => {
    assert.equal(looksOf("fruit", { botanical: true }), "tomato");
    assert.equal(looksOf("fruit", { botanical: false }), "fruit");
    assert.equal(looksOf("banana", { botanical: true }), "banana");
    const [plain, green] = [false, true].map(botanical => {
        const race = new Race(sea, { mode: "free", botanical, seed: 9 }), told = [];
        for (let i = 0; i < 400; i++) { if (i === 200) race.player.food.held = FRUIT; race.step({ ...follow().steer(race.player, race.world), item: i === 210 }); told.push(...race.drain().map(e => e.type)); }
        const { x, z } = race.player.craft;
        return { x, z, told };
    });
    assert.ok(plain.told.includes("throw"));
    assert.deepEqual(green, plain);
});

test("a throw survives the trip, and only a throw does", () => {
    const race = open([[20, 0]]), sent = [];
    for (const kind of [SEEDS, FRUIT, BANANA, NET, MINE, REAMER]) sent.push(...use(race, kind, 2.2).filter(e => e.type === "throw").map(e => e.thing));
    assert.equal(sent.length, 8);
    for (const thing of sent) {
        const text = write(thing), got = read(text);
        assert.ok(text.length < 60);
        for (const key of Object.keys(got)) assert.equal(got[key], thing[key], key);
        const back = unpack(pack(race.player.craft, { act: GO, food: { thing: { ...thing, age: 7 } } })).food.thing;
        for (const key of ["kind", "id", "lift", "x", "z", "dx", "dz"]) assert.equal(back[key], thing[key], key);
        assert.ok(back.age === 7 && Math.abs(back.span - thing.span) <= 1);
    }
    const good = write(sent[0]).split(",");
    for (const [i, bad] of [[0, 0], [0, 7], [1, 256], [1, -1], [2, -5], [3, 32], [4, 40000], [6, 128], [8, 0], [8, 256], [2, "9e9"], [4, "NaN"], [5, ""]]) assert.equal(read(good.map((v, k) => k === i ? bad : v).join(",")), null, i + " " + bad);
    for (const text of [undefined, null, 7, {}, "", ",", "1,2,3", "1,".repeat(99), "<img src=x>", "__proto__", good.join(", "), good.join(",") + ",1"]) assert.equal(read(text), null);
});

/** Two screens, mine and the one I hear from; and a hand to throw from the other. */
function pair({ start = 1000, tick = 1200 } = {}) {
    const race = new Race(sea, { riders: [0, 1, 2].map(seat => ({ seat, name: "R" + seat, mine: seat === 0 })), tick, start }), [me, friend] = race.racers;
    race.items.crates = [];
    race.items.juicer = null;
    const thing = more => ({ kind: FRUIT, id: 1, born: race.tick, lift: 4, x: Math.round(friend.craft.x * 32) / 32, z: Math.round(friend.craft.z * 32) / 32, dx: Math.round((me.craft.x - friend.craft.x) * 2) / 2, dz: Math.round((me.craft.z - friend.craft.z) * 2) / 2, span: 30, ...more });
    return { race, me, friend, thing, items: race.items };
}

test("whoever is reached decides, and what is late, early or made up does nothing", () => {
    const { race, me, friend, thing, items } = pair();
    items.caught(friend, write(thing()), race.tick);
    assert.equal(items.things.length, 1);
    items.caught(friend, write(thing()), race.tick);
    assert.equal(items.things.length, 1, "heard twice, thrown once");
    let struck = 0;
    for (let i = 0; i < 40; i++) { race.step(REST); struck += hits(race.drain()).length; }
    assert.ok(struck === 1 && me.food.struck.from === 1);
    const none = (what, more, change = () => {}, now) => { const p = pair(); change(p); p.items.caught(p.friend, write(p.thing(more?.(p))), now?.(p) ?? p.race.tick); assert.equal(p.items.things.length, 0, what); };
    none("long over", p => ({ born: p.race.tick - 80 }));
    none("from the future", p => ({ born: p.race.tick + 500 }));
    none("said to be older than the server's word", p => ({ born: p.race.tick }), () => {}, p => p.race.tick - 200);
    none("from across the bay", p => ({ x: p.friend.craft.x + 200 }));
    none("from somebody home", null, p => { p.friend.finish = 60; });
    none("from somebody who is only watching", null, p => { p.friend.loose = true; });
    const before = pair({ start: 2000 });
    before.items.caught(before.friend, write(before.thing()), before.race.tick);
    assert.equal(before.items.things.length, 0, "in the countdown");
    const flood = pair();
    for (let id = 0; id < 200; id++) flood.items.caught(flood.friend, write(flood.thing({ id, kind: id % 2 ? FRUIT : BANANA })), flood.race.tick);
    assert.ok(flood.items.things.length <= 8, "a flood of " + flood.items.things.length);
});

test("whatever a friend's bytes and messages say, the race goes on", () => {
    const rnd = chance(4), some = n => Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256)), { race, friend, me, items } = pair();
    Object.assign(items, kitchen(race.world));
    for (let i = 0; i < 4000; i++) {
        race.step({ ...GO, item: i % 40 === 0 });
        settle(race);
        hear(race, friend, { tick: race.tick, body: some(i % 5 ? 61 : i % 65) });
        items.caught(friend, Array.from({ length: 9 }, () => Math.floor(rnd() * 400 - 40)).join(","), race.tick);
        items.caught(friend, String.fromCharCode(...some(20)), race.tick);
        for (const e of race.drain()) if (e.type === "hit") assert.ok(e.item);
        assert.ok(items.things.length < 40);
        for (const v of [me.craft.x, me.craft.z, me.craft.vx, me.food.held]) assert.ok(Number.isFinite(v));
        assert.ok(me.food.held <= 6 && friend.food.held <= 6);
    }
});

test("eight fight over a bad link with half the messages lost, and every screen tells the same story", () => {
    const all = screens("sunny-side-up", { seed: 3, laps: 1 }), stories = all.map(() => new Map()), thrown = new Set(), seen = all.map(() => new Set()), key = e => [e.racer.seat, e.item, e.by?.seat ?? e.racer.seat, e.id, e.blocked].join(" ");
    together({ screens: all, clocks: [0, 4, -4, 8, -8.5, 2, -6, 8.5], seed: 11, ticks: 60 * 50, spill: 0.5, link: { rtt: 120, jitter: 30, loss: 0.03 }, each() {
        all.forEach((race, i) => {
            for (const e of race.heard ?? []) {
                if (e.type === "hit") { const k = key(e); assert.ok(!stories[i].has(k), "told twice: " + k); stories[i].set(k, race.tick); }
                if (e.type === "throw" && ["banana", "mine", "reamer"].includes(e.item)) { const k = e.racer.seat + " " + e.thing.id + " " + e.thing.born; seen[i].add(k); if (e.racer === race.player) thrown.add(k); }
            }
            race.heard = [];
        });
    } });
    const own = new Set(all.flatMap((race, i) => [...stories[i].keys()].filter(k => k.startsWith(race.player.seat + " "))));
    assert.ok(own.size > 8, own.size + " hits");
    // Those in the last second may still be on their way.
    const late = all[0].tick - 60, settled = [...own].filter(k => stories.some(story => story.get(k) < late));
    for (const [i, story] of stories.entries()) for (const k of settled) assert.ok(story.has(k), "screen " + i + " never heard: " + k);
    for (const [i, list] of seen.entries()) for (const k of thrown) assert.ok(list.has(k) || Number(k.split(" ")[2]) > late, "screen " + i + " never saw " + k);
    // Whoever is a length or two ahead is ahead on every screen.
    const real = all.map(race => race.player.travelled);
    for (const race of all) for (const a of race.racers) for (const b of race.racers) if (real[a.seat] - real[b.seat] > 6) assert.ok(a.travelled > b.travelled, "screen " + race.player.seat + " has " + b.seat + " ahead of " + a.seat);
});

test("hits that nobody could be told of are all told later, and the last one is the last", () => {
    const { race, me, friend, items } = pair(), { race: theirs, me: them, items: his } = pair();
    // He is out of reach while three things get him, the first of them long ago.
    const got = [[BANANA, 1, 7], [MINE, 1, 8], [FRUIT, 1, 9]].map(([kind, from, id], i) => ({ kind, from, id, blocked: false, tick: theirs.tick - 1100 + i * 480 }));
    Object.assign(them.food, { hits: got, struck: got.at(-1) });
    const peel = items.put(1, { kind: BANANA, id: 7, born: race.tick - 1300, x: 0, z: 0, dx: 0, dz: 0, span: 20, lift: 0 });
    for (let i = 0; i < 24; i++) {
        const food = unpack(pack(them.craft, { act: REST, food: his.report(them) })).food;
        items.told(friend, food, theirs.tick);
    }
    assert.equal(friend.food.heard.size, 3);
    assert.equal(friend.food.struck.id, 9);
    assert.ok(!items.things.includes(peel), "the skin he slipped on is used up");
    assert.deepEqual(hits(race.drain()), [], "too long ago to act out");
    assert.equal(me.food.struck, null);
});

test("nothing hits a rider whose screen stood still, or lands late on one who comes back", () => {
    for (const absent of [false, true]) {
        const { race, me, friend, items, thing } = pair();
        race.absent = absent;
        items.caught(friend, write(thing()), race.tick);
        let struck = 0;
        for (let i = 0; i < 40; i++) { race.step(REST); struck += hits(race.drain()).length; }
        assert.equal(struck, absent ? 0 : 1);
        assert.ok(me.food.safe > 0.9);
    }
    const { race, friend, items, thing } = pair();
    items.caught(friend, write(thing()), race.tick);
    race.at(race.tick + 900);
    for (let i = 0; i < 5; i++) race.step(REST);
    assert.deepEqual(hits(race.drain()), []);
    assert.equal(items.things.length, 0);
});

for (const [name, long, stalls, asleep] of [
    ["a line that stalls three seconds one way, and another the other way", 3, [{ who: 0, way: "down" }, { who: 1, way: "up" }], null],
    ["a line that is down for twenty seconds", 20, [{ who: 0, way: "down" }, { who: 0, way: "up" }], null],
    ["a screen that stands still for three seconds", 3, [], { who: 2 }],
    ["a screen that stands still for nine seconds", 9, [], { who: 2 }]
]) test("the food fight through " + name + ": afterwards all agree on who was hit and what floats there", () => {
    const all = screens("sunny-side-up", { count: 4, seed: 8, laps: 3 }), from = 14000, to = from + long * 1000, hits = [];
    let turn = 0;
    together({ screens: all, seed: 12, spill: 0.2, ticks: Math.round(to * 0.06) + 60 * 12, stalls: stalls.map(s => ({ ...s, from, to })), asleep: asleep && { ...asleep, from, to }, each() {
        for (const race of all) {
            const { food } = race.player;
            if (!food.held && !food.using && race.tick % 50 === 0) food.held = 1 + turn++ % 6;
            for (const e of race.heard ?? []) if (e.type === "hit" && e.racer === race.player) hits.push({ race, ...race.player.food.struck });
            race.heard = [];
        }
    } });
    assert.ok(hits.length > 3, hits.length + " hits");
    const settled = all[0].tick - 90, laidThere = race => race.items.things.filter(t => ["banana", "mine"].includes(t.item) && t.born < settled).map(t => [t.from, t.id, t.born].join()).sort();
    for (const { race: victim, kind, from: by, id, tick } of hits) if (tick < settled) for (const race of all) if (race !== victim) {
        const him = race.racers.find(r => r.seat === victim.player.seat);
        assert.ok(him.food.heard.has((kind * 8 + by) * 256 + id), "seat " + race.player.seat + " never heard that " + him.seat + " was hit by " + by + " with " + ITEMS[kind] + ", " + (all[0].tick - tick) + " ticks ago");
        assert.equal(him.food.struck.id, victim.player.food.struck.id, "the last hit on " + him.seat);
    }
    for (const race of all) assert.deepEqual(laidThere(race), laidThere(all[0]), "what floats, for seat " + race.player.seat);
    if (asleep) {
        const ticks = [from, to].map(ms => all[0].tick - Math.round((Math.round(to * 0.06) + 60 * 12) - ms * 0.06));
        for (const { race, tick } of hits) if (race === all[asleep.who]) assert.ok(tick < ticks[0] || tick > ticks[1] - 31, "hit while nobody was looking");
    }
});

test("far behind his friends a hit is short, a push follows it, and his reamer is after the leader", () => {
    const hurt = (behind, catchUp = true) => {
        const [race] = screens("sunny-side-up", { count: 3, seed: 8, catchUp }), { player: p, items } = race;
        while (race.time < 6) race.step(GO);
        race.racers.forEach((r, i) => { r.travelled = i ? 400 - i * 40 : 400 - behind; r.place = i || 3; });
        race.lead = 360;
        Object.assign(p.craft, { spinout: 0, netted: 0, vx: 0, vz: 20 });
        p.shield = false; p.food.safe = 0;
        const plain = race.swift(p), prey = items.prey(p);
        items.hit(p, { kind: REAMER, from: 1, id: 9 }, 0, 1);
        return { kept: p.craft.vz / 20, spin: p.craft.spinout, push: race.swift(p) / plain, prey: race.racers.indexOf(prey) };
    };
    const far = hurt(100), near = hurt(50), alone = hurt(100, false);
    assert.ok(far.kept > 0.6 && far.spin < near.spin && far.push > 1.1, JSON.stringify(far));
    for (const other of [near, alone]) assert.ok(other.kept < 0.3 && Math.abs(other.push - 1) < 1e-9 && other.prey === 2, JSON.stringify(other));
    assert.equal(far.prey, 1, "the one in front");
});

test("the juicer leaves room to go round it on every course", () => {
    for (const id of COURSES) {
        const { juicer, crates } = kitchen(world(id)), solid = world(id).solids.all.filter(l => l.y + l.high > -0.8);
        for (const { x, z, r } of juicer.posts) for (const l of solid) assert.ok(Math.hypot(l.x - x, l.z - z) - l.r - r > 4, id + ", by a foot of the juicer");
        for (const { x, z } of crates) for (const l of solid) assert.ok(Math.hypot(l.x - x, l.z - z) - l.r > 1.5, id + ", by a crate");
    }
});
