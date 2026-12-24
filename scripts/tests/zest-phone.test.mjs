// What keeps a phone going: getting new things ready in slices, and the ride report. No graphics here.
import assert from "node:assert/strict";
import test from "node:test";
import { Flight, machine } from "../../game/zest/flight.js";
import { shrink } from "../../game/zest/render/shrink.js";
import { Slices, VEILED, readied } from "../../game/zest/render/ready.js";

test("forty new things at once are made one after another, with room to ride in between", async () => {
    let now = 0;
    const slices = new Slices(() => now), left = Array.from({ length: 40 }, (_, i) => i), done = [];
    let longest = 0, frames = 0;
    while (left.length && frames < 5000) {
        const from = now;
        slices.turn();
        for (const one of [...left]) if (slices.free) { slices.take(() => { now += 30; }); left.shift(); done.push(one); }
        longest = Math.max(longest, now - from);
        now += 16;
        frames++;
    }
    assert.equal(done.length, 40);
    assert.equal(longest, 30);
    assert.ok(now < 5000, "all there after " + now);
});

test("the card is only given so much at a time, and one it never finishes doesn't hold up the rest", async () => {
    let now = 0;
    const slices = new Slices(() => now), ends = [];
    const one = () => slices.take(left => left.push(new Promise(done => ends.push(done))));
    slices.turn();
    one();
    assert.equal(slices.free, false);
    now += 80;
    ends[0]();
    await new Promise(done => setImmediate(done));
    // As long again for the picture.
    now += 70;
    assert.equal(slices.free, false);
    now += 20;
    slices.turn();
    assert.equal(slices.free, true);
    one();
    assert.equal(slices.free, false);
    now += 3000;
    slices.turn();
    assert.equal(slices.free, true);
});

test("while he rides a new thing waits its turn, and what covers the screen never does", () => {
    const scene = {}, drawn = [], things = new Map();
    const data = new Map(), renderer = {
        _bindings: { deleteForRender() {} },
        _objects: { get: object => { if (!things.has(object)) things.set(object, { object }); return things.get(object); } },
        _pipelines: { get: thing => { if (!data.has(thing)) data.set(thing, {}); return data.get(thing); }, isReady: thing => Boolean(data.get(thing)?.pipeline), getForRender(thing, promises) { data.get(thing).pipeline ??= { later: promises !== null }; return data.get(thing).pipeline; } },
        _renderObjectDirect(object) { const thing = this._objects.get(object); this._pipelines.get(thing); drawn.push([object, this._pipelines.getForRender(thing).later]); }
    };
    let now = 0;
    const slices = readied(renderer, scene);
    slices.now = () => now;
    const draw = (object, from = scene) => renderer._renderObjectDirect(object, null, from);
    draw("early");
    assert.deepEqual(drawn.splice(0), [["early", false]]);
    slices.gentle = true;
    slices.turn();
    const take = slices.take;
    slices.take = function (work) { return take.call(this, left => { now += 20; work(left); }); };
    draw("a"); draw("b"); draw("early"); draw("cover", {});
    assert.deepEqual(drawn.splice(0), [["a", true], ["early", false], ["cover", false]]);
    assert.equal(slices.missing, 1);
    now += 16; slices.turn(); draw("a"); draw("b");
    assert.deepEqual(drawn.splice(0).map(([object]) => object), ["a"]);
    now += 60; slices.turn(); draw("b");
    assert.deepEqual(drawn.splice(0).map(([object]) => object), ["b"]);
    assert.equal(slices.missing, 0);
    // Behind the veil there is more at a time, and an end to it.
    slices.pace = VEILED;
    let frames = 0;
    do { now += 8; slices.turn(); for (const c of "cdefgh") draw(c); frames++; } while (slices.missing && slices.busy);
    assert.equal(frames, 3);
    assert.equal(slices.busy, true);
    now += 8; slices.turn();
    assert.equal(slices.busy, false);
});

const store = () => { const kept = new Map(); return { kept, getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }; };
const picture = more => ({ gap: 17, frame: 1000 / 60, ours: [2, 5], doing: "sunny-side-up 12 s in, 2 together", sharp: "low 1", made: 3, behind: 0, offset: 5000, silent: 20, trip: 104, ...more });

test("the ride report keeps the last pauses and what went with them", () => {
    let date = Date.UTC(2026, 0, 1, 2, 41);
    const flight = new Flight({ store: store(), date: () => date });
    for (let i = 0; i < 100; i++) { flight.frame(picture()); date += 17; }
    assert.equal(flight.pauses.length, 0);
    flight.frame(picture({ gap: 1240, ours: [3, 1180], made: 9, behind: 74, offset: 5100, silent: 900 }));
    const text = flight.text("iPhone, WebGPU");
    assert.match(text, /02:41:01 {2}1240 ms, sunny-side-up 12 s in, 2 together; rules 3, drawing 1180, new things 6, low 1; 74 ticks behind, clock moved 100, line silent 900/);
    assert.match(text, /longest 1240 ms/);
    for (let i = 0; i < 30; i++) flight.frame(picture({ gap: 300 + i }));
    assert.equal(flight.pauses.length, 12);
    assert.equal(flight.pauses[0].took, 329);
    for (let i = 0; i < 40; i++) { date += 61000; flight.frame(picture()); }
    assert.ok(flight.minutes.length <= 20);
});

test("a page that the phone takes away in the middle of a ride says so afterwards, and one that was left doesn't", () => {
    const kept = store();
    new Flight({ store: kept }).frame(picture());
    assert.match(new Flight({ store: kept }).text(""), /closed by the phone, sunny-side-up 12 s in/);
    const other = store(), flight = new Flight({ store: other });
    flight.frame(picture());
    flight.rest();
    assert.doesNotMatch(new Flight({ store: other }).text(""), /closed by the phone/);
    // Whatever is in there, or nothing at all.
    for (const odd of ["{", "7", '{"pauses":3}']) assert.match(new Flight({ store: { getItem: () => odd, setItem() { throw new Error("full"); } } }).text(""), /none/);
    assert.match(new Flight().text(""), /none/);
});

test("the report says what kind of machine it is and no more", () => {
    assert.equal(machine("Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1"), "iPhone 27.3, Safari 27");
    assert.equal(machine("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36"), "Android 16, Chrome 150");
    assert.equal(machine(""), "unknown");
});

test("a phone holds the pictures of a model at half their size, each once, and small ones as they are", async () => {
    const picture = (width, height) => ({ width, height, close() { this.closed = true; } });
    const sheet = { data: picture(2048, 1024) }, small = { data: picture(512, 512) }, odd = { data: picture(1024, 1024), stubborn: true };
    odd.data.stubborn = true;
    const map = source => ({ isTexture: true, source }), kept = [sheet.data, small.data, odd.data];
    const materials = [{ map: map(sheet), roughnessMap: map(sheet), side: 2, normalMap: null }, { map: map(small) }, { map: map(odd) }];
    const scene = { traverse(look) { look({}); look({ material: materials[0] }); look({ material: materials.slice(1) }); } };
    let made = 0;
    globalThis.createImageBitmap = async (data, { resizeWidth, resizeHeight }) => { made++; if (data.stubborn) throw new Error("no"); return picture(resizeWidth, resizeHeight); };
    try { await shrink({ scene }); } finally { delete globalThis.createImageBitmap; }
    assert.equal(made, 2);
    assert.deepEqual([sheet.data.width, sheet.data.height, sheet.needsUpdate, kept[0].closed], [1024, 512, true, true]);
    assert.equal(small.data, kept[1]);
    assert.equal(odd.data, kept[2]);
    assert.equal(kept[2].closed, undefined);
});

test("a thing that goes away before its turn came takes nothing from the others", async () => {
    const { default: Bindings } = await import("three/src/renderers/common/Bindings.js");
    const held = new Set(), backend = {
        createUniformBuffer: b => held.add(b), destroyUniformBuffer: b => held.delete(b), createBindings() {}, deleteBindGroupData() {},
        updateBinding(b) { if (!held.has(b)) throw new Error("written to after it was destroyed"); }
    };
    const camera = { isUniformBuffer: true, isBuffer: true, updateRanges: [], update: () => true, release() {} }, shared = { bindings: [camera] };
    const bindings = new Bindings(backend, { updateGroup: () => true }, {}, {}, {}, { createUniformBuffer() {}, destroyUniformBuffer() {} });
    const thing = () => ({ getBindings: () => [shared] }), drawn = thing(), waiting = thing();
    const renderer = { _renderObjectDirect() {}, _bindings: bindings, _pipelines: { getForRender() {} } };
    readied(renderer, {});
    bindings.updateForRender(drawn);
    bindings.deleteForRender(waiting);
    bindings.updateForRender(drawn);
    bindings.deleteForRender(drawn);
    assert.equal(held.size, 0);
});

test("a thing that has another drawn on its way, for its shadow, still doesn't hold anybody up", () => {
    const scene = {}, data = new Map(), how = [], renderer = {
        _bindings: { deleteForRender() {} },
        _objects: { get: object => object },
        _pipelines: { get: thing => { if (!data.has(thing)) data.set(thing, {}); return data.get(thing); }, isReady: () => true, getForRender(thing, promises) { data.get(thing).pipeline = {}; how.push([thing.name, promises]); promises?.push(new Promise(() => {})); } },
        _renderObjectDirect(object) { object.first?.(); this._pipelines.get(object); this._pipelines.getForRender(object); }
    };
    const slices = readied(renderer, scene), draw = (object, from = scene) => renderer._renderObjectDirect(object, null, from);
    Object.assign(slices, { gentle: true, pace: { ...slices.pace, cooking: 9 } });
    const shadow = { name: "shadow" }, cover = { name: "cover" };
    draw({ name: "coat", first() { draw(shadow); draw(cover, {}); } });
    assert.deepEqual(how.map(([name, promises]) => [name, Array.isArray(promises)]), [["shadow", true], ["cover", false], ["coat", true]]);
    assert.equal(slices.cooking.length, 2);
});
