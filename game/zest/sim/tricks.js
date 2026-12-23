import { STEP } from "./craft.js";

/** length is seconds to finish; turn is which way he goes round. */
export const TRICKS = {
    "leaf-spin": { label: "Leaf Spin", length: 0.62, turn: "twist" },
    "peel-flip": { label: "Peel Flip", length: 0.80, turn: "flip" },
    "cedar-roll": { label: "Cedar Roll", length: 0.70, turn: "barrel" },
    "mustache-twirl": { label: "Mustache Twirl", length: 1.1 }
};
export const BIG_ZEST = "big-zest";
export const LABELS = { ...Object.fromEntries(Object.entries(TRICKS).map(([id, t]) => [id, t.label])), [BIG_ZEST]: "Big Zest" };

const ease = f => f < 0.5 ? 2 * f * f : 1 - 2 * (1 - f) ** 2;

/** Turn him as far as his trick has got. Returns how much of it is done. */
export function turned(c) {
    const { name, time, length, way } = c.trick, { turn } = TRICKS[name], f = Math.min(1, time / length);
    if (turn) c[turn] = ease(f) * Math.PI * 2 * way;
    return f;
}

/** Start or continue a trick. pressed is what went down this tick. */
export function perform(c, input, pressed, emit) {
    if (c.down > 0) return;
    if (!c.flying) {
        if (c.trick?.name === "mustache-twirl") {
            c.trick.time += STEP;
            if (c.trick.time >= c.trick.length) c.trick = null;
        } else if (pressed.hop && Math.hypot(c.vx, c.vz) < 1.5 && !input.throttle) {
            c.trick = { name: "mustache-twirl", time: 0, length: TRICKS["mustache-twirl"].length, way: 1 };
            emit("trick-start", { name: "mustache-twirl" });
        }
        return;
    }
    if (c.trick?.name === "mustache-twirl") c.trick = null;
    if (!c.trick && c.air > 0.05) {
        const side = Math.abs(input.steer) > 0.4, fore = input.throttle > 0.5 !== input.brake > 0.5 && (pressed.up || pressed.down || !side);
        let name = null, way = 1;
        if (pressed.boost && side) { name = "cedar-roll"; way = Math.sign(input.steer); }
        else if (pressed.hop && side) { name = "leaf-spin"; way = Math.sign(input.steer); }
        else if (pressed.hop && fore) { name = "peel-flip"; way = input.brake > 0.5 ? 1 : -1; }
        else if (pressed.hop) { name = "peel-flip"; way = 1; }
        if (name) {
            c.trick = { name, time: 0, length: TRICKS[name].length, way };
            emit("trick-start", { name });
        }
    }
    if (!c.trick) return;
    c.trick.time += STEP;
    if (turned(c) >= 1) {
        c[TRICKS[c.trick.name].turn] = 0;
        c.tricks.push(c.trick.name);
        emit("trick", { name: c.trick.name });
        c.trick = null;
    }
}
