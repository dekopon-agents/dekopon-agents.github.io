// How much spray a frame owes. Rates are what a 60 fps screen shows, whatever this one runs at. No three.js.

/** A steady trickle: whole pieces due now, keeping the remainder for next time. */
export class Drip {
    constructor() { this.rest = 0; }

    due(amount) {
        this.rest += amount;
        const whole = Math.floor(this.rest + 1e-6);
        this.rest -= whole;
        return whole;
    }
}

/** How often something with these odds at 60 fps happens in a frame this many sixtieths long. */
export function rolls(odds, ticks, random = Math.random) {
    const share = Math.min(1, odds) * ticks, whole = Math.floor(share);
    return whole + (random() < share - whole ? 1 : 0);
}
