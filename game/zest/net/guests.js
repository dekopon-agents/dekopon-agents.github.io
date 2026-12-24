// The friends around him, as they are now, from packets that say how they were a moment ago.
import { STEP } from "../sim/craft.js";
import { wrap } from "../sim/route.js";
import { unpack } from "./wire.js";

/** Ticks without a word before a friend is taken to be gone: he coasts, fades and shoves nobody. */
export const SILENT = 30;
/** Seconds for two thirds of a correction to be drawn. */
const BLEND = 0.05;
/** Metres past which he is put there and not slid. */
const JUMP = 5;
const PLACE = ["x", "y", "z", "yaw", "pitch", "roll"], still = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
/** What a packet leaves out because it only shows: it goes on from what was on the screen. */
const LOOKS = ["lean", "landing", "shallow"];

/** Word from a friend: { tick, body }. It counts from the tick it was true, so one from a clock ahead of ours waits. */
export function hear(race, racer, { tick, body }) {
    const net = racer.net ??= { tick: -1, off: still(), early: null };
    if (tick <= net.tick) return;
    if (tick > race.tick) {
        if (tick - race.tick <= SILENT && !(net.early?.tick < tick && net.early.tick > race.tick)) net.early = { tick, body };
        return;
    }
    const told = unpack(body), was = racer.craft, first = net.tick < 0;
    net.tick = tick;
    racer.act = told.act;
    racer.shield = told.shield;
    // What is heard is from before these shoves, so they are done to it again.
    racer.shoves = told.moved ? [] : racer.shoves.filter(shove => shove.tick > tick);
    const c = racer.craft = { ...was, ...told.craft };
    for (const key of LOOKS) c[key] = was[key];
    // This is from before he touched it, so he is about to again.
    if (racer.touchedAt > tick * STEP) racer.touched = null;
    const { route } = race.world, from = route.nearest(c.x, c.z, undefined, race.found ??= {}).s;
    racer.s = from;
    let landing = null;
    const emit = (type, data) => { if (type === "land") landing = data; }, now = race.tick;
    for (let n = Math.max(tick, now - 2 * SILENT) + 1; n <= now; n++) {
        race.carry(racer, (n - race.start) * STEP >= 0 ? racer.act : REST, n * STEP, emit);
        for (const shove of racer.shoves) if (shove.tick === n) shoved(c, shove);
    }
    for (const key of LOOKS) c[key] = was[key];
    racer.s = route.nearest(c.x, c.z, from, race.found).s;
    if (told.travelled !== null) {
        // The packet has whole metres; where he is on the course has the rest.
        const near = from + route.length * Math.round((told.travelled - from) / route.length);
        racer.travelled = (Math.abs(near - told.travelled) < 20 ? near : told.travelled) + route.ahead(from, racer.s);
    }
    if (c.down > 0) {
        c.fell = Math.max(c.down, was.down > 0 ? was.fell ?? 0 : 0);
        c.sandy = was.down > 0 ? was.sandy : race.world.depth(c.x, c.z) < 1.2;
    }
    // The splash belongs to whichever comes first, his landing here or word of it.
    if (landing && !c.flying && was.flying) race.emit("land", racer, landing);
    const { off } = net;
    for (const key of PLACE) off[key] += was[key] - c[key];
    for (const key of ["yaw", "pitch", "roll"]) off[key] = wrap(off[key]);
    // For whoever measures how well this goes.
    net.jump = { tick: now, gap: Math.hypot(was.x - c.x, was.z - c.z), moved: told.moved };
    const gap = Math.hypot(off.x, off.y, off.z);
    if (first || gap > JUMP || told.moved && gap > 1) {
        net.off = still();
        race.emit("recover", racer, { asked: true });
    }
    racer.silent = race.tick - tick > SILENT;
    show(racer);
}

function shoved(c, shove) {
    c.x += shove.x; c.z += shove.z;
    c.vx += shove.vx; c.vz += shove.vz;
}

/** After every tick of the race: hear what came early, and fold the last corrections away. */
export function settle(race) {
    for (const racer of race.racers) if (racer.guest) {
        const { net } = racer;
        if (net?.early && net.early.tick <= race.tick) { const { early } = net; net.early = null; hear(race, racer, early); }
        racer.silent = !net || race.tick - net.tick > SILENT;
        if (racer.silent) racer.act = REST;
        while (racer.shoves[0]?.tick < race.tick - 2 * SILENT) racer.shoves.shift();
        if (net) for (const key of PLACE) net.off[key] *= Math.exp(-STEP / BLEND);
        show(racer);
    }
}

/** Where he is drawn: where he is, plus what is left of the last corrections. */
function show(racer) {
    const shown = Object.assign(racer.shown ??= {}, racer.craft);
    if (racer.net) for (const key of PLACE) shown[key] += racer.net.off[key];
}

const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };
