import { HANDLING, speedOf } from "./craft.js";
import { TRICKS } from "./tricks.js";
import { wrap } from "./route.js";

// Rivals ride the player's craft with the player's rules. What differs is taste: the line they like,
// how they spend boost and what they do with a wave.
export const RIVALS = {
    pip: { name: "Pip", drift: 0.6, wide: 1.0, boost: 0.55, hops: 0, tricks: [], swift: 0.935 },
    berry: { name: "Berry", drift: 2.2, wide: -2.0, boost: 0.10, hops: 0.1, tricks: ["leaf-spin"], swift: 0.945 },
    limey: { name: "Limey", drift: 1.5, wide: 2.6, boost: 0.35, hops: 1, tricks: ["peel-flip", "cedar-roll", "leaf-spin"], swift: 0.94, ways: 0.5 }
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
        const { taste } = this, { craft: c } = racer, { route } = world;
        const input = this.input ??= {};
        const speed = speedOf(c);
        const ahead = 7 + speed * 0.62;
        let offset = (taste.lane ?? 0) + taste.wide * Math.sin(racer.travelled * 0.017 + this.seed % 7) + Math.sin(t * 0.7 + taste.wide) * taste.drift;
        // Round the buoy coming up before looking past it, or the short cut leads down its wrong side.
        const buoy = world.flow ? null : world.buoys[racer.next];
        let reach = ahead;
        if (buoy) {
            const until = route.ahead(racer.s, buoy.s);
            if (until > -2 && until < ahead + 22) offset = buoy.side > 0 ? Math.max(offset, buoy.offset + 3.4) : Math.min(offset, buoy.offset - 3.4);
            if (until > -2 && until < ahead) reach = Math.max(6.5, until + 1.5);
        }
        // Where nothing says which way to go, one likes this fast water and another that.
        if (world.flow) {
            const strip = world.strips.find(o => o.s !== undefined && route.ahead(racer.s, o.s) < ahead + 8);
            if (strip && strip !== this.strip) { this.strip = strip; this.likes = !taste.plain && this.random() < 0.6; }
            if (strip && this.likes) offset = strip.offset;
        }
        for (const arch of world.arches) if (route.ahead(racer.s, arch.s) > -2 && route.ahead(racer.s, arch.s) < ahead + 8) offset = Math.max(-1.2, Math.min(1.2, offset));
        // A shortcut is taken or left as he comes up to it.
        if (taste.ways) for (const way of world.ways) {
            const until = route.ahead(racer.s, way.s);
            if (until > 0 && until < ahead + 8) { if (this.offered !== way) { this.offered = way; this.fancies = this.random() < taste.ways; } }
            else if (this.offered === way && Math.abs(until) > 60) this.offered = null;
        }
        const past = this.offered && this.fancies ? -route.ahead(racer.s, this.offered.s) : -Infinity, way = racer.way ?? (past > -ahead && past < 30 ? this.offered : null);
        const dare = taste.dare && !racer.duck ? finale?.line(racer, reach) : null;
        const aim = racer.duck ?? dare ?? ride(way, route, racer.way ? racer.along : past, racer.s, reach, offset, this.at ??= {});
        let want = wrap(Math.atan2(aim.x - c.x, aim.z - c.z) - c.yaw);
        // Shy away from rocks and other hulls in the way.
        for (const list of [world.rocks, world.flow ? world.buoys : [], racer.near ?? [], dare ? [] : world.finale?.shun ?? []]) for (const o of list) {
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
        const line = racer.way ?? route, from = racer.way ? racer.along : racer.s, near = line.at(from + 5, 0, this.bend ??= {}).yaw, far = line.at(from + 5 + speed * 0.7, 0, this.bend).yaw;
        const bend = Math.abs(wrap(far - near)) / 0.7;
        if (bend > 1.3 && speed > 13 && !dare) { input.throttle = 0.25; input.brake = Math.max(input.brake, Math.min(0.6, bend - 1.3)); }
        input.hop = false;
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
            if (taste.hops && !dare && !way && speed > 12 && !c.hopRest) {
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

/** Where to aim: along the shortcut and out of it again, or along the line. */
function ride(way, route, along, s, reach, offset, out) {
    if (!way) return route.at(s + reach, offset, out);
    return along + reach < way.long ? way.at(along + reach, 0, out) : route.at(way.to + along + reach - way.long, 0, out);
}
