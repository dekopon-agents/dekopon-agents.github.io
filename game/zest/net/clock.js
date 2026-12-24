/** Answers kept: a minute of them, so that a line that stalls for twenty seconds doesn't push the good ones out. */
const KEPT = 30;
/** Milliseconds of correction a second: in a race nobody may see the sea jump, before one it only has to be soon. */
const RACING = 5, WAITING = 30;
/** Out by more than FAR with no race on, it is simply set. In a race it hurries as if there were none, and skips only over time this machine slept through. */
const FAR = 60, ASLEEP = 1000;
/** Milliseconds that two answers may differ by when nothing is wrong. */
const SLACK = 25;

/**
 * The room's clock, worked out from our own. Everything is in milliseconds. An answer that took a second only proves
 * the clock to within that second, because all of it may have gone one way: low and high are how far off it can be.
 */
export class Clock {
    constructor() { this.reset(); }

    /** Another room, another clock. */
    reset() {
        this.answers = [];
        this.offset = this.goal = null;
        /** How long the answer behind the goal took. It counts for a little less with every one that comes after. */
        this.trust = Infinity;
    }

    /** A first idea of the time, until it has been measured. */
    guess(room, now) { this.offset ??= room - now; }

    /** Asked at t0, answered room, back at t1. */
    heard(t0, room, t1) {
        const took = t1 - t0, low = room - t1, high = room - t0, first = this.goal === null;
        if (!(took >= 0)) return;
        // Two that can't both be true: this machine slept in between, and what was heard before says nothing now.
        this.answers = this.answers.filter(a => a.low <= high + SLACK && a.high >= low - SLACK);
        this.answers.push({ took, low, high });
        if (this.answers.length > KEPT) this.answers.shift();
        const best = this.answers.reduce((best, a) => a.took < best.took ? a : best);
        this.trust++;
        // One that is slower than what we go by, and doesn't prove it wrong, is no reason to change.
        if (best.took > this.trust && this.goal >= best.low - SLACK && this.goal <= best.high + SLACK) return;
        this.goal = (best.low + best.high) / 2;
        this.trust = best.took;
        if (first) this.offset = this.goal;
    }

    /** Move toward the best answer. */
    ease(ms, racing) {
        if (this.goal === null) return;
        const gap = this.goal - this.offset, far = Math.abs(gap) > FAR, most = (racing && !far ? RACING : WAITING) * ms / 1000;
        // Not back in a race: he would stand still until the clock came round to him again.
        const set = racing ? gap > ASLEEP || gap < -10 * ASLEEP : far;
        this.offset += set ? gap : Math.max(-most, Math.min(most, gap));
    }

    get known() { return this.offset !== null; }

    at(now) { return now + this.offset; }
}
