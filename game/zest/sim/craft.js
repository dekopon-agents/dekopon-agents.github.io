// Arcade handling on real wave heights. No three.js, no randomness: the same inputs always give the
// same ride, which is what lets ghosts and tests replay.
import { LEAN, LURCH, PLUNGE, buoyancy, enter, haul, hold, jarred, lurch, nearing, settled, sway } from "./plunge.js";
import { wrap } from "./route.js";

export const STEP = 1 / 60;
export const HANDLING = {
    speed: 18.2, perLevel: 0.9, most: 33, boost: 6.5, reverse: 5, push: 14, brake: 17, coast: 0.55,
    turn: 1.85, grip: 3.3, hop: 4.4, gravity: 9.2, pop: 1.14, highest: 11
};
export const LEVELS = 5;
/** A missed buoy costs him half his push and this much of his top speed, for so many seconds. */
export const COUGH = { time: 1.5, top: 0.7 };

export function newCraft(place = {}) {
    return {
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, spin: 0, pitch: 0, roll: 0, lean: 0,
        flying: false, air: 0, peak: 0, level: 0, meter: 0.25, boosting: false, throttle: 0, steer: 0,
        // In the air by his own hop, not off a wave or a ramp.
        hopped: false,
        hopRest: 0, wobble: 0, cough: 0, spinout: 0, down: 0, shallow: 0, trick: null, tricks: [], landing: 0,
        // The landing he is still in the water from: how much of one, how deep, how well met, and its swing. See plunge.js.
        plunge: 0, hard: 0, deep: 0, grade: 1, tip: 0, rock: 0, leant: 0, waiting: false,
        // How hard a wave has just stopped him, for whoever draws it.
        lurch: 0,
        // How far a trick has turned him, on top of the hull's own attitude.
        flip: 0, twist: 0, barrel: 0,
        ...place
    };
}

export const speedOf = c => Math.hypot(c.vx, c.vz);
export const topSpeed = c => HANDLING.speed + HANDLING.perLevel * c.level + (c.boosting ? HANDLING.boost : 0);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** What the hull rests on: mean height, slope along and across the heading, and how fast it rises. */
function footing(c, world, t, out) {
    const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    const bow = world.surface(c.x + sin * 0.8, c.z + cos * 0.8, t), stern = world.surface(c.x - sin * 0.8, c.z - cos * 0.8, t);
    const right = world.surface(c.x - cos * 0.5, c.z + sin * 0.5, t), left = world.surface(c.x + cos * 0.5, c.z - sin * 0.5, t);
    const middle = world.surface(c.x, c.z, t);
    out.height = (bow + stern + left + right) / 4 * 0.5 + middle * 0.5;
    out.climb = (bow - stern) / 1.6;
    out.bank = right - left;
    out.rise = (world.surface(c.x, c.z, t + 0.03) - middle) / 0.03;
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
    const steer = helpless ? 0 : clamp(input.steer, -1, 1);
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

    c.boosting = !helpless && input.boost && c.meter > 0 && (c.boosting || c.meter > 0.08) && !c.trick;
    if (c.boosting) c.meter = Math.max(0, c.meter - dt * 0.36);

    const w = footing(c, world, t, foot);
    const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
    let along = c.vx * sin + c.vz * cos, slide = -c.vx * cos + c.vz * sin;

    // Shallows drag on the hull; dry sand stops it.
    const depth = world.depth(c.x, c.z);
    const beached = clamp((0.55 - depth) / 0.6, 0, 1) * (1 - 0.5 * world.packed(c.x, c.z));
    c.shallow = c.flying ? 0 : beached;

    // A wave lends its own speed to whoever stays on its face, and takes it back when he falls off. It adds to what he
    // has already, so that whoever is on it is always faster than he would be beside it.
    const surf = sea.waves.roller?.surf, roller = sea.rollerAt(c.x, c.z, t), there = surf ? sea.lift(roller) * (1 - beached) : 0, lift = c.flying ? 0 : there;
    // Nor does a wave he rides well ever stop him.
    const against = 1 - Math.min(1, there * 2);
    const fit = (1 - beached * 0.62) * (c.cough ? COUGH.top : 1), alone = Math.min(H.most, topSpeed(c) * swift) * fit;
    const top = lift ? alone + (Math.min(H.most, (surf.pace + (topSpeed(c) - H.speed) * surf.more) * swift) * fit - alone) * lift : alone;
    if (!c.flying) {
        const push = (H.push + (c.boosting ? 16 : 0)) * c.throttle + (c.boosting ? 9 * (1 - c.throttle) : 0) + (lift && surf.push * lift * c.throttle), pull = (c.cough ? push / 2 : push) * (1 + keen * 2.5);
        if (along < top) along += pull * Math.max(0, 1 - along / top) * dt;
        else along += (top - along) * 1.3 * dt;
        if (brake) along = along > 0.4 ? Math.max(0, along - H.brake * brake * dt) : Math.max(-H.reverse, along - 7 * brake * dt);
        if (!throttle && !c.boosting) along *= Math.exp(-H.coast * dt);
        along -= H.gravity * clamp(w.climb, -0.8, 0.8) * 0.26 * dt;
        along *= Math.exp(-beached * 1.5 * dt);
        slide *= Math.exp(-(c.spinout ? 1.2 : H.grip + brake * 1.4) * dt);
        slide += H.gravity * -clamp(w.bank, -0.7, 0.7) * 0.20 * dt;
    }

    // Steering bites with speed; the brake tightens the turn.
    const pace = Math.abs(along);
    const bite = clamp(pace / 5.5, 0.22, 1) * (1 - 0.24 * clamp(pace / 26, 0, 1));
    let want = -c.steer * H.turn * bite * (1 + brake * 0.55) * (along < -0.5 ? -1 : 1) * (c.flying ? 0.42 : 1);
    // On a wave to surf the bow answers more calmly, and left alone it comes round to run along the face.
    const held = surf && !c.flying ? sea.grip(roller) * (1 - beached) : 0;
    if (held && pace > 6) {
        const off = wrap(sea.trim(roller, c.yaw, pace) - c.yaw);
        want *= 1 - surf.calm * held;
        if (Math.abs(off) < 0.9) want += clamp(off * 2.5, -1, 1) * surf.trim * held * (1 - Math.abs(c.steer));
    }
    if (c.spinout > 0) {
        c.spinout = Math.max(0, c.spinout - dt * (1 + keen * 3));
        c.spin += (c.spinout * 9 - c.spin) * Math.min(1, dt * 8);
    } else c.spin += (want - c.spin) * Math.min(1, dt * (c.flying ? 4 : 8));
    c.yaw = wrap(c.yaw + c.spin * dt);
    // In the air the flight bends after the bow, and the bow can't swing far off the flight.
    if (c.flying && pace > 3) {
        const heading = Math.atan2(c.vx, c.vz), off = wrap(c.yaw - heading), speed = Math.hypot(c.vx, c.vz);
        const now = heading + off * Math.min(1, dt * 1.5);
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
    }

    // The breaker carries whatever sits on its face. One to surf holds him there, as firmly as he lets it.
    if (held) {
        const { speed, dx, dz } = sea.waves.roller, more = speed + (surf.best - roller.gap) * 0.7 - c.vx * dx - c.vz * dz, k = more * (more > 0 ? surf.hold : surf.slip) * held * (1 - surf.loose * Math.abs(c.steer)) * dt;
        c.vx += dx * k;
        c.vz += dz * k;
    } else if (!c.flying && roller?.strength > 0.2 && !surf && roller.gap > -1 && roller.gap < sea.waves.roller.crest * 0.7) {
        c.vx += sea.waves.roller.dx * 5 * dt;
        c.vz += sea.waves.roller.dz * 5 * dt;
    }

    const float = w.height + 0.02;
    // Along a face he slips down it too, and the water that comes up under him is less for it.
    const surface = w.rise + along * w.climb + (lift && lift * w.bank * (c.vz * s2 - c.vx * c2));
    if (c.flying) {
        c.vy -= H.gravity * dt;
        c.air += dt;
        c.peak = Math.max(c.peak, c.y - float);
    } else {
        const deep = float - c.y;
        // A face too steep for his speed pushes him under before the hull can rise to it.
        if (deep > LURCH.deep && c.plunge < 0.05 && along > LURCH.slow && !c.lurch && under(c, world, t) > PLUNGE.spare) {
            const force = jarred({ rising: surface, load: Math.min(1, (deep - LURCH.deep) / LURCH.sunk + 0.3), grade: 0.5, eased: c.throttle < 0.4 || brake > 0 }) * against;
            if (force >= LURCH.least) { lurch(c, force); emit("lurch", { force }); }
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
        land(c, w, surface, under(c, world, t), input.brake, against, emit);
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
    if (c.wobble) c.roll += Math.sin(c.wobble * 26) * 0.05 * c.wobble;
    return c;
}

/** Meet the water again. Unfinished tricks and steep misfits throw him off. */
function land(c, water, surface, room, brake, against, emit) {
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
    const force = jarred({ rising: surface, load: Math.min(1, c.hard + 0.25) * Math.min(1, c.hard * 8), grade: c.grade, eased: brake > 0 && !c.trick }) * against;
    if (force >= LURCH.least) { lurch(c, force); emit("lurch", { force }); }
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
