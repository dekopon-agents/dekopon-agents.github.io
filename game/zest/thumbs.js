// What two thumbs on the glass mean, in CSS pixels and milliseconds. Nothing here touches the page.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * The slider, measured from where the thumb landed: forward is throttle, full by `full`. From there to `through` it
 * resists, and past that it boosts until the thumb is back at `back`.
 */
export const SLIDE = { still: 6, full: 46, through: 80, back: 64, brake: 40, least: 20, spare: 14 };
/** How much of the thumb's way the knob goes while it resists. */
const GIVE = 0.3;

export class Slide {
    constructor() { this.up(); }

    /** below: how much glass there is under the thumb, so that a low landing still has all of its brake. */
    down(y, below = Infinity) {
        this.from = y;
        this.far = 0;
        this.held = true;
        this.boost = false;
        this.stop = clamp(below - 8, SLIDE.least, SLIDE.brake);
    }

    move(y) {
        if (!this.held) return;
        // Past either end the slider comes along, so that turning round is felt at once.
        const most = SLIDE.through + SLIDE.spare, least = -this.stop - SLIDE.spare;
        this.from = clamp(this.from, y + least, y + most);
        this.far = this.from - y;
        this.boost = this.far >= (this.boost ? SLIDE.back : SLIDE.through);
    }

    up() {
        this.held = this.boost = false;
        this.far = this.from = 0;
        this.stop = SLIDE.brake;
    }

    get throttle() { return clamp((this.far - SLIDE.still) / (SLIDE.full - SLIDE.still), 0, 1); }
    get brake() { return clamp((-this.far - SLIDE.still) / (this.stop - SLIDE.still), 0, 1); }

    /** Where the knob is. It lags behind the thumb while it resists, and catches up when it gives. */
    get knob() {
        const { far, boost } = this;
        return boost || far <= SLIDE.full ? Math.max(far, -this.stop) : SLIDE.full + (far - SLIDE.full) * GIVE;
    }

    get state() { return !this.held ? "rest" : this.boost ? "boost" : this.far > SLIDE.full ? "give" : this.brake ? "brake" : "go"; }
}

/**
 * A tap is shorter than `long` and moves less than `still`. A second touch within `gap` of it lifting and `near` it makes
 * two. A correction with the thumb slides further than that, and corrections made as taps on either side land further apart.
 */
export const TAP = { long: 200, gap: 260, still: 10, near: 44 };

export class Taps {
    constructor() { this.forget(); }

    forget() { this.last = this.now = null; }

    /** Is this the second of two? The third would be the first of the next. */
    down(x, y, time) {
        const { last } = this, two = last !== null && time - last.time <= TAP.gap && Math.hypot(x - last.x, y - last.y) <= TAP.near;
        this.last = null;
        this.now = { x, y, time, tap: !two };
        return two;
    }

    move(x, y) {
        const { now } = this;
        if (now && Math.hypot(x - now.x, y - now.y) > TAP.still) now.tap = false;
    }

    up(time) {
        const { now } = this;
        this.last = now?.tap && time - now.time <= TAP.long ? { x: now.x, y: now.y, time } : null;
        this.now = null;
    }
}
