import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { newCraft } from "../../game/zest/sim/craft.js";
import { cleanName } from "../../game/zest/name.js";
import { Clock } from "../../game/zest/net/clock.js";
import { Room, switched } from "../../game/zest/net/room.js";
import { readOptions, writeOptions } from "../../game/zest/net/options.js";
import { RULES, askTime, heard, pack, packet, report, unpack } from "../../game/zest/net/wire.js";
import { chance } from "./zest/fake-link.mjs";

// The server's own examples, protocol 1. A new copy comes with a new sum.
const text = readFileSync("scripts/tests/zest/examples.json", "utf8"), SUM = "180a3f53e02d286ec5cf2a048f1478ed2186e53b7cc2cc0037d3dbd71466e4a7";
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
        assert.equal(c.trick?.name ?? "none", m.trick);
        if (c.trick) { assert.equal(c.trick.way, m.trick_way); about(c.trick.time, m.trick_time, 0.006, name); }
        about(c.hopRest, m.hop_rest, 0.006, name);
        about(c.down || c.spinout, m.stunned, 0.006, name);
        assert.deepEqual([got.hop, got.boost], [m.hop_tapped, m.boost_tapped]);
        const flags = { hop: act.hop, boost: act.boost, boosting: c.boosting, flying: c.flying, down: c.down > 0, moved: got.moved, perched: Boolean(c.perched) };
        assert.deepEqual(Object.keys(flags).filter(key => flags[key]).sort(), m.flags.filter(flag => flag !== "shield").sort());
        const again = pack(c, { act, moved: got.moved, hop: got.hop ?? undefined, boost: got.boost ?? undefined });
        // Bits 6 and 8 to 10 of the flags once held a shield and a level, and are left empty now.
        const want = bytes(raw);
        want[22] &= ~64;
        want[23] &= ~7;
        assert.equal(hex(again.subarray(0, 31)), hex(want), name);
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
        assert.ok(c.meter <= 1 && Math.abs(act.steer) <= 1 && act.throttle <= 1 && (travelled === null || Math.abs(travelled) < 40000));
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
    clock.heard(now, now + wrong + 40, now);
    let was = clock.offset, most = 0;
    for (let i = 0; i < 600; i++) { clock.ease(1000 / 60, true); most = Math.max(most, Math.abs(clock.offset - was)); was = clock.offset; }
    assert.ok(most < 0.1, "a frame moved it " + most);
    // The machine slept for a minute.
    clock.heard(now, now + wrong + 60000, now);
    clock.ease(16, true);
    about(clock.offset, wrong + 60000, 1, "after a sleep");
});

test("the clock holds through a line that stalls, for whoever comes back to the page then too", () => {
    for (const way of ["up", "down"]) for (const long of [1, 3, 5, 10, 20]) for (const woken of [null, 500, long * 1000 - 200]) {
        const clock = new Clock(), wrong = 50000, from = 30000, to = from + long * 1000, jobs = [];
        let now = 0, most = -Infinity, off = 0, stood = 0;
        const through = (at, this_way) => at + 50 > from && at + 50 < to && this_way === way ? to : at + 50;
        const ask = () => { const sent = now, there = through(sent, "up"), back = through(there, "down"); jobs.push([back, () => clock.heard(sent, there + wrong, back)]); };
        for (let i = 0; i < 10; i++) jobs.push([i * 120, ask]);
        for (let at = 3200; at < 80000; at += 2000) jobs.push([at, ask]);
        if (woken !== null) for (let i = 0; i < 4; i++) jobs.push([from + woken + i * 60, ask]);
        for (; now < 80000; now += 1000 / 60) {
            for (const job of jobs.filter(([at]) => at <= now)) { jobs.splice(jobs.indexOf(job), 1); job[1](); }
            if (!clock.known) continue;
            clock.ease(1000 / 60, true);
            off = Math.max(off, Math.abs(clock.offset - wrong));
            const at = clock.at(now);
            if (at < most) stood++;
            most = Math.max(most, at);
        }
        assert.ok(off < 5 && !stood, way + " " + long + " s: off by " + off + ", stood for " + stood + " frames");
    }
});

test("a clock that was first set by a slow answer is put right without him standing still", () => {
    const clock = new Clock();
    // Three seconds on the way there, none on the way back: a second and a half ahead.
    clock.heard(0, 3000 + 50000, 3050);
    let most = clock.at(3050), stood = 0;
    clock.heard(4000, 4040 + 50000, 4080);
    for (let now = 4080; now < 64000; now += 1000 / 60) { clock.ease(1000 / 60, true); if (clock.at(now) < most) stood++; most = Math.max(most, clock.at(now)); }
    assert.equal(stood, 0);
    about(clock.offset, 50000, 5, "after a minute");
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
    // Whoever looks at the page again doesn't want to wait for the next try.
    d.last().onclose();
    d.pass(100);
    room.wake(true);
    assert.equal(d.sockets.length, 5);
    d.welcome({ seat: 1 });
    d.pass(1000);
    assert.equal(d.sockets.length, 5);
    // Nothing at all for a while is a drop too, though the socket never said so.
    d.pass(12000);
    assert.notEqual(room.stage, "in");
    for (let i = 0; i < 40 && room.stage !== "out"; i++) { d.last().onclose(); d.pass(8000); }
    assert.deepEqual(d.told.at(-1), ["out", "lost"]);
});

test("he goes on trying for longer than the server keeps his seat", () => {
    const d = desk(), { room } = d;
    room.join(HELLO);
    d.welcome({ seat: 1 });
    const from = d.now;
    let last = from, seen = d.sockets.length;
    d.last().onclose();
    while (room.stage !== "out") {
        d.pass(100);
        if (d.sockets.length > seen) { seen = d.sockets.length; last = d.now; d.last().onclose(); }
    }
    assert.ok(last - from > 65000, "the last try came after " + (last - from));
});

test("no server is said once, after three tries, and a goodbye is the end of it", () => {
    const nobody = desk();
    nobody.room.join(HELLO);
    for (const wait of [1000, 2000, 60000]) { assert.deepEqual(nobody.told, []); nobody.last().onclose(); nobody.pass(wait); }
    assert.deepEqual(nobody.told, [["out", "unreachable"]]);
    assert.equal(nobody.sockets.length, 3);
    // The second try will do.
    const lucky = desk();
    lucky.room.join(HELLO);
    lucky.last().onclose();
    lucky.pass(1000);
    lucky.welcome({ seat: 1 });
    assert.deepEqual(lucky.told.map(([what]) => what), ["in", "room"]);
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

const named = name => structuredClone(examples.from_server.find(e => e.name === name).text);
/** A race with me in seat 1, on a server that knows how to switch, unless more says otherwise. */
function riding({ more = "", ...state } = {}) {
    const d = desk(), on = named("last lap");
    d.room.join(HELLO);
    d.welcome({ seat: 1 });
    d.hear({ ...on, host: 1, anyone: false, closing: false, setup: { ...on.setup, more }, ...state });
    return d;
}

test("only the host can call a race off, on a server that knows how, and only once for each world", () => {
    const { room, said } = riding({ more: '{"night":true}' });
    assert.equal(room.switch({ course: "cedar-cove" }), true);
    assert.deepEqual(said().at(-1), { t: "switch", world: 2, course: "cedar-cove", laps: 2, catch_up: true, more: '{"night":true}' });
    // The host being away lets anybody start a race, but nobody else stop one.
    for (const state of [{ host: 0 }, { host: 0, anyone: true }, { closing: true }]) assert.equal(riding(state).room.switching, false, JSON.stringify(state));
    assert.equal(riding({ host: 0, anyone: true, phase: "loading", race: null }).room.switching, true);
    assert.equal(riding({ host: 0, phase: "loading", race: null }).room.switching, false);
    // The line is down.
    const down = riding();
    down.last().onclose();
    assert.equal(down.room.switch({ course: "cedar-cove" }), false);
});

test("a switch that crossed with the start of the race is said again, once", () => {
    const off = named("called off for another course"), on = { ...named("last lap"), host: 1, anyone: false, closing: false }, d = riding({ ...off, host: 1 }), switches = () => d.said().filter(m => m.t === "switch").map(m => [m.world, m.course]);
    d.room.switch({ course: "sunset-zest" });
    d.hear({ ...on, world: 4 });
    assert.deepEqual(switches(), [[3, "sunset-zest"], [4, "sunset-zest"]]);
    // It was heard this time, and what follows is nobody's business.
    d.hear({ ...off, host: 1, world: 5 });
    d.hear({ ...on, world: 6 });
    assert.equal(switches().length, 2);
    // Two taps on the race before: only the first of them counts.
    const two = riding();
    for (const course of ["cedar-cove", "sunset-zest"]) two.room.switch({ course });
    two.hear({ ...off, host: 1 });
    two.hear({ ...on, world: 4 });
    assert.equal(two.said().filter(m => m.t === "switch").length, 2);
});

test("a server from before is never sent what it would hang up on", () => {
    const on = named("last lap"), d = riding(), old = ({ more, ...rest }) => rest, { length } = d.said();
    d.hear({ ...on, host: 1, closing: false, setup: old(on.setup), race: old(on.race) });
    assert.equal(d.room.state.setup.more, undefined);
    assert.equal(d.room.hosting, true);
    assert.equal(d.room.switching, false);
    assert.equal(d.room.switch({ course: "cedar-cove" }), false);
    assert.equal(d.room.item("{}"), false);
    assert.equal(d.said().length, length);
});

test("something thrown goes to a race that is on, from a rider in it, if it fits", () => {
    const d = riding(), { room } = d;
    assert.equal(room.item('{"throw":"tomato"}'), true);
    assert.deepEqual(d.said().at(-1), { t: "item", world: 2, body: '{"throw":"tomato"}' });
    const { length } = d.said();
    // Too long, too long in bytes, half a character, and characters that aren't text.
    for (const body of ["x".repeat(201), "é".repeat(101), String.fromCharCode(0xd800), "a\nb", "a" + String.fromCharCode(0x85)]) assert.equal(room.item(body), false);
    assert.equal(d.said().length, length);
    assert.equal(room.item("é".repeat(100)), true);
    const { race } = room.state;
    for (const state of [{ phase: "loading", race: null }, { phase: "lobby", race: { ...race, over: true } }, { race: { ...race, riders: race.riders.slice(0, 1) } }]) assert.equal(riding(state).room.item("{}"), false);
    d.hear(named("item"));
    assert.deepEqual(d.told.at(-1), ["item", named("item")]);
    // Back from a drop, and the room hasn't said how it is.
    d.last().onclose();
    d.pass(1000);
    d.last().onopen();
    d.hear({ ...examples.from_server[0].text, seat: 1 });
    const known = d.told.length;
    for (const early of ["item", "emote", "duck"]) d.hear(examples.from_server.find(e => e.text?.t === early).text);
    assert.equal(d.told.length, known);
    for (const spoil of [{ seat: 8 }, { body: {} }, { body: "x".repeat(201) }, { now: -1 }]) assert.equal(heard(JSON.stringify({ ...named("item"), ...spoil })), null);
});

test("a course that changes under everybody is told apart from a race that starts or ends", () => {
    const on = { ...named("last lap"), anyone: false }, off = named("called off for another course"), over = named("results with a dead heat"), lobby = named("lobby");
    const who = (before, now) => { const found = switched(before, now); return found && (found.who?.name ?? "somebody"); };
    assert.equal(who(on, off), "Deke");
    // During a race it was the host, whoever else may do his jobs.
    assert.equal(who({ ...on, anyone: true }, { ...off, anyone: true }), "Deke");
    // Again before the first has loaded.
    const again = { ...off, setup: { ...off.setup, course: "sunset-zest" } };
    assert.equal(who(off, again), "Deke");
    assert.equal(who(off, { ...again, anyone: true }), "somebody");
    // Nothing to load: the next race is there at once.
    const next = { ...on, world: 4, race: { ...on.race, race: 2 } };
    assert.equal(who(on, next), "Deke");
    assert.deepEqual([switched(on, next).again, switched(on, off).again], [true, false]);
    // Whoever did it has left since.
    assert.equal(who(on, { ...off, host: 5 }), "somebody");
    for (const [before, now] of [[undefined, off], [null, on], [lobby, on], [on, on], [on, over], [over, { ...off, race: over.race }], [over, on], [lobby, off], [off, { ...on, world: 4 }], [off, { ...off, load: 5 }]]) assert.equal(switched(before, now), null);
});

test("options survive the trip, and nothing sent as options can do more than turn one on or off", () => {
    const usual = { night: false, botanical: false, items: true, glassy: false, big: false };
    assert.equal(writeOptions(usual), "");
    for (const night of [true, false]) for (const botanical of [true, false]) for (const items of [true, false]) for (const [glassy, big] of [[false, false], [true, false], [false, true]]) {
        const options = { night, botanical, items, glassy, big }, text = writeOptions(options);
        assert.deepEqual(readOptions(text), options);
        assert.ok(text.length <= 256);
        // The same choice is always the same text, or the server would have everybody load again.
        assert.equal(writeOptions({ big, glassy, items, botanical, night, else: 1 }), text);
    }
    for (const more of [undefined, null, "", "{", "null", "7", '"night"', "[]", "[true]", "{}", '{"night":1,"items":"no","botanical":null}', '{"__proto__":{"night":true}}', '{"constructor":true}', "[".repeat(256), 7, {}]) assert.deepEqual(readOptions(more), usual, String(more));
    assert.deepEqual(readOptions('{"night":true,"fog":true,"items":{}}'), { ...usual, night: true });
});
