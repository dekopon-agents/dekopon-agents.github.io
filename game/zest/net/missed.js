// Ticks this machine is late with, because it was busy or slow. The race goes on by the room's clock whatever happens here.
import { Onward, read, settle } from "./guests.js";

/** Missed ticks that are ridden with his own hands on the bars. Before those he is taken on along the course. */
const HANDS = 30;
/** Milliseconds a frame may spend on old word of his friends and on ticks, and how many it does however long they take. The rest wait for the next frame, so nobody falls further behind for being behind. */
const SPEND = 8, LEAST = 12;

export class Missed {
    constructor(now = () => performance.now()) {
        this.now = now;
        this.onward = null;
    }

    /** Hear what his friends did and run what is due up to a tick. own() says what his hands do; each() hears after every tick. Returns how many are still to do. */
    run(race, until, own, each) {
        const from = this.now(), { player } = race;
        read(race, until, () => this.now() - from < SPEND);
        let behind = until - race.tick;
        if (behind <= HANDS) this.onward = null; else this.onward ??= new Onward(race, player);
        for (let done = 0; behind > 0 && (done < LEAST || this.now() - from < SPEND); behind--, done++) {
            const act = own();
            race.step(behind > HANDS ? { ...this.onward.steer(race, player, race.clock), hop: act.hop, boost: act.boost } : act);
            settle(race);
            each?.();
        }
        return Math.max(0, behind);
    }
}
