import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { Latest, Overtaken } from "../../game/zest/latest.js";
import { parts, raise, raising } from "../../game/zest/sim/raise.js";
import { chance } from "./zest/fake-link.mjs";

globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
// What the page's bundler does with these, done for Node.
registerHooks({
    resolve: (name, context, next) => name.startsWith("worker:") ? { url: name, shortCircuit: true } : next(name, context),
    load: (url, context, next) => url.startsWith("worker:") ? { format: "module", source: "export default ''", shortCircuit: true }
        : url.endsWith(".json") ? { format: "module", source: "export default " + readFileSync(new URL(url), "utf8"), shortCircuit: true } : next(url, context)
});
const { Worlds } = await import("../../game/zest/worlds.js"), { Game } = await import("../../game/zest/main.js"), { Friends } = await import("../../game/zest/net/friends.js");
const { COURSES } = await import("../../game/zest/courses/index.js");

const small = id => ({ id, laps: 1, route: [[0, -80], [60, -40], [60, 40], [0, 80], [-60, 40], [-60, -40]], buoys: [], waves: {}, land: { size: 200, cells: 32, deep: 10, islands: [] } });
const BAD = { ...small("bad"), route: null };
const later = () => new Promise(done => setImmediate(done));
const outcome = promise => promise.then(world => world.course.id, error => error.constructor.name);

/** Workers that answer only when told to. */
function office() {
    const hired = [];
    globalThis.Worker = class {
        constructor() { this.jobs = []; hired.push(this); }
        postMessage(job) { this.jobs.push(job); }
        terminate() { this.gone = true; }
        answer() {
            const { course, step } = this.jobs.at(-1);
            let data;
            try { const made = raise(course, step); data = structuredClone({ made }, { transfer: parts(made) }); } catch (error) { data = { error: String(error) }; }
            this.onmessage({ data });
        }
    };
    return { hired, get now() { return hired.at(-1); }, get open() { return hired.filter(worker => !worker.gone).length; } };
}

test("only the newest goes on, and an older one ends where it waits", async () => {
    const latest = new Latest(), first = latest.begin(), slow = first(new Promise(() => {}));
    assert.equal(await first(7), 7);
    const second = latest.begin();
    await assert.rejects(slow, Overtaken);
    await assert.rejects(first(7), Overtaken);
    assert.equal(await second(8), 8);
});

test("the course asked for last is built first, and the others still come", async () => {
    const work = office(), worlds = new Worlds(1), came = [];
    for (const id of ["a", "b", "c"]) void worlds.get(small(id)).then(world => came.push(world.course.id));
    for (let i = 0; i < 3; i++) { assert.equal(work.open, 1); work.now.answer(); await later(); }
    assert.deepEqual(came, ["c", "b", "a"]);
    const before = work.now.jobs.length;
    assert.equal((await worlds.get(small("c"))).course.id, "c");
    assert.equal(work.now.jobs.length, before, "kept");
});

test("where the page has to build a course itself it never does much at a time, and the outcome is the same", () => {
    const course = COURSES[0], steps = raising(course, 2);
    let count = 0, step;
    do { step = steps.next(); count++; } while (!step.done);
    assert.ok(count > 500, count + " steps");
    assert.deepEqual(step.value, raise(course, 2));
});

test("a worker that never answers is over before friends stop waiting", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    office();
    let end = "still waiting";
    void outcome(new Worlds(1).get(small("stuck"))).then(how => { end = how; });
    for (let s = 0; s < 19; s++) t.mock.timers.tick(1000);
    await later();
    assert.equal(end, "Error");
});

test("a course that can't be built harms no other, and is asked for again next time", async () => {
    const work = office(), worlds = new Worlds(1), good = outcome(worlds.get(small("good"))), bad = outcome(worlds.get(BAD));
    work.now.answer();
    assert.equal(await bad, "Error");
    work.now.answer();
    assert.equal(await good, "good");
    const again = outcome(worlds.get({ ...small("bad") }));
    work.now.answer();
    assert.equal(await again, "bad");
});

test("a worker that never answers is given up on, twice at most, and holds up nobody who wants something else", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const work = office(), worlds = new Worlds(1), stuck = outcome(worlds.get(small("stuck")));
    const wanted = outcome(worlds.get(small("wanted")));
    work.now.answer();
    assert.equal(await wanted, "wanted");
    t.mock.timers.tick(60000);
    assert.equal(work.open, 1);
    t.mock.timers.tick(60000);
    assert.equal(await stuck, "Error");
    const next = outcome(worlds.get(small("next")));
    work.now.answer();
    assert.equal(await next, "next");
});

for (const [how, Broken] of [["can't be made", class { constructor() { throw new Error("blocked"); } }], ["breaks at once", class { postMessage() { setImmediate(() => this.onerror()); } terminate() {} }]]) test("where a worker " + how + " the page builds the courses, one at a time", async () => {
    globalThis.Worker = Broken;
    const worlds = new Worlds(1), all = [small("a"), BAD, small("b")].map(course => outcome(worlds.get(course)));
    assert.deepEqual(await Promise.all(all), ["a", "TypeError", "b"]);
});

/** A game whose downloads arrive when the test says so, and whose scene notices two builds at once. */
function stage() {
    const waiting = [], from = () => new Promise((done, fail) => waiting.push({ done, fail }));
    let building = 0;
    const view = {
        world: null, stage: { ready: {} }, inside: false, racers: [], chase: { reset() {} }, life: null, party: false, own: { jump() {} }, race: null,
        prepare: from, furnish: from, turnout: later, nightfall: later, stock: later, unveil: later, haunt: later, painted: async () => {}, place3d() {}, show() {}, relight() {}, rider: () => null, unboard() {},
        indoors(on) { assert.equal(building, 0); view.inside = on; },
        async enter(world) {
            assert.equal(building++, 0, "two builds at once");
            view.world = world;
            await later();
            await later();
            building--;
        },
        async seatRacers(race) { view.riding = race; await from(); if (view.riding === race) view.race = race; }
    };
    const game = Object.assign(Object.create(Game.prototype), { view, trips: new Latest(), worlds: { get: async course => { await from(); return world(course); } }, outfit: {}, wanted: 0, model: { fetch: from, apply() {} }, advance() {}, ticks() {} });
    return { game, view, waiting, async settle() { for (let i = 0; i < 40; i++) { waiting.splice(0).forEach(one => one.done()); await later(); } } };
}
const built = new Map(), { World } = await import("../../game/zest/sim/world.js");
const world = course => built.get(course.id) ?? built.set(course.id, new World(course)).get(course.id);

test("he ends up where he was sent last, in whatever order things load, fail or never come", async () => {
    const random = chance(5), pick = list => list[Math.floor(random() * list.length)];
    for (let round = 0; round < 60; round++) {
        const { game, view, waiting, settle } = stage(), sent = [];
        let last;
        for (let i = 0; i < 5; i++) {
            const [where, course] = last = pick([["title", COURSES[0].id], ["garage", null], ["race", COURSES[1].id], ["race", COURSES[2].id]]);
            sent.push(outcome((where === "title" ? game.beach() : where === "garage" ? game.garage({}) : game.start(course)).then(() => ({ course: { id: "there" } }))));
            for (let k = Math.floor(random() * 12); k > 0; k--) {
                const [one] = waiting.splice(Math.floor(random() * waiting.length), 1);
                // The rest never come at all.
                if (one && random() < 0.8) random() < 0.15 ? one.fail(new Error("offline")) : one.done();
                await later();
            }
        }
        // What the last one still needs, and nothing older, is certain to come now.
        const [where, course] = last, again = where === "title" ? game.beach() : where === "garage" ? game.garage({}) : game.start(course);
        await settle();
        await again;
        assert.equal(game.state, where);
        assert.equal(view.inside, where === "garage");
        if (course) assert.deepEqual([view.world.course.id, view.race, game.race.world.course.id], [course, game.race, course]);
        assert.ok((await Promise.all(sent)).every(end => ["there", "Overtaken", "Error"].includes(end)));
    }
});

/** A visit to friends as far as loading a course goes. */
function visit(game, course) {
    const state = id => ({ phase: "lobby", race: null, setup: { course: id }, players: [{ seat: 0, rules: 0 }] }), app = { behind: work => work() };
    const friends = Object.assign(Object.create(Friends.prototype), { app, game, room: { state: state(course), in: true }, following: true, was: state(course) });
    return { friends, move(id) { friends.room.state = state(id); friends.on_room(friends.room.state, null); } };
}

test("among friends the newest course wins, whether the one before is slow or fails", async () => {
    for (const fate of ["never comes", "fails"]) {
        const { game, view, waiting, settle } = stage(), { friends, move } = visit(game, "cedar-cove"), entered = friends.build("cedar-cove")();
        await later();
        const old = waiting.splice(0);
        if (fate === "fails") friends.room.state = { ...friends.room.state, setup: { course: "sandbox-shoals" } }; else move("sandbox-shoals");
        if (fate === "fails") for (const one of old) one.fail(new Error("offline"));
        await settle();
        await entered;
        assert.deepEqual([view.world.course.id, friends.built], ["sandbox-shoals", "sandbox-shoals"], fate);
    }
    const { game, waiting } = stage(), { friends } = visit(game, "cedar-cove"), entered = friends.build("cedar-cove")();
    await later();
    for (const one of waiting.splice(0)) one.fail(new Error("offline"));
    await assert.rejects(entered, /offline/);
});

test("whoever leaves his friends while their course is being built is at the beach in the end", async () => {
    const { game, view, settle } = stage(), beach = game.beach();
    await settle();
    await beach;
    const { friends } = visit(game, "cedar-cove"), enter = view.enter;
    let home;
    view.enter = world => { view.enter = enter; const work = enter(world); friends.gone = true; assert.notEqual(game.state, "title"); home = game.beach(); return work; };
    const entered = friends.build("cedar-cove")();
    await settle();
    await Promise.all([entered, home]);
    assert.deepEqual([game.state, view.world.course.id, game.race.world.course.id], ["title", "sunny-side-up", "sunny-side-up"]);
});
