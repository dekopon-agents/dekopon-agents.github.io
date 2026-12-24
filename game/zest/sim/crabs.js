// The crabs. Where they live follows from the coastline alone, so a map nobody has drawn yet has them too, and what they
// do by themselves follows from the clock, so friends see the same ones. No three.js.
import { STEP } from "./craft.js";
import { settled } from "./plunge.js";

/** The strip of sand they like: from ankle deep to where it is no longer damp, and how far from it the sea may be. */
const LOW = -0.12, HIGH = 0.85, SEA = 9;
/** Metres between two homes, near the course and away from it, and how near that is. */
const APART = 9, FAR_APART = 26, COURSE = 48;
/** Metres each way along the beach that a crab runs. */
const RUN = 2.6;
/** What it does about a craft that has stopped: how far off it notices, how fast it comes, how near it gets, and how deep it wades. */
const NOTICE = 8, PACE = 4.2, REACH = 1.5, WADE = -0.45;
/** Slower than this, he is parked. */
const PARKED = 2.2;
/** Seconds he has been parked before it sets off, that it waves its claws about before it pinches, and that it leaves him alone afterwards. */
const PATIENCE = 0.4, AIM = 0.45, REST = 5;
/** Metres a second straight up, a little less than his own hop. */
const YELP = 3.7;

const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const smooth = f => { f = Math.max(0, Math.min(1, f)); return f * f * (3 - 2 * f); };
const homes = new WeakMap();

/** Every crab's home on a map: { x, z, yaw to the sea, run, big, beat, follows, late }. A small one follows the big one before it. */
export function crabsOf(world) {
    if (homes.has(world)) return homes.get(world);
    const { terrain, route } = world, list = [], line = [], half = terrain.size / 2 - 12, sand = (x, z) => { const h = terrain.height(x, z); return h > LOW && h < HIGH; };
    for (let s = 0; s < route.length; s += 9) line.push(route.at(s));
    const near = (x, z) => line.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < COURSE ** 2);
    const spots = [];
    for (let x = -half; x < half; x += 4) for (let z = -half; z < half; z += 4) {
        const at = spots.length + x * 3.1 + z * 7.7, px = x + hash(at) * 3, pz = z + hash(at + 1) * 3;
        if (sand(px, pz)) spots.push({ x: px, z: pz, near: near(px, pz), first: hash(at + 2) });
    }
    // Those the riders can see choose first.
    spots.sort((a, b) => b.near - a.near || a.first - b.first);
    for (const { x, z, near: close, first } of spots) {
        const e = 1.5, dx = terrain.height(x - e, z) - terrain.height(x + e, z), dz = terrain.height(x, z - e) - terrain.height(x, z + e), n = Math.hypot(dx, dz);
        if (n < 0.02 || terrain.height(x + dx / n * SEA, z + dz / n * SEA) > -0.3) continue;
        // Not where the bed drops away and nobody could park, nor under the rim of a pool.
        if (terrain.height(x + dx / n * 2 * REACH, z + dz / n * 2 * REACH) < WADE || terrain.height(x - dx / n * 1.2, z - dz / n * 1.2) > 1.5 || world.covered(x, z)) continue;
        if (list.some(o => (o.x - x) ** 2 + (o.z - z) ** 2 < (close ? APART : FAR_APART) ** 2)) continue;
        const yaw = Math.atan2(dx, dz), clear = d => sand(x + Math.cos(yaw) * d, z - Math.sin(yaw) * d) && !world.solids.touch({ x: x + Math.cos(yaw) * d, z: z - Math.sin(yaw) * d, y: 0.4, deep: 0, yaw }, {});
        let run = RUN;
        while (run > 0.6 && ![-1, -0.5, 0, 0.5, 1].every(k => clear(run * k))) run -= 0.5;
        if (run <= 0.6) continue;
        const home = { id: list.length, x, z, yaw, run, big: 1.25 + hash(first * 71) * 0.55, beat: hash(first * 91), follows: null, late: 0 };
        list.push(home);
        // Some have a family, who do whatever they do a moment later.
        const young = hash(first * 57) < 0.42 ? 2 + Math.floor(hash(first * 33) * 2) : 0;
        for (let i = 1; i <= young; i++) list.push({ ...home, id: list.length, big: 0.62 - i * 0.06, follows: home, late: 0.2 + i * 0.17 });
    }
    homes.set(world, list);
    return list;
}

/** Where a crab is when nobody bothers it: a dash along the beach, a long look round, and back. pace is how fast its legs go, to its left or right. */
export function scuttle(home, clock, out = {}) {
    const every = 5.5 + home.beat * 3.5, t = ((clock - home.late) / every + home.beat * 7) % 1, f = (t + 1) % 1;
    const there = smooth(f / 0.14), back = smooth((f - 0.5) / 0.14), along = (there - back) * 2 - 1;
    // The little ones trail behind on whichever side it came from.
    const d = along * home.run, moving = f < 0.14 ? 1 : f > 0.5 && f < 0.64 ? -1 : 0;
    const behind = home.follows ? home.late * 1.6 : 0;
    out.x = home.x + Math.cos(home.yaw) * d - Math.sin(home.yaw) * behind;
    out.z = home.z - Math.sin(home.yaw) * d - Math.cos(home.yaw) * behind;
    out.yaw = home.yaw;
    out.pace = moving;
    return out;
}

/** The crabs of one race, and whom they are after. */
export class Crabs {
    constructor(race) {
        this.race = race;
        this.homes = crabsOf(race.world);
        /** Crabs away from home, by the id of the home: { home, x, z, yaw, pace, racer, stage, time }. */
        this.out = new Map();
        this.spot = {};
    }

    /** Where one is now. */
    at(home) { return this.out.get(home.id) ?? scuttle(home, this.race.clock, this.spot); }

    step() {
        const { race, out } = this;
        if (race.time < 0) return;
        for (const racer of race.racers) if (!racer.driver) this.watch(racer);
        for (const crab of out.values()) this.chase(crab);
    }

    /** Somebody has stopped where a crab can get at him. */
    watch(racer) {
        const { race } = this, { craft: c } = racer, { terrain } = race.world;
        const parked = !c.flying && c.down <= 0 && Math.hypot(c.vx, c.vz) < PARKED && terrain.height(c.x, c.z) > WADE;
        racer.parked = parked ? (racer.parked ?? 0) + STEP : 0;
        racer.spared = Math.max(0, (racer.spared ?? 0) - STEP);
        if (racer.parked < PATIENCE || racer.spared > 0 || [...this.out.values()].some(crab => crab.racer === racer)) return;
        let best = null, close = NOTICE;
        for (const home of this.homes) {
            if (home.follows || Math.abs(home.x - c.x) > NOTICE + RUN || Math.abs(home.z - c.z) > NOTICE + RUN || this.out.has(home.id)) continue;
            const { x, z } = scuttle(home, race.clock, this.spot), d = Math.hypot(x - c.x, z - c.z);
            if (d < close) { best = home; close = d; }
        }
        if (!best) return;
        const { x, z, yaw } = scuttle(best, race.clock, this.spot);
        this.out.set(best.id, { home: best, x, z, yaw, pace: 0, racer, stage: "after", time: 0 });
    }

    chase(crab) {
        const { race, out } = this, { racer, home } = crab, { craft: c } = racer;
        crab.time += STEP;
        const go = (x, z, stop) => {
            const dx = x - crab.x, dz = z - crab.z, d = Math.hypot(dx, dz), step = Math.min(Math.max(0, d - stop), PACE * STEP);
            if (d > 0.01) { crab.x += dx / d * step; crab.z += dz / d * step; }
            // It runs sideways, whichever way that is.
            const right = dx * Math.cos(crab.yaw) - dz * Math.sin(crab.yaw);
            crab.pace = step > PACE * STEP * 0.3 ? Math.sign(right) || 1 : 0;
            return d - step;
        };
        const face = (yaw, rate) => { crab.yaw += Math.atan2(Math.sin(yaw - crab.yaw), Math.cos(yaw - crab.yaw)) * Math.min(1, STEP * rate); };
        if (crab.stage === "home") {
            const { x, z, yaw } = scuttle(home, race.clock, this.spot);
            face(yaw, 5);
            if (go(x, z, 0) < 0.15) out.delete(home.id);
            return;
        }
        const to = Math.atan2(c.x - crab.x, c.z - crab.z), gone = !race.racers.includes(racer) || racer.parked === 0 && crab.stage === "after" || Math.hypot(c.x - crab.x, c.z - crab.z) > NOTICE * 1.6;
        if (gone && crab.stage !== "proud") { crab.stage = "home"; crab.time = 0; return; }
        if (crab.stage === "after") {
            // Side on until it is there, then it turns to him.
            const left = go(c.x, c.z, REACH);
            face(left > REACH + 0.6 ? to + Math.PI / 2 : to, left > REACH + 0.6 ? 7 : 12);
            if (left < REACH + 0.05) { crab.stage = "aim"; crab.time = 0; }
        } else if (crab.stage === "aim") {
            crab.pace = 0;
            face(to, 14);
            if (crab.time > AIM) { crab.stage = "proud"; crab.time = 0; this.pinch(crab); }
        } else if (crab.time > 1.6) { crab.stage = "home"; crab.time = 0; }
    }

    /** A yelp and a hop. It costs him nothing: no speed, no level, no place. */
    pinch({ racer, x, z }) {
        const { race } = this, { craft: c } = racer;
        racer.spared = REST;
        // A friend's own page makes him hop.
        if (!racer.guest) {
            settled(c);
            c.vy = Math.max(c.vy, 0) + YELP;
            c.hopRest = 0.55;
            c.hopped = true;
        }
        race.emit("pinch", racer, { x, z });
    }
}
