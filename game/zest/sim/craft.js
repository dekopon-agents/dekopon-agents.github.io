// Arcade handling on real wave heights. No three.js, no randomness: the same inputs always give the
// same ride, which is what lets ghosts and tests replay.
import { LEAN, LURCH, PLUNGE, buoyancy, enter, haul, hold, jarred, lurch, nearing, settled, sway } from "./plunge.js";
import { wrap } from "./route.js";

export const STEP = 1 / 60;
export const HANDLING = {
    speed: 21, most: 34, boost: 8, reverse: 5, push: 14, brake: 17, coast: 0.55,
    turn: 1.85, grip: 3.3, hop: 4.4, gravity: 9.2, pop: 1.14, highest: 11
};
/** The meter holds five slices. A boost burns one whole slice, for so many seconds, and the next while it is held. */
export const SLICE = 0.2;
export const SLICES = 5;
export const BURN = 1.25;
/** How much of his steering is left in the air, and in a trick, and how fast the flight bends after the bow. */
const ALOFT = { steer: 0.15, trick: 0.03, bend: 0.6 };
/** Hard over as he comes down, he digs an edge in: from how far over and how hard a landing, what it costs and how far it carries him round. */
const CARVE = { steer: 0.6, hit: 3.5, cost: 0.14, spin: 1.5 };
/** A missed buoy costs him half his push and this much of his top speed, for so many seconds. */
export const COUGH = { time: 1.5, top: 0.7 };

export function newCraft(place = {}) {
    return {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, spin: 0, pitch: 0, roll: 0, lean: 0,
        flying: false, air: 0, peak: 0, meter: SLICE, boosting: false, throttle: 0, steer: 0,
        // In the air by his own hop, not off a wave or a ramp.
        hopped: false,
        hopRest: 0, wobble: 0, cough: 0, spinout: 0, whirl: 0, rush: 0, down: 0, shallow: 0, trick: null, tricks: [], landing: 0,
        // The landing he is still in the water from: how much of one, how deep, how well met, and its swing. See plunge.js.
        plunge: 0, hard: 0, deep: 0, grade: 1, tip: 0, rock: 0, leant: 0, waiting: false,
        // How hard a wave has just stopped him, for whoever draws it.
        lurch: 0,
        // Somebody's wash under him: how white it is, how high, how fast that rises, and the shove sideways. See wash.js.
        churn: 0, swell: 0, lifting: 0, shoveX: 0, shoveZ: 0,
        // How far a trick has turned him, on top of the hull's own attitude.
        flip: 0, twist: 0, barrel: 0,
        ...place
    };
}

/** Seconds a buoy sends him spinning. He goes on the way he was going. */
export const WHIRL = 0.55;
/** Fast water: how long it carries him after he has left it, how much faster, how hard it pushes, how it draws him to its middle, and what crossing it costs. */
const RUSH = { time: 1.1, speed: 5, push: 16, draw: 1.6, cross: 0.9 };
/** What white water takes off his top speed and his grip, and how it rocks him. */
const CHURN = { slow: 0.17, grip: 0.45, rock: 0.09 };

export const speedOf = c => Math.hypot(c.vx, c.vz);
export const topSpeed = c => HANDLING.speed + (c.boosting ? HANDLING.boost : 0) + RUSH.speed * Math.min(1, c.rush * 2);

/** Whole slices in the meter, and one that is part burnt. */
export const slices = c => Math.max(0, Math.ceil(c.meter / SLICE - 1e-6));
/** One more of them, or as many as there is room for. */
export const fill = (c, count = 1) => { c.meter = Math.min(1, c.meter + count * SLICE); };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Burn the slice he has begun. True while there is boost: to the end of it, and on into the next if he holds on. The brake stops it, and leaves him the rest. */
function burn(c, held, flying, brake) {
    if (brake > 0.5 && !flying) return false;
    if (!c.boosting) return held && !flying && c.meter > 0.01;
    if (flying) return true;
    const begun = slices(c), rest = Math.max(0, begun - 1) * SLICE;
    c.meter = Math.max(rest, c.meter - STEP * SLICE / BURN);
    if (slices(c) === begun && begun) return true;
    c.meter = rest;
    return held && rest > 0;
}

/** What the hull rests on: mean height, slope along and across the heading, and how fast it rises. */
function footing(c, world, t, out) {
    const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    const bow = world.surface(c.x + sin * 0.8, c.z + cos * 0.8, t), stern = world.surface(c.x - sin * 0.8, c.z - cos * 0.8, t);
    const right = world.surface(c.x - cos * 0.5, c.z + sin * 0.5, t), left = world.surface(c.x + cos * 0.5, c.z - sin * 0.5, t);
    const middle = world.surface(c.x, c.z, t);
    out.height = (bow + stern + left + right) / 4 * 0.5 + middle * 0.5 + c.swell;
    out.climb = (bow - stern) / 1.6;
    out.bank = right - left;
    out.rise = (world.surface(c.x, c.z, t + 0.03) - middle) / 0.03 + c.lifting;
    return out;
}

/** How much water there is under the shallowest part of him. */
const under = (c, world, t) => Math.min(...[-0.8, 0, 0.8].map(l => world.room(c.x + Math.sin(c.yaw) * l, c.z + Math.cos(c.yaw) * l, t)));

const foot = {};

/**
 * One tick. input: { throttle, brake, steer (-1 left..1 right), hop, boost } with hop and boost held.
 * emit(type, data) reports what happened; swift scales top speed.
 */
export function ride(c, input, world, t, emit, swift = 1) {
    const dt = STEP, H = HANDLING;
    const { sea } = world;
    // Whoever is given more speed also gets to it, and over a mishap, sooner.
    const keen = Math.max(0, swift - 1);
    const helpless = c.down > 0 || c.spinout > 0;
    const steer = helpless ? 0 : clamp(input.steer, -1, 1) * (c.whirl > 0 ? 0.3 : 1);
    const throttle = helpless ? 0 : clamp(input.throttle, 0, 1);
    // A brake held to lean back in the air gets a moment to let go before it bites.
    c.leant = input.brake ? Math.max(0, c.leant - dt) : 0;
    const brake = helpless || c.leant ? 0 : clamp(input.brake, 0, 1);
    c.steer += (steer - c.steer) * Math.min(1, dt * 11);
    c.throttle += (throttle - c.throttle) * Math.min(1, dt * 8);
    c.hopRest = Math.max(0, c.hopRest - dt);
    c.wobble = Math.max(0, c.wobble - dt);
    c.cough = Math.max(0, c.cough - dt * (1 + keen * 5));
    c.landing = Math.max(0, c.landing - dt * 2.5);
    c.lurch = Math.max(0, c.lurch - dt * 1.6);

    if (c.whirl > 0) {
        c.whirl = Math.max(0, c.whirl - dt);
        if (!c.trick) c.twist = c.whirl ? Math.PI * 2 * (1 - c.whirl / WHIRL) : 0;
    }
    c.rush = Math.max(0, c.rush - dt);
    // Fast water carries whoever goes its way at a ride, not whoever stands or brakes on it.
    const strip = c.flying ? null : world.rush?.(c), fast = strip?.way > 0 && !brake;
    if (fast) {
        if (!c.rush) emit("rush");
        c.rush = RUSH.time;
    } else if (strip && brake) c.rush = 0;

    c.boosting = !helpless && burn(c, input.boost, c.flying, brake);

    const w = footing(c, world, t, foot);
    const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    let along = c.vx * sin + c.vz * cos, slide = -c.vx * cos + c.vz * sin;

    // Shallows drag on the hull; dry sand stops it.
    const depth = world.depth(c.x, c.z);
    const beached = clamp((0.55 - depth) / 0.6, 0, 1) * (1 - 0.5 * world.packed(c.x, c.z));
    c.shallow = c.flying ? 0 : beached;

    const top = Math.min(H.most, topSpeed(c) * swift) * (1 - CHURN.slow * c.churn) * (1 - beached * 0.62) * (c.cough ? COUGH.top : 1);
    if (!c.flying) {
        const push = (H.push + (c.boosting ? 16 : 0)) * c.throttle + (c.boosting ? 9 * (1 - c.throttle) : 0) + (fast ? RUSH.push : 0), pull = (c.cough ? push / 2 : push) * (1 + keen * 2.5);
        if (along < top) along += pull * Math.max(0, 1 - along / top) * dt;
        else along += (top - along) * 1.3 * dt;
        if (brake) along = along > 0.4 ? Math.max(0, along - H.brake * brake * dt) : Math.max(-H.reverse, along - 7 * brake * dt);
        if (!throttle && !c.boosting) along *= Math.exp(-H.coast * dt);
        along -= H.gravity * clamp(w.climb, -0.8, 0.8) * 0.26 * dt;
        along *= Math.exp(-beached * 1.5 * dt);
        slide *= Math.exp(-(c.spinout || c.whirl ? 1.2 : (H.grip + brake * 1.4) * (1 - CHURN.grip * c.churn)) * dt);
        slide += H.gravity * -clamp(w.bank, -0.7, 0.7) * 0.20 * dt;
        if (fast) slide -= strip.across * RUSH.draw * dt;
        else if (strip && strip.way === 0) { along *= Math.exp(-RUSH.cross * dt); slide *= Math.exp(-RUSH.cross * dt); }
    }

    // Steering bites with speed; the brake tightens the turn.
    const pace = Math.abs(along);
    const bite = clamp(pace / 5.5, 0.22, 1) * (1 - 0.24 * clamp(pace / 26, 0, 1));
    const want = -c.steer * H.turn * bite * (1 + brake * 0.55) * (along < -0.5 ? -1 : 1) * (c.flying ? c.trick ? ALOFT.trick : ALOFT.steer : 1);
    if (c.spinout > 0) {
        c.spinout = Math.max(0, c.spinout - dt * (1 + keen * 3));
        c.spin += (c.spinout * 9 - c.spin) * Math.min(1, dt * 8);
    } else c.spin += (want - c.spin) * Math.min(1, dt * (c.flying ? 4 : 8));
    c.yaw = wrap(c.yaw + c.spin * dt);
    // In the air the flight bends after the bow, and the bow can't swing far off the flight.
    if (c.flying && pace > 3) {
        const heading = Math.atan2(c.vx, c.vz), off = wrap(c.yaw - heading), speed = Math.hypot(c.vx, c.vz);
        const now = heading + off * Math.min(1, dt * ALOFT.bend);
        c.vx = Math.sin(now) * speed;
        c.vz = Math.cos(now) * speed;
        if (Math.abs(off) > 0.7 && Math.sign(c.spin) === Math.sign(off)) c.spin *= Math.exp(-9 * dt);
    }
    // Turning carries speed round with the bow and leaves a little behind as slide.
    if (!c.flying) {
        const lost = c.spin * dt;
        slide += along * lost * 0.62;
        along -= Math.abs(along * lost) * 0.05;
    }
    const s2 = Math.sin(c.yaw), c2 = Math.cos(c.yaw);
    if (!c.flying) {
        c.vx = along * s2 - slide * c2;
        c.vz = along * c2 + slide * s2;
        c.vx += c.shoveX * dt;
        c.vz += c.shoveZ * dt;
    }

    // The breaker carries whatever sits on its face.
    const roller = sea.rollerAt(c.x, c.z, t);
    if (!c.flying && roller?.strength > 0.2 && roller.gap > -1 && roller.gap < sea.waves.roller.crest * 0.7) {
        c.vx += sea.waves.roller.dx * 5 * dt;
        c.vz += sea.waves.roller.dz * 5 * dt;
    }

    const float = w.height + 0.02;
    const surface = w.rise + along * w.climb;
    if (c.flying) {
        c.vy -= H.gravity * dt;
        c.air += dt;
        c.peak = Math.max(c.peak, c.y - float);
    } else {
        const deep = float - c.y;
        // A face too steep for his speed pushes him under before the hull can rise to it.
        if (deep > LURCH.deep && c.plunge < 0.05 && along > LURCH.slow && !c.lurch && under(c, world, t) > PLUNGE.spare) {
            const force = jarred({ rising: surface, load: Math.min(1, (deep - LURCH.deep) / LURCH.sunk + 0.3), grade: 0.5, eased: c.throttle < 0.4 || brake > 0 });
            if (force) { lurch(c, force); emit("lurch", { force }); }
        }
        const ordinary = deep * 130 - (c.vy - surface) * 17;
        c.vy += clamp(c.plunge ? buoyancy(c, deep, surface - c.vy, ordinary) : ordinary, -H.gravity * 1.25, 90) * dt;
        if (c.plunge) haul(c, deep, c.vy > surface, dt);
        // Asked for while he is under, a hop waits for him to come up.
        if (input.hop && !c.held && !c.hopRest && !helpless) c.waiting = true;
        if (c.waiting && c.deep < 0.12 && !helpless) {
            settled(c);
            c.vy = Math.max(c.vy, surface) + H.hop;
            c.hopRest = 0.55;
            c.hopped = surface < 2;
            emit("hop");
        }
    }
    c.held = Boolean(input.hop);
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.z += c.vz * dt;

    const gap = c.y - float;
    // Fresh from a landing it takes more of a wave to throw him off.
    if (!c.flying && gap > 0.22 + c.plunge * 0.25 && c.vy > surface + 0.8 + c.plunge * 1.5) {
        settled(c);
        c.flying = true;
        c.air = c.leant = 0;
        c.peak = gap;
        if (c.vy > 2.6) {
            c.vy = Math.min(H.highest, c.vy * H.pop + (c.boosting ? 1.9 : 0));
            emit("launch", { power: c.vy, big: c.boosting && !c.hopped });
        }
    } else if (c.flying && gap <= 0) {
        land(c, w, surface, under(c, world, t), input.brake, emit);
    }
    if (!c.flying && c.plunge) hold(c, float + surface * dt, surface, under(c, world, t), dt);
    else if (!c.flying && gap < -0.5) c.y = float - 0.5;

    // Attitude follows the water while riding and the arc while flying.
    const speed = Math.hypot(c.vx, c.vz);
    // In the last moment of a fall he half matches the slope by himself. The brake leans him back the rest of the way, unless a trick has him.
    const back = c.trick ? 0 : brake, near = c.flying ? nearing(gap, surface - c.vy) : 0, arc = clamp(c.vy * 0.035, -0.40, 0.45) + back * LEAN.back;
    const nose = c.flying ? arc + (Math.atan(clamp(w.climb, -1, 1)) + PLUNGE.trim - arc) * near * (LEAN.alone + (1 - LEAN.alone) * back) : Math.atan(clamp(w.climb, -1.4, 1.4)) * 0.9 + 0.05 * c.throttle + (c.boosting ? 0.10 : 0) + clamp(speed / 25, 0, 1) * 0.04;
    const tilt = c.flying ? -c.steer * 0.10 : -Math.atan(clamp(w.bank, -1, 1)) * 0.75;
    const swing = c.plunge ? sway(c, nose, tilt, c.vy - surface, dt) : null, own = 1 - c.plunge;
    c.pitch += (nose - c.pitch) * Math.min(1, dt * (c.flying ? 3.2 + near * 9 : 11)) * own;
    c.roll += (tilt - c.roll) * Math.min(1, dt * (c.flying ? 3 : 10)) * own;
    if (swing) { c.pitch += swing.pitch * c.plunge; c.roll += swing.roll * c.plunge; }
    c.lean += (c.steer * clamp(speed / 13, 0, 1) * (c.flying ? 0.25 : 0.50) - c.lean) * Math.min(1, dt * 7);
    if (c.churn && !c.flying) { c.roll += Math.sin(t * 17 + c.x) * CHURN.rock * c.churn * dt * 11; c.pitch += Math.sin(t * 13 + c.z) * CHURN.rock * 0.6 * c.churn * dt * 11; }
    if (c.wobble) c.roll += Math.sin(c.wobble * 26) * 0.05 * c.wobble;
    return c;
}

/** Meet the water again. Unfinished tricks and steep misfits throw him off. */
function land(c, water, surface, room, brake, emit) {
    const hit = surface - c.vy;
    const off = c.pitch - Math.atan(water.climb), steep = Math.abs(off);
    const drift = Math.abs(wrap(Math.atan2(c.vx, c.vz) - c.yaw));
    const speed = Math.hypot(c.vx, c.vz);
    const unfinished = c.trick ? 1 - c.trick.time / c.trick.length : 0;
    const crooked = speed > 5 && drift > 1.25;
    c.flying = false;
    const air = c.air;
    c.air = 0;
    c.leant = brake ? LEAN.grace : 0;
    c.vy = surface - enter(c, hit, off, drift, room);
    c.landing = clamp(hit / 9, 0, 1);
    const force = jarred({ rising: surface, load: Math.min(1, c.hard + 0.25) * Math.min(1, c.hard * 8), grade: c.grade, eased: brake > 0 && !c.trick });
    if (force) { lurch(c, force); emit("lurch", { force }); }
    // Hard over as he comes down: the edge bites, takes speed and swings him round.
    if (hit > CARVE.hit && Math.abs(c.steer) > CARVE.steer && !c.trick && speed > 6) {
        const cut = Math.min(1, hit / 9);
        c.vx *= 1 - CARVE.cost * cut; c.vz *= 1 - CARVE.cost * cut;
        c.spin -= Math.sign(c.steer) * CARVE.spin * cut;
        c.rock -= Math.sign(c.steer) * 2 * cut;
        if (!force) emit("lurch", { force: 0.4 * cut, carve: true });
    }
    const bad = unfinished > 0.34 || crooked || (steep > 1.2 && hit > 5);
    const rough = !bad && (unfinished > 0.10 || drift > 0.75);
    if (air > 0.35 || hit > 3) emit("land", { hit, air, clean: !bad && !rough && c.grade >= 0.5, hopped: c.hopped, bad, peak: c.peak, grade: c.grade, plunge: c.plunge });
    if (c.trick) {
        if (unfinished <= 0.10) c.tricks.push(c.trick.name);
        c.trick = null;
    }
    c.flip = c.twist = c.barrel = 0;
    c.hopped = false;
    if (rough) {
        c.wobble = 0.8;
        c.vx *= 0.8;
        c.vz *= 0.8;
    }
}
