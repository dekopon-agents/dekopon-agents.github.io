import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { newCraft } from "../../game/zest/sim/craft.js";
import { cleanName } from "../../game/zest/name.js";
import { Clock } from "../../game/zest/net/clock.js";
import { Room } from "../../game/zest/net/room.js";
import { RULES, askTime, heard, pack, packet, report, unpack } from "../../game/zest/net/wire.js";
import { chance } from "./zest/fake-link.mjs";

// The server's own examples, protocol 1. A new copy comes with a new sum.
const text = readFileSync("scripts/tests/zest/examples.json", "utf8"), SUM = "df249af78278d0eee766135a5fa8b341232bd56090f8f59e7e613cf816cb54d7";
const examples = JSON.parse(text);
const bytes = hex => Uint8Array.from(Buffer.from(hex, "hex")), hex = data => Buffer.from(data).toString("hex");
const about = (got, want, by, what) => assert.ok(Math.abs(got - want) <= by, what + ": " + got + ", not " + want);

test("the examples are the ones the server published", () => assert.equal(createHash("sha256").update(text).digest("hex"), SUM));

test("everything the server says is understood", () => {
    for (const { name, text, hex, means } of examples.from_server) {
        if (text) { assert.deepEqual(heard(JSON.stringify(text)), text, name); continue; }
        const got = packet(bytes(hex));
        assert.ok(got, name);
        for (const [key, value] of Object.entries(means)) assert.deepEqual(key === "crafts" ? got.crafts.map(c => ({ seat: c.seat, tick: c.tick, body: Buffer.from(c.body).toString("hex") })) : got[key], value, name);
    }
});

test("what is sent is what the server expects", () => {
    for (const { hex: want, means } of examples.from_browser.filter(e => e.hex)) {
        const sent = means.t0 !== undefined ? askTime(means.t0) : report({ ...means, crafts: means.crafts.map(c => ({ ...c, body: bytes(c.body) })) });
        assert.equal(hex(sent), want);
    }
});

test("a craft reads as the examples say, and packs back to the same bytes", () => {
    for (const { name, hex: raw, means: m } of examples.bodies) {
        const got = unpack(bytes(raw)), { craft: c, act } = got;
        for (const [key, by] of Object.entries({ x: 1 / 64, y: 1 / 512, z: 1 / 64, vx: 1 / 512, vy: 1 / 512, vz: 1 / 512, yaw: 1e-4, pitch: 1 / 160, roll: 1 / 160, spin: 1 / 4096, steer: 1 / 254, throttle: 1 / 510, meter: 1 / 510, air: 0.01, wobble: 0.005 })) about(c[key], m[key], by + 1e-9, name + " " + key);
        for (const key of ["steer", "throttle", "brake"]) about(act[key], m.held[key], 0.04, name + " held " + key);
        assert.equal(c.level, m.level);
        assert.equal(c.trick?.name ?? "none", m.trick);
        if (c.trick) { assert.equal(c.trick.way, m.trick_way); about(c.trick.time, m.trick_time, 0.006, name); }
        about(c.hopRest, m.hop_rest, 0.006, name);
        about(c.down || c.spinout, m.stunned, 0.006, name);
        assert.deepEqual([got.hop, got.boost], [m.hop_tapped, m.boost_tapped]);
        const flags = { hop: act.hop, boost: act.boost, boosting: c.boosting, flying: c.flying, down: c.down > 0, moved: got.moved, shield: got.shield, perched: Boolean(c.perched) };
        assert.deepEqual(Object.keys(flags).filter(key => flags[key]).sort(), [...m.flags].sort());
        const again = pack(c, { act, moved: got.moved, shield: got.shield, hop: got.hop ?? undefined, boost: got.boost ?? undefined });
        assert.equal(hex(again.subarray(0, 31)), raw, name);
    }
});

test("a landing and how far he has come go along with the craft", () => {
    const c = { ...newCraft({ x: 100, z: -300 }), plunge: 0.8, hard: 1.1, deep: 0.42, grade: 0.6, tip: -2.5, rock: 1.25, leant: 0.4, waiting: true };
    const got = unpack(pack(c, { act: { steer: 0, throttle: 1, brake: 0, hop: false, boost: false }, travelled: 2710.4 }));
    for (const [key, by] of Object.entries({ plunge: 0.01, hard: 0.01, deep: 0.01, grade: 0.01, tip: 0.04, rock: 0.02, leant: 0.01 })) about(got.craft[key], c[key], by, key);
    assert.equal(got.craft.waiting, true);
    assert.equal(got.travelled, 2710);
});

test("no bytes and no message can break the game", () => {
    const rnd = chance(9), some = n => Uint8Array.from({ length: n }, () => Math.floor(rnd() * 256));
    for (let i = 0; i < 30000; i++) {
        const { craft: c, act, travelled } = unpack(some(i % 65));
        for (const [key, value] of Object.entries(c)) if (typeof value === "number") assert.ok(Number.isFinite(value) && Math.abs(value) < 1100, key + " " + value);
        assert.ok(c.level <= 5 && c.meter <= 1 && Math.abs(act.steer) <= 1 && act.throttle <= 1 && (travelled === null || Math.abs(travelled) < 40000));
        const got = packet(some(i % 90));
        if (got?.crafts) for (const craft of got.crafts) assert.ok(craft.seat < 8 && craft.body.length <= 64);
        const own = some(4 + i % 80);
        own[0] = 2;
        packet(own);
    }
    for (const raw of ["", "null", "7", "[]", "{}", '{"t":"room"}', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"kit","seat":9,"kit":"{}"}', '{"t":"kit","seat":1,"kit":{}}', "{".repeat(500)]) assert.equal(heard(raw), null, raw);
    // One thing wrong anywhere in what the server says of the room, and it is not used.
    const room = examples.from_server.find(e => e.name === "last lap").text;
    for (const spoil of [r => { r.players[0].seat = 8; }, r => { r.race.start = -1; }, r => { r.setup.course = "../../x"; }, r => { r.race.riders = {}; }, r => { r.players = Array(9).fill(r.players[0]); }, r => { r.now = 1e12; }, r => { r.race.last_lap = "soon"; }]) {
        const bad = structuredClone(room);
        spoil(bad);
        assert.equal(heard(JSON.stringify(bad)), null, String(spoil));
    }
});

test("a name is short, seen, and only ever a name", () => {
    assert.equal(cleanName("  Big \n Juice "), "Big Juice");
    assert.equal(cleanName("a" + String.fromCodePoint(0x202e) + "b" + String.fromCodePoint(0x200b) + "c"), "abc");
    assert.equal(cleanName("12345678901234567890").length, 16);
    assert.equal(cleanName("<b>hi</b>"), "<b>hi</b>");
    assert.equal([...cleanName("🍊".repeat(30))].length, 16);
    for (const empty of [undefined, null, "", String.fromCodePoint(0x200b)]) assert.equal(cleanName(empty), "");
});

test("the clock believes the quickest answer, creeps in a race and forgives a sleep", () => {
    const rnd = chance(3), clock = new Clock(), wrong = 123456.7;
    let now = 0;
    const ask = slow => { const out = 35 + rnd() * slow, back = 35 + rnd() * slow; clock.heard(now, now + out + wrong, now + out + back); now += 200; };
    for (let i = 0; i < 11; i++) ask(40);
    clock.ease(1000, false);
    about(clock.offset, wrong, 12, "offset");
    // One answer that took a second the wrong way round changes nothing.
    const before = clock.goal;
    clock.heard(now, now + 1000 + wrong, now + 1035);
    assert.equal(clock.goal, before);
    // Off by 40 ms in a race: a few a second, never a jump.
    clock.answers = [];
    clock.heard(now, now + wrong + 40, now);
    let was = clock.offset, most = 0;
    for (let i = 0; i < 600; i++) { clock.ease(1000 / 60, true); most = Math.max(most, Math.abs(clock.offset - was)); was = clock.offset; }
    assert.ok(most < 0.1, "a frame moved it " + most);
    // The machine slept for a minute.
    clock.answers = [];
    clock.heard(now, now + wrong + 60000, now);
    clock.ease(16, true);
    about(clock.offset, wrong + 60000, 1, "after a sleep");
});

/** A line to a server that is played by the test, on a clock that is moved by hand. */
function desk() {
    const jobs = [], sockets = [], told = [];
    const at = { now: 1000, sockets, told, last: () => sockets.at(-1), said: () => sockets.at(-1).out.filter(m => typeof m === "string").map(m => JSON.parse(m)) };
    at.pass = ms => {
        const until = at.now + ms;
        for (;;) {
            const next = jobs.filter(j => j.at <= until).sort((a, b) => a.at - b.at)[0];
            if (!next) break;
            jobs.splice(jobs.indexOf(next), 1);
            at.now = next.at;
            next.work();
        }
        at.now = until;
    };
    at.room = new Room({
        url: "ws://x", now: () => at.now, later: (work, ms) => { jobs.push({ at: at.now + ms, work }); }, tell: (what, ...rest) => told.push([what, ...rest]),
        open: () => { const socket = { out: [], bufferedAmount: 0, send: m => socket.out.push(m), close: () => { socket.closed = true; } }; sockets.push(socket); return socket; }
    });
    at.hear = message => at.last().onmessage({ data: message instanceof Uint8Array ? message.slice().buffer : typeof message === "string" ? message : JSON.stringify(message) });
    at.welcome = more => { at.last().onopen(); at.hear({ ...examples.from_server[0].text, ...more }); at.hear(examples.from_server.find(e => e.name === "lobby").text); };
    return at;
}
const HELLO = { name: "Pip", kit: "{}", setup: { course: "cedar-cove", laps: 2, catch_up: true } };

test("coming in: hello, a seat, the time, and the craft of this world only", () => {
    const d = desk(), { room } = d;
    room.join(HELLO);
    d.welcome({ seat: 1 });
    assert.deepEqual(d.said()[0], { t: "hello", v: 1, rules: RULES, name: "Pip", kit: "{}", room: null, token: null, setup: HELLO.setup });
    assert.deepEqual(d.told.map(([what]) => what), ["in", "room"]);
    assert.equal(room.me.name, "Pip");
    assert.equal(room.hosting, false);
    about(room.tick, 90, 1, "until it is measured");
    d.pass(1500);
    assert.equal(d.last().out.filter(m => m.length === 9 && m[0] === 1).length, 10);
    const craft = report({ world: 1, ack: 7, crafts: [{ seat: 0, tick: 95, body: new Uint8Array(31) }, { seat: 1, tick: 95, body: new Uint8Array(31) }] });
    d.hear(craft);
    assert.deepEqual(d.told.at(-1)[1].map(c => c.seat), [0]);
    const { length } = d.told;
    d.hear(report({ world: 2, ack: 8, crafts: [{ seat: 0, tick: 99, body: new Uint8Array(31) }] }));
    d.hear("nonsense");
    d.hear(Uint8Array.of(9, 9, 9));
    assert.equal(d.told.length, length);
    // Both packets are answered for, and nothing is added to a queue.
    room.send(null);
    assert.equal(hex(d.last().out.at(-1)), "02010800");
    const sent = d.last().out.length;
    d.last().bufferedAmount = 50;
    room.send(null);
    assert.equal(d.last().out.length, sent);
});

test("a dropped line comes back to the same seat after one, two and four seconds, and gives up in the end", () => {
    const d = desk(), { room } = d;
    room.join(HELLO);
    d.welcome({ seat: 1 });
    const { code, token } = room, gaps = [];
    for (let i = 0; i < 3; i++) {
        const { length } = d.sockets, from = d.now;
        d.last().onclose();
        assert.equal(room.stage, "lost");
        while (d.sockets.length === length) d.pass(50);
        gaps.push(Math.round((d.now - from) / 1000));
    }
    assert.deepEqual(gaps, [1, 2, 4]);
    // The old line has nothing more to say.
    const { length } = d.told;
    d.sockets[0].onmessage({ data: JSON.stringify(examples.from_server[0].text) });
    d.sockets[0].onclose();
    assert.equal(d.told.length, length);
    d.welcome({ seat: 1 });
    assert.deepEqual([d.said()[0].room, d.said()[0].token, d.said()[0].setup], [code, token, undefined]);
    assert.equal(room.in, true);
    // Nothing at all for a while is a drop too, though the socket never said so.
    d.pass(12000);
    assert.notEqual(room.stage, "in");
    for (let i = 0; i < 40 && room.stage !== "out"; i++) { d.last().onclose(); d.pass(8000); }
    assert.deepEqual(d.told.at(-1), ["out", "lost"]);
});

test("no server is said once, and a goodbye is the end of it", () => {
    const nobody = desk();
    nobody.room.join(HELLO);
    nobody.last().onclose();
    nobody.pass(60000);
    assert.deepEqual(nobody.told, [["out", "unreachable"]]);
    assert.equal(nobody.sockets.length, 1);
    for (const why of ["elsewhere", "full", "no_room", "old_page", "restart"]) {
        const d = desk();
        d.room.join({ ...HELLO, code: "K7M2QX" });
        d.last().onopen();
        d.hear({ t: "bye", why });
        d.last().onclose();
        d.pass(60000);
        assert.deepEqual(d.told, [["out", why]]);
        assert.equal(d.sockets.length, 1);
    }
});
