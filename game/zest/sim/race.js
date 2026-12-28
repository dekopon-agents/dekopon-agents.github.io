import { COUGH, LEVELS, STEP, WHIRL, newCraft, ride, speedOf } from "./craft.js";
import { GAIN, build, change } from "./flow.js";
import { settled } from "./plunge.js";
import { BIG_ZEST, perform } from "./tricks.js";
import { Driver } from "./ai.js";
import { castOf, field } from "./casts.js";
import { turnAt } from "./finale.js";
import { Crabs } from "./crabs.js";
import { Leaps } from "./leap.js";
import { wrap } from "./route.js";
import { DRY, GRACE, OFF, WARN, sandClock, wrongClock } from "./guide.js";
import { FAR } from "./signs.js";
import { missed, through } from "./hoops.js";
import { take } from "./ways.js";
import { TOW, TRAILING, help, tow, wait } from "./pack.js";

export const COUNTDOWN = 3;
export const DOWN = 1.25;
const REACH = 2.0;
const HULL = 1.05;
/** Where the hull feels for ground: ahead and to the right of its middle. */
const FEET = [[0, 0], [1.0, 0], [-0.95, 0], [0, 0.6], [0, -0.6]];
/** Seconds inside something solid before he is put back. */
const WEDGED = 0.7;
/** How far off the river's own direction still counts as grazing its wall, in radians. */
const GRAZE = 0.9;
const CHAIN = 9;
/** How he rides on once he is over the line and the camera has let him go. */
const HOMEWARD = { drift: 0.4, wide: 0, boost: 2, hops: 0, tricks: [], plain: true };
const FILL = { buoy: 0.09, trick: 0.20, landing: 0.05, "zest-segment": 0.09 };
/** What there is one of in a race, however often he comes by. */
export const ONCE = new Set(["golden-dekopon", "dekopon-seed"]);
/** Points for a buoy picked up, and for the last of them. */
const SEED = 250, EVERY_SEED = 5000;
/** Seconds a missed arch costs, and metres a second at which whoever is still riding is taken to finish. */
const FINE = 1, PACE = 18.5;
const NOBODY = { throttle: 0, brake: 0, steer: 0, hop: false, boost: false };

/** Scratch for the solids' answer. */
const found = {};

/** Most who can ride together. */
export const SEATS = 8;
/** Metres in front, or seconds, that make a pass between friends: side by side, two hulls swap several times a second. */
const PASS = { by: 1, after: 0.3 };

/**
 * Modes: tour (rivals, laps), attack (clock, ghost), stunt (score against a timer), free.
 * With friends there are riders instead of rivals, front of the grid first: { seat, name, outfit, mine, loose }. All but mine
 * are guests, whom somebody else rides: here they are only carried forward from what was last heard of them. A loose
 * one is out on the water without being in the race. Time is then the shared tick, and start is the tick of Go.
 */
export class Race {
    constructor(world, { mode = "tour", botanical = false, laps = world.course.laps ?? 2, seed = 5, player = null, riders = null, tick = 0, start = tick, lastLap, catchUp = false, chance = riders ? start : seed } = {}) {
        this.world = world;
        /** Whatever is left to chance follows from this and the clock. Friends share the tick they started at. */
        this.chance = chance;
        this.mode = mode;
        this.laps = laps;
        this.friends = Boolean(riders);
        this.botanical = botanical;
        this.time = -COUNTDOWN;
        this.clock = 0;
        if (riders) {
            // The tick the last lap's surprise begins: null until it is known, undefined when there is no race on.
            Object.assign(this, { start, lastLap, catchUp, lead: 0, second: 0, standing: [] });
            this.at(tick);
        }
        this.events = [];
        this.taken = new Map();
        this.floats = world.floats.map(f => ({ ...f, y: 0, vx: 0, vy: 0, vz: 0, spin: 0 }));
        this.racers = [];
        this.finale = turnAt(this);
        if (riders) riders.forEach((rider, i) => this.admit(rider, i, player));
        else {
            this.add("deke", player, { name: "Deke" });
            if (mode === "tour") field(world.course, castOf(this)).forEach(({ who, taste }, i) => this.add(who, new Driver(taste, seed * 31 + i * 7 + 1), { name: taste.name }));
            this.player = this.racers[0];
            // Two rows behind the line, the player last on the grid.
            [...this.racers.slice(1), this.player].forEach((racer, i) => this.line(racer, i));
        }
        this.crabs = new Crabs(this);
        this.leaps = new Leaps(this);
        this.left = mode === "stunt" ? 90 : mode === "attack" ? world.course.clock?.start ?? 30 : Infinity;
        this.done = false;
    }

    add(who, driver, more) {
        const racer = {
            who, driver, craft: newCraft(), s: 0, lap: 0, travelled: 0, next: 0, gate: 0, sectorClean: true, place: 1, finish: null, lapTimes: [], lapStart: 0,
            shield: false, lost: 0, wrong: 0, stuck: 0, beached: 0, pressed: {}, last: { ...NOBODY }, near: [],
            score: 0, chain: [], chainLeft: 0, pending: 0, best: 0, bestChain: [], seeds: 0, buoysClean: 0, buoysMissed: 0, streak: 0, built: 0, close: 0, air: 0, longest: 0, golden: [], tricksLanded: 0, wipeouts: 0, segments: 0,
            leap: null, bonus: 0, cut: false, way: null, along: 0, across: 0, arch: null, arches: 0, due: 0, spared: -Infinity, owed: 0, missed: 0, tow: 0, towedBy: null, ...more
        };
        this.racers.push(racer);
        return racer;
    }

    /** A friend takes a place on the water. Racers are kept in seat order, so that every screen settles a heap of them the same way. */
    admit({ seat, name, outfit, mine = false, loose = false }, place = seat, driver = null) {
        const racer = this.add(mine ? "deke" : "friend-" + seat, mine ? driver : null, { seat, name, outfit, loose, guest: !mine, act: NOBODY, shoves: [], closing: 0 });
        this.racers.sort((a, b) => a.seat - b.seat);
        if (mine) this.player = racer;
        if (!loose) this.standing.push(racer);
        this.line(racer, place);
        return racer;
    }

    dismiss(racer) {
        for (const list of [this.racers, this.standing]) if (list.includes(racer)) list.splice(list.indexOf(racer), 1);
    }

    /** Onto the grid, two to a row, place 0 in front. */
    line(racer, place) {
        const { route } = this.world, back = 6 + Math.floor(place / 2) * 5, at = route.at(-back, place % 2 ? 2.6 : -2.6);
        Object.assign(racer.craft, { x: at.x, z: at.z, yaw: at.yaw, y: this.world.surface(at.x, at.z, this.clock) });
        racer.s = route.length - back;
        racer.travelled = racer.s - route.length;
    }

    /** With friends the shared tick is the only clock, for the race and the waves alike. */
    at(tick) {
        this.tick = tick;
        this.time = (tick - this.start) * STEP;
        this.clock = tick * STEP;
    }

    emit(type, racer, data = {}) { this.events.push({ type, racer, who: racer?.who, ...data }); }

    /** Something far out on the open sea, for whoever goes to look in Free Ride. */
    explore() {
        const { secret } = this.world.course, { craft: c } = this.player;
        if (this.mode !== "free" || this.discovered || !secret || Math.hypot(c.x - secret.x, c.z - secret.z) > secret.r) return;
        this.discovered = true;
        this.emit("secret", this.player, { name: secret.name, say: secret.say });
    }

    /** Events since the last call. */
    drain() { return this.events.splice(0); }

    step(input) {
        const { world } = this;
        if (this.friends) this.at(this.tick + 1);
        else {
            this.time += STEP;
            this.clock += STEP;
        }
        const t = this.clock;
        const go = this.time >= 0;
        this.finale?.step();
        if (go && this.time - STEP < 0) this.emit("go");
        else if (!go && Math.ceil(-this.time) !== Math.ceil(-(this.time - STEP))) this.emit("count", null, { left: Math.ceil(-this.time) });
        // Alone against the clock or the scorecard there is nobody to follow.
        if (go && (this.friends || this.mode === "tour")) for (const racer of this.racers) tow(racer, this.racers);
        for (const racer of this.racers) {
            const c = racer.craft;
            if (racer.guest) { this.follow(racer, t); continue; }
            racer.near.length = 0;
            for (const other of this.racers) if (other !== racer && other.craft.down <= 0) racer.near.push(other.craft);
            let act = racer.driver ? racer.driver.steer(racer, world, t, this.finale) : input;
            if (!go) act = NOBODY;
            else if (racer.finish !== null && !racer.driver) {
                act = (racer.homeward ??= new Driver(HOMEWARD)).steer(racer, world, t);
                act.throttle *= 0.7;
            }
            racer.act = go ? act : input;
            this.press(racer, act);
            if (c.down > 0) this.recovering(racer);
            else {
                const emit = (type, data) => this.happened(racer, type, data);
                perform(c, act, racer.pressed, emit);
                // Hop doubles as the trick button, so it only lifts the hull when he is on the water.
                ride(c, act, world, t, emit, this.swift(racer));
                this.obstacles(racer, t);
            }
            if (go) {
                this.track(racer);
                if (world.flow) build(this, racer);
                this.finale?.watch(racer);
                this.beach(racer);
            }
            this.collect(racer, t);
            if (racer.chainLeft > 0 && !c.flying) {
                racer.chainLeft -= STEP;
                if (racer.chainLeft <= 0) racer.chain = [];
            }
        }
        this.bump();
        this.bob(t);
        this.rank();
        this.explore();
        this.crabs.step();
        this.leaps.step();
        if (go && this.left !== Infinity && !this.done) {
            this.left -= STEP;
            if (this.left <= 0) {
                this.left = 0;
                this.end();
            }
        }
    }

    /** One tick of somebody else's ride. Only they can say what became of it, so nothing is judged, won or lost here. */
    follow(racer, t) {
        const { route } = this.world;
        this.carry(racer, this.time >= 0 ? racer.act : NOBODY, t, (type, data) => { if (type === "land" || type === "lurch") this.emit(type, racer, data); });
        const { s } = route.nearest(racer.craft.x, racer.craft.z, racer.s, this.found ??= {});
        racer.travelled += route.ahead(racer.s, s);
        racer.s = s;
    }

    /** The craft's own rules and no others: where he is a tick later if he goes on as he is. */
    carry(racer, act, t, emit = QUIET) {
        const c = racer.craft;
        if (c.down > 0) {
            if (this.wallow(racer, t)) this.setOff(racer);
            return;
        }
        perform(c, act, NOBODY, emit);
        ride(c, act, this.world, t, emit, this.swift(racer));
        // Too sudden to wait for word of it: he would be drawn riding on through.
        for (const buoy of this.world.buoys) if (this.touches(racer, buoy, t) && !racer.shield && !c.whirl) this.spun(racer, buoy);
    }

    press(racer, act) {
        const { last, pressed } = racer;
        pressed.hop = act.hop && !last.hop;
        pressed.boost = act.boost && !last.boost;
        pressed.up = act.throttle > 0.5 && last.throttle <= 0.5;
        pressed.down = act.brake > 0.5 && last.brake <= 0.5;
        last.hop = act.hop; last.boost = act.boost; last.throttle = act.throttle; last.brake = act.brake;
    }

    swift(racer) {
        let swift = 1;
        if (racer.driver) {
            swift = racer.driver.taste.swift * (this.world.course.pace ?? 1);
            // Rivals ease off when well ahead of the player and dig in when behind, by at most five percent.
            const gap = this.player.travelled - racer.travelled;
            if (racer.driver.taste.swift < 1) swift *= 1 + Math.max(-0.05, Math.min(0.05, gap / 600));
        }
        // Rivals leave each other's wake alone, or the pack would run away from him.
        if (!racer.driver || racer.driver.taste.swift === 1) swift *= 1 + TOW.most * racer.tow;
        if (this.catchUp && !racer.loose) swift *= racer.travelled < this.lead ? 1 + help(this.lead - racer.travelled) : 1 - wait(this.lead - this.second);
        const { x, z } = racer.craft;
        if (!racer.craft.flying) for (const zone of this.world.zones) if (Math.hypot(x - zone.x, z - zone.z) < zone.r) {
            swift *= 0.6;
            if (!racer.inZone && !racer.guest) { racer.inZone = true; this.emit("zone", racer); }
            return swift;
        }
        racer.inZone = false;
        return swift;
    }

    /** So far behind his friends that a mishap costs him no engine: it would only put him further back. */
    trails(racer) { return this.catchUp && !racer.loose && this.lead - racer.travelled > TRAILING; }

    happened(racer, type, data = {}) {
        const c = racer.craft;
        if (type === "launch" && data.big) c.tricks.push(BIG_ZEST);
        // Once time is up nothing more counts, whatever he was in the middle of.
        if (type === "land" && !(this.done && racer === this.player)) {
            racer.air += data.air;
            racer.longest = Math.max(racer.longest, data.air);
            if (data.bad) { c.tricks = []; this.wipeout(racer, "landing"); }
            else {
                if (data.air > 0.45) racer.score += Math.round(data.air * 50);
                // Hopping along the flat pays nothing by itself, or it would keep the boost going for ever.
                this.bank(racer, data.clean && !data.hopped);
            }
        }
        this.emit(type, racer, data);
        this.finale?.happened(racer, type, data);
    }

    /** Pay for the tricks landed in one flight. Each different trick in the chain raises the multiplier. */
    bank(racer, clean) {
        const c = racer.craft;
        const done = c.tricks.splice(0);
        if (clean) c.meter = Math.min(1, c.meter + FILL.landing);
        if (this.world.flow) change(this, racer, (clean ? GAIN.landing : 0) + done.filter(name => name !== BIG_ZEST).length * GAIN.trick);
        if (!done.length || (done.length === 1 && done[0] === BIG_ZEST && c.peak < 1.5)) return;
        let paid = 0;
        for (const name of done) {
            racer.chain.push(name);
            const times = Math.min(5, new Set(racer.chain).size + (this.mode === "stunt" ? Math.floor(racer.chain.length / 4) : 0));
            paid += 500 * times;
            racer.tricksLanded++;
            c.meter = Math.min(1, c.meter + FILL.trick);
        }
        racer.chainLeft = CHAIN;
        racer.score += paid;
        racer.pending = paid;
        const times = Math.min(5, new Set(racer.chain).size);
        if (paid > racer.best) { racer.best = paid; racer.bestChain = [...racer.chain]; }
        this.emit("combo", racer, { tricks: done, chain: [...racer.chain], times, paid });
        this.leaps.combo(racer, { times, paid });
    }

    wipeout(racer, why) {
        const c = racer.craft;
        if (c.down > 0 || racer.finish !== null && !racer.driver) return;
        const sandy = this.world.depth(c.x, c.z) < 1.2;
        c.sandy = sandy;
        c.down = c.fell = DOWN + (sandy ? 0.25 : 0);
        // Sand stops a hull dead.
        if (sandy) { c.vx *= 0.3; c.vz *= 0.3; }
        c.trick = null;
        c.flip = c.twist = c.barrel = 0;
        c.spinout = c.whirl = 0;
        racer.built = 0;
        c.boosting = false;
        racer.chain = [];
        racer.wipeouts++;
        if (!this.trails(racer)) c.level = Math.max(0, c.level - 1);
        racer.leap = null;
        this.emit("wipeout", racer, { why, sandy });
    }

    /** Off his craft, which slides on and bobs up. True once he is back on it. */
    wallow(racer, t) {
        const c = racer.craft, { world } = this;
        c.down -= STEP;
        c.vx *= 0.94; c.vz *= 0.94;
        c.x += c.vx * STEP; c.z += c.vz * STEP;
        // Down on top of a rock he stays there; otherwise nothing solid lets him slide into it.
        if (c.perched) c.vx = c.vz = 0; else { this.part(racer); this.finale?.block(racer); }
        const rest = Math.max(world.surface(c.x, c.z, t), c.perched ? world.solids.top(c.x, c.z) : -Infinity);
        c.vy = c.y > rest + 0.05 ? c.vy - 9.2 * STEP : 0;
        // Thrown off while under water, the craft bobs up.
        c.deep = Math.max(0, c.deep - 2 * STEP);
        c.y = Math.max(rest - c.deep, c.y + c.vy * STEP);
        c.flying = false;
        c.air = 0;
        if (c.down > 0) return false;
        c.down = 0;
        return true;
    }

    recovering(racer) {
        if (!this.wallow(racer, this.clock)) return;
        const c = racer.craft, { world } = this;
        const off = world.route.nearest(c.x, c.z, racer.s, {});
        if (off.distance > 14 || world.depth(c.x, c.z) < 1.2 || racer.lost > 0 || c.perched || world.solids.touch(c, found) || this.finale?.crowds(c)) {
            this.replace(racer);
            this.setGoing(c);
        } else this.setOff(racer);
        c.perched = false;
        this.emit("recover", racer);
    }

    /** From where he is, along the course. */
    setOff(racer) {
        const c = racer.craft, at = racer.way ? racer.way.at(racer.along + 14) : this.world.route.at(racer.s + 14);
        c.yaw = Math.atan2(at.x - c.x, at.z - c.z);
        this.setGoing(c);
    }

    setGoing(c) {
        c.vx = Math.sin(c.yaw) * 8; c.vz = Math.cos(c.yaw) * 8; c.vy = 0;
        c.spin = c.pitch = c.roll = c.lean = 0;
        c.hopped = false;
        settled(c);
    }

    replace(racer) {
        const c = racer.craft, at = this.world.safe(racer.s);
        c.x = at.x; c.z = at.z; c.yaw = at.yaw;
        c.y = this.world.surface(c.x, c.z, this.clock);
        c.flying = false; c.air = 0;
        racer.lost = racer.stuck = racer.beached = 0;
        racer.leap = racer.way = null;
    }

    /** Dry sand moves him on after a while, however fast he is going. Free Ride leaves it to him. */
    beach(racer) {
        const c = racer.craft;
        if (c.down > 0 || racer.finish !== null && !racer.driver) { racer.beached = 0; return; }
        racer.beached = sandClock(racer.beached, { dry: this.world.terrain.height(c.x, c.z) > DRY, flying: c.flying }, STEP);
        if (this.mode !== "free" && racer.beached >= GRACE + WARN) this.recover(racer);
    }

    /** A wave at the fans is worth a little Zest, once a race and never against the clock. */
    payWave() {
        // A full meter has no room for it, so the wave is still to be had.
        if (this.mode === "attack" || this.waved || this.player.craft.meter >= 1) return false;
        this.waved = true;
        this.player.craft.meter = Math.min(1, this.player.craft.meter + 0.10);
        return true;
    }

    /** The recover button, and the automatic reset after wandering off. */
    recover(racer = this.player) {
        if (this.time < 0 || racer.craft.down > 0) return;
        racer.craft.trick = null;
        racer.craft.flip = racer.craft.twist = racer.craft.barrel = 0;
        this.replace(racer);
        this.setGoing(racer.craft);
        this.emit("recover", racer, { asked: true });
    }

    /** Back in a race he dropped out of for a while: to how far he had got, or to the last gate if nothing says. */
    resume({ lap, gate = 0, at = 0 }) {
        const { route, gates, buoys } = this.world, racer = this.player, from = lap * route.length + (gate ? gates[gate - 1] : 0);
        const travelled = Math.max(from, Math.min(lap * route.length + gates[gate] - 1, at)), s = travelled - lap * route.length;
        Object.assign(racer, { lap, gate, travelled, s, wrong: 0, arch: null, spared: travelled, due: Math.max(0, this.world.marks.findIndex(h => h.s > s)), sectorClean: false, next: Math.max(0, buoys.findIndex(b => b.s > s)) });
        Object.assign(racer.craft, { down: 0, spinout: 0, whirl: 0, cough: 0, trick: null, flip: 0, twist: 0, barrel: 0 });
        this.replace(racer);
        this.setGoing(racer.craft);
        this.emit("recover", racer, { asked: true });
    }

    /** Hull against rocks, posts, buoys and hillsides. */
    obstacles(racer, t) {
        const { world } = this, c = racer.craft;
        this.ground(racer);
        this.part(racer);
        this.finale?.block(racer);
        racer.wedged = !c.flying && world.solids.touch(c, found) && found.deep > 0.12 ? (racer.wedged ?? 0) + STEP : 0;
        if (racer.wedged > WEDGED) { racer.wedged = 0; this.recover(racer); }
        for (const buoy of world.buoys) {
            if (!this.touches(racer, buoy, t)) continue;
            this.emit("buoy-hit", racer, { buoy });
            if (this.shielded(racer)) continue;
            this.spun(racer, buoy);
            racer.streak = 0;
        }
        // The rock under a waterfall, for whoever comes at it from below.
        for (const falls of world.falls) if (falls.height(c.x, c.z) > c.y + c.deep + 0.75) {
            const way = falls.along(c.x, c.z) > falls.long / 2 ? 1 : -1;
            this.crash(racer, falls.sin * way, falls.cos * way, 0.3, "rock");
        }
        for (const ramp of world.ramps) {
            const h = world.onRamp(ramp, c.x, c.z, t);
            if (h < c.y + c.deep + 0.75) continue;
            const across = -(c.x - ramp.x) * Math.cos(ramp.yaw) + (c.z - ramp.z) * Math.sin(ramp.yaw);
            const s = Math.sign(across) || 1;
            this.crash(racer, -Math.cos(ramp.yaw) * s, Math.sin(ramp.yaw) * s, 0.3, "ramp");
        }
    }

    /** Whether he has just run into this buoy. */
    touches(racer, buoy, t) {
        const c = racer.craft;
        if (Math.hypot(c.x - buoy.x, c.z - buoy.z) >= 0.85 + HULL * 0.55 || c.y > this.world.sea.height(buoy.x, buoy.z, t) + 1.6) return false;
        if (racer.touched === buoy.id && racer.touchedAt > t - 1.5) return false;
        racer.touched = buoy.id;
        racer.touchedAt = t;
        return true;
    }

    /** A buoy sends him spinning, a little to one side and a little slower, still going. */
    spun(racer, buoy) {
        const c = racer.craft, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), side = (buoy.x - c.x) * -cos + (buoy.z - c.z) * sin > 0 ? -1 : 1;
        c.whirl = WHIRL;
        if (!this.trails(racer)) c.level = Math.max(0, c.level - 1);
        c.vx = c.vx * 0.85 - cos * side * 3; c.vz = c.vz * 0.85 + sin * side * 3;
    }

    /** Turned back by land too high to ride, wherever along the hull he meets it. */
    ground(racer) {
        const { terrain } = this.world, c = racer.craft, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), e = 1.2;
        let most = 0, x = 0, z = 0;
        for (const [along, right] of FEET) {
            const px = c.x + sin * along - cos * right, pz = c.z + cos * along + sin * right, h = terrain.height(px, pz);
            if (h - 0.75 <= most || (c.flying && c.y > h + 0.3)) continue;
            most = h - 0.75; x = px; z = pz;
        }
        if (!most) return;
        const nx = terrain.height(x - e, z) - terrain.height(x + e, z), nz = terrain.height(x, z - e) - terrain.height(x, z + e), n = Math.hypot(nx, nz);
        this.crash(racer, nx / (n || 1), nz / (n || 1), Math.min(0.4, most + 0.05), most > 1.65 || n / (2 * e) > 0.9 ? "rock" : "sand");
    }

    /** Out of whatever solid he has run into, the deepest first. */
    part(racer) {
        const { solids } = this.world, c = racer.craft;
        for (let i = 0; i < 6 && solids.touch(c, found); i++) {
            // Only coming down through the top of a rock is landing on it; brushing its side on the way down is not.
            const top = c.flying && c.vy < 0 ? solids.top(c.x, c.z) : -Infinity;
            if (c.y <= top && c.y - c.vy * STEP * 1.5 >= top) return this.perch(racer, top);
            this.crash(racer, found.nx, found.nz, found.deep + 0.01, "rock");
        }
    }

    /** Came down on top of a rock: a leaf shield bounces him off, otherwise he sits there until he is put back. */
    perch(racer, top) {
        const c = racer.craft;
        c.y = top;
        if (this.shielded(racer)) { c.vy = 5; return; }
        this.wipeout(racer, "rock");
        c.perched = c.down > 0;
        c.down = c.fell = Math.min(c.down, 1);
    }

    shielded(racer) {
        if (!racer.shield) return false;
        racer.shield = false;
        this.emit("shield", racer);
        return true;
    }

    crash(racer, nx, nz, deep, what) {
        const c = racer.craft;
        c.x += nx * deep; c.z += nz * deep;
        const into = -(c.vx * nx + c.vz * nz);
        if (into <= 0) return;
        const graze = what === "rock" && c.down <= 0 && this.grazes(racer), bounce = what === "sand" ? 1.0 : 1.5;
        c.vx += nx * into * bounce; c.vz += nz * into * bounce;
        if (c.down > 0) return;
        if (graze) this.glance(racer, graze, into);
        else if (into > 9 && what !== "sand") {
            if (!this.shielded(racer)) this.wipeout(racer, what);
        } else if (into > 3.5) {
            if (what !== "sand" && !c.spinout && !this.shielded(racer)) c.spinout = 0.6;
            this.emit("bump", racer, { force: into });
            if (this.world.flow) change(this, racer, GAIN.bump);
        }
    }

    /** On a course whose walls guide him: which way it goes there and how fast he was going along it, unless he rode at the wall head-on. */
    grazes(racer) {
        const c = racer.craft;
        if (!(this.world.course.guides || racer.way) || c.flying || speedOf(c) < 7) return null;
        const { yaw } = racer.way ? racer.way.at(racer.along) : this.world.route.at(racer.s), way = wrap(Math.atan2(c.vx, c.vz) - yaw), back = Math.abs(way) > Math.PI / 2;
        const off = back ? Math.PI - Math.abs(way) : Math.abs(way), speed = speedOf(c);
        return off < GRAZE ? { yaw: back ? yaw + Math.PI : yaw, along: speed * Math.cos(off) } : null;
    }

    /** The wall turns him back along the river: slower, a little away from it, and still going. */
    glance(racer, { yaw, along }, into) {
        const c = racer.craft, { route } = this.world, mid = racer.way ? racer.way.at(racer.along) : route.at(route.nearest(c.x, c.z, racer.s, {}).s), dx = mid.x - c.x, dz = mid.z - c.z, d = Math.hypot(dx, dz) || 1;
        c.vx = Math.sin(yaw) * along * 0.85 + dx / d * 2.5;
        c.vz = Math.cos(yaw) * along * 0.85 + dz / d * 2.5;
        c.yaw += wrap(yaw - c.yaw) * 0.5;
        if (into <= 3.5) return;
        this.emit("bump", racer, { force: Math.min(into, 9) });
        if (this.world.flow) change(this, racer, GAIN.bump);
    }

    /** Hulls shove each other apart. A guest's shove is kept: whatever is heard from before it has to have it done again. */
    bump() {
        for (let i = 0; i < this.racers.length; i++) for (let j = i + 1; j < this.racers.length; j++) {
            const one = this.racers[i], two = this.racers[j], a = one.craft, b = two.craft;
            if (a.down > 0 || b.down > 0 || Math.abs(a.y - b.y) > 1.1 || one.loose !== two.loose || one.silent || two.silent) continue;
            const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01;
            if (d > HULL * 1.75) continue;
            const nx = dx / d, nz = dz / d, push = (HULL * 1.75 - d) / 2;
            a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
            const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
            if (closing <= 0) {
                if (this.friends) this.keep(one, two, nx, nz, push, 0);
                continue;
            }
            const k = closing * 0.62;
            a.vx -= nx * k; a.vz -= nz * k; b.vx += nx * k; b.vz += nz * k;
            if (this.friends) this.keep(one, two, nx, nz, push, k);
            if (closing > 3) {
                a.wobble = b.wobble = 0.5;
                this.emit("bump", one, { force: closing, other: two.who });
            }
        }
    }

    keep(one, two, nx, nz, push, k) {
        for (const [racer, way] of [[one, -1], [two, 1]]) if (racer.guest) racer.shoves.push({ tick: this.tick, x: nx * push * way, z: nz * push * way, vx: nx * k * way, vz: nz * k * way });
    }

    /** Beach balls and crates drift, and fly when hit. */
    bob(t) {
        for (const f of this.floats) {
            const rest = this.world.sea.height(f.x, f.z, t) + (f.kind === "beach-ball" ? 0.35 : 0.1);
            f.vy = f.y > rest ? f.vy - 9 * STEP : Math.max(f.vy, 0) + (rest - f.y) * 30 * STEP;
            if (f.y <= rest) { f.vx *= 0.985; f.vz *= 0.985; }
            f.x += f.vx * STEP; f.y = Math.max(rest - 0.3, f.y + f.vy * STEP); f.z += f.vz * STEP;
            f.spin += Math.hypot(f.vx, f.vz) * STEP;
            for (const racer of this.racers) {
                const c = racer.craft, dx = f.x - c.x, dz = f.z - c.z, d = Math.hypot(dx, dz);
                if (d > 1.5 || Math.abs(f.y - c.y) > 1.6) continue;
                const speed = speedOf(c), ball = f.kind === "beach-ball";
                f.vx = c.vx * 1.15 + dx / (d || 1) * 3; f.vz = c.vz * 1.15 + dz / (d || 1) * 3; f.vy = ball ? 5 + speed * 0.12 : 3;
                f.y = Math.max(f.y, rest + 0.1);
                // What it does to a guest is for them to say.
                if (racer.guest) continue;
                if (!ball) { c.wobble = 0.5; c.vx *= 0.85; c.vz *= 0.85; }
                this.emit("float-hit", racer, { kind: f.kind });
            }
        }
    }

    track(racer) {
        const { world } = this, { route, buoys } = world, c = racer.craft;
        let near = route.nearest(c.x, c.z, racer.s, this.found ??= {});
        // In Free Ride he can come back to the line anywhere, and R should too.
        if (this.mode === "free" && near.distance > OFF) near = route.nearest(c.x, c.z, undefined, near);
        this.finale?.guide(racer, near);
        const before = racer.way, way = take(world, racer, near);
        if (way && !before) this.emit("way", racer, { name: way.name });
        if (racer.through) this.emit("through", racer, { name: racer.through.name });
        const arch = racer === this.player && racer.finish === null && this.time >= 0 && through(world, racer, STEP);
        if (arch) { racer.arch = arch; this.emit("arch", racer, { arch, streak: ++racer.arches }); }
        const moved = route.ahead(racer.s, near.s);
        racer.travelled += moved;
        racer.offset = near.offset;
        const from = racer.s;
        racer.s = near.s;
        if (this.mode === "free") return;
        // Buoys: judged as he crosses the line through each one, by which side of it he is on.
        for (let guard = 0; guard < buoys.length; guard++) {
            const buoy = buoys[racer.next];
            const until = route.ahead(racer.s, buoy.s);
            if (racer.travelled < 0 || until > 0 || until < -60) break;
            if (racer.finish === null && !racer.cut && !world.flow) this.judge(racer, buoy);
            racer.next = (racer.next + 1) % buoys.length;
        }
        if (this.mode !== "stunt") {
            if (racer === this.player && racer.finish === null) for (const arch of missed(world, racer)) this.fine(racer, arch);
            this.sectors(racer, from);
        }
        if (racer === this.player) racer.wrong = wrongClock(racer.wrong, c, (way ? way.at(racer.along) : route.at(racer.s)).yaw, STEP);
        // Lost: too far from the line for too long.
        const lost = !racer.cut && !way && near.distance > (world.course.bounds ?? FAR);
        racer.lost = lost ? racer.lost + STEP : 0;
        if (lost && racer.lost - STEP === 0) this.emit("lost", racer);
        // On dry sand the player gets the sand count instead of either of these.
        const sand = racer === this.player && racer.beached > 0;
        if (racer.lost > 3 && !sand) this.recover(racer);
        racer.stuck = c.down <= 0 && !sand && speedOf(c) < 1.6 && (racer.driver || racer.last.throttle > 0.5) && !c.flying ? racer.stuck + STEP : 0;
        if (racer.stuck > 1.6) this.recover(racer);
    }

    judge(racer, buoy) {
        const c = racer.craft;
        const clean = (racer.offset - buoy.offset) * buoy.side > 0 && Math.abs(racer.offset - buoy.offset) < 30 && racer.touched !== buoy.id;
        if (clean) {
            c.level = Math.min(LEVELS, c.level + 1);
            c.meter = Math.min(1, c.meter + FILL.buoy);
            racer.buoysClean++;
            racer.streak++;
            racer.score += 100 * c.level;
            this.emit("buoy", racer, { buoy, level: c.level, streak: racer.streak });
        } else {
            // Hitting one has cost him enough already.
            if (racer.touched !== buoy.id) { if (!this.trails(racer)) c.level = Math.max(0, c.level - 1); c.cough = COUGH.time; }
            racer.buoysMissed++;
            racer.streak = 0;
            racer.sectorClean = false;
            this.emit("buoy-miss", racer, { buoy, level: c.level });
        }
        racer.touched = null;
    }

    /** Riding past an arch costs a second. Among friends the server keeps the time, so there it costs him some speed instead. */
    fine(racer, arch) {
        racer.arches = 0;
        if (this.mode === "free") return;
        racer.missed++;
        if (this.friends) racer.craft.cough = COUGH.time;
        else { racer.owed += FINE; this.left -= FINE; }
        this.emit("arch-miss", racer, { arch, cost: this.friends ? 0 : FINE });
    }

    /** When he finishes, or would at the pace of the others: what the order goes by where somebody owes time. */
    due(racer) { return racer.finish ?? this.time + (racer.owed ?? 0) + Math.max(0, this.laps * this.world.route.length - racer.travelled) / PACE; }

    sectors(racer) {
        const { gates, route } = this.world;
        const goal = racer.lap * route.length + gates[racer.gate];
        // Out of time is out of time, though he coasts on for a moment.
        if (racer.finish !== null || racer.travelled < goal || this.done && racer === this.player) return;
        const clean = racer.sectorClean;
        racer.sectorClean = true;
        racer.gate++;
        if (this.mode === "attack" && clean && racer === this.player) {
            const bonus = this.world.course.clock?.gate ?? 12;
            this.left += bonus;
            this.emit("extend", racer, { bonus });
        }
        this.emit("gate", racer, { gate: racer.gate, clean });
        if (racer.gate < gates.length) return;
        racer.gate = 0;
        racer.lap++;
        racer.lapTimes.push(this.time + racer.owed - racer.lapStart);
        racer.lapStart = this.time + racer.owed;
        if (racer.lap >= this.laps) {
            racer.finish = this.time + racer.owed;
            this.rank();
            this.emit("finish", racer, { place: racer.place });
            if (racer === this.player) this.end();
        } else this.emit("lap", racer, { lap: racer.lap + 1, time: racer.lapTimes.at(-1), last: racer.lap + 1 === this.laps });
    }

    collect(racer, t) {
        const c = racer.craft;
        if (c.down > 0 || racer.finish !== null) return;
        for (const p of this.world.pickups) {
            const dx = p.x - c.x, dz = p.z - c.z;
            if (dx * dx + dz * dz > REACH * REACH) continue;
            if (this.taken.has(p.id) && (ONCE.has(p.kind) || this.taken.get(p.id) > t)) continue;
            if (p.kind === "rubber-duck" && !this.fooled(racer)) continue;
            if (racer.driver && p.kind !== "zest-segment") continue;
            const y = p.lift ? p.lift + 0.6 + this.world.sea.level : this.world.sea.height(p.x, p.z, t) + 0.7;
            if (Math.abs(c.y + 0.7 - y) > 1.9) continue;
            this.taken.set(p.id, t + (p.kind === "zest-segment" ? 9 : 25));
            this.pick(racer, p);
        }
    }

    /** Who would look round at a duck he drops: whoever is nearest. */
    fooled(racer) {
        return this.racers.filter(r => r !== racer && (r.driver || r.guest && !r.loose && r.finish === null)).sort((a, b) => Math.abs(a.travelled - racer.travelled) - Math.abs(b.travelled - racer.travelled))[0];
    }

    pick(racer, p) {
        const c = racer.craft;
        if (p.kind === "zest-segment") { c.meter = Math.min(1, c.meter + FILL[p.kind]); racer.segments++; }
        if (p.kind === "golden-dekopon") racer.golden.push(p.id);
        if (p.kind === "dekopon-seed") {
            racer.seeds++;
            racer.score += SEED + (racer.seeds === this.world.loose ? EVERY_SEED : 0);
        }
        if (p.kind === "leaf-shield") racer.shield = true;
        if (p.kind === "rubber-duck") {
            const rival = this.fooled(racer);
            if (rival?.guest) this.emit("duck", racer, { name: rival.name, to: rival.seat });
            else if (rival) {
                const at = this.world.route.at(rival.s + 14, 9);
                rival.duck = { x: at.x, z: at.z, until: t2(this.clock) };
                this.emit("duck", racer, { name: rival.name, x: at.x, z: at.z });
            }
        }
        this.emit("pickup", racer, { kind: p.kind, id: p.id, x: p.x, z: p.z, ...(p.kind === "dekopon-seed" ? { got: racer.seeds, of: this.world.loose } : {}) });
    }

    /** The order among friends, front first. */
    standings() {
        const { standing: list } = this, ahead = (a, b) => a.finish === null && b.finish === null ? a.travelled - b.travelled : (a.finish ?? Infinity) < (b.finish ?? Infinity) ? Infinity : -Infinity;
        for (let i = 1; i < list.length; i++) {
            const by = ahead(list[i], list[i - 1]);
            list[i].closing = by > 0 ? list[i].closing + STEP : 0;
        }
        for (let i = 1; i < list.length; i++) {
            const racer = list[i], by = ahead(racer, list[i - 1]);
            if (by <= PASS.by && !(by > 0 && racer.closing >= PASS.after)) continue;
            list[i] = list[i - 1];
            list[i - 1] = racer;
            racer.closing = list[i].closing = 0;
            i = Math.max(0, i - 2);
        }
        this.lead = this.second = -Infinity;
        for (const { travelled } of list) if (travelled > this.lead) { this.second = this.lead; this.lead = travelled; } else this.second = Math.max(this.second, travelled);
        if (list.length < 2) this.second = this.lead;
        return list;
    }

    rank() {
        for (const racer of this.racers) if (racer.duck && this.clock > racer.duck.until) racer.duck = null;
        const order = this.friends ? this.standings() : [...this.racers].sort((a, b) => this.due(a) - this.due(b) || b.travelled - a.travelled);
        order.forEach((racer, i) => {
            const before = racer.place;
            racer.place = i + 1;
            if (racer === this.player && before !== racer.place && this.time > 2 && racer.finish === null) this.emit(racer.place < before ? "pass" : "passed", racer, { place: racer.place });
        });
    }

    end() {
        if (this.done) return;
        this.done = true;
        this.emit("end", this.player);
    }

    /** What the results screen and the save need. */
    results() {
        const p = this.player;
        const still = this.racers.map(r => ({ who: r.who, name: r.name, place: r.place, time: r.finish, travelled: r.travelled }));
        for (const r of still) if (r.time === null && p.finish !== null) r.time = this.due(r);
        still.sort((a, b) => a.place - b.place);
        return {
            mode: this.friends ? "friends" : this.mode, course: this.world.course.id, finished: p.finish !== null, time: p.finish, place: p.place, laps: p.lapTimes, order: still,
            score: p.score, best: p.best, bestChain: p.bestChain, buoys: { clean: p.buoysClean, missed: p.buoysMissed }, seeds: this.world.flow ? { got: p.seeds, of: this.world.loose } : null, golden: p.golden, longest: p.longest, arches: { missed: p.missed, cost: p.owed },
            finale: this.finale ? { name: this.world.course.finale.name, paid: p.bonus } : null,
            tricks: p.tricksLanded, wipeouts: p.wipeouts, segments: p.segments
        };
    }
}

const t2 = clock => clock + 2.2;
const QUIET = () => {};
