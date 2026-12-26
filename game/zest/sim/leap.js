// What a big combo sets off: sparklers, and the map's own animal out of the water beside whoever did it. It is only for show.
// Where an animal is follows from the rider and the race's clock, so friends see one beside the right craft without being
// told: what they hear of him already says which tricks he landed. No three.js.
import { STEP, speedOf } from "./craft.js";
import { wrap } from "./route.js";

/**
 * How each one leaps. A course names its own: "animal": "salmon". To add another, make its model (models/animals.py says
 * how) and give it a row here.
 *
 * many, gap    how many leap, and the seconds between two of them
 * air          seconds from breach to splash
 * high         metres its middle gets above the water
 * out, ahead   metres to the side of the rider and in front of him at the top; long is how far it travels past him meanwhile
 * room         metres round it that have to be clear, so half as wide as it is
 * turn         how far it turns round to him at the top: 1 looks straight at the camera, 0 straight ahead
 * rear         degrees its nose is up at the top. Going up and coming down it follows its flight
 * stand        degrees the model's own nose is up already
 * walk         it stays up on its tail for a while instead of falling back at once
 * roll         turns about its own length on the way down
 * beat, sway   strokes a second of the model's two shape keys, and how far they go
 * big          scale
 * voice        what it says, in audio.js
 */
export const ANIMALS = {
    "flying-fish": { many: 5, gap: 0.13, air: 1.6, high: 1.75, out: 2.7, ahead: 3.4, long: 4.0, room: 0.9, turn: 0.86, rear: 24, stand: 0, walk: 0, roll: 0, beat: [5.5, 0.9], sway: [2.2, 0.5], big: 1.55, voice: "flutter" },
    salmon: { many: 3, gap: 0.24, air: 1.5, high: 2.0, out: 2.8, ahead: 3.2, long: 4.0, room: 0.8, turn: 0.90, rear: 38, stand: 0, walk: 0, roll: 1, beat: [4, 0.8], sway: [2.6, 1], big: 1.45, voice: "slap" },
    carp: { many: 2, gap: 0.30, air: 1.7, high: 2.3, out: 2.9, ahead: 3.2, long: 4.0, room: 0.9, turn: 0.90, rear: 46, stand: 0, walk: 0, roll: 0, beat: [3, 0.8], sway: [2.2, 1], big: 1.6, voice: "slap" },
    frog: { many: 1, gap: 0, air: 1.6, high: 2.1, out: 3.2, ahead: 3.1, long: 3.0, room: 1.1, turn: 0.95, rear: 0, stand: 0, walk: 0, roll: 0, beat: [0, 1], sway: [1.5, 0.8], big: 1.35, voice: "ribbit" },
    manta: { many: 1, gap: 0, air: 1.95, high: 2.5, out: 4.2, ahead: 4.6, long: 4.0, room: 1.9, turn: 0.95, rear: 88, stand: 90, walk: 0, roll: 0, beat: [1.6, 0.75], sway: [1.0, 1], big: 1.15, voice: "whale" },
    sailfish: { many: 1, gap: 0, air: 2.1, high: 1.5, out: 3.6, ahead: 4.0, long: 5.0, room: 1.3, turn: 0.68, rear: 52, stand: 0, walk: 1, roll: 0, beat: [3, 0.6], sway: [3.4, 0.8], big: 1.5, voice: "slap" }
};

/** What it takes: points for one landing, which is two tricks in one flight or the third new one of a chain. The very best is a fourth. */
export const BIG = 1500, GRAND = 4;
/** Seconds between two leaps for one rider, how long it waits for clear water, and from the landing to the breach. */
const REST = 6, PATIENCE = 2.5, SOON = 0.35;
/** Metres the camera is behind him, and how much of the view is kept clear on either side of a buoy, in radians. */
const BEHIND = 4.8, CLEAR = 0.07;
/** Seconds a chain of a friend's tricks lasts, as in the race. */
const CHAIN = 9;
/** How deep it starts and ends, so that its own size is out of sight. */
const DEEP = 0.9;

const TAU = Math.PI * 2;
const smooth = (v, a, b) => { const f = Math.max(0, Math.min(1, (v - a) / (b - a))); return f * f * (3 - 2 * f); };
const mix = (a, b, f) => a + (b - a) * f;

/** Which way he is seen to go: in a drift that is between his course and his bow. */
const bound = c => { const way = Math.atan2(c.vx, c.vz); return speedOf(c) > 3 ? way + wrap(c.yaw - way) * 0.5 : c.yaw; };

/** Seconds the whole of it takes. */
export const lengthOf = ({ many, gap, air }) => air + (many - 1) * gap;

/**
 * One animal of a leap, t seconds in. Returns null while it is under water, otherwise where it is beside its rider:
 * along and across (to his right) in metres, up from the water, then how it is turned, and its two shape keys.
 */
export function pose(kind, side, i, t, out = {}) {
    const f = (t - i * kind.gap) / kind.air;
    if (f <= 0 || f >= 1) return null;
    // Quick out of the water and quick into it, with a long moment in between.
    const hang = 0.62, g = f + hang * Math.sin(TAU * f) / TAU, top = 1 - Math.abs(2 * g - 1);
    const rise = kind.walk ? smooth(top, 0, 0.42) : 1 - (1 - top) ** 2, show = smooth(g, 0.10, 0.36) * (1 - smooth(g, 0.66, 0.92));
    // A school spreads out: the first in front, the others behind it and further off.
    const odd = i % 2 ? 1 : -1, row = Math.ceil(i / 2), spread = kind.many > 1 ? kind.room * 1.15 : 0;
    out.up = -DEEP + (kind.high + DEEP - row * 0.18) * rise;
    out.along = kind.ahead + (g - 0.5) * kind.long + (kind.many > 1 ? odd * row * spread * 0.85 : 0);
    out.across = side * (kind.out + (kind.many > 1 ? row * spread * 0.72 : 0) + (1 - show) * 0.5);
    // Round to look at him and at whoever is watching, and on round the same way before it goes in.
    const camera = Math.atan2(-out.across, -(BEHIND + out.along)), whole = Math.sign(camera) * TAU;
    out.yaw = g < 0.5 ? camera * kind.turn * smooth(g, 0.10, 0.36) : mix(camera * kind.turn, whole, smooth(g, 0.66, 0.96));
    const flight = kind.walk ? mix(70, -50, smooth(g, 0.25, 0.80)) : 62 * (1 - 2 * g);
    out.pitch = (mix(flight, kind.rear, show) - kind.stand) * Math.PI / 180;
    out.roll = kind.roll * TAU * smooth(g, 0.62, 0.95) * -side;
    const [beat, far] = kind.beat, [sway, wide] = kind.sway;
    out.beat = beat ? Math.sin(TAU * (beat * t + i * 0.3)) * far : (1 - smooth(g, 0.10, 0.30) * (1 - smooth(g, 0.72, 0.92))) * far;
    out.bend = Math.sin(TAU * (sway * t + i * 0.37)) * wide;
    out.show = show;
    return out;
}

/** Leaps going on in a race, and whose. */
export class Leaps {
    constructor(race) {
        this.race = race;
        this.name = race.world.course.animal ?? null;
        this.kind = ANIMALS[this.name] ?? null;
        /** { racer, start, side, x, z, yaw } */
        this.list = [];
        this.waiting = [];
        this.at = {};
    }

    /** Somebody's landing paid this. */
    combo(racer, { times, paid }) {
        const { race } = this;
        if (racer.driver || paid < BIG || race.clock - (racer.leapt ?? -REST) < REST) return;
        racer.leapt = race.clock;
        race.emit("show", racer, { grand: times >= GRAND });
        if (this.kind) this.waiting.push({ racer, from: race.clock + SOON, until: race.clock + PATIENCE });
    }

    step() {
        const { race, kind } = this;
        for (const racer of race.racers) if (racer.guest) this.overhear(racer);
        if (!kind) return;
        this.waiting = this.waiting.filter(wait => {
            const { racer, from, until } = wait;
            if (race.clock > until || racer.craft.down > 0 || !race.racers.includes(racer)) return false;
            if (race.clock < from) return true;
            const side = this.side(racer);
            if (!side) return true;
            const { x, z } = racer.craft;
            this.list.push({ racer, x, z, start: race.clock, side, yaw: bound(racer.craft) });
            race.emit("leap", racer, { animal: this.name, voice: kind.voice, air: lengthOf(kind) });
            return false;
        });
        this.list = this.list.filter(leap => {
            const { racer, start } = leap, c = racer.craft;
            // It doesn't swing about as he does.
            if (speedOf(c) > 3) leap.yaw = wrap(leap.yaw + wrap(bound(c) - leap.yaw) * Math.min(1, STEP * 3));
            // Put back on the course, he leaves it behind.
            const gone = Math.hypot(c.x - leap.x, c.z - leap.z) > 5;
            Object.assign(leap, { x: c.x, z: c.z });
            return !gone && race.clock - start < lengthOf(kind) && race.racers.includes(racer);
        });
    }

    /** A friend's tricks as they are seen from here. They count as they do in the race, near enough for a show. */
    overhear(racer) {
        const c = racer.craft, seen = racer.seen ??= { doing: null, time: 0, done: [], chain: [], left: 0, flying: false };
        const name = c.trick && c.trick.name !== "mustache-twirl" ? c.trick.name : null;
        if (seen.doing && (name !== seen.doing || c.trick.time < seen.time - 0.2)) {
            if (c.down <= 0 && seen.time > seen.length * 0.8) seen.done.push(seen.doing);
            seen.doing = null;
        }
        if (name) Object.assign(seen, { doing: name, time: c.trick.time, length: c.trick.length });
        if (c.down > 0) { seen.done = []; seen.chain = []; }
        if (seen.flying && !c.flying && seen.done.length) {
            let paid = 0, times = 0;
            for (const trick of seen.done.splice(0)) { seen.chain.push(trick); times = new Set(seen.chain).size; paid += 500 * times; }
            seen.left = CHAIN;
            this.combo(racer, { times, paid });
        }
        seen.flying = c.flying;
        if (!c.flying && (seen.left -= STEP) <= 0) seen.chain = [];
    }

    /** Which side of him there is room on: 1 right, -1 left, 0 neither. Deep and clear water all along the way, and no buoy behind it for him to miss. */
    side(racer) {
        const { race, kind } = this, { world } = race, { route, terrain, solids } = world, { craft: c } = racer;
        const speed = Math.max(6, speedOf(c)), heading = speedOf(c) > 3 ? Math.atan2(c.vx, c.vz) : c.yaw, near = route.nearest(c.x, c.z, racer.s, {});
        // Round the course if he is on it, otherwise straight on.
        const follows = near.distance < 14 && Math.abs(wrap(route.at(near.s).yaw - heading)) < 0.9, steps = Math.ceil(lengthOf(kind) / 0.15);
        const path = Array.from({ length: steps + 1 }, (_, i) => {
            const d = i * 0.15 * speed;
            return follows ? { ...route.at(near.s + d, near.offset * Math.max(0.4, 1 - d / 60)) } : { x: c.x + Math.sin(heading) * d, z: c.z + Math.cos(heading) * d, yaw: heading };
        });
        const others = race.racers.filter(r => r !== racer && Math.hypot(r.craft.x - c.x, r.craft.z - c.z) < 14);
        const { buoys, ramps, arches } = world, coming = [0, 1].map(k => buoys[(racer.next + k) % buoys.length]);
        const marks = [...buoys, ...ramps, ...arches.map(a => ({ ...a, wide: 7 }))].filter(b => Math.hypot(b.x - c.x, b.z - c.z) < steps * 0.15 * speed + 60);
        // Inside a bend it would be in front of where he is going.
        const bend = wrap(path[Math.ceil(steps / 2)].yaw - heading);
        const cost = [1, -1].map(side => {
            if (bend * -side > 0.6) return Infinity;
            let worst = Math.max(0, bend * -side) * 2 + others.reduce((sum, { craft: o }) => { const across = -(o.x - c.x) * Math.cos(heading) + (o.z - c.z) * Math.sin(heading); return sum + (across * side > 0 ? 1 : 0); }, 0);
            for (let i = 0; i <= steps; i++) {
                const { x, z, yaw } = path[i], sin = Math.sin(yaw), cos = Math.cos(yaw), seen = [];
                for (let k = 0; k < kind.many; k++) { const p = pose(kind, side, k, Math.min(i * 0.15, lengthOf(kind) - 0.01), this.at); if (p) seen.push({ along: p.along, across: p.across }); }
                for (const { along, across } of seen) {
                    const px = x + sin * along - cos * across, pz = z + cos * along + sin * across;
                    if (terrain.height(px, pz) > -0.9 || solids.touch({ x: px, z: pz, y: 0, deep: 0, yaw }, {})) return Infinity;
                    const angle = Math.atan2(across, along + BEHIND), away = Math.hypot(across, along + BEHIND), half = Math.asin(Math.min(1, kind.room * kind.big / away)) + CLEAR;
                    for (const b of marks) {
                        const dx = b.x - x, dz = b.z - z, on = dx * sin + dz * cos + BEHIND, off = -dx * cos + dz * sin, far = Math.hypot(on, off);
                        if (on < 2 || far > 55) continue;
                        if (Math.hypot(b.x - px, b.z - pz) < (b.wide ?? 2) / 2 + kind.room + 0.6) return Infinity;
                        // Only what he is about to ride round has to be read.
                        if (b.side && !coming.includes(b)) continue;
                        const gap = Math.abs(Math.atan2(off, on) - angle) - half - Math.atan2((b.wide ?? 1.6) / 2, far);
                        if (gap < 0 && far > away) return Infinity;
                        worst += Math.max(0, 0.3 - gap) / steps;
                    }
                }
            }
            return worst;
        });
        if (Math.min(...cost) === Infinity) return 0;
        return cost[0] <= cost[1] ? 1 : -1;
    }
}
