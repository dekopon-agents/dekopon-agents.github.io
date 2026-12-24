// The food fight: what floats in the crates, how it flies and what it does to whoever it reaches.
// A throw is a handful of whole numbers and the tick it was made on. Where it is follows from those alone, so every
// screen plays the same flight, however late it hears of it. No three.js, and no chance that isn't seeded.
import { STEP, speedOf } from "./craft.js";
import { wrap } from "./route.js";
import { Mind } from "./ai.js";

/** By number, as they go over the wire. The juicer stands on the course; nobody holds it. */
export const ITEMS = [null, "seeds", "fruit", "banana", "net", "mine", "reamer", "juicer"];
/** What it looks like and is called: the vegetables lob a tomato, which does just what a pineapple does. */
export const looksOf = (item, race) => item === "fruit" && race.botanical ? "tomato" : item;
const [, SEEDS, FRUIT, BANANA, NET, MINE, REAMER, JUICER] = ITEMS.keys();

/** Seconds from the press until it leaves him, how many times, and how far apart. */
export const HANDS = { [SEEDS]: [0.55, 3, 0.34], [FRUIT]: [0.24], [BANANA]: [0.18], [NET]: [0.28], [MINE]: [0.18], [REAMER]: [0.30] };
/** Seconds he goes on with the gesture after the last of it has left. */
export const AFTER = 0.4;
/** Seconds after a hit, blocked or not, in which nothing else can touch him. */
export const GRACE = 3;
/** How long a net holds him, and what each tug at it takes off. */
export const NETTED = 2, TUG = 0.34;
/** The push whoever trails gets after a hit. */
const SPUR = { most: 0.2, ticks: 300 };
/** Ticks from a reamer's arrival over somebody to its strike. */
export const WARNING = 120;
/** Ticks that something laid on the water lasts, and how many each rider can have there. */
const LIFE = 45 * 60, LAID = 4;
/** Ticks before a thing on the water works, for others and for whoever left it. */
const ARMED = 30, OWN = 100;
/** Ticks after which news of a throw is too old to act on. */
const LATE = 20, STALE = 90;
/** Ticks past which a hit is only said to be long ago. */
export const LONG_AGO = 508;
/** Ticks until a crate is back, and that the juicer rests between two riders. */
const RESTOCK = 2 * 60, REST = 5 * 60;
/** Ticks an unused juicer stays open. */
const OPEN = 25 * 60;
/** How high over the water he has to be for what floats, and for the reamer, to miss him. */
const OVER = 0.55;
const PULL = { reach: 9, most: 12, burst: 1.9, blast: 4.2 };
/** Half the juicer's opening, where its posts stand, and its lever's place: how far before the gate and to its right. */
export const JUICE = { half: 5.4, post: 0.9, lever: { along: -1.6, across: 3.3, r: 1.35 } };
/** Whom a reamer is after when there was nobody. */
const NOBODY = 20;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = f => f * f * (3 - 2 * f);
const laid = kind => kind === BANANA || kind === MINE;

/** Nothing solid within r of a point, and water to float in. */
function open(world, x, z, r, solid) {
    for (let i = 0; i < 9; i++) {
        const far = i ? r : 0;
        if (world.terrain.height(x + Math.sin(i * Math.PI / 4) * far, z + Math.cos(i * Math.PI / 4) * far) > -1) return false;
    }
    return !solid.some(l => (l.x - x) ** 2 + (l.z - z) ** 2 < (l.r + r) ** 2);
}

const ROW = [-6.4, -3.2, 0, 3.2, 6.4];
const stocked = new WeakMap();

/**
 * Where the crates float and the juicer stands. A course may say: crates as a list of { s, offsets }, juicer as { s }.
 * Otherwise they are spread round the lap and moved along to the nearest clear water, and the juicer goes where the
 * water is narrowest.
 */
export function kitchen(world) {
    if (stocked.has(world)) return stocked.get(world);
    const { route, course } = world, { length } = route, at = {}, crates = [];
    const tall = world.solids.all.filter(l => l.y + l.high > -0.8), busy = [...world.buoys, ...world.arches, ...world.ramps], away = (s, list, by) => list.every(o => Math.abs(route.ahead(s, o.s)) > by);
    const free = (s, offset) => {
        route.at(s, offset, at);
        return open(world, at.x, at.z, 1.6, tall) && ![...world.pickups, ...world.floats].some(p => Math.hypot(p.x - at.x, p.z - at.z) < 3.4) && !world.ramps.some(r => Math.hypot(r.x - at.x, r.z - at.z) < r.long);
    };
    let juicer = null;
    if (course.juicer) juicer = { s: course.juicer.s, ...route.at(course.juicer.s) };
    else if (course.juicer !== null) {
        let best = Infinity;
        for (let s = 60; s < length - 40; s += 2) {
            if (!away(s, busy, 13) || !away(s, world.gates.map(g => ({ s: g })), 12) || world.finale && Math.abs(route.ahead(s, world.finale.s)) < 45) continue;
            const { x, z } = route.at(s, 0, at), near = tall.filter(l => Math.abs(l.x - x) < 40 && Math.abs(l.z - z) < 40);
            const wide = [-1, 1].map(side => { let w = 0; while (w < 32) { route.at(s, side * w, at); if (!open(world, at.x, at.z, 1.2, near)) break; w += 1; } return w; });
            // Bent water hides it until too late, and turns whoever comes out into the bank.
            const bend = Math.abs(wrap(route.at(s + 14).yaw - route.at(s - 26).yaw));
            const score = wide[0] + wide[1] + bend * 30;
            // Room to go round it, so never inside somebody else's arch.
            if (Math.min(...wide) >= 12 && score < best) { best = score; juicer = { s, ...route.at(s) }; }
        }
    }
    const rows = course.crates ?? Array.from({ length: clamp(Math.round(length / 150), 3, 6) }, (_, i, all = clamp(Math.round(length / 150), 3, 6)) => ({ s: (i + 0.42) * length / all }));
    rows.forEach(({ s, offsets }, row) => {
        let spot = s, take = offsets ?? [];
        if (!offsets) for (let k = 0; k <= 60; k++) {
            const here = s + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2;
            if (!away(here, busy, 9) || juicer && Math.abs(route.ahead(here, juicer.s)) < 24) continue;
            const fits = ROW.filter(offset => free(here, offset));
            if (fits.length > take.length) { take = fits; spot = here; }
            if (take.length === ROW.length) break;
        }
        for (const offset of take) { const { x, z, yaw } = route.at(spot, offset); crates.push({ id: crates.length, row, s: ((spot % length) + length) % length, offset, x, z, yaw }); }
    });
    if (juicer) {
        const sin = Math.sin(juicer.yaw), cos = Math.cos(juicer.yaw), put = (along, across) => ({ x: juicer.x + sin * along - cos * across, z: juicer.z + cos * along + sin * across });
        Object.assign(juicer, { sin, cos, posts: [-1, 1].map(side => ({ ...put(0, side * JUICE.half), r: JUICE.post })), lever: put(JUICE.lever.along, JUICE.lever.across) });
    }
    const made = { crates, juicer };
    stocked.set(world, made);
    return made;
}

/** The few numbers a throw is made of, rounded so that they survive the trip. */
const FIELDS = [["kind", SEEDS, REAMER], ["id", 0, 255], ["born", 0, 0xffffffff], ["lift", 0, 31], ["x", -32768, 32767, 32], ["z", -32768, 32767, 32], ["dx", -128, 127, 2], ["dz", -128, 127, 2], ["span", 1, 255, 0.5]];

/** A throw as the text its thrower sends. */
export const write = thing => FIELDS.map(([key, , , steps = 1]) => Math.round(thing[key] * steps)).join(",");

/** A throw from any text, or null. */
export function read(text) {
    if (typeof text !== "string" || !/^-?\d{1,10}(,-?\d{1,10}){8}$/.test(text)) return null;
    const told = text.split(",").map(Number), thing = {};
    for (const [i, [key, low, high, steps = 1]] of FIELDS.entries()) {
        if (told[i] < low || told[i] > high) return null;
        thing[key] = told[i] / steps;
    }
    return thing;
}

const rounded = thing => { for (const [key, low, high, steps = 1] of FIELDS) thing[key] = clamp(Math.round(thing[key] * steps), low, high) / steps; return thing; };

/** Seconds of spinning that bring him round once and twice, facing the way he was going. */
const ROUND = 1.19, TWICE = 1.72;

/** What each does to a craft it reaches; nx and nz point away from where it came. */
const SUFFER = {
    [SEEDS](c, nx, nz, trails) { if (!trails) c.level = Math.max(0, c.level - 1); c.wobble = 1.2; slow(c, 0.86); },
    [FRUIT](c, nx, nz) { slow(c, 0.70); c.vx += nx * 5; c.vz += nz * 5; c.wobble = 1.2; },
    [BANANA](c) { slow(c, 0.92); c.spinout = ROUND; },
    [NET](c) { slow(c, 0.75); c.netted = NETTED; },
    [MINE](c, nx, nz) { slow(c, 0.80); c.vx += nx * 3; c.vz += nz * 3; c.vy = Math.max(c.vy, 4.2); c.spinout = ROUND; },
    [REAMER](c) { slow(c, 0.25); c.spinout = TWICE; },
    [JUICER](c) { slow(c, 0.25); c.vy = Math.min(c.vy, -2); c.wobble = 1.5; c.spinout = 0.35; }
};
const slow = (c, k) => { c.vx *= k; c.vz *= k; c.boosting = false; };

/** Seeds that are neighbours give first numbers that are neighbours too. */
const mixed = n => { n %= 2147483647; for (let i = 0; i < 4; i++) n = (n * 48271 + 11) % 2147483647; return n || 1; };

export class Items {
    constructor(race, seed = 5) {
        this.race = race;
        this.world = race.world;
        Object.assign(this, kitchen(race.world));
        /** Whatever is in the air or on the water. */
        this.things = [];
        /** The tick each crate is back on. */
        this.broken = new Map();
        /** Whose throw is known, by thrower and number, so that none is played twice. */
        this.known = new Map();
        /** The tick each throw was used up on somebody, which can be heard before the throw itself. */
        this.gone = new Map();
        this.seed = mixed(seed * 7919 + 1);
        /** by: who opened the juicer; from: since when; shut: when it last came down. */
        this.press = { by: null, from: 0, shut: -Infinity };
        this.turn = 0;
    }

    get tick() { return this.race.friends ? this.race.tick : Math.round(this.race.clock / STEP); }

    chance() {
        this.seed = this.seed * 48271 % 2147483647;
        return this.seed / 2147483647;
    }

    join(racer) {
        const { race } = this, slot = racer.seat ?? race.racers.indexOf(racer);
        // Only his own finds are decided here, and no two friends should find the same.
        if (race.friends && !racer.guest) this.seed = mixed(race.tick * 8 + slot + 1);
        racer.craft.netted = 0;
        racer.food = { slot, held: 0, using: 0, used: 0, shots: 0, safe: 0, last: 0, next: 0, struck: null, hits: [], heard: new Map(), crate: null, lever: null };
    }

    /** What a rival makes of it all this tick. */
    think(racer) { return (racer.food.mind ??= new Mind(mixed(racer.food.slot * 977 + this.seed))).think(racer, this); }

    /** Whether things can happen to him, and on this screen. */
    judged(racer) { return !racer.guest && this.playing(racer) && racer.craft.down <= 0; }
    playing(racer) { return !racer.loose && racer.finish === null && this.race.time >= 0; }
    rider(slot) { return this.race.racers.find(r => r.food?.slot === slot); }
    /** Nothing can touch him for a moment after a hit. For a guest that is worked out from when he was hit. */
    safe(racer) { return racer.guest ? Boolean(racer.food.struck) && this.tick - racer.food.struck.tick < GRACE * 60 : racer.food.safe > 0; }

    /** He was hit a moment ago. That has cost him enough: he comes down on his seat, however he lands. */
    sore(racer, ticks = 120) { const { struck } = racer.food; return Boolean(struck) && !struck.blocked && this.tick - struck.tick < ticks; }

    /** One rider's hands, once it is known what he pressed. */
    act(racer) {
        const { food, craft: c, pressed } = racer;
        food.safe = Math.max(0, food.safe - STEP);
        // His screen stood still. Nothing gets him in what is made up for, nor before he has had a look.
        if (this.race.absent && !racer.guest) food.safe = Math.max(food.safe, 1);
        if (c.netted > 0) {
            c.netted = Math.max(0, c.netted - STEP - (pressed.hop ? TUG : 0));
            // Tugging at it as fast as he can is no trick.
            if (c.flying) pressed.hop = pressed.boost = false;
        }
        if (!this.judged(racer)) {
            food.using = 0;
            // Thrown off, he gets a moment to come back.
            if (c.down > 0) food.safe = Math.max(food.safe, 1.5);
            return;
        }
        if (!food.using) {
            if (!pressed.item || !food.held) return;
            Object.assign(food, { using: food.held, held: 0, used: 0, shots: HANDS[food.held][1] ?? 1 });
            this.race.emit("use", racer, { item: ITEMS[food.using] });
            return;
        }
        food.used += STEP;
        const [wind, shots = 1, gap = 0] = HANDS[food.using];
        if (food.shots && food.used >= wind + (shots - food.shots) * gap) { food.shots--; this.launch(racer, food.using); }
        if (!food.shots && food.used >= wind + (shots - 1) * gap + AFTER) food.using = 0;
    }

    /** Whoever he is most likely throwing at: ahead, near, and in front of the bow more than beside it. */
    mark(racer, far) {
        const { craft: c } = racer;
        let best = null, least = Infinity;
        for (const other of this.race.racers) {
            if (other === racer || other.gone || !this.playing(other) || other.craft.down > 0 || this.safe(other)) continue;
            const dx = other.craft.x - c.x, dz = other.craft.z - c.z, d = Math.hypot(dx, dz), off = Math.abs(wrap(Math.atan2(dx, dz) - c.yaw));
            if (d < 2 || d > far || off > 0.75) continue;
            const score = d * (1 + off * 2);
            if (score < least) { least = score; best = other; }
        }
        return best;
    }

    /** Where he will be in so many seconds if he follows the course at the pace he has. */
    lead(racer, seconds, out = {}) {
        const { route } = this.world, { craft: c, s } = racer, { offset, distance } = route.nearest(c.x, c.z, s, this.near ??= {}), v = speedOf(c);
        if (distance > 25 || v < 3 || Math.cos(Math.atan2(c.vx, c.vz) - route.at(s, 0, out).yaw) < 0.7) return Object.assign(out, { x: c.x + c.vx * seconds, z: c.z + c.vz * seconds });
        return route.at(s + v * seconds, offset, out);
    }

    /** Let go of it: from here on it flies by itself. */
    launch(racer, kind) {
        const { craft: c, food } = racer, { sea } = this.world, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), v = speedOf(c), to = {};
        const x = c.x + sin * 0.5, z = c.z + cos * 0.5, thing = { kind, id: food.next, born: this.tick, x, z, dx: 0, dz: 0, span: 40, lift: clamp((c.y + 1.2 - sea.height(x, z, this.race.clock)) * 4, 0, 31) };
        food.next = food.next + 1 & 255;
        if (laid(kind)) Object.assign(thing, { dx: -sin * 4.5, dz: -cos * 4.5, span: 26 });
        else if (kind === REAMER) {
            const prey = this.prey(racer), gap = prey ? Math.hypot(prey.craft.x - c.x, prey.craft.z - c.z) : 60;
            Object.assign(thing, { dx: (prey ? prey.food.slot : NOBODY) / 2, dz: 0, span: WARNING + clamp(Math.round(gap * 1.6), 50, 134) });
        } else {
            const prey = this.mark(racer, kind === FRUIT ? 46 : kind === NET ? 32 : 26), d = prey ? Math.hypot(prey.craft.x - c.x, prey.craft.z - c.z) : 0;
            let seconds, far = null;
            if (kind === SEEDS) {
                // They spread as they go, so the way is all he has to get right.
                seconds = 0.75;
                if (prey) { this.lead(prey, d / 26, to); far = Math.atan2(to.x - x, to.z - z); }
                const way = far !== null && Math.abs(wrap(far - c.yaw)) < 0.6 ? far : c.yaw, reach = 27 * seconds + v * seconds;
                Object.assign(to, { x: x + Math.sin(way) * reach, z: z + Math.cos(way) * reach });
            } else {
                seconds = kind === FRUIT ? 0.62 + d / 75 : 0.45 + d / 70;
                if (prey) this.lead(prey, seconds, to);
                else { const reach = v * seconds + (kind === FRUIT ? 16 : 12); Object.assign(to, { x: x + sin * reach, z: z + cos * reach }); }
            }
            Object.assign(thing, { dx: to.x - x, dz: to.z - z, span: seconds * 60 });
        }
        this.put(food.slot, rounded(thing));
        this.race.emit("throw", racer, { item: ITEMS[kind], thing });
    }

    /** Whoever is one place ahead of him; from far behind his friends, whoever leads. */
    prey(racer) {
        const ahead = this.race.racers.filter(r => r !== racer && !r.gone && this.playing(r) && r.place < racer.place).sort((a, b) => b.place - a.place);
        return this.race.trails(racer) ? ahead.at(-1) : ahead[0];
    }

    /** Onto the water with it, or into the air, whoever threw it. */
    put(from, thing) {
        const { sea } = this.world;
        // Dropped halves of a metre come out of the same rounding on every screen.
        Object.assign(thing, { from, item: ITEMS[thing.kind], since: this.tick, y: sea.height(thing.x, thing.z, thing.born * STEP) + thing.lift / 4, ex: thing.x + thing.dx, ez: thing.z + thing.dz });
        if (thing.kind === REAMER) thing.to = Math.round(thing.dx * 2);
        this.known.set(from * 256 + thing.id, thing.born);
        this.things.push(thing);
        const mine = this.things.filter(t => t.from === from && laid(t.kind));
        if (mine.length > LAID) this.drop(mine.sort((a, b) => a.born - b.born)[0]);
        return thing;
    }

    drop(thing) { const i = this.things.indexOf(thing); if (i >= 0) this.things.splice(i, 1); }

    /** Where a thing is at a time in ticks, which may fall between two. */
    where(thing, tick, out = {}) {
        const { sea, terrain } = this.world, age = Math.max(0, tick - thing.born), k = Math.min(1, age / thing.span), t = tick * STEP;
        out.k = k;
        if (thing.kind === REAMER) return this.hunt(thing, tick, out);
        out.x = thing.x + thing.dx * k; out.z = thing.z + thing.dz * k;
        const rest = Math.max(sea.height(out.x, out.z, t), terrain.height(out.x, out.z)), end = rest + (thing.kind === SEEDS ? 0.9 : thing.kind === NET ? 0.7 : 0.1), seconds = thing.span * STEP;
        const arc = thing.kind === SEEDS ? 0 : 9.2 * seconds * seconds / 8 + (thing.kind === FRUIT ? 1.2 : 0.4);
        out.y = thing.y + (end - thing.y) * k + 4 * arc * k * (1 - k);
        return out;
    }

    /** Over to its prey in a high curve, then round and round him, lower and closer, and down. */
    hunt(thing, tick, out) {
        const prey = this.rider(thing.to), age = Math.max(0, tick - thing.born), way = thing.span - WARNING, c = prey?.shown ?? prey?.craft;
        if (!c) return Object.assign(out, { x: thing.x, y: thing.y + age * 0.05, z: thing.z, over: 0 });
        const k = smooth(Math.min(1, age / way)), over = clamp((age - way) / WARNING, 0, 1), turn = age * 0.13, wide = 2.6 * (1 - over) * k, high = 3.4 - 1.6 * over - (over > 0.9 ? (over - 0.9) * 12 : 0);
        out.x = thing.x + (c.x - thing.x) * k + Math.sin(turn) * wide;
        out.z = thing.z + (c.z - thing.z) * k + Math.cos(turn) * wide;
        out.y = thing.y + (c.y + high - thing.y) * k + Math.sin(k * Math.PI) * 5;
        out.over = over;
        return out;
    }

    step() {
        const { race, world } = this, { tick } = this, at = this.at ??= {};
        for (const racer of race.racers) if (this.judged(racer)) { this.unpack(racer, tick); this.squeeze(racer, tick); }
        for (const { guest, food } of race.racers) if (guest && food.using) food.used += STEP;
        const { press } = this;
        if (press.by !== null && tick - press.from > OPEN) { const by = this.rider(press.by); if (by) by.food.lever = null; press.by = null; }
        for (const thing of [...this.things]) {
            const age = tick - thing.born;
            if (age < 0) continue;
            if (laid(thing.kind)) { this.wait(thing, age, tick); continue; }
            // It came down while this screen was somewhere else.
            if (age > thing.span + LATE) { this.drop(thing); continue; }
            if (thing.kind === REAMER) { if (age >= thing.span) this.strike(thing); else if (!this.quarry(thing)) this.drop(thing); continue; }
            this.where(thing, tick, at);
            const k = at.k, wide = thing.kind === SEEDS ? 1.2 + k * 1.3 : thing.kind === NET ? 1.5 + k * 1.5 : 1.5, done = age >= thing.span;
            for (const racer of race.racers) {
                if (racer.food.slot === thing.from || !this.judged(racer) || this.safe(racer)) continue;
                const { craft: c } = racer, dx = c.x - at.x, dz = c.z - at.z, d = Math.hypot(dx, dz), up = at.y - c.y;
                if (up < -1.2 || up > 2.4 || d > (done && thing.kind === FRUIT ? 3.2 : wide)) continue;
                const n = Math.hypot(thing.dx, thing.dz) || 1;
                // From the middle of the splat outward, or the way it was going when it struck him in the air.
                const [nx, nz] = done && d > 0.3 ? [dx / d, dz / d] : [thing.dx / n, thing.dz / n];
                this.hit(racer, thing, nx, nz);
                this.drop(thing);
                if (thing.kind !== FRUIT) break;
            }
            if (!done || !this.things.includes(thing)) continue;
            this.drop(thing);
            this.shove(at.x, at.z, thing.kind === FRUIT ? 3 : 1.5, 5);
            race.emit("plop", this.rider(thing.from), { item: thing.item, x: at.x, y: at.y, z: at.z, dry: world.depth(at.x, at.z) < 0 });
        }
    }

    /** Something on the water: a skin to slip on, or a mine that draws hulls in and bursts. */
    wait(thing, age, tick) {
        const { race } = this;
        if (age > LIFE) return this.drop(thing);
        if (age < ARMED || tick - thing.since < LATE && thing.from !== race.player.food.slot && race.friends) return;
        const rest = this.world.sea.height(thing.ex, thing.ez, tick * STEP);
        thing.drawn = false;
        for (const racer of race.racers) {
            if (racer.food.slot === thing.from && age < OWN || !this.playing(racer) || racer.craft.down > 0 || this.safe(racer)) continue;
            const { craft: c } = racer, dx = c.x - thing.ex, dz = c.z - thing.ez, d = Math.hypot(dx, dz) || 0.01, over = c.flying && c.y - rest > OVER;
            if (thing.kind === MINE && d < PULL.reach) {
                thing.drawn = true;
                if (!racer.guest && !over) { const pull = PULL.most * (1 - d / PULL.reach) * STEP; c.vx -= dx / d * pull; c.vz -= dz / d * pull; }
            }
            if (racer.guest || over || c.y - rest > 1.6 || d > (thing.kind === MINE ? PULL.burst : 1.55)) continue;
            this.hit(racer, thing, dx / d, dz / d);
            this.drop(thing);
            if (thing.kind === MINE) this.blast(racer, thing);
            return;
        }
    }

    /** Whoever else is close when a mine goes up. */
    blast(first, thing) {
        for (const racer of this.race.racers) {
            const dx = racer.craft.x - thing.ex, dz = racer.craft.z - thing.ez, d = Math.hypot(dx, dz) || 0.01;
            if (racer !== first && d < PULL.blast && this.judged(racer) && !this.safe(racer)) this.hit(racer, thing, dx / d, dz / d);
        }
        this.shove(thing.ex, thing.ez, 6, 8);
    }

    /** Beach balls and crates that happen to be there go flying too. */
    shove(x, z, reach, power) {
        for (const f of this.race.floats) {
            const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz) || 0.01;
            if (d < reach) { f.vx += dx / d * power; f.vz += dz / d * power; f.vy = power; f.y += 0.1; }
        }
    }

    /** Whom a reamer is after, while he can still be had. */
    quarry(thing) { const prey = this.rider(thing.to); return prey && this.playing(prey) ? prey : null; }

    strike(thing) {
        const prey = this.quarry(thing), { race } = this;
        this.drop(thing);
        if (!prey || prey.guest) return;
        const { craft: c } = prey, over = c.flying && c.y - this.world.sea.height(c.x, c.z, race.clock) > OVER;
        if (over || c.down > 0 || this.safe(prey)) race.emit("dodge", prey, { item: thing.item, x: c.x, y: c.y, z: c.z });
        else this.hit(prey, thing, 0, 0);
    }

    /** True unless he can't be touched yet. The shield takes any one hit, and counts as one. */
    hit(racer, { kind, from, id }, nx, nz) {
        const { race } = this, { food, craft: c } = racer;
        if (this.safe(racer)) return false;
        const blocked = race.shielded(racer);
        food.safe = GRACE;
        food.struck = { kind, from, id, tick: this.tick, blocked };
        food.hits = [...food.hits.slice(-3), food.struck];
        if (!blocked) {
            const { vx, vz } = c, trails = race.trails(racer);
            SUFFER[kind](c, nx, nz, trails);
            // Far behind his friends he is let off with half.
            if (trails) { c.vx = (c.vx + vx) / 2; c.vz = (c.vz + vz) / 2; c.spinout = Math.min(c.spinout, ROUND); if (kind === NET) c.netted = NETTED / 2; }
        }
        this.tellHit(racer);
        return true;
    }

    /** What top speed gains for a while after a hit for whoever is far behind his friends. */
    spur(racer) { return this.sore(racer, SPUR.ticks) && this.race.trails(racer) ? 1 + SPUR.most : 1; }

    tellHit(racer) {
        const { kind, from, id, blocked } = racer.food.struck, by = this.rider(from), { x, y, z } = racer.shown ?? racer.craft;
        this.race.emit("hit", racer, { item: ITEMS[kind], by: by === racer ? null : by, own: by === racer, id, blocked, x, y, z });
    }

    // --- crates and the juicer ---

    full(crate, tick = this.tick) { return !(this.broken.get(crate.id) > tick); }

    unpack(racer, tick) {
        const { craft: c, food } = racer;
        for (const crate of this.crates) {
            const dx = crate.x - c.x, dz = crate.z - c.z;
            if (dx * dx + dz * dz > 3.6 || !this.full(crate, tick) || c.y - this.world.sea.height(crate.x, crate.z, tick * STEP) > 2.1) continue;
            this.broken.set(crate.id, tick + RESTOCK);
            food.crate = { id: crate.id, tick };
            // With his hands full it is only the crate he gets, and a little Zest for it.
            const got = food.held || food.using ? 0 : this.pick(racer);
            if (got) food.held = food.last = got; else c.meter = Math.min(1, c.meter + 0.05);
            this.race.emit("crate", racer, { item: ITEMS[got], crate: crate.id, x: crate.x, z: crate.z });
        }
    }

    /** What is in a crate goes by how he is doing: in front mostly things to leave behind, at the back things that reach ahead. */
    pick(racer) {
        const field = this.race.racers.filter(r => !r.loose).length, f = field > 1 ? (racer.place - 1) / (field - 1) : 0.5;
        const odds = [0, 2, 2 + f * 0.6, 2.8 - f * 1.6, 1 + f * 1.2, 2.4 - f * 1.4, racer.place > field / 2 && field > 1 ? 1.5 : 0];
        // The same again is dull.
        odds[racer.food.last] *= 0.25;
        let at = this.chance() * odds.reduce((a, b) => a + b);
        return Math.max(1, odds.findIndex(odd => (at -= odd) < 0));
    }

    squeeze(racer, tick) {
        const { juicer, press } = this;
        if (!juicer) return;
        const { craft: c, food } = racer, dx = c.x - juicer.x, dz = c.z - juicer.z;
        if (Math.abs(dx) > 12 || Math.abs(dz) > 12) return;
        for (const post of juicer.posts) {
            const px = c.x - post.x, pz = c.z - post.z, d = Math.hypot(px, pz) || 0.01, deep = post.r + 0.6 - d;
            if (deep > 0 && c.y < 5) this.race.crash(racer, px / d, pz / d, deep, "post");
        }
        const along = dx * juicer.sin + dz * juicer.cos, across = -dx * juicer.cos + dz * juicer.sin;
        if (press.by === null) {
            const { lever } = JUICE;
            if (tick - press.shut < REST || Math.hypot(along - lever.along, across - lever.across) > lever.r || c.y > 2.6) return;
            Object.assign(press, { by: food.slot, from: tick });
            food.lever = tick;
            this.race.emit("lever", racer, juicer);
            return;
        }
        // Whoever opened it is let through once.
        if (press.by === food.slot && tick - press.from < 240 || Math.abs(along) > 1.3 || Math.abs(across) > JUICE.half - 1 || c.y > 3 || this.safe(racer)) return;
        const { by } = press;
        this.shut(tick);
        this.hit(racer, { kind: JUICER, from: by, id: tick & 255 }, 0, 0);
    }

    shut(tick) {
        const { press } = this, by = this.rider(press.by);
        if (by) by.food.lever = null;
        Object.assign(press, { by: null, shut: tick });
    }

    // --- with friends ---

    /** What his own craft's report says about all this. */
    report(racer) {
        const { food } = racer, { tick } = this, turn = this.turn++, mine = this.things.filter(t => t.from === food.slot && (laid(t.kind) || tick - t.born < t.span));
        // The newest every other time, and the rest in turn.
        const thing = !mine.length ? null : turn % 2 ? mine.at(-1) : mine[(turn >> 1) % mine.length], since = at => at ? tick - at.tick : null;
        // Now and then one of the hits before the last, for whoever couldn't be reached at the time.
        const before = food.hits.slice(0, -1), struck = turn % 4 || !before.length ? food.struck : before[(turn >> 2) % before.length];
        return { held: food.held, using: food.using, used: food.used, struck: struck && { ...struck, age: since(struck) }, crate: food.crate && { ...food.crate, age: since(food.crate) }, lever: food.lever === null ? null : tick - food.lever, thing: thing && { ...thing, age: tick - thing.born } };
    }

    /** A friend's word on what lasts, true at a tick. Said again and again, so each thing is acted on once. */
    told(racer, { held, using, used, struck, crate, lever, thing }, tick) {
        const { food } = racer, { press } = this, now = this.tick;
        if (!food) return;
        Object.assign(food, { held, using, used: used + (now - tick) * STEP });
        if (struck) this.suffered(racer, struck, tick - struck.age);
        if (crate && crate.id < this.crates.length) {
            const at = tick - crate.age, was = food.crate;
            if (!was || was.id !== crate.id || Math.abs(was.tick - at) > 30) {
                food.crate = { id: crate.id, tick: at };
                this.broken.set(crate.id, Math.max(this.broken.get(crate.id) ?? 0, at + RESTOCK));
                if (now - at < STALE) { const { x, z } = this.crates[crate.id]; this.race.emit("crate", racer, { item: null, crate: crate.id, x, z }); }
            }
        }
        if (this.juicer && this.playing(racer)) {
            if (lever !== null && press.by === null && tick - lever > press.shut && lever < OPEN) {
                Object.assign(press, { by: food.slot, from: tick - lever });
                food.lever = press.from;
                if (lever < STALE) this.race.emit("lever", racer, this.juicer);
            } else if (lever === null && press.by === food.slot && tick > press.from + LATE) { press.by = null; food.lever = null; }
        }
        if (thing) this.learn(racer, { ...thing, born: tick - thing.age });
    }

    /** A friend was hit at a tick. The oldest news only says that it was at least so long ago. */
    suffered(racer, struck, at) {
        const { food } = racer, { press } = this, { kind, from, id } = struck, key = (kind * 8 + from) * 256 + id, known = food.heard.get(key);
        if (known !== undefined && (Math.abs(known - at) <= 60 || struck.age >= LONG_AGO)) return;
        food.heard.set(key, at);
        if (kind === JUICER) { if (press.by === from && at >= press.from) this.shut(at); }
        else {
            this.gone.set(from * 256 + id, at);
            const thing = this.things.find(t => t.from === from && t.id === id);
            if (thing) this.drop(thing);
        }
        if (food.struck?.tick > at) return;
        food.struck = { ...struck, tick: at };
        if (this.tick - at < STALE && this.playing(racer)) this.tellHit(racer);
    }

    /** A throw as a friend's message has it, tagged with the tick the server passed it on. */
    caught(racer, text, now) {
        const thing = read(text);
        if (thing && thing.born <= now + LATE && thing.born > now - STALE) this.learn(racer, thing);
    }

    /** News of a friend's throw. What is new, not too old and could have come from where he is goes into play. */
    learn(racer, thing) {
        const { food, craft: c } = racer, age = this.tick - thing.born;
        if (!food || !this.playing(racer) || age < -LATE) return;
        const key = food.slot * 256 + thing.id, gone = this.gone.get(key) - thing.born;
        if (this.known.get(key) === thing.born || gone >= 0 && gone <= LIFE) return;
        if (age > (laid(thing.kind) ? LIFE : thing.span + LATE)) return;
        if (age < STALE && Math.hypot(c.x - thing.x, c.z - thing.z) > 20 + age * 0.75) return;
        if (this.things.filter(t => t.from === food.slot && !laid(t.kind)).length >= 4) return;
        thing = this.put(food.slot, thing);
        if (age < STALE) this.race.emit("throw", racer, { item: thing.item, thing });
    }
}
