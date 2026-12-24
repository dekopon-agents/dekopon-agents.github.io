import { HANDLING, speedOf } from "./craft.js";
import { TRICKS } from "./tricks.js";
import { wrap } from "./route.js";

const REST = 0.25;

// Rivals ride the player's craft with the player's rules. What differs is taste: the line they like,
// how they spend boost and what they do with a wave.
export const RIVALS = {
    pip: { name: "Pip", drift: 0.6, wide: 1.0, boost: 0.55, hops: 0, tricks: [], swift: 0.935 },
    berry: { name: "Berry", drift: 2.2, wide: -2.0, boost: 0.10, hops: 0.1, tricks: ["leaf-spin"], swift: 0.945 },
    limey: { name: "Limey", drift: 1.5, wide: 2.6, boost: 0.35, hops: 1, tricks: ["peel-flip", "cedar-roll", "leaf-spin"], swift: 0.94 }
};

export class Driver {
    constructor(taste, seed = 1) {
        this.taste = taste;
        this.seed = seed;
        this.plan = null;
    }

    random() {
        this.seed = this.seed * 16807 % 2147483647;
        return this.seed / 2147483647;
    }

    /** Next input for this racer. */
    steer(racer, world, t, finale = null) {
        const { taste } = this, { craft: c, hints } = racer, { route } = world;
        const input = this.input ??= {};
        const speed = speedOf(c);
        const ahead = 7 + speed * 0.62;
        let offset = (taste.lane ?? 0) + taste.wide * Math.sin(racer.travelled * 0.017 + this.seed % 7) + Math.sin(t * 0.7 + taste.wide) * taste.drift;
        if (hints && hints.wish !== null) offset = hints.wish;
        // Round the buoy coming up before looking past it, or the short cut leads down its wrong side.
        const buoy = world.buoys[racer.next];
        let reach = ahead;
        if (buoy) {
            const until = route.ahead(racer.s, buoy.s);
            if (until > -2 && until < ahead + 22) offset = buoy.side > 0 ? Math.max(offset, buoy.offset + 3.4) : Math.min(offset, buoy.offset - 3.4);
            if (until > -2 && until < ahead) reach = Math.max(6.5, until + 1.5);
        }
        for (const arch of world.arches) if (route.ahead(racer.s, arch.s) > -2 && route.ahead(racer.s, arch.s) < ahead + 8) offset = Math.max(-1.2, Math.min(1.2, offset));
        if (hints?.gate) offset = Math.max(-3.4, Math.min(3.4, offset));
        const dare = taste.dare && !racer.duck ? finale?.line(racer, reach) : null;
        const aim = racer.duck ?? dare ?? route.at(racer.s + reach, offset, this.at ??= {});
        let want = wrap(Math.atan2(aim.x - c.x, aim.z - c.z) - c.yaw);
        // Shy away from rocks and other hulls in the way.
        for (const list of [world.rocks, racer.near ?? [], dare ? [] : world.finale?.shun ?? [], hints?.dread ?? []]) for (const o of list) {
            const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz);
            const room = (o.r ?? 1.2) + 2.4;
            if (d > 16 || d < 0.1) continue;
            const bearing = wrap(Math.atan2(dx, dz) - c.yaw);
            const miss = Math.abs(Math.sin(bearing)) * d;
            if (Math.abs(bearing) < 1 && miss < room) want -= Math.sign(bearing || 1) * (room - miss) / room * (1 - d / 16) * 1.1;
        }
        input.steer = Math.max(-1, Math.min(1, -want * 2.6));
        input.brake = Math.abs(want) > 0.75 && speed > 11 ? 0.8 : 0;
        input.throttle = Math.abs(want) > 1.2 ? 0.45 : 1;
        // Ease off when the bend ahead is tighter than the hull turns at this pace.
        const near = route.at(racer.s + 5, 0, this.bend ??= {}).yaw, far = route.at(racer.s + 5 + speed * 0.7, 0, this.bend).yaw;
        const bend = Math.abs(wrap(far - near)) / 0.7;
        if (bend > 1.3 && speed > 13 && !dare) { input.throttle = 0.25; input.brake = Math.max(input.brake, Math.min(0.6, bend - 1.3)); }
        input.hop = Boolean(hints?.hop);
        input.item = Boolean(hints?.item);
        if (c.meter > taste.boost && Math.abs(want) < 0.22 && bend < 0.7 && !c.flying) this.boosting = true;
        if (c.meter < 0.06 || Math.abs(want) > 0.5 || bend > 1.1) this.boosting = false;
        input.boost = Boolean(this.boosting);
        if (c.flying) {
            if (c.air < STEPS_IN && this.wants === undefined) {
                const able = taste.tricks.filter(name => TRICKS[name].length + 0.42 < 2 * c.vy / HANDLING.gravity);
                this.wants = able.length && !dare && this.random() < 0.8 ? able[Math.floor(this.random() * able.length)] : null;
            }
            if (this.wants && c.air > 0.12 && !c.trick) {
                if (this.wants === "leaf-spin") { input.steer = 1; input.hop = true; }
                if (this.wants === "peel-flip") { input.steer = 0; input.brake = 1; input.throttle = 0; input.hop = true; }
                if (this.wants === "cedar-roll") { input.steer = -1; input.boost = true; }
                this.wants = null;
            }
        } else {
            this.wants = undefined;
            if (taste.hops && !dare && speed > 12 && !c.hopRest) {
                // Hop just before the top of a crest, where it pays most.
                const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
                const here = world.surface(c.x, c.z, t), next = world.surface(c.x + sin * 2.4, c.z + cos * 2.4, t), later = world.surface(c.x + sin * 5, c.z + cos * 5, t);
                if (next - here > 0.10 && later < next && this.random() < taste.hops * 0.5) input.hop = true;
            }
        }
        return input;
    }
}

const STEPS_IN = 0.1;

/** How often a rival sees each thing coming. */
const SEES = { seeds: 0.15, fruit: 0.35, banana: 0.72, net: 0.25, mine: 0.75, reamer: 0.4 };

/**
 * What a rival does in the food fight. He has eyes and thumbs, not the numbers: he misses some of what lies ahead, takes
 * a moment to make up his mind, and throws when somebody is about there. His chance is his own, so that riding with
 * nothing to throw is the ride it always was.
 */
export class Mind {
    constructor(seed) {
        this.seed = Math.abs(Math.floor(seed)) % 2147483646 + 1;
        this.seen = new Map();
        this.rest = this.thumb = 0;
        this.held = 0;
        this.row = -1;
        this.hints = { wish: null, dread: [], gate: false, item: false, hop: false };
    }

    random() {
        this.seed = this.seed * 48271 % 2147483647;
        return this.seed / 2147483647;
    }

    think(racer, items) {
        const { hints } = this, { food, craft: c } = racer, { route } = items.world, { juicer } = items, { tick } = items;
        hints.item = hints.hop = hints.gate = false;
        hints.wish = null;
        hints.dread.length = 0;
        this.look(racer, items, tick);
        if (juicer) {
            const until = route.ahead(racer.s, juicer.s);
            hints.gate = until > -2 && until < 26;
            // Now and then he goes for the lever.
            if (until > 0 && until < 32) {
                this.pull ??= this.random() < 0.35;
                if (this.pull && items.press.by === null) hints.wish = 3.1;
            } else this.pull = undefined;
        }
        if (!food.held && !food.using) this.shop(racer, items, hints);
        if (c.netted > 0 && (this.thumb -= 1) <= 0) { hints.hop = true; this.thumb = 12 + Math.floor(this.random() * 14); }
        if (food.held !== this.held) { this.held = food.held; this.had = 0; this.rest = 0.8 + this.random() * 2.5; }
        if (!food.held) return hints;
        this.had += 1 / 60;
        this.rest -= 1 / 60;
        if (this.rest > 0) return hints;
        this.rest = REST;
        hints.item = this.random() < this.wants(racer, items) * 0.5;
        return hints;
    }

    /** What he has noticed of what flies and floats about, he keeps clear of. */
    look(racer, items, tick) {
        const { hints } = this, { craft: c, food } = racer;
        for (const thing of items.things) {
            if (thing.from === food.slot && tick - thing.born < 100) continue;
            const hunted = thing.kind === 6;
            if (hunted ? thing.to !== food.slot : Math.hypot(thing.ex - c.x, thing.ez - c.z) > 24) continue;
            if (!this.seen.has(thing)) this.seen.set(thing, this.random() < SEES[thing.item]);
            if (!this.seen.get(thing)) continue;
            // Hopping over a reamer takes the right moment, and he is only about right.
            if (hunted) { if (thing.born + thing.span - tick === 18 + Math.floor(this.random() * 26)) hints.hop = true; }
            else hints.dread.push({ x: thing.ex, z: thing.ez, r: thing.item === "mine" ? 3.5 : 1.2 });
        }
        if (this.seen.size > 60) for (const thing of this.seen.keys()) if (!items.things.includes(thing)) this.seen.delete(thing);
    }

    /** Toward one of the next crates, if he fancies it. */
    shop(racer, items, hints) {
        const { route } = items.world;
        for (const crate of items.crates) {
            const until = route.ahead(racer.s, crate.s);
            if (until < 1 || until > 42) continue;
            if (this.row !== crate.row) {
                this.row = crate.row;
                const row = items.crates.filter(o => o.row === crate.row && items.full(o));
                this.want = this.random() < 0.8 && row.length ? row[Math.floor(this.random() * row.length)] : null;
            }
            if (this.want && items.full(this.want)) hints.wish = this.want.offset;
            return;
        }
        this.row = -1;
    }

    /** How much he feels like throwing what he has: 0 not at all, 1 now. */
    wants(racer, items) {
        const { food, craft: c } = racer, late = this.had > 9 ? 0.5 : 0;
        if (food.held === 6) return items.prey(racer) ? 0.5 : 0;
        const behind = food.held === 3 || food.held === 5;
        if (!behind) return items.mark(racer, food.held === 2 ? 40 : 24) ? 1 : late * 0.3;
        for (const other of racer.near) {
            const dx = other.x - c.x, dz = other.z - c.z, d = Math.hypot(dx, dz);
            if (d > 5 && d < 26 && Math.cos(Math.atan2(dx, dz) - c.yaw) < -0.6) return 0.8;
        }
        return late;
    }
}
