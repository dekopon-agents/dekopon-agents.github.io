// What keeps a race a race: help for those who drop back and a front that waits a little.
// Every screen can tell all of it from where everybody is. No three.js.

/** Metres behind the front, and what top speed gains there. In between it is a straight line. */
const HELP = [[2, 0], [15, 0.17], [40, 0.29], [90, 0.41], [180, 0.45]];
/** Metres behind from where a mishap costs no engine. */
export const TRAILING = 25;
/** The front eases off by as much as this once the next is so far back. */
const WAIT = { from: 5, to: 40, most: 0.12 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** What top speed gains so far behind the front. */
export function help(behind) {
    if (behind <= HELP[0][0]) return 0;
    for (let i = 1; i < HELP.length; i++) if (behind < HELP[i][0]) {
        const [[a, low], [b, high]] = [HELP[i - 1], HELP[i]];
        return low + (high - low) * (behind - a) / (b - a);
    }
    return HELP.at(-1)[1];
}

/** What the front gives up with the next so far back. */
export const wait = ahead => WAIT.most * clamp((ahead - WAIT.from) / (WAIT.to - WAIT.from), 0, 1);
