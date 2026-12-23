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

/** Share out: everybody gets what they want or an even part of what there is, whichever is less, and what is over goes round again. */
export function shares(wants, most) {
    const got = wants.map(() => 0), order = wants.map((_, i) => i).sort((a, b) => wants[a] - wants[b]);
    order.forEach((who, i) => { most -= got[who] = Math.min(wants[who], Math.floor(most / (order.length - i))); });
    return got;
}
