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
