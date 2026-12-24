// What goes over the wire between friends, as the server's PROTOCOL.md has it. Everything that arrives is checked here:
// whatever doesn't fit comes out as null, and nothing in this file throws.
import { LEVELS, newCraft } from "../sim/craft.js";
import { LONG_AGO } from "../sim/items.js";
import { SEATS } from "../sim/race.js";
import { TRICKS, turned } from "../sim/tricks.js";
import { cleanName } from "../name.js";

export const VERSION = 1;
/** Goes up whenever two pages would disagree about a craft, a course or a body. Only equal ones race each other. */
export const RULES = 3;
export const TICKS = 60;
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const whole = (v, low, high) => Number.isInteger(v) && v >= low && v <= high;
const tick = v => whole(v, 0, 0xffffffff);
const maybe = check => v => v === null || check(v);
const missing = check => v => v === undefined || check(v);
const flag = v => typeof v === "boolean";
const seat = v => whole(v, 0, SEATS - 1);
const text = most => v => typeof v === "string" && v.length <= most;
const id = v => typeof v === "string" && /^[a-z0-9-]{1,32}$/.test(v);
const score = v => whole(v, 0, 1e6);
const number = v => Number.isFinite(v);
const each = (check, most) => v => Array.isArray(v) && v.length <= most && v.every(check);
/** An object with at least these, each passing its check. */
const like = checks => v => Boolean(v) && typeof v === "object" && Object.entries(checks).every(([key, check]) => check(v[key]));

// Servers before 0.2.0 have no more.
const setup = { course: id, laps: v => whole(v, 1, 9), catch_up: flag, more: missing(text(256)) };
const TELLS = {
    welcome: like({ v: number, code: v => typeof v === "string" && /^[A-Z0-9]{6}$/.test(v), seat, token: text(64), now: tick, away: tick, progress: maybe(like({ world: tick, lap: v => whole(v, 0, 9), at: number, keep: text(512) })) }),
    room: like({
        world: tick, now: tick, phase: v => ["lobby", "loading", "race"].includes(v), host: seat, anyone: flag, closing: flag, setup: like(setup), load: tick, again: maybe(tick),
        players: each(like({ seat, name: text(64), rules: tick, ready: flag, loaded: flag, away: flag, points: score }), SEATS),
        race: maybe(like({ race: tick, ...setup, start: tick, last_lap: maybe(tick), ends: maybe(tick), over: flag, riders: each(like({ seat, name: text(64), finish: maybe(tick), place: maybe(v => whole(v, 1, SEATS)), points: score }), SEATS) }))
    }),
    kit: like({ seat, kit: text(1024) }),
    emote: like({ now: tick, seat, id }),
    duck: like({ now: tick, from: seat, to: seat }),
    item: like({ now: tick, seat, body: text(200) }),
    bye: like({ why: text(32) })
};

/** A text message from the server, or null. */
export function heard(message) {
    let told;
    try { told = JSON.parse(message); } catch { return null; }
    if (!Object.hasOwn(TELLS, told?.t ?? "") || !TELLS[told.t](told)) return null;
    for (const list of [told.players, told.race?.riders]) for (const one of list ?? []) one.name = cleanName(one.name) || "Friend";
    return told;
}

export const askTime = t0 => {
    const out = new DataView(new ArrayBuffer(9));
    out.setUint8(0, 1);
    out.setFloat64(1, t0, true);
    return new Uint8Array(out.buffer);
};

/** A binary message from the server: { t0, room } for the time, { world, number, crafts } for the others, or null. */
export function packet(bytes) {
    const from = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), long = bytes.byteLength;
    if (!long) return null;
    if (bytes[0] === 1) return long === 13 ? { t0: from.getFloat64(1, true), room: from.getUint32(9, true) } : null;
    if (bytes[0] !== 2 || long < 4) return null;
    const crafts = [];
    let at = 4;
    while (at < long) {
        if (at + 6 > long || crafts.length === SEATS) return null;
        const body = at + 6, size = bytes[at + 1];
        if (size > 64 || body + size > long || bytes[at] >= SEATS) return null;
        crafts.push({ seat: bytes[at], tick: from.getUint32(at + 2, true), body: bytes.subarray(body, body + size) });
        at = body + size;
    }
    return { world: bytes[1], number: from.getUint16(2, true), crafts };
}

/** My craft for the server, or with none just word that I am listening. */
export function report({ world, ack, crafts = [] }) {
    const bytes = new Uint8Array(4 + crafts.reduce((sum, { body }) => sum + 6 + body.length, 0)), to = new DataView(bytes.buffer);
    to.setUint8(0, 2);
    to.setUint8(1, world & 255);
    to.setUint16(2, ack, true);
    let at = 4;
    for (const { seat, tick, body } of crafts) {
        to.setUint8(at, seat);
        to.setUint8(at + 1, body.length);
        to.setUint32(at + 2, tick, true);
        bytes.set(body, at + 6);
        at += 6 + body.length;
    }
    return bytes;
}

/** The body's fields that are a number and nothing more: where, how it is stored, and how many of its steps make one. */
const PLAIN = [
    ["x", 0, "Int16", 32], ["y", 2, "Int16", 256], ["z", 4, "Int16", 32], ["vx", 6, "Int16", 256], ["vy", 8, "Int16", 256], ["vz", 10, "Int16", 256],
    ["pitch", 14, "Int8", 80], ["roll", 15, "Int8", 80], ["spin", 16, "Int16", 2048], ["steer", 18, "Int8", 127], ["throttle", 19, "Uint8", 255], ["meter", 24, "Uint8", 255],
    ["air", 25, "Uint8", 50], ["wobble", 27, "Uint8", 100], ["hopRest", 29, "Uint8", 100],
    // The landing he is still in the water from.
    ["plunge", 31, "Uint8", 255], ["hard", 32, "Uint8", 180], ["deep", 33, "Uint8", 250], ["grade", 34, "Uint8", 255], ["tip", 35, "Int8", 16], ["rock", 36, "Int8", 32], ["leant", 37, "Uint8", 200],
    ["cough", 40, "Uint8", 100], ["netted", 43, "Uint8", 100]
];
const FASTEST = 45;
const RANGE = { Int8: [-128, 127], Uint8: [0, 255], Int16: [-32768, 32767] };
const HOP = 1, BOOST = 2, BOOSTING = 4, FLYING = 8, DOWN = 16, MOVED = 32, SHIELD = 64, PERCHED = 128, BACKWARD = 1 << 14, WAITING = 1 << 15;
const NAMES = [null, "leaf-spin", "peel-flip", "cedar-roll", "mustache-twirl"];
const BODY = 61, NEVER = 15, NONE = 255;

/**
 * A craft as bytes. act is what is held; moved says he has just been put somewhere; taps are ticks since hop and boost
 * last went down; travelled is whole metres since the start; food is what he has to do with the food fight, as Items.report has it.
 */
export function pack(c, { act, moved = false, shield = false, hop = Infinity, boost = Infinity, travelled = 0, food = null }) {
    const out = new DataView(new ArrayBuffer(BODY)), put = (at, type, v) => out["set" + type](at, clamp(Math.round(v) || 0, ...RANGE[type]), true);
    for (const [key, at, type, steps] of PLAIN) put(at, type, c[key] * steps);
    out.setUint16(12, Math.round(c.yaw / TAU * 65536) & 0xffff, true);
    put(20, "Int8", act.steer * 127);
    out.setUint8(21, clamp(Math.round(act.throttle * 15), 0, 15) | clamp(Math.round(act.brake * 15), 0, 15) << 4);
    const trick = Math.max(0, NAMES.indexOf(c.trick?.name ?? null)), on = (yes, bit) => yes ? bit : 0;
    out.setUint16(22, on(act.hop, HOP) | on(act.boost, BOOST) | on(c.boosting, BOOSTING) | on(c.flying, FLYING) | on(c.down > 0, DOWN) | on(moved, MOVED) | on(shield, SHIELD) | on(c.perched, PERCHED)
        | clamp(c.level, 0, LEVELS) << 8 | trick << 11 | on(c.trick?.way < 0, BACKWARD) | on(c.waiting, WAITING), true);
    put(26, "Uint8", (c.down > 0 ? c.down : c.spinout) * 100);
    put(28, "Uint8", (c.trick?.time ?? 0) * 100);
    out.setUint8(30, Math.min(NEVER, hop) | Math.min(NEVER, boost) << 4);
    put(38, "Int16", travelled);
    const { held = 0, using = 0, used = 0, struck, crate, lever, thing } = food ?? {}, since = (at, age, ticks) => out.setUint8(at, (age ?? Infinity) / ticks < NONE ? Math.round(age / ticks) : NONE);
    out.setUint8(41, held & 7 | (using & 7) << 3 | on(struck?.blocked, 64));
    put(42, "Uint8", used * 50);
    out.setUint8(44, (struck?.kind ?? 0) & 7 | ((struck?.from ?? 0) & 7) << 3);
    put(45, "Uint8", struck?.id ?? 0);
    since(46, struck && Math.min(LONG_AGO, struck.age), 2);
    put(47, "Uint8", crate?.id ?? NONE);
    since(48, crate?.age, 4);
    since(49, lever, 8);
    if (thing) {
        out.setUint8(50, thing.kind & 7 | clamp(Math.round(thing.lift), 0, 31) << 3);
        put(51, "Uint8", thing.id);
        out.setUint16(52, clamp(thing.age, 0, 65535), true);
        put(54, "Int16", thing.x * 32); put(56, "Int16", thing.z * 32);
        put(58, "Int8", thing.dx * 2); put(59, "Int8", thing.dz * 2);
        put(60, "Uint8", thing.span / 2);
    }
    return new Uint8Array(out.buffer);
}

/** The food fight's part of a body, or null when it has none. */
function foodOf(bytes, from) {
    if (bytes.byteLength < BODY) return null;
    const hit = bytes[44] & 7, kind = bytes[50] & 7, told = (at, ticks) => bytes[at] === NONE ? null : bytes[at] * ticks, item = v => v < 7 ? v : 0;
    return {
        held: item(bytes[41] & 7), using: item(bytes[41] >> 3 & 7), used: bytes[42] / 50,
        struck: hit && bytes[46] !== NONE ? { kind: hit, from: bytes[44] >> 3 & 7, id: bytes[45], age: bytes[46] * 2, blocked: Boolean(bytes[41] & 64) } : null,
        crate: bytes[47] !== NONE && bytes[48] !== NONE ? { id: bytes[47], age: bytes[48] * 4 } : null,
        lever: told(49, 8),
        thing: item(kind) && bytes[60] ? { kind, lift: bytes[50] >> 3, id: bytes[51], age: from.getUint16(52, true), x: from.getInt16(54, true) / 32, z: from.getInt16(56, true) / 32, dx: from.getInt8(58) / 2, dz: from.getInt8(59) / 2, span: bytes[60] * 2 } : null
    };
}

/** Bytes as a craft and what is said about it. Any bytes will do: what is missing is as on a new craft, and nothing is out of range. */
export function unpack(bytes) {
    const from = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), has = end => bytes.byteLength >= end, c = newCraft();
    for (const [key, at, type, steps] of PLAIN) if (has(at + Number(type.match(/\d+/)) / 8)) c[key] = from["get" + type](at, true) / steps;
    if (has(14)) c.yaw = from.getUint16(12, true) / 65536 * TAU;
    const held = has(22) ? bytes[21] : 0, flags = has(24) ? from.getUint16(22, true) : 0, taps = has(31) ? bytes[30] : 0xff;
    const act = { steer: has(21) ? clamp(from.getInt8(20) / 127, -1, 1) : 0, throttle: (held & 15) / 15, brake: (held >> 4) / 15, hop: Boolean(flags & HOP), boost: Boolean(flags & BOOST) };
    const stunned = has(27) ? bytes[26] / 100 : 0, trick = NAMES[flags >> 11 & 7];
    Object.assign(c, {
        steer: Math.max(-1, c.steer), hard: Math.min(1.4, c.hard), held: act.hop, boosting: Boolean(flags & BOOSTING), flying: Boolean(flags & FLYING), perched: Boolean(flags & PERCHED), waiting: Boolean(flags & WAITING),
        level: Math.min(LEVELS, flags >> 8 & 7), down: flags & DOWN ? Math.max(0.01, stunned) : 0, spinout: flags & DOWN ? 0 : stunned
    });
    // Faster than any craft goes: a bump from him would throw others across the bay.
    const speed = Math.hypot(c.vx, c.vz), slower = Math.min(1, FASTEST / speed || 0);
    c.vx *= slower; c.vz *= slower;
    c.vy = clamp(c.vy, -FASTEST, FASTEST);
    if (trick) {
        c.trick = { name: trick, time: Math.min(has(29) ? bytes[28] / 100 : 0, TRICKS[trick].length), length: TRICKS[trick].length, way: flags & BACKWARD ? -1 : 1 };
        turned(c);
    }
    const ago = n => n === NEVER ? null : n;
    return {
        craft: c, act, moved: Boolean(flags & MOVED), shield: Boolean(flags & SHIELD), hop: ago(taps & 15), boost: ago(taps >> 4),
        travelled: has(40) ? from.getInt16(38, true) : null, food: foodOf(bytes, from)
    };
}
