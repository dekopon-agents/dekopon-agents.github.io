// How the engine builds on a course with `flow`: by riding it fast, whichever way he goes. No three.js.
import { HANDLING, LEVELS, STEP, speedOf } from "./craft.js";

/** Seconds a level takes at full pace, how much sooner close beside something hard, and how long until one is lost by dawdling. */
const RISE = 10, SHAVE = 3, FALL = 3;
/** Parts of the top speed: from here it builds, under here it fades. */
const FAST = 0.86, SLOW = 0.55;
/** Seconds beside a wall between one payment and the next, and what each is worth. */
const EVERY = 0.8, PAID = 100;
/** Levels for a trick landed, a clean landing, and running into a wall. */
export const GAIN = { trick: 0.5, landing: 0.2, bump: -0.6 };

/** One tick of it. */
export function build(race, racer) {
    const c = racer.craft;
    if (c.down > 0 || c.whirl > 0 || c.flying || racer.finish !== null) return;
    const pace = speedOf(c) / (HANDLING.speed + HANDLING.perLevel * c.level), close = pace > 0.75 && race.world.beside(c.x, c.z, c.yaw);
    change(race, racer, STEP * ((pace > FAST ? 1 / RISE : pace < SLOW ? -1 / FALL : 0) + (close ? 1 / SHAVE : 0)));
    racer.close = close ? racer.close + STEP : 0;
    if (racer.close < EVERY) return;
    racer.close -= EVERY;
    racer.score += PAID;
    race.emit("shave", racer, { paid: PAID });
}

/** Some part of a level, up or down. */
export function change(race, racer, by) {
    const c = racer.craft;
    racer.built += by;
    if (racer.built >= 1 && c.level < LEVELS) { c.level++; racer.built -= 1; race.emit("engine", racer, { level: c.level }); }
    if (racer.built < 0) {
        if (c.level > 0) { c.level--; racer.built += 1; } else racer.built = 0;
    }
    racer.built = Math.min(1, racer.built);
}
