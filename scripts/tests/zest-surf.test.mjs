import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { Driver } from "../../game/zest/sim/ai.js";
import { LEVELS } from "../../game/zest/sim/craft.js";
import { LURCH } from "../../game/zest/sim/plunge.js";
import { Race } from "../../game/zest/sim/race.js";
import { wrap } from "../../game/zest/sim/route.js";
import { World } from "../../game/zest/sim/world.js";

const FULL = { throttle: 1, brake: 0, steer: 0, hop: false, boost: false };
const PILOT = { name: "Pilot", drift: 0, wide: 0, boost: 9, hops: 0, tricks: [], swift: 1 };
const dir = new URL("../../game/zest/courses/", import.meta.url);
const read = file => JSON.parse(readFileSync(new URL(file, dir)));
/** Every course with a wave to surf, and the stretch of its line that runs along it. */
const SURFED = readdirSync(dir).filter(f => f.endsWith(".json") && read(f).waves?.roller?.surf).map(f => {
    const world = new World(read(f)), { route, sea } = world, { surf } = sea.waves.roller, up = [];
    for (let s = 0; s < route.length; s += 2) { const p = route.at(s, 0); if (sea.rollerAt(p.x, p.z, 0).up > 0.95 && Math.abs(wrap(sea.trim({ gap: surf.best }, p.yaw, surf.pace) - p.yaw)) < 0.2) up.push(s); }
    return { id: f.slice(0, -5), world, from: up[0], to: up.at(-1) };
});
const here = (world, c, t) => world.sea.lift(world.sea.rollerAt(c.x, c.z, t));

/** Put him on the line, or beside it, riding along it. */
function put(world, racer, s, off, clock, pace = 18) {
    const c = racer.craft, { x, z, yaw } = world.route.at(s, off);
    Object.assign(c, { x, z, yaw, vx: Math.sin(yaw) * pace, vz: Math.cos(yaw) * pace, y: world.surface(x, z, clock) });
    Object.assign(racer, { s, travelled: s });
}

/** Alone from just before the wave to its end. steer(race, seconds) is the thumb. */
function alone({ world, from, to }, clock, steer) {
    const race = new Race(world, { mode: "free" }), { player } = race, { craft: c } = player;
    race.time = 0;
    race.clock = clock;
    put(world, player, from - 60, 0, clock, 17);
    const told = { on: 0, all: 0, lurches: [], time: 0 };
    for (let i = 0; i < 60 * 40 && player.s < to; i++) {
        const good = here(world, c, race.clock);
        race.step({ ...FULL, ...steer(race, i / 60) });
        if (player.s > from) { told.all++; told.on += here(world, c, race.clock) > 0.4; }
        for (const e of race.drain()) if (e.type === "lurch") told.lurches.push(good);
    }
    told.time = told.all / 60;
    told.share = told.on / told.all;
    return told;
}

/** A thumb that is late, and either hard over or not there at all. wave: he goes for the wave, or only for the line. */
function thumb(world, wave) {
    const late = [];
    return race => {
        const { player: { s, offset, craft: c } } = race, pace = Math.max(8, Math.hypot(c.vx, c.vz)), ahead = 8 + pace * 0.6;
        const best = wave ? world.sea.ridden(world.route.at(s + ahead, 0), race.clock + ahead / pace, offset) : null;
        const aim = world.route.at(s + ahead, best === null ? 0 : Math.max(-24, Math.min(24, best))), want = -3 * wrap(Math.atan2(aim.x - c.x, aim.z - c.z) - c.yaw);
        late.push(Math.abs(want) < 0.25 ? 0 : Math.sign(want));
        return { steer: late.length > 15 ? late.at(-16) : 0 };
    };
}

/** Eight moments he can come to the wave at. */
const MOMENTS = ({ world }) => Array.from({ length: 8 }, (_, i) => 40 + i * world.sea.waves.roller.every / 8);
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;

test("a wave to surf depends on nothing but the clock", () => {
    for (const { id, world } of SURFED) {
        const other = new World(read(id + ".json")), race = new Race(world, { player: new Driver(PILOT, 3) }), { x, z } = world.sea.waves.roller;
        for (let i = 0; i < 60 * 30; i++) race.step(FULL);
        for (let i = 0; i < 200; i++) assert.equal(world.sea.height(x + i % 20 * 7 - 70, z + i - 100, race.clock), other.sea.height(x + i % 20 * 7 - 70, z + i - 100, race.clock));
    }
});

test("whoever stays on the face is faster than whoever keeps beside it", () => {
    for (const place of SURFED) {
        // The rivals' own way of finding the face, aimed at it or at the flat between two waves.
        const go = wide => clock => { const driver = new Driver({ ...PILOT }, 3); return alone(place, clock, race => { driver.taste.wide = race.player.s > place.from ? wide : 0; return driver.steer(race.player, place.world, race.clock); }); };
        const ridden = MOMENTS(place).map(go(0)), missed = MOMENTS(place).map(go(-45));
        assert.ok(mean(ridden.map(r => r.share)) > 0.8, "on it " + mean(ridden.map(r => r.share)));
        assert.ok(mean(ridden.map(r => r.time)) < mean(missed.map(r => r.time)) * 0.92, mean(ridden.map(r => r.time)) + " against " + mean(missed.map(r => r.time)));
    }
});

test("a thumb catches it, whenever he comes", () => {
    for (const place of SURFED) {
        const all = MOMENTS(place).map(clock => alone(place, clock, thumb(place.world, true)).share);
        assert.ok(mean(all) > 0.7 && Math.min(...all) > 0.3, all.join(" "));
        // Even if he knows nothing of it and only follows the line.
        assert.ok(mean(MOMENTS(place).map(clock => alone(place, clock, thumb(place.world, false)).share)) > 0.5);
    }
});

test("a wave ridden well never lurches", () => {
    for (const place of SURFED) for (const wave of [true, false]) for (const clock of MOMENTS(place)) {
        const rough = race => { const act = thumbs(race); return { ...act, hop: race.tick % 97 === 0 }; }, thumbs = thumb(place.world, wave);
        for (const good of alone(place, clock, rough).lurches) assert.ok(good <= 0.5, "a lurch at " + good);
    }
    assert.ok(LURCH.least > 0);
});

test("help between friends carries nobody who has lost the wave past those still on it", () => {
    for (const { world, from, to } of SURFED) for (const wide of [-27, 34]) for (const apart of [6, 14]) for (const tick of [1777, 2554, 3331]) {
        const race = new Race(world, { riders: Array.from({ length: 6 }, (_, seat) => ({ seat, name: "R" + seat, mine: seat === 0 })), tick, start: tick - 600, lastLap: null, catchUp: true });
        race.racers.forEach((racer, i) => {
            const on = i < 3, s = from + 60 - i * apart;
            Object.assign(racer, { guest: false, on, lately: 0, driver: new Driver({ ...PILOT, wide: on ? 0 : wide }, tick + i) });
            put(world, racer, s, world.sea.ridden(world.route.at(s, 0), race.clock, 0, on ? 0 : wide * 0.3) ?? 0, race.clock, 19);
            // Those beside it have all the speed the buoys can give, and still it isn't enough.
            racer.craft.level = on ? 0 : LEVELS;
        });
        let before = race.racers.map(r => r.travelled);
        while (Math.max(...before) < to) {
            race.step(FULL);
            for (const r of race.racers) r.lately += (here(world, r.craft, race.clock) - r.lately) / 60;
            const now = race.racers.map(r => r.travelled);
            race.racers.forEach((a, i) => race.racers.forEach((b, j) => {
                if (before[i] <= before[j] && now[i] > now[j]) assert.ok(!(a.lately < 0.15 && b.lately > 0.6), "passed at " + now[i]);
            }));
            before = now;
        }
    }
});

test("wherever the wave leaves him, he gets out of it", () => {
    for (const { world, from, to } of SURFED) for (let i = 0; i < 24; i++) {
        const race = new Race(world, { player: new Driver(PILOT, i + 1) }), { player } = race, s = from + (to - from) * (i % 6) / 6;
        while (race.time < 0) race.step(FULL);
        race.clock += i * 0.7;
        put(world, player, s, (i % 4 - 1.5) * 12, race.clock, 0);
        player.craft.yaw += i * 1.3;
        const start = player.travelled;
        for (let k = 0; k < 60 * 25; k++) race.step(FULL);
        assert.ok(player.travelled - start > 150, "only " + (player.travelled - start) + " m");
    }
});
