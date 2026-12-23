const SIXTY = 1000 / 60;

/** Which screen refreshes to draw on. Every second or third on a fast screen, so frames stay evenly spaced: 60 of 120, 45 of 90. */
export class Beat {
    constructor() {
        this.period = SIXTY;
        this.gaps = [];
    }

    get every() { return Math.max(1, Math.ceil(1000 / this.period / 76)); }

    /** Milliseconds a frame lasts when nothing is late. */
    get frame() { return this.every === 1 ? SIXTY : this.every * this.period; }

    /** Call on every refresh. True when it is time to draw. */
    due(now) {
        const gap = now - this.seen;
        this.seen = now;
        if (gap > 2 && gap < 100 && this.gaps.push(gap) === 24) {
            // Leave out missed refreshes, then average: some browsers round to the millisecond.
            const short = this.gaps.sort((a, b) => a - b)[6] * 1.5, kept = this.gaps.filter(gap => gap < short);
            this.period = kept.reduce((sum, gap) => sum + gap, 0) / kept.length;
            this.gaps = [];
        }
        // Half a refresh early, because timestamps wobble.
        if (now - this.last < (this.every - 0.5) * this.period) return false;
        this.last = now;
        return true;
    }
}

/** Decides from real frame times when Auto should give something up. */
export class Judge {
    constructor() {
        /** The usual gap when something was last given up, and how many times in a row that didn't help. */
        this.was = Infinity;
        this.wasted = 0;
        this.rest();
    }

    /** Start over and look away for a while: the first frames of anything new are busy building it. */
    rest(ms = 1000) {
        this.away = ms;
        this.time = this.count = this.slow = 0;
    }

    /** gap: since the last frame drawn; frame: what it should have been. True when frames keep running long. */
    add(gap, frame) {
        if (this.away > 0) { this.away -= gap; return false; }
        // Longer than this is a stall, not a slow machine.
        if (gap > 500) return false;
        this.time += gap;
        this.count++;
        if (gap > frame * 1.25) this.slow++;
        if (this.time < 2000 || this.count < 8) return false;
        const share = this.slow / this.count, usual = this.time / this.count;
        this.rest(0);
        if (share < 0.35) return false;
        this.rest();
        // Low power mode or another busy program holds frames back whatever we give up, so stop giving.
        this.wasted = usual > this.was * 0.92 ? this.wasted + 1 : 0;
        this.was = usual;
        return this.wasted < 2;
    }
}

/** What Auto gives up while playing, in order: most time saved for least seen first. */
export const steps = ({ occlusion, bloom }) => [{ sharp: 0.85 }, occlusion && { occlusion: false }, { sharp: 0.7 }, bloom && { bloom: false }, { sharp: 0.55 }].filter(Boolean);
