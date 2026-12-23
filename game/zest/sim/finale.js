// The surprise each course keeps for its last lap. The course says what it is and where; whatever changes is kept here
// with the race, so tests and ghosts can play it back. No three.js, and nothing here knows about graphics quality.
import { STEP } from "./craft.js";

/** One a race. Tours, Time Attack and Stunt Session pay it; Free Ride is for practice and pays nothing. */
export const BONUS = 10000;
/** Metres along the line at which he is told what is coming. */
const TELL = 95;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = f => f * f * (3 - 2 * f);

/** A spot with a heading, and where other things are as seen from it: how far ahead, and how far to the right. */
class Spot {
    constructor(x, z, yaw) { Object.assign(this, { x, z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw) }); }
    along(x, z) { return (x - this.x) * this.sin + (z - this.z) * this.cos; }
    across(x, z) { return -(x - this.x) * this.cos + (z - this.z) * this.sin; }
    at(along, across = 0) { return { x: this.x + this.sin * along - this.cos * across, z: this.z + this.cos * along + this.sin * across }; }
}

/** A ramp that waits under water until it is wanted. */
function ramp(world, { s, offset, turn = 0, ...shape }) {
    const at = world.route.at(s, offset), yaw = at.yaw + turn * Math.PI / 180;
    const made = { x: at.x, z: at.z, yaw, s, offset, ramp: true, finale: true, long: 8, wide: 5, high: 1.9, ...shape };
    made.deep = made.high + 1.2;
    made.sunk = made.deep;
    world.ramps.push(made);
    return made;
}

/** Off the end of a ramp, going the way it points. */
const left = (ramp, spot, c) => Math.abs(spot.across(c.x, c.z)) < ramp.wide / 2 + 0.8 && Math.abs(spot.along(c.x, c.z) - ramp.long / 2) < 3.5;

const HULL = 0.58, HEAD = 1.55;

/** Cedar Cove: a vault beside the line. The door swings and a ramp comes up to fly through it. */
class Vault {
    constructor(world, { s, offset, turn, long, wide, gap, size, up }) {
        this.takes = 4;
        this.ramp = ramp(world, { s, offset, turn, long, wide });
        this.from = new Spot(this.ramp.x, this.ramp.z, this.ramp.yaw);
        const { x, z } = this.from.at(gap);
        this.s = s;
        this.gap = gap;
        this.size = size;
        this.spot = new Spot(x, z, this.ramp.yaw);
        this.shun = [-1, 1].map(side => ({ ...this.spot.at(0, side * 1.2 * size), r: 1.6 * size }));
        // The model's own measurements, scaled: half its depth and width, the plinth's, the opening, and how high things are.
        for (const [key, value] of Object.entries({ deep: 1.58, wide: 1.85, foot: 1.98, base: 2.30, half: 1.28 })) this[key] = value * size;
        for (const [key, value] of Object.entries({ top: 3.85, sill: 0.48, spring: 2.05 })) this[key] = value * size + up;
        this.up = up;
    }

    set(world, k) { this.ramp.sunk = this.ramp.deep * (1 - k); }

    /** How far the door has swung, in radians. */
    swing(k) { return k * 2.25; }

    /** Its floor, for anyone who comes down inside. */
    floor(x, z) { return Math.abs(this.spot.along(x, z)) < this.deep && Math.abs(this.spot.across(x, z)) < this.half ? this.sill : -Infinity; }

    /** Half the width of the opening for a rider at a height. */
    clear(y) {
        if (y < this.sill - 0.35) return 0;
        const up = y + HEAD - this.spring;
        return up <= 0 ? this.half : Math.sqrt(Math.max(0, this.half ** 2 - up ** 2));
    }

    /** The deepest overlap with a hull: the way out and how far. */
    touch(c, k, out) {
        out.deep = 0;
        const { spot } = this, u0 = spot.along(c.x, c.z), v0 = spot.across(c.x, c.z);
        if (Math.abs(u0) > 14 || Math.abs(v0) > 14 || c.y > this.top) return false;
        const turn = c.yaw - spot.yaw, clear = this.clear(c.y), low = c.y < this.up + 0.3, deep = (low ? this.foot : this.deep) + HULL, wide = (low ? this.base : this.wide) + HULL;
        let nu = 0, nv = 0;
        const push = (far, a, b) => { if (far > out.deep) { out.deep = far; nu = a; nv = b; } };
        const swing = this.swing(k), hu = -1.62 * this.size, hv = -1.50 * this.size, du = -Math.sin(swing), dv = Math.cos(swing);
        for (const on of [0.42, 0, -0.42]) {
            const u = u0 + Math.cos(turn) * on, v = v0 - Math.sin(turn) * on;
            if (Math.abs(u) < deep && Math.abs(v) < wide && Math.abs(v) > clear - HULL) {
                const ways = [[deep + u, -1, 0], [deep - u, 1, 0], [wide - Math.abs(v), 0, Math.sign(v)]];
                if (clear > HULL) ways.push([Math.abs(v) - clear + HULL, 0, -Math.sign(v)]);
                push(...ways.reduce((a, b) => a[0] <= b[0] ? a : b));
            }
            // The door is a slab from its hinge outward.
            const reach = clamp((u - hu) * du + (v - hv) * dv, 0, 2.92 * this.size), pu = u - hu - du * reach, pv = v - hv - dv * reach, d = Math.hypot(pu, pv);
            push(HULL + 0.4 - d, d > 0.01 ? pu / d : -1, d > 0.01 ? pv / d : 0);
        }
        out.nx = nu * spot.sin - nv * spot.cos;
        out.nz = nu * spot.cos + nv * spot.sin;
        return out.deep > 0;
    }

    launched(c) { return left(this.ramp, this.from, c); }

    /** In at the front and out at the back, off the ramp. */
    passed(racer) {
        const { leap, craft: c } = racer, u = this.spot.along(c.x, c.z);
        if (!leap.inside) {
            if (u > -this.deep && c.flying) leap.inside = Math.abs(this.spot.across(c.x, c.z)) < this.half;
            return false;
        }
        return u > this.deep;
    }

    /** Landing short ends the try; coming down on the floor inside doesn't. */
    landed(racer) { if (!racer.leap.inside) racer.leap = null; }

    line(racer, reach) { return runUp(this, racer, reach, this.gap + this.deep); }
}

/** Where to steer for a ramp and on past it, or null while it is out of reach. */
function runUp({ ramp, from }, { craft: c }, reach, past) {
    const u = from.along(c.x, c.z), v = Math.abs(from.across(c.x, c.z));
    // The hull slides wide out of a turn, so ask for a little less than the middle.
    return u > -70 && u < past && v < 16 + Math.max(0, -u) * 0.3 ? from.at(u + reach * 0.8, (c.vx * from.cos - c.vz * from.sin) * 0.4) : null;
}

const KINDS = { vault: Vault };

/** What a course has in store, where it stands. */
export function setPiece(world) {
    const { finale } = world.course;
    return finale ? new KINDS[finale.kind](world, finale) : null;
}

const found = {};

/** One race's turn at it. */
export class Finale {
    constructor(race) {
        this.race = race;
        this.site = race.world.finale;
        this.practice = race.mode === "free" || race.mode === "stunt";
        this.open = this.practice || race.laps < 2;
        this.since = this.open ? this.site.takes : 0;
        this.told = {};
        this.set();
    }

    /** 0 shut to 1 open. */
    get k() { return smooth(clamp(this.since / this.site.takes, 0, 1)); }

    /** The sea and the ramps belong to the course, which races share: say how they are now. */
    set() { this.site.set(this.race.world, this.k); }

    /** Put everything back for whoever looks at the course next. */
    rest() {
        this.open = false;
        this.since = 0;
        this.set();
    }

    tell(stage) {
        if (this.told[stage]) return;
        this.told[stage] = true;
        this.race.emit("finale", this.race.player, { stage, ...this.race.world.course.finale });
    }

    step() {
        const { race, site } = this, { player } = race;
        if (!this.open && player.lap >= race.laps - 1) {
            this.open = true;
            this.tell("open");
        }
        if (this.open) this.since += STEP;
        this.set();
        if (race.time < 0 || player.finish !== null) return;
        const until = race.world.route.ahead(player.s, site.s);
        if (until < 8 || until > TELL) return;
        if (!this.open && player.lap === race.laps - 2) this.tell("soon");
        if (this.open && this.since > site.takes && !player.bonus) this.tell("near");
    }

    /** Solid parts, for whoever runs into them. */
    block(racer) { for (let i = 0; i < 4 && this.site.touch?.(racer.craft, this.k, found); i++) this.race.crash(racer, found.nx, found.nz, found.deep + 0.01, "vault"); }

    /** Too near to be set going again where he lies: he goes back to the line. */
    crowds(c) {
        const { spot, deep } = this.site;
        return Boolean(deep) && c.y < 9 && Math.abs(spot.across(c.x, c.z)) < 9 && Math.abs(spot.along(c.x, c.z)) < 24;
    }

    /** Launches and landings, from the race. */
    happened(racer, type, data) {
        if (type === "launch" && this.k > 0.95 && this.site.launched?.(racer.craft, racer, this.race.clock)) racer.leap = {};
        if (type === "wipeout") racer.leap = null;
        if (type === "land" && racer.leap && (data.bad || this.site.landed(racer, data))) {
            if (!data.bad) this.pay(racer);
            racer.leap = null;
        }
    }

    /** A way round that isn't the racing line may move his place along it. */
    guide(racer, near) { if (this.k > 0.95) this.site.guide?.(racer, near); else racer.cut = false; }

    watch(racer) {
        if (this.k > 0.95 && !racer.craft.down && this.site.crossed?.(racer, this.race.clock)) racer.leap = { until: this.race.clock + 4 };
        if (racer.leap?.until < this.race.clock) racer.leap = null;
        if (!racer.leap || !this.site.passed?.(racer)) return;
        racer.leap = null;
        this.pay(racer);
    }

    /** Once a race. Free Ride can do it all day for the fun of it. */
    pay(racer) {
        const { race } = this, free = race.mode === "free";
        if (racer.bonus && !free || racer.finish !== null) return;
        const paid = free ? 0 : BONUS;
        racer.bonus = paid;
        racer.score += paid;
        racer.craft.meter = 1;
        race.emit("finale", racer, { stage: "paid", ...race.world.course.finale, paid });
    }

    /** Where a rider who fancies it should steer, or null. */
    line(racer, reach) { return this.k > 0.95 && !(racer.bonus && racer.leap === null) ? this.site.line(racer, reach, this.race.clock) : null; }
}
