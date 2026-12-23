import assert from "node:assert/strict";
import test from "node:test";
import { newCraft, speedOf } from "../../game/zest/sim/craft.js";
import { Race } from "../../game/zest/sim/race.js";
import { hear, settle } from "../../game/zest/net/guests.js";
import { pack } from "../../game/zest/net/wire.js";
import { LINK, REST, chance, screens, share, together, world } from "./zest/fake-link.mjs";

const GO = { ...REST, throttle: 1 };
/** Clocks up to 17 ms apart. */
const CLOCKS = [0, 4, -4, 8, -8.5, 2, -6, 8.5];

/** Off by how much, for whoever is as close as six metres, as drawn; and how often a correction is over a metre. */
function measure(id, { seed, ticks, count = 8, clocks = CLOCKS, link = LINK, laps = 2, from = 120 }) {
    // Nobody can know beforehand that a friend will slip on something, so the food fight has marks of its own.
    const all = screens(id, { seed, laps, count, items: false }), close = [], last = new Map();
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
    return { all, close, half: share(close, 0.95), most: share(close, 0.99), jumps: jumps / (watched / 3600) };
}
/** The marks: 95 in a hundred within half a metre, 99 within three quarters, and four corrections over a metre a minute. */
function passes({ close, half, most, jumps }, enough) {
    assert.ok(close.length > enough, "close together " + close.length + " times");
    assert.ok(half < 0.5 && most < 0.75, "off by " + half.toFixed(2) + " and " + most.toFixed(2));
    assert.ok(jumps <= 4, jumps.toFixed(1) + " jumps a minute");
}

test("eight in a race see each other where they are, over a bad link and with their clocks apart", () => passes(measure("sunny-side-up", { seed: 5, ticks: 60 * 45 }), 2000));

test("they do on the rougher water too", () => passes(measure("sandbox-shoals", { seed: 6, ticks: 60 * 45 }), 2000));

test("lost and shuffled packets are made up for", () => passes(measure("sunny-side-up", { seed: 7, ticks: 60 * 30, link: { rtt: 80, jitter: 40, loss: 0.03, datagrams: true } }), 1000));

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
    "crossing into the side": [[{ right: -9, turn: -Math.PI / 4, speed: 17 }, { along: -3, speed: 12 }], [GO, GO]]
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

test("a friend gone quiet coasts, and shoves nobody until he is heard again", () => {
    const { race, friend, step } = pair();
    hear(race, friend, { tick: 1000, body: pack({ ...friend.craft, vx: 10 }, { act: GO }) });
    step();
    assert.equal(friend.silent, false);
    for (let i = 0; i < 31; i++) step();
    assert.equal(friend.silent, true);
    assert.equal(friend.act.throttle, 0);
    Object.assign(race.player.craft, { x: friend.craft.x + 0.5, z: friend.craft.z, y: friend.craft.y });
    race.bump();
    assert.equal(friend.shoves.length, 0);
    hear(race, friend, { tick: race.tick, body: pack(friend.craft, { act: GO }) });
    assert.equal(friend.silent, false);
});

test("whatever a friend's bytes say, the race goes on", () => {
    let most = 0;
    const rnd = chance(4), race = new Race(world("sunny-side-up"), { riders: [{ seat: 0, mine: true }, { seat: 1 }, { seat: 2 }], tick: 1000, start: 990, lastLap: null });
    for (let i = 0; i < 900; i++) {
        for (const friend of race.racers.slice(1)) hear(race, friend, { tick: race.tick - Math.floor(rnd() * 5), body: Uint8Array.from({ length: Math.floor(rnd() * 65) }, () => Math.floor(rnd() * 256)) });
        race.step(GO);
        settle(race);
        for (const { craft: c, travelled } of race.racers) for (const v of [c.x, c.y, c.z, c.vx, c.vy, c.vz, c.yaw, c.pitch, c.roll, travelled]) assert.ok(Number.isFinite(v));
        most = Math.max(most, Math.hypot(race.player.craft.vx, race.player.craft.vz));
    }
    assert.ok(most < 45, "thrown at " + most);
    assert.ok(race.player.travelled > 60, "he got " + race.player.travelled);
});
