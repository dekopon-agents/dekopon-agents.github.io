// Shortcuts: a way of its own from one point of the line to a later one, on every lap, for whoever takes it. Some go up a
// flume and over a waterfall. No three.js.
import { wrap } from "./route.js";

/** Metres from its start in which he can still turn into one, and how far outside its edge he may stray before he has left it. */
const DOOR = 40, STRAY = 4;
/** Metres before its end from which leaving it counts as having ridden it. */
const OUT = 16;
/** How far under the sea a flume begins. */
const FOOT = 0.4;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Water running up a slope and over the edge: straight, with rock on both sides. */
export class Falls {
    constructor(way, { at, long = 20, high = 3.6, wide = 16 }) {
        const { x, z, yaw } = way.at(at + long / 2);
        Object.assign(this, { x, z, yaw, long, high, wide, sin: Math.sin(yaw), cos: Math.cos(yaw), reach: Math.hypot(long, wide) / 2 });
    }

    /** Metres up the slope from its foot. */
    along(x, z) { return (x - this.x) * this.sin + (z - this.z) * this.cos + this.long / 2; }
    across(x, z) { return -(x - this.x) * this.cos + (z - this.z) * this.sin; }
    spot(along, across = 0) { const u = along - this.long / 2; return { x: this.x + this.sin * u - this.cos * across, z: this.z + this.cos * u + this.sin * across }; }

    /** Level where it leaves the sea, and still rising at the edge, which is what throws him. */
    rise(along) { const f = clamp(along / this.long, 0, 1); return (this.high + FOOT) * f * f * (2 - f) - FOOT; }

    /** Height of the running water at a point, or nothing. */
    height(x, z) {
        if (Math.abs(x - this.x) > this.reach || Math.abs(z - this.z) > this.reach) return -Infinity;
        const along = this.along(x, z);
        return along < 0 || along > this.long || Math.abs(this.across(x, z)) > this.wide / 2 ? -Infinity : this.rise(along);
    }
}

export class Way {
    /** path: what it goes through between leaving the line at s and coming back to it at to. */
    constructor({ route }, { name, s, to, path, wide = 7, falls = null }) {
        Object.assign(this, { name, s, to, wide });
        const through = [route.at(s - 14), route.at(s), ...path.map(([x, z]) => ({ x, z })), route.at(to), route.at(to + 14)], points = [];
        for (let i = 1; i < through.length - 2; i++) {
            const [a, b, c, d] = through.slice(i - 1, i + 3);
            const curve = (k, f) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f ** 3);
            for (let j = 0; j < 30; j++) points.push({ x: curve("x", j / 30), z: curve("z", j / 30) });
        }
        points.push(through.at(-2));
        // A point to every metre, or as near as comes out even.
        const steps = [0];
        for (let i = 1; i < points.length; i++) steps.push(steps[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
        this.long = steps.at(-1);
        this.count = Math.round(this.long);
        this.points = Array.from({ length: this.count + 1 }, (_, n) => {
            const s = n / this.count * this.long, past = steps.findIndex(v => v > s), i = past < 0 ? points.length - 1 : past, f = Math.min(1, (s - steps[i - 1]) / (steps[i] - steps[i - 1])), a = points[i - 1], b = points[i];
            return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
        });
        this.points.forEach((p, i, all) => { const a = all[Math.max(0, i - 1)], b = all[Math.min(this.count, i + 1)]; p.yaw = Math.atan2(b.x - a.x, b.z - a.z); });
        this.falls = falls && new Falls(this, falls);
    }

    /** Point so many metres along it, shifted to the right. */
    at(along, across = 0, out = {}) {
        const f = clamp(along / this.long * this.count, 0, this.count), i = Math.min(this.count - 1, Math.floor(f)), a = this.points[i], b = this.points[i + 1], t = f - i;
        out.yaw = a.yaw + wrap(b.yaw - a.yaw) * t;
        out.x = a.x + (b.x - a.x) * t - Math.cos(out.yaw) * across;
        out.z = a.z + (b.z - a.z) * t + Math.sin(out.yaw) * across;
        return out;
    }

    /** How far along it a point lies, and how far to the right of its middle. */
    on(x, z) {
        let best = Infinity, i = 0;
        this.points.forEach((p, n) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; i = n; } });
        const p = this.points[i], dx = x - p.x, dz = z - p.z;
        return { along: i / this.count * this.long + dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw), across: -dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw), off: Math.sqrt(best), yaw: p.yaw };
    }

    /** How far round the lap a place along it counts for. */
    counts(along) { return this.s + (this.to - this.s) * clamp(along / this.long, 0, 1); }

    /** Whether he is on it, having turned in at its start. Then his place in the race runs along it. */
    guide(racer, near, { route }) {
        const { craft: c } = racer, was = racer.way === this;
        if (!was && (racer.s < this.s - 10 || racer.s > this.s + DOOR + 10)) return false;
        const { along, across, off, yaw } = this.on(c.x, c.z);
        // Where the two ways part he is on whichever is nearer and goes his way.
        const heading = Math.atan2(c.vx, c.vz), turned = to => Math.abs(wrap(heading - to));
        const on = was ? off < this.wide + STRAY && along > 2 && along < this.long - 1 : off < this.wide && along > 6 && along < DOOR && off + 3 < near.distance && Math.hypot(c.vx, c.vz) > 2 && turned(yaw) < Math.min(1.2, turned(route.at(near.s).yaw));
        if (on) {
            near.s = this.counts(along);
            racer.along = along;
            racer.across = across;
        } else if (was && along >= this.long - OUT) racer.through = this;
        return on;
    }
}

/** Which shortcut a racer is on, if any. racer.through is one he has just come out of at the far end. */
export function take(world, racer, near) {
    racer.through = null;
    racer.way = !racer.cut && world.ways.find(way => way.guide(racer, near, world)) || null;
    return racer.way;
}
