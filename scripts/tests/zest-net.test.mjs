import assert from "node:assert/strict";
import test from "node:test";
import { newCraft, speedOf } from "../../game/zest/sim/craft.js";
import { Race } from "../../game/zest/sim/race.js";
import { TOW } from "../../game/zest/sim/pack.js";
import { GONE, hear, post, read, settle } from "../../game/zest/net/guests.js";
import { Missed } from "../../game/zest/net/missed.js";
import { pack } from "../../game/zest/net/wire.js";
import { LINK, REST, Thumbs, chance, screens, share, together, world } from "./zest/fake-link.mjs";

const GO = { ...REST, throttle: 1 };
/** Clocks up to 17 ms apart. */
const CLOCKS = [0, 4, -4, 8, -8.5, 2, -6, 8.5];

/** Off by how much, for whoever is as close as six metres, as drawn; and how often a correction is over a metre. */
function race(id, { seed, ticks, count = 8, clocks = CLOCKS, link = LINK, laps = 2, from = 120 }) {
    const all = screens(id, { seed, laps, count, catchUp: true }), close = [], last = new Map();
    let jumps = 0, watched = 0;
    together({ screens: all, link, clocks, seed, ticks, each(n) {
        if (n < from) return;
        for (const race of all) {
            const { player } = race;
            if (player.finish !== null) continue;
            watched++;
            for (const guest of race.racers) {
                if (!guest.net) continue;
                const { craft: real } = all[guest.seat].player, away = Math.hypot(real.x - player.craft.x, real.z - player.craft.z), key = player.seat * 8 + guest.seat, { jump } = guest.net;
                if (away < 6) close.push(Math.hypot(guest.shown.x - real.x, guest.shown.z - real.z));
                if (away < 30 && jump.tick !== last.get(key)) { last.set(key, jump.tick); if (!jump.moved && jump.gap > 1) jumps++; }
            }
        }
    } });
    return { close, jumps, watched };
}
/** Several races as one: a single one is off by a few centimetres more or less by chance. */
function measure(id, { seeds, ...how }) {
    const races = seeds.map(seed => race(id, { ...how, seed })), close = races.flatMap(r => r.close), sum = key => races.reduce((n, r) => n + r[key], 0);
    return { close, half: share(close, 0.95), most: share(close, 0.99), jumps: sum("jumps") / (sum("watched") / 3600) };
}
/** The marks: 95 in a hundred within half a metre, 99 within three quarters, and four corrections over a metre a minute. */
function passes({ close, half, most, jumps }, enough) {
    assert.ok(close.length > enough, "close together " + close.length + " times");
    assert.ok(half < 0.5 && most < 0.75, "off by " + half.toFixed(2) + " and " + most.toFixed(2));
    assert.ok(jumps <= 4, jumps.toFixed(1) + " jumps a minute");
}

test("eight in a race see each other where they are, over a bad link and with their clocks apart", () => passes(measure("sunny-side-up", { seeds: [5, 6, 7], ticks: 60 * 45 }), 6000));

test("they do on the rougher water too", () => passes(measure("sandbox-shoals", { seeds: [6, 7, 8], ticks: 60 * 45 }), 6000));

test("lost and shuffled packets are made up for", () => passes(measure("sunny-side-up", { seeds: [1, 2, 3, 4, 5, 6, 7, 8], ticks: 60 * 30, link: { rtt: 80, jitter: 40, loss: 0.03, datagrams: true } }), 8000));

/** Two or more on open water, each on his own screen, with the same ones on a single machine beside them. */
function meeting(places, acts, { seed = 5, link = LINK, clocks = [8.5, -8.5, 0] } = {}) {
    const sea = world("sunny-side-up"), { route } = sea, at = route.at(60), sin = Math.sin(at.yaw), cos = Math.cos(at.yaw);
    const driver = act => ({ taste: { swift: 1 }, steer: () => act });
    const put = race => race.racers.forEach((racer, i) => {
        const { along = 0, right = 0, speed = 18, turn = 0, level = 0 } = places[i], yaw = at.yaw + turn, x = at.x + sin * along - cos * right, z = at.z + cos * along + sin * right;
        Object.assign(racer.craft, newCraft({ x, z, yaw, level, y: sea.surface(x, z, race.clock), vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, throttle: 1 }));
        racer.s = route.nearest(x, z).s;
    });
    const make = mine => {
        const race = new Race(sea, { mode: "free", riders: places.map((_, seat) => ({ seat, name: "R" + seat, mine: seat === mine })), player: driver(acts[mine]), tick: 1000, start: 0 });
        put(race);
        return race;
    };
    const all = places.map((_, i) => make(i)), one = make(0);
    // On one machine nobody is a guest and nothing is late.
    one.racers.forEach((racer, i) => { racer.guest = false; racer.driver = driver(acts[i]); });
    // Whether the two of a pair touched, on each screen and on the one machine.
    const touch = race => race.racers.some((a, i) => race.racers.some((b, j) => i < j && Math.hypot(a.craft.x - b.craft.x, a.craft.z - b.craft.z) < 1.85)), met = new Set();
    together({ screens: all, link, clocks, seed, ticks: 90, each() {
        one.step(REST);
        for (const race of [one, ...all]) if (touch(race)) met.add(race);
    } });
    assert.equal(met.size, all.length + 1, "they met on every screen");
    return { all, gap: i => { const a = all[i].player.craft, b = one.racers[i].craft; return Math.hypot(a.vx - b.vx, a.vz - b.vz); } };
}

const MEETINGS = {
    "from behind, five metres a second faster": [[{ speed: 22, level: 5 }, { along: 7, speed: 17 }], [GO, GO]],
    "side by side, one steers in": [[{}, { right: 4 }], [{ ...GO, steer: 0.35 }, GO]],
    "crossing into the side": [[{ right: -9, turn: -Math.PI / 4, speed: 17 }, { along: -1.5, speed: 12 }], [GO, GO]]
};
for (const [name, [places, acts]] of Object.entries(MEETINGS)) test("two meet, " + name + ": both ends feel what one machine would have decided", () => {
    for (const seed of [1, 2, 3, 4]) {
        const { gap } = meeting(places, acts, { seed });
        for (const i of [0, 1]) assert.ok(gap(i) < 0.5, "rider " + i + " is off by " + gap(i).toFixed(2) + " m/s with seed " + seed);
    }
});

test("three in a heap stay a heap on every screen, and nobody is thrown about", () => {
    for (const seed of [1, 2, 3, 4]) {
        const { all } = meeting([{ right: -2.4 }, {}, { right: 2.4 }], [{ ...GO, steer: 0.3 }, GO, { ...GO, steer: -0.3 }], { seed });
        for (const race of all) for (const guest of race.racers.filter(r => r.guest)) {
            const real = all[guest.seat].player.craft, off = Math.hypot(guest.shown.x - real.x, guest.shown.z - real.z);
            assert.ok(off < 0.75, "seed " + seed + ": " + race.player.seat + " sees " + guest.seat + " " + off.toFixed(2) + " m off");
        }
        for (const { player } of all) assert.ok(speedOf(player.craft) > 12 && speedOf(player.craft) < 24, "at " + speedOf(player.craft));
    }
});

/** Somebody alone with one friend, who says what the test wants. */
function pair() {
    const race = new Race(world("sunny-side-up"), { mode: "free", riders: [{ seat: 0, mine: true }, { seat: 1, name: "Pip" }], tick: 1000, start: 0 }), friend = race.racers[1];
    const step = () => { race.step(REST); settle(race); };
    return { race, friend, step };
}

test("a friend who is put back on the course is there, not sliding there", () => {
    const { race, friend, step } = pair(), at = { ...friend.craft };
    hear(race, friend, { tick: 1000, body: pack(at, { act: REST }) });
    race.drain();
    for (let i = 0; i < 3; i++) step();
    hear(race, friend, { tick: 1002, body: pack({ ...at, x: at.x + 3 }, { act: REST, moved: true }) });
    assert.ok(Math.abs(friend.shown.x - friend.craft.x) < 1e-9);
    assert.ok(race.drain().some(e => e.type === "recover" && e.racer === friend));
    // The same three metres without the word is a correction, and is folded away.
    for (let i = 0; i < 3; i++) step();
    hear(race, friend, { tick: 1005, body: pack(at, { act: REST }) });
    assert.ok(Math.abs(friend.shown.x - friend.craft.x) > 2.5);
    for (let i = 0; i < 18; i++) step();
    assert.ok(Math.abs(friend.shown.x - friend.craft.x) < 0.1);
});

test("old news changes nothing, and news from a fast clock waits for its time", () => {
    const { race, friend, step } = pair(), at = { ...friend.craft }, tell = (tick, x) => hear(race, friend, { tick, body: pack({ ...at, x }, { act: REST }) });
    for (let i = 0; i < 10; i++) step();
    tell(1008, at.x + 1);
    const { x } = friend.craft;
    tell(1006, at.x + 2);
    tell(1008, at.x + 2);
    assert.equal(friend.craft.x, x);
    tell(1012, at.x + 2);
    assert.equal(friend.craft.x, x);
    step(); step();
    assert.ok(Math.abs(friend.craft.x - at.x - 2) < 0.1);
    tell(1e9, at.x + 9);
    for (let i = 0; i < 40; i++) step();
    assert.ok(friend.craft.x < at.x + 3);
});

test("a friend gone quiet rides on along the course, shoves nobody until he is heard again, and is gone in the end", () => {
    const { race, friend, step } = pair(), { route } = race.world, at = route.at(friend.s);
    hear(race, friend, { tick: 1000, body: pack({ ...friend.craft, vx: Math.sin(at.yaw) * 16, vz: Math.cos(at.yaw) * 16 }, { act: GO }) });
    step();
    assert.equal(friend.silent, false);
    const from = friend.travelled;
    let widest = 0;
    for (let i = 0; i < 60 * 5; i++) { step(); widest = Math.max(widest, Math.abs(route.nearest(friend.craft.x, friend.craft.z, friend.s, {}).offset)); }
    assert.equal(friend.silent, true);
    assert.equal(friend.gone, false);
    assert.ok(friend.travelled - from > 5 * 11 && friend.travelled - from < 5 * 20, "he rode " + (friend.travelled - from));
    assert.ok(widest < 9, "off the line by " + widest);
    assert.equal(race.drain().some(e => e.racer === friend && e.type === "wipeout"), false);
    while (race.tick <= 1000 + GONE) step();
    assert.equal(friend.gone, true);
    assert.equal(friend.act.throttle, 0);
    Object.assign(race.player.craft, { x: friend.craft.x + 0.5, z: friend.craft.z, y: friend.craft.y });
    race.bump();
    assert.equal(friend.shoves.length, 0);
    hear(race, friend, { tick: race.tick, body: pack(friend.craft, { act: GO }) });
    assert.equal(friend.silent, false);
});

test("whatever a friend's bytes say, the race goes on", () => {
    let most = 0, got = 0;
    const rnd = chance(4), race = new Race(world("sunny-side-up"), { riders: [{ seat: 0, mine: true }, { seat: 1 }, { seat: 2 }], tick: 1000, start: 990, lastLap: null });
    for (let i = 0; i < 900; i++) {
        for (const friend of race.racers.slice(1)) hear(race, friend, { tick: race.tick - Math.floor(rnd() * 5), body: Uint8Array.from({ length: Math.floor(rnd() * 65) }, () => Math.floor(rnd() * 256)) });
        race.step(GO);
        settle(race);
        for (const { craft: c, travelled } of race.racers) for (const v of [c.x, c.y, c.z, c.vx, c.vy, c.vz, c.yaw, c.pitch, c.roll, travelled]) assert.ok(Number.isFinite(v));
        most = Math.max(most, Math.hypot(race.player.craft.vx, race.player.craft.vz));
        got = Math.max(got, race.player.travelled);
    }
    assert.ok(most < 45, "thrown at " + most);
    assert.ok(got > 60, "he got " + got);
});

/** How a friend looks to somebody while a line has stalled for a while, and after: every other rider's screen, or his own. */
function stall(id, { way, long, rtt = 80, seed = 4 }) {
    const all = screens(id, { count: 4, seed }), from = 10000, to = from + long * 1000, last = new Map(), out = { astray: 0, fastest: 0, shoves: 0, late: 0 };
    const watched = way === "down" ? all[0].racers.filter(r => r.guest).map(guest => [all[0], guest]) : all.slice(1).map(race => [race, race.racers[0]]);
    together({ screens: all, seed, link: { ...LINK, rtt }, ticks: 60 * (15 + long), stalls: [{ who: 0, way, from, to }], each(n) {
        const now = n * 1000 / 60;
        if (now < from) return;
        for (const [race, guest] of watched) {
            const real = all[guest.seat].player.craft, { shown, net } = guest, key = race.player.seat * 8 + guest.seat, was = last.get(key), eye = race.player.craft;
            const off = Math.hypot(shown.x - real.x, shown.z - real.z), near = Math.hypot(shown.x - eye.x, shown.z - eye.z) < 80;
            // He was put back on the course, and that is how it looks.
            if (was && near && !(net.jump.moved && race.tick - net.jump.tick < 2)) out.fastest = Math.max(out.fastest, Math.hypot(shown.x - was.x, shown.z - was.z) * 60);
            last.set(key, { x: shown.x, z: shown.z });
            if (now < to) out.astray = Math.max(out.astray, off);
            if (now > from + 1000 && now < to) out.shoves += guest.shoves.filter(shove => shove.tick === race.tick).length;
            if (now > to && now < to + 4000) out.late = off < 2.5 ? out.late : now - to;
        }
    } });
    return { ...out, all };
}
for (const [id, way, long, rtt] of [["sunny-side-up", "down", 1], ["sunny-side-up", "down", 3], ["cedar-cove", "up", 3], ["cedar-cove", "down", 3, 260], ["sandbox-shoals", "up", 6], ["sunny-side-up", "down", 10]]) test("a line that stalls " + long + " s on its way " + way + " on " + id + (rtt ? ", and is slow besides" : "") + ": friends ride on, and come back without a jump", () => {
    const { astray, fastest, shoves, late } = stall(id, { way, long, rtt });
    assert.ok(astray < 12 + long * 7, "off by " + astray.toFixed(1) + " m while it lasted");
    assert.ok(fastest < 60, "drawn at " + fastest.toFixed(0) + " m/s");
    assert.equal(shoves, 0);
    assert.ok(late < 4000, "still not back after " + late);
});

test("his own ride is the same whatever the line does", t => {
    // But for the pull of a friend's wake, which is wherever his screen has the friend.
    const { most } = TOW;
    TOW.most = 0;
    t.after(() => { TOW.most = most; });
    const ride = stalls => { const all = screens("sunny-side-up", { count: 2, seed: 9 }), path = []; for (const race of all) { race.bump = () => {}; race.player.driver.steer = () => ({ ...GO, steer: Math.sin(race.tick / 90) * 0.4 }); } together({ screens: all, seed: 9, ticks: 60 * 20, stalls, each: () => { const { x, z } = all[0].player.craft; path.push(x, z); } }); return path; };
    assert.deepEqual(ride([{ who: 0, way: "down", from: 5000, to: 12000 }, { who: 0, way: "up", from: 9000, to: 14000 }]), ride([]));
});

test("a heap of packets costs one, and the newest is what counts", () => {
    const { race, friend, step } = pair(), at = { ...friend.craft };
    for (let i = 0; i < 300; i++) step();
    let ticks = 0;
    const carry = race.carry;
    race.carry = function (...args) { ticks++; return carry.apply(race, args); };
    // Ten seconds of them, one lost its way, and one from before.
    for (let tick = 1002; tick <= 1290; tick += 2) post(friend, { tick, body: pack({ ...at, x: at.x + tick / 100 }, { act: REST }) });
    post(friend, { tick: 1100, body: pack(at, { act: REST }) });
    assert.equal(ticks, 0);
    read(race);
    assert.equal(friend.net.tick, 1290);
    assert.ok(ticks <= 10, "played out " + ticks);
    read(race);
    assert.ok(ticks <= 10);
    // One that is ahead of a screen that has a lot to make up for waits until it gets there.
    post(friend, { tick: 1500, body: pack(at, { act: REST }) });
    read(race, 1501);
    while (race.tick < 1500) step();
    assert.equal(friend.net.tick, 1500);
});

test("a machine that stood still makes up for it over a few frames, on the course, and never falls behind for being behind", () => {
    const race = new Race(world("sunny-side-up"), { riders: [{ seat: 0, mine: true }, { seat: 1 }], tick: 1000, start: 1000, lastLap: null });
    let now = 0, cost = 0.25;
    const rider = new Thumbs(0, 3), own = () => rider.steer(race.player, race.world, race.clock);
    const missed = new Missed(() => now), step = race.step;
    race.step = function (...args) { now += cost; return step.apply(race, args); };
    const frame = until => { const from = now, left = missed.run(race, until, own); return { left, took: now - from }; };
    for (let i = 0; i < 400; i++) frame(race.tick + 1);
    // Four seconds. No frame may take much longer than it is given.
    const { travelled } = race.player, until = race.tick + 240;
    let frames = 0, most = 0;
    for (let left = 1; left; frames++) { const done = frame(until); left = done.left; most = Math.max(most, done.took); }
    assert.ok(most < 9 && frames < 10, frames + " frames, the longest " + most);
    assert.ok(race.player.travelled - travelled > 45, "he only came " + (race.player.travelled - travelled));
    assert.ok(Math.abs(race.world.route.nearest(race.player.craft.x, race.player.craft.z, race.player.s, {}).offset) < 12);
    // A machine so slow that a tick takes a third of the time it stands for still keeps up.
    cost = 5;
    let due = race.tick;
    for (let i = 0; i < 300; i++) { const { took } = frame(Math.floor(due)); due += Math.max(16, took + 10) * 60 / 1000; }
    assert.ok(due - race.tick < 15, "behind by " + (due - race.tick));
});

test("old word of seven friends at once is played out over a few frames, whoever waited longest first", () => {
    const race = screens("sunny-side-up")[0], guests = race.racers.filter(r => r.guest);
    let now = 0;
    const missed = new Missed(() => now), { step, carry } = race;
    race.step = function (...args) { now += 0.1; return step.apply(race, args); };
    const frame = () => { const from = now; missed.run(race, race.tick + 1, () => REST); return now - from; };
    for (let i = 0; i < 300; i++) frame();
    // From here on a tick of one friend takes a twentieth of a millisecond, and the line gives up what it held back.
    race.carry = function (...args) { now += 0.05; return carry.apply(race, args); };
    const tick = race.tick - 200;
    for (const [i, friend] of guests.entries()) { friend.net = { ...friend.net, tick: tick - 100 + i, off: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }, act: REST }; post(friend, { tick, body: pack(friend.craft, { act: REST }) }); }
    const heard = () => guests.filter(g => g.net.tick === tick).length;
    let most = frame();
    assert.ok(heard() >= 1 && heard() < 7, heard() + " in the first frame");
    assert.equal(guests[0].net.tick, tick);
    for (let i = 0; i < 7; i++) most = Math.max(most, frame());
    assert.equal(heard(), 7);
    assert.ok(most < 20, "a frame of " + most.toFixed(1));
});
