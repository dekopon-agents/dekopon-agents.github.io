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

/** Sunny Side Up: the breakers grow, and each brings a golden dekopon along on its crest, to one side of the line. */
class Wave {
    constructor(world, { s, over, crest, aside, reach }) {
        this.takes = 6;
        this.s = s;
        this.sea = world.sea;
        this.reach = reach;
        const r = this.roller = world.sea.waves.roller;
        this.calm = { height: r.height, crest: r.crest };
        this.big = { height: r.height * over, crest };
        // Where the line crosses each part of the breakers' run, so the dekopon always comes past it.
        this.path = [];
        for (let i = 0; i < world.route.count; i++) {
            const x = world.route.x[i] - r.x, z = world.route.z[i] - r.z, along = x * r.dx + z * r.dz, across = x * r.dz - z * r.dx;
            if (Math.abs(across) < r.width / 2 && Math.abs(along) < r.run / 2) this.path.push({ along, across: Math.min(across + aside, r.width * 0.28) });
        }
        this.path.sort((a, b) => a.along - b.along);
        const { x, z } = this.at(0);
        this.spot = new Spot(x, z, Math.atan2(r.dx, r.dz));
    }

    set(world, k) { for (const key in this.calm) this.roller[key] = this.calm[key] + (this.big[key] - this.calm[key]) * k; }

    /** Where the dekopon rides on a crest that has come this far. */
    at(along) {
        const { roller: r, path } = this, i = path.findIndex(p => p.along >= along), a = path[Math.max(0, i - 1)], b = path[i < 0 ? path.length - 1 : i];
        const f = b.along > a.along ? clamp((along - a.along) / (b.along - a.along), 0, 1) : 0, across = a.across + (b.across - a.across) * f;
        return { x: r.x + r.dx * along + r.dz * across, z: r.z + r.dz * along - r.dx * across, along, across };
    }

    /** Every dekopon out there now. */
    riders(t) {
        const { roller: r } = this, list = [], room = r.run / 2 - 24;
        for (let along = this.sea.rollerAt(r.x, r.z, t).front - r.apart * 2; along <= room; along += r.apart) if (along >= -room) list.push(this.at(along));
        return list;
    }

    /** Over the top from behind, beside the dekopon. On the water or well above it, as long as he comes down in one piece. */
    crossed(racer, t) {
        const { craft: c } = racer, { gap, front, strength } = this.sea.rollerAt(c.x, c.z, t), was = racer.gap;
        racer.gap = gap;
        if (!(was <= 0 && gap > 0 && gap < 5) || strength < 0.6) return false;
        const { x, z } = this.at(front);
        return Math.hypot(c.x - x, c.z - z) < this.reach;
    }

    landed(racer, { air }) { return air > 0.6; }

    line({ craft: c }, reach, t) {
        const { roller: r } = this, along = (c.x - r.x) * r.dx + (c.z - r.z) * r.dz, pace = Math.max(3, c.vx * r.dx + c.vz * r.dz - r.speed);
        let best = null;
        for (const rider of this.riders(t)) {
            const until = rider.along - along;
            if (until > -1 && until < 60 && (!best || until < best.until)) best = { until, meet: rider.along + r.speed * until / pace };
        }
        if (!best || best.meet > r.run / 2 - 20) return null;
        const to = this.at(best.meet), dx = to.x - c.x, dz = to.z - c.z, d = Math.hypot(dx, dz), k = Math.max(0, reach * 0.7 - d);
        return d < 75 ? { x: to.x + r.dx * k, z: to.z + r.dz * k } : null;
    }
}

/** Sandbox Shoals: the tide goes out and leaves a bar of packed wet sand, straight across a bend. */
class Tide {
    constructor(world, { s, to, drop, path, wide }) {
        this.takes = 7;
        Object.assign(this, { s, to, drop, wide });
        // Along the bar, and how far round the lap each metre of it counts for.
        this.parts = path.slice(1).map(([x, z], i) => { const [fx, fz] = path[i]; return { spot: new Spot(fx, fz, Math.atan2(x - fx, z - fz)), long: Math.hypot(x - fx, z - fz) }; });
        this.long = this.parts.reduce((sum, part) => sum + part.long, 0);
        this.spot = new Spot(...this.at(this.long / 2), this.parts[0].spot.yaw);
    }

    set(world, k) { world.sea.level = 0 - this.drop * k; }

    at(along, across = 0) {
        let left = along;
        for (const part of this.parts) {
            if (left <= part.long || part === this.parts.at(-1)) { const { x, z } = part.spot.at(left, across); return [x, z]; }
            left -= part.long;
        }
    }

    /** How far along the bar he is and how far off the middle of it. */
    on(c) {
        let best = null, before = 0;
        for (const { spot, long } of this.parts) {
            const along = clamp(spot.along(c.x, c.z), 0, long), off = Math.hypot(spot.along(c.x, c.z) - along, spot.across(c.x, c.z));
            if (!best || off < best.off) best = { along: before + along, off };
            before += long;
        }
        return best;
    }

    /** While he is on the bar his place in the race runs along it, and the buoys it goes past don't count. */
    guide(racer, near) {
        const { along, off } = this.on(racer.craft), was = racer.cut;
        // He joins it at the near end, coming off the line, and leaves by the sides or the far end.
        racer.cut = off < this.wide && along < this.long - 1 && (was || along < 30 && along > 0 && near.distance > 8 && Math.abs(racer.s - this.s) < 30);
        if (racer.cut) near.s = this.s + (this.to - this.s) * along / this.long;
        if (racer.cut && !was) racer.leap = { along };
        if (was && !racer.cut && racer.leap) racer.leap = { through: along >= this.long - 1 };
        return racer.cut;
    }

    passed(racer) {
        if (racer.leap.through === false) racer.leap = null;
        return Boolean(racer.leap?.through);
    }

    landed() { return false; }

    line(racer, reach) {
        const { craft: c, s, cut } = racer, until = this.s - s;
        if (!cut && (until > -2 || until < -20)) return null;
        const { along } = this.on(c), [x, z] = this.at(Math.max(along + reach * 0.8, 10));
        return { x, z };
    }
}

/** Half the opening between the lock's hinges, how long a gate leaf is, and how thick with the hull beside it. */
export const LOCK = { hinge: 7.4, leaf: 6.9, slab: 0.3, tower: 1.3 };

/** Yangzest: a lock beside the river. Its two pairs of red gates open and shut all race long, and the way through is shorter than the bend. */
class Lock extends Tide {
    constructor(world, { gates, ...place }) {
        super(world, { drop: 0, ...place });
        this.takes = 4;
        /** Where each pair hangs, looking down the lock. The first is what he sees. */
        this.gates = gates.map(along => { const { spot } = this.part(along), [x, z] = this.at(along); return new Spot(x, z, spot.yaw); });
        [this.spot] = this.gates;
        [this.gateAt, this.last] = gates;
        this.deep = LOCK.leaf;
    }

    part(along) {
        for (const part of this.parts) { if (along <= part.long || part === this.parts.at(-1)) return part; along -= part.long; }
    }

    set() {}

    /** He is on his way through from just before the first gates, if they are open, until he comes out or turns back. Whoever is between the gates belongs there, whatever they do behind him. */
    guide(racer, near, open) {
        const { along, off } = this.on(racer.craft), was = racer.cut, gate = this.gateAt, front = along < gate + 10 && Math.abs(racer.s - this.s) < gate + 30;
        racer.cut = off < this.wide + (was ? 4 : 0) && along < this.long - 1 && along > gate - 10 && (was || front && open || along > gate + 1 && along < this.last);
        if (racer.cut) near.s = this.s + (this.to - this.s) * along / this.long;
        if (racer.cut && !was && front) racer.leap = { along };
        if (was && !racer.cut && racer.leap) racer.leap = { through: along >= this.long - 1 };
        return racer.cut;
    }

    line(racer, reach) {
        const { craft: c, s, cut } = racer, past = s - this.s;
        if (!cut && (past < -6 || past > this.gateAt + 6)) return null;
        const [x, z] = this.at(this.on(c).along + Math.max(reach * 0.8, 8));
        return { x, z };
    }

    /** How far the leaves have swung, in radians: with the race until they lie along the walls. */
    swing(k) { return k * 1.42; }

    /** The deepest overlap with a hull: a tower or a leaf. k is how far each pair is open. */
    touch(c, k, out) {
        out.deep = 0;
        if (c.y > 6) return false;
        const { hinge, leaf, slab, tower } = LOCK;
        for (const [i, gate] of this.gates.entries()) {
            const swing = this.swing(k[i]);
            const u0 = gate.along(c.x, c.z), v0 = gate.across(c.x, c.z);
            if (Math.abs(u0) > 10 || Math.abs(v0) > 12) continue;
            const turn = c.yaw - gate.yaw;
            for (const on of [0.42, 0, -0.42]) {
                const u = u0 + Math.cos(turn) * on, v = v0 - Math.sin(turn) * on;
                for (const side of [-1, 1]) {
                    const du = Math.sin(swing), dv = -side * Math.cos(swing), reach = clamp(u * du + (v - side * hinge) * dv, 0, leaf);
                    for (const [pu, pv, r] of [[u - du * reach, v - side * hinge - dv * reach, slab], [u, v - side * (hinge + tower * 0.6), tower]]) {
                        const d = Math.hypot(pu, pv), far = HULL + r - d;
                        if (far <= out.deep) continue;
                        const nu = d > 0.01 ? pu / d : -1, nv = d > 0.01 ? pv / d : 0;
                        out.deep = far;
                        out.nx = nu * gate.sin - nv * gate.cos;
                        out.nz = nu * gate.cos + nv * gate.sin;
                    }
                }
            }
        }
        return out.deep > 0;
    }
}

/** Sunset Zest: the biggest ramp there is, past the crowd, with a rocket or two under whoever leaves it. */
class Jump {
    constructor(world, { s, offset, turn, long, wide, high, kick, air }) {
        this.takes = 5;
        this.ramp = ramp(world, { s, offset, turn, long, wide, high });
        this.from = this.spot = new Spot(this.ramp.x, this.ramp.z, this.ramp.yaw);
        this.s = s;
        this.kick = kick;
        this.air = air;
        this.posts = [-0.3, 0, 0.3].map(f => ({ ...this.spot.at(long * f), r: wide * 0.45 }));
    }

    get shun() { return this.ramp.sunk < this.ramp.high ? this.posts : NONE; }

    set(world, k) { this.ramp.sunk = this.ramp.deep * (1 - k); }

    launched(c) {
        if (!left(this.ramp, this.from, c) || c.vx * this.spot.sin + c.vz * this.spot.cos < 9) return false;
        c.vy = Math.max(c.vy, this.kick);
        return true;
    }

    landed(racer, { air }) { return air > this.air; }

    line(racer, reach) { return runUp(this, racer, reach, this.ramp.long / 2); }
}

const NONE = [];
const KINDS = { vault: Vault, wave: Wave, tide: Tide, lock: Lock, jump: Jump };

/** What a course has in store, where it stands. */
export function setPiece(world) {
    const { finale } = world.course;
    return finale ? new KINDS[finale.kind](world, finale) : null;
}

const found = {};

/** The race's turn at whatever its course has in store, or null. */
export const turnAt = race => race.world.finale && new (race.world.finale.gates ? LockTurn : Finale)(race);

/** One race's turn at it. */
class Finale {
    constructor(race) {
        this.race = race;
        this.site = race.world.finale;
        // With friends the race says when, so that it changes for everybody at once, whichever lap they are on.
        this.shared = race.friends && race.lastLap !== undefined;
        this.open = !this.shared && (race.mode === "free" || race.mode === "stunt" || race.laps < 2);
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
        const due = this.shared ? race.lastLap !== null && race.tick >= race.lastLap : player.lap >= race.laps - 1, now = due && !this.open;
        if (now) {
            this.open = true;
            this.tell("open");
        }
        if (this.shared && due) this.since = (race.tick - race.lastLap + 1) * STEP;
        else if (this.open) this.since += STEP;
        this.set();
        // Heard late, it changes all at once, perhaps with him in the middle of it.
        if (now && this.since > 0.5 && (site.touch?.(player.craft, this.k, found) || race.world.solids.touch(player.craft, found) || race.world.depth(player.craft.x, player.craft.z) < 0.2)) race.recover(player);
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
        if (this.k > 0.95 && !racer.craft.down && this.site.crossed?.(racer, this.race.clock)) racer.leap = { by: this.race.clock + 1, until: this.race.clock + 4 };
        // Over the crest he has a moment to leave the water: a hop somewhere further on isn't the jump.
        if (racer.leap?.until < this.race.clock || racer.leap?.by < this.race.clock && !racer.craft.flying) racer.leap = null;
        if (!racer.leap || !this.site.passed?.(racer)) return;
        racer.leap = null;
        this.pay(racer);
    }

    /** Once a race, and only to the player: rivals who blunder through it get nothing. Free Ride can do it all day for the fun of it. */
    pay(racer) {
        const { race } = this, free = race.mode === "free";
        if (racer !== race.player || racer.bonus && !free || racer.finish !== null || race.done) return;
        const paid = free ? 0 : BONUS;
        racer.bonus = paid;
        racer.score += paid;
        racer.craft.meter = 1;
        race.emit("finale", racer, { stage: "paid", ...race.world.course.finale, paid });
    }

    /** Heading for a ramp that is up, near enough to its middle to mean it. */
    aimed({ craft: c }) {
        const { from } = this.site;
        if (!from || this.k < 0.95) return false;
        const along = from.along(c.x, c.z);
        return along > -40 && along < 4 && Math.abs(from.across(c.x, c.z)) < 4 && c.vx * from.sin + c.vz * from.cos > 0;
    }

    /** Where a rider who fancies it should steer, or null. */
    line(racer, reach) { return this.k > 0.95 && !(racer.bonus && racer.leap === null) ? this.site.line(racer, reach, this.race.clock) : null; }
}

/** Seconds from one opening of the lock to about the next, how much of that is chance, how long it stays open, and how much longer the far gates do, so nobody who got in is shut in. */
const ROUND = 32, LATE = 6, STAY = 17, LONGER = 6, CLEAR = 6;

/** 0 to 1, the same for everybody who asks about the same round of the same race. */
function chance(seed, n) {
    let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n + 77, 0xc2b2ae35);
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d);
    h = Math.imul(h ^ h >>> 12, 0x297a2d39);
    return ((h ^ h >>> 15) >>> 0) / 4294967296;
}

/** How far a lock's gates are open at a time in the race, 0 to 1: nothing but the clock and the race's own number decide. */
export function gatesAt(seed, time, takes, far = false) {
    // Races don't all start at the same point of a round.
    time += chance(seed, -9) * ROUND;
    const now = Math.floor(time / ROUND);
    let most = 0;
    for (const n of [now - 1, now]) {
        const since = time - n * ROUND - 3 - chance(seed, n * 2) * LATE, left = STAY + chance(seed, n * 2 + 1) * LONGER + (far ? CLEAR : 0) - since;
        most = Math.max(most, Math.min(clamp(since / takes, 0, 1), clamp(left / takes + 1, 0, 1)));
    }
    return smooth(most);
}

/** The lock isn't kept for the last lap: it opens and shuts by itself, and whoever comes by at the right moment goes through. */
class LockTurn extends Finale {
    /** Both pairs, at a moment from now. */
    gates(later = 0) {
        const { race, site } = this;
        return this.resting ? [0, 0] : [false, true].map(far => gatesAt(race.chance, race.time + later, site.takes, far));
    }

    get k() { return this.both[0]; }

    set() {
        this.both = this.gates();
        this.open = this.k > 0.95;
    }

    rest() {
        this.resting = true;
        this.set();
    }

    /** Will both pairs still be open when he gets to them? */
    makes({ craft: c, s }) {
        const { race, site } = this, until = race.world.route.ahead(s, site.s) + site.gateAt, speed = Math.max(9, Math.hypot(c.vx, c.vz));
        const [first] = this.gates(until / speed), far = this.gates((until + site.last - site.gateAt) / speed)[1];
        return first > 0.95 && far > 0.95;
    }

    step() {
        this.set();
        const { race, site } = this, { player } = race;
        if (race.time < 0 || player.finish !== null) return;
        const until = race.world.route.ahead(player.s, site.s), lap = Math.floor(player.travelled / race.world.route.length);
        if (until < 8 || until > TELL || this.told.lap === lap) return;
        this.told.lap = lap;
        const stage = this.makes(player) ? "near" : "soon";
        race.emit("finale", player, { stage, ...race.world.course.finale });
    }

    block(racer) { for (let i = 0; i < 4 && this.site.touch(racer.craft, this.both, found); i++) this.race.crash(racer, found.nx, found.nz, found.deep + 0.01, "vault"); }

    guide(racer, near) { this.site.guide(racer, near, this.open); }

    /** Whoever fancies it makes up his mind where the ways part: turning in late ends on a tower. */
    line(racer, reach) {
        const past = racer.s - this.site.s;
        if (past < 8) racer.fancies = past > -6 && this.makes(racer);
        return racer.cut || racer.fancies ? this.site.line(racer, reach) : null;
    }
}
