// The friends around him, as they are now, from packets that say how they were a moment ago.
import { Driver } from "../sim/ai.js";
import { STEP, speedOf } from "../sim/craft.js";
import { wrap } from "../sim/route.js";
import { wash } from "../sim/wash.js";
import { unpack } from "./wire.js";

/** Ticks without a word before nobody can say what a friend's hands are doing: he rides on along the course, and shoves nobody. */
export const SILENT = 30;
/** Ticks before he is taken to be gone, and the most of his ride that is made up to bring old word of him up to now. */
export const GONE = 480, PLAYED = 240;
/** Seconds for two thirds of a correction to be drawn, and the most metres a second it may slide him. */
const BLEND = 0.05, SLIDE = 20;
/** Metres past which he is brought back along the course instead of straight there, and how fast, on top of his own speed. */
const NEAR = 5, RETURN = 14, FASTEST = 45;
/** Metres from the player at which nobody sees somebody put elsewhere. */
const UNSEEN = 90;
const PLACE = ["x", "y", "z", "yaw", "pitch", "roll"], still = () => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 });
/** What a packet leaves out because it only shows: it goes on from what was on the screen. */
const LOOKS = ["lean", "landing", "shallow"];
/** The wash he is in is worked out here, tick by tick, and settles from what it was. */
const WASHED = ["churn", "swell", "shoveX", "shoveZ"];
const REST = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };

/** Hands for whoever can't be asked: they keep to the side of the course he was on and to the speed he had. */
export class Onward {
    /** Whoever was held up on the grid is taken to have gone with the others. */
    constructor(race, racer, { tick = race.tick } = {}) {
        const { route } = race.world, c = racer.craft, near = route.nearest(c.x, c.z, racer.s, {});
        this.pace = race.mode === "tour" && racer.finish === null && tick < race.start + SILENT ? Infinity : speedOf(c);
        this.driver = new Driver({ lane: Math.max(-6, Math.min(6, near.offset)), wide: 0, drift: 0, hops: 0, tricks: [], boost: 2, plain: true });
    }

    steer(race, racer, t) {
        if (this.pace < 3 || t < race.start * STEP) return REST;
        const { buoys } = race.world, before = racer.next;
        // Nobody counts a guest's buoys for him.
        if (racer.guest) racer.next = Math.max(0, buoys.findIndex(b => b.s > racer.s));
        const act = this.driver.steer(racer, race.world, t);
        if (racer.guest) racer.next = before;
        if (speedOf(racer.craft) > this.pace + 1) act.throttle = 0;
        return act;
    }
}

/** What his hands do in a tick: as last heard, then as they would go on. */
function hands(race, racer, tick) {
    const { net } = racer, age = net ? tick - net.tick : Infinity;
    if (age > GONE) return REST;
    if (age <= SILENT) return net.act;
    net.onward ??= new Onward(race, racer, net);
    return net.onward.steer(race, racer, tick * STEP);
}

/** Keep the newest word of a friend until there is a frame to show it in. They come in heaps after a stall, and only that one is worth playing out. */
export function post(racer, craft) { if (!(racer.word?.tick >= craft.tick)) racer.word = craft; }

/** Take up what came since the last frame, for a screen that is about to reach a tick. free: whether there is time for another. At least one is heard, whoever has waited longest. */
export function read(race, until = race.tick, free = () => true) {
    const told = race.racers.filter(racer => racer.word).sort((a, b) => (a.net?.tick ?? -1) - (b.net?.tick ?? -1));
    for (const [i, racer] of told.entries()) {
        if (i && !free()) return;
        const { word } = racer;
        racer.word = null;
        hear(race, racer, word, until);
    }
}

/** Word from a friend: { tick, body }. It counts from the tick it was true, so one from a clock ahead of ours waits. until: the tick this screen is about to reach. */
export function hear(race, racer, { tick, body }, until = race.tick) {
    const net = racer.net ??= { tick: -1, off: still(), far: null, early: null, act: REST, onward: null };
    if (tick <= net.tick) return;
    if (tick > race.tick) {
        if (tick - until <= SILENT && !(net.early?.tick < tick && net.early.tick > race.tick)) net.early = { tick, body };
        return;
    }
    const first = net.tick < 0, now = race.tick;
    // From so long ago that where he has got to since is anybody's guess, and there is a guess already.
    if (!first && now - tick > PLAYED) return;
    const told = unpack(body), was = racer.craft, drawn = { ...racer.shown ?? was }, { route } = race.world;
    const before = racer.s + (net.far?.s ?? 0);
    net.tick = tick;
    net.onward = null;
    racer.act = net.act = told.act;
    // What is heard is from before these shoves, so they are done to it again.
    racer.shoves = told.moved ? [] : racer.shoves.filter(shove => shove.tick > tick);
    const c = racer.craft = { ...was, ...told.craft };
    for (const key of [...LOOKS, ...WASHED]) c[key] = was[key];
    // This is from before he touched it, so he is about to again.
    if (racer.touchedAt > tick * STEP) racer.touched = null;
    const from = route.nearest(c.x, c.z, undefined, race.found ??= {}).s;
    racer.s = from;
    let landing = null, come = 0;
    const emit = (type, data) => { if (type === "land") landing = data; };
    for (let n = Math.max(tick, now - PLAYED) + 1; n <= now; n++) {
        // The water was rough where he was then, not where he is now.
        wash(racer, race.racers, n * STEP, race.water.wash);
        race.carry(racer, (n - race.start) * STEP >= 0 ? hands(race, racer, n) : REST, n * STEP, emit);
        for (const shove of racer.shoves) if (shove.tick === n) shoved(c, shove);
        // The course steers him from here on, so it has to know where he is.
        if (n - tick >= SILENT) come += along(race, racer);
    }
    for (const key of LOOKS) c[key] = was[key];
    come += along(race, racer);
    if (told.travelled !== null) {
        // The packet has whole metres; where he is on the course has the rest.
        const near = route.open ? from : from + route.length * Math.round((told.travelled - from) / route.length);
        racer.travelled = (Math.abs(near - told.travelled) < 20 ? near : told.travelled) + come;
    }
    if (c.down > 0) {
        c.fell = Math.max(c.down, was.down > 0 ? was.fell ?? 0 : 0);
        c.sandy = was.down > 0 ? was.sandy : race.world.depth(c.x, c.z) < 1.2;
    }
    // The splash belongs to whichever comes first, his landing here or word of it.
    if (landing && !c.flying && was.flying) race.emit("land", racer, landing);
    const { off } = net;
    for (const key of PLACE) off[key] = drawn[key] - c[key];
    for (const key of ["yaw", "pitch", "roll"]) off[key] = wrap(off[key]);
    // For whoever measures how well this goes.
    net.jump = { tick: now, gap: Math.hypot(was.x - c.x, was.z - c.z), moved: told.moved };
    const gap = Math.hypot(off.x, off.y, off.z), eye = race.player?.craft, hidden = eye && [c, drawn].every(p => Math.hypot(p.x - eye.x, p.z - eye.z) > UNSEEN);
    net.far = null;
    if (first || told.moved && gap > 1 || gap > NEAR && hidden) {
        net.off = still();
        race.emit("recover", racer, { asked: true });
    } else if (gap > NEAR) {
        const mine = route.nearest(c.x, c.z, racer.s, {}), there = route.nearest(drawn.x, drawn.z, before, {});
        net.far = { s: route.ahead(mine.s, there.s), side: there.offset - mine.offset };
        off.x = off.y = off.z = 0;
    }
    mind(race, racer);
    // On his way back he is moved once a tick, and this isn't it.
    if (net.far) Object.assign(racer.shown ??= {}, c, { x: drawn.x, y: drawn.y, z: drawn.z }); else show(race, racer);
}

/** Keeps up with where on the course he is, and says how far he came. */
function along(race, racer) {
    const { route } = race.world, { s } = route.nearest(racer.craft.x, racer.craft.z, racer.s, race.found ??= {}), come = route.ahead(racer.s, s);
    racer.s = s;
    return come;
}

function shoved(c, shove) {
    c.x += shove.x; c.z += shove.z;
    c.vx += shove.vx; c.vz += shove.vz;
}

/** silent: he can't shove or be shoved, because where he is drawn is a guess. gone: nothing has been heard for so long that he isn't there at all. */
function mind(race, racer) {
    const { net } = racer, age = net ? race.tick - net.tick : Infinity;
    racer.silent = age > SILENT || Boolean(net.far);
    racer.gone = age > GONE;
}

/** After every tick of the race: hear what came early, and fold the last corrections away. */
export function settle(race) {
    for (const racer of race.racers) if (racer.guest) {
        const { net } = racer;
        if (net?.early && net.early.tick <= race.tick) { const { early } = net; net.early = null; hear(race, racer, early); }
        mind(race, racer);
        racer.act = hands(race, racer, race.tick + 1);
        while (racer.shoves[0]?.tick < race.tick - PLAYED) racer.shoves.shift();
        if (net) fold(net);
        show(race, racer);
    }
}

function fold({ off, far }) {
    const less = 1 - Math.exp(-STEP / BLEND), slide = Math.hypot(off.x, off.y, off.z) * less, part = slide > SLIDE * STEP ? less * SLIDE * STEP / slide : less;
    for (const key of PLACE) off[key] *= 1 - (["x", "y", "z"].includes(key) ? part : less);
    if (!far) return;
    const left = Math.hypot(far.s, far.side), rest = Math.max(0, 1 - Math.max(RETURN, left / 3) * STEP / (left || 1));
    far.s *= rest;
    far.side *= rest;
}

/** Where he is drawn: where he is, plus what is left of the last corrections. */
function show(race, racer) {
    const { net, craft: c } = racer, { x, z } = racer.shown ?? c, shown = Object.assign(racer.shown ??= {}, c);
    if (!net) return;
    for (const key of PLACE) shown[key] += net.off[key];
    if (!net.far) return;
    // A long way back is ridden along the course, as high over the water as he really is.
    const { world, clock } = race, { route } = world, { far } = net, mine = route.nearest(c.x, c.z, racer.s, race.found ??= {}), { s, offset } = mine;
    const at = route.at(s + far.s, offset + far.side, race.there ??= {});
    // Where the course bends sharply a little way along it is a long way across.
    const step = Math.hypot(at.x - x, at.z - z), part = Math.min(1, FASTEST * STEP / (step || 1));
    shown.x = x + (at.x - x) * part; shown.z = z + (at.z - z) * part;
    shown.y = world.surface(shown.x, shown.z, clock) + Math.max(-0.5, c.y - world.surface(c.x, c.z, clock));
    shown.yaw += wrap(at.yaw - route.at(s, 0, race.here ??= {}).yaw);
    if (Math.abs(far.s) > 0.5 || Math.abs(far.side) > 0.5) return;
    for (const key of ["x", "y", "z"]) net.off[key] = shown[key] - c[key];
    net.far = null;
}
