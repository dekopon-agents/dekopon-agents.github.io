import assert from "node:assert/strict";
import test from "node:test";

globalThis.matchMedia = () => ({ matches: false });
const heard = {};
globalThis.addEventListener = (type, work) => { heard[type] = work; };
const { ACTIONS, Input } = await import("../../game/zest/input.js");
const { SLIDE, Slide, TAP, Taps } = await import("../../game/zest/thumbs.js");
const event = (code, more) => ({ code, key: code, target: {}, preventDefault() {}, ...more });

test("a key he chose is never taken back by the one that had it", () => {
    const { keys } = new Input({ hop: ["KeyE"], wave: [] });
    assert.equal(keys.get("KeyE"), "hop");
    assert.equal(keys.get("KeyW"), "throttle");
    assert.deepEqual([...new Set(new Input().keys.values())].sort(), Object.keys(ACTIONS).sort());
});

test("a key let go is let go, whatever else is held", () => {
    const input = new Input();
    input.active = true;
    heard.keydown(event("KeyW"));
    heard.keyup(event("KeyW", { altKey: true }));
    assert.equal(input.down.size, 0);
    heard.keydown(event("KeyW"));
    heard.keyup(event("MetaLeft", { key: "Meta" }));
    assert.equal(input.down.size, 0);
    heard.keydown(event("KeyW", { metaKey: true }));
    assert.equal(input.down.size, 0);
});

/** Touches one after another: [milliseconds since the last lifted, how long, how far it slides, where it lands]. How many hops they make. */
const hops = touches => {
    const taps = new Taps();
    let time = 1000, count = 0;
    for (const [wait, long, far, x = 100] of touches) {
        time += wait;
        if (taps.down(x, 300, time)) count++;
        for (const part of [0.5, 1, 0.3]) taps.move(x + far * part, 300);
        taps.up(time += long);
    }
    return count;
};

test("two quick taps hop, at any pace a thumb has", () => {
    for (const [wait, long] of [[30, 40], [90, 70], [150, 110], [TAP.gap, TAP.long]]) assert.equal(hops([[0, long, 0], [wait, long, 6]]), 1, wait + " " + long);
    // He need not lift from the second: it counts as it lands, and may slide on.
    assert.equal(hops([[0, 80, 3], [120, 900, 60]]), 1);
    // Three taps are one hop, four are two.
    assert.equal(hops([[0, 60, 0], [90, 60, 0], [90, 60, 0]]), 1);
    assert.equal(hops([[0, 60, 0], [90, 60, 0], [90, 60, 0], [90, 60, 0]]), 2);
});

test("steering corrections never hop", () => {
    for (let long = 30; long <= 240; long += 15) for (let wait = 10; wait <= 300; wait += 15) for (let far = TAP.still + 1; far < 90; far += 6)
        assert.equal(hops([[0, long, far], [wait, long, -far], [wait, long, far], [wait, long, -far]]), 0, [long, wait, far].join());
    // Held a moment, then set down again.
    assert.equal(hops([[0, TAP.long + 20, 0], [60, 80, 0]]), 0);
    assert.equal(hops([[0, 80, 0], [TAP.gap + 20, 80, 0]]), 0);
    // Tapped left and right as if it were a d-pad.
    assert.equal(hops([[0, 70, 0, 60], [70, 70, 0, 120], [70, 70, 0, 60], [70, 70, 0, 120]]), 0);
});

test("the slider: throttle by how far, a stop that gives, boost, and back through it to the brake", () => {
    const slide = new Slide(), at = far => { slide.move(300 - far); return [slide.state, slide.throttle, slide.brake, slide.boost]; };
    slide.down(300);
    assert.deepEqual(at(0), ["go", 0, 0, false]);
    assert.ok(at(20)[1] > 0.2 && at(20)[1] < 0.5);
    assert.deepEqual(at(SLIDE.full + 1), ["give", 1, 0, false]);
    assert.deepEqual(at(SLIDE.through - 1), ["give", 1, 0, false]);
    assert.ok(slide.knob < SLIDE.through - 15);
    assert.deepEqual(at(SLIDE.through), ["boost", 1, 0, true]);
    assert.equal(slide.knob, SLIDE.through);
    // A thumb that trembles at the edge doesn't flicker.
    assert.equal(at(SLIDE.back + 1)[3], true);
    assert.equal(at(SLIDE.back - 1)[3], false);
    assert.equal(at(SLIDE.through - 1)[3], false);
    assert.deepEqual(at(-SLIDE.brake), ["brake", 0, 1, false]);
    // However far he overshoots, he is out of the boost after the same small way back.
    at(300);
    assert.equal(at(300 - SLIDE.spare)[3], true);
    assert.equal(at(300 - SLIDE.spare - (SLIDE.through - SLIDE.back) - 1)[3], false);
    slide.up();
    assert.deepEqual([slide.throttle, slide.brake, slide.boost], [0, 0, false]);
    // Landing at the very bottom still leaves him a brake.
    slide.down(300, 30);
    assert.equal(at(-24)[2], 1);
});

test("a double tap is one hop, even in a slow frame, and in the air it waits for the thumb to pick a side", () => {
    const input = new Input(), tap = steer => { input.touch.held = true; input.touch.steer = 0; input.tap(80, 80, 100); input.taps.up(150); input.tap(80, 80, 250); input.touch.steer = steer; };
    input.device = "touch";
    const frames = (n, dt) => Array.from({ length: n }, () => input.read(dt).hop);
    tap(0);
    assert.deepEqual(frames(3, 0.05), [true, true, false]);
    input.touch.flying = true;
    tap(0);
    assert.equal(input.read(0.016).hop, false);
    input.touch.steer = 0.8;
    assert.deepEqual([input.read(0.016)].map(({ hop, steer }) => [hop, steer]), [[true, 0.8]]);
    input.release();
    assert.equal(input.read(0.016).hop, false);
    tap(0);
    assert.equal(frames(12, 0.016).filter(Boolean).length > 0, true);
});

test("a call lets go of everything", () => {
    const input = new Input();
    input.slide.down(300);
    input.slide.move(200);
    input.touch.steer = 1;
    assert.equal(input.read(0.016).boost, true);
    heard.visibilitychange();
    const { throttle, boost, steer } = input.read(0.016);
    assert.deepEqual([throttle, boost, steer], [0, false, 0]);
});

test("a throw takes a key, a tap shorter than a frame, or the right bumper", () => {
    const input = new Input();
    input.active = true;
    heard.keydown(event("KeyF"));
    assert.equal(input.read().item, true);
    heard.keyup(event("KeyF"));
    input.read();
    assert.equal(input.read().item, false);
    heard.keydown(event("KeyF"));
    heard.keyup(event("KeyF"));
    assert.equal(input.read().item, true, "the tap was lost");
    assert.equal(input.read().item, false);
    Object.defineProperty(globalThis.navigator, "getGamepads", { configurable: true, value: () => [{ connected: true, mapping: "standard", axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 5, value: i === 5 ? 1 : 0 })) }] });
    assert.equal(input.read().item, true);
    delete globalThis.navigator.getGamepads;
});
