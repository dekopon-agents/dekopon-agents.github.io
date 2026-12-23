/** Answers kept. A slow one is slow in one direction, which looks like a wrong clock, so only the quickest counts. */
const KEPT = 12;
/** Milliseconds of correction a second: in a race nobody may see the sea jump, before one it only has to be soon. */
const RACING = 5, WAITING = 30;
/** Out by this much it is simply set: with no race on, and in one, where only a machine that slept is ever this wrong. */
const FAR = 60, ASLEEP = 250;

/** The room's clock, worked out from our own. Everything is in milliseconds. */
export class Clock {
    constructor() { this.reset(); }

    /** Another room, another clock. */
    reset() {
        this.answers = [];
        this.offset = this.goal = null;
    }

    /** A first idea of the time, until it has been measured. */
    guess(room, now) { this.offset ??= room - now; }

    /** Asked at t0, answered room, back at t1. */
    heard(t0, room, t1) {
        const took = t1 - t0;
        if (!(took >= 0 && took < 1e4)) return;
        this.answers.push({ took, offset: room - (t0 + t1) / 2 });
        if (this.answers.length > KEPT) this.answers.shift();
        const first = this.goal === null;
        this.goal = this.answers.reduce((best, a) => a.took < best.took ? a : best).offset;
        if (first) this.offset = this.goal;
    }

    /** Move toward the best answer. */
    ease(ms, racing) {
        if (this.goal === null) return;
        const gap = this.goal - this.offset, most = (racing ? RACING : WAITING) * ms / 1000;
        this.offset += Math.abs(gap) > (racing ? ASLEEP : FAR) ? gap : Math.max(-most, Math.min(most, gap));
    }

    get known() { return this.offset !== null; }

    at(now) { return now + this.offset; }
}
