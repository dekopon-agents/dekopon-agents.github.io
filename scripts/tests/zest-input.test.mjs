import assert from "node:assert/strict";
import test from "node:test";

globalThis.matchMedia = () => ({ matches: false });
const heard = {};
globalThis.addEventListener = (type, work) => { heard[type] = work; };
const { ACTIONS, Input } = await import("../../game/zest/input.js");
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
