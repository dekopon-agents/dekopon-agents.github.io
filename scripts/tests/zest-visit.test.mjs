import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { Missed } from "../../game/zest/net/missed.js";
import { STEP } from "../../game/zest/sim/craft.js";
import { Race } from "../../game/zest/sim/race.js";
import { World } from "../../game/zest/sim/world.js";

const stored = new Map();
globalThis.sessionStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) };
// The page's bundler reads JSON as it is, Node only when told to.
registerHooks({ load: (url, context, next) => url.endsWith(".json") ? { format: "module", source: "export default " + readFileSync(new URL(url), "utf8"), shortCircuit: true } : next(url, context) });
const { fresh } = await import("../../game/zest/save.js"), { Friends } = await import("../../game/zest/net/friends.js");

const world = new World(JSON.parse(readFileSync("game/zest/courses/sunny-side-up.json", "utf8")));
const pair = [{ seat: 0, name: "Me", mine: true }, { seat: 1, name: "You" }];

/** A visit without a page: only what the rules of a visit need. */
function visit({ tick = 1200, start = 1000, save = { data: fresh(), kept: true, read() {}, commit() {} } } = {}) {
    const said = [], race = new Race(world, { riders: pair, tick, start }), friends = Object.create(Friends.prototype);
    Object.assign(friends, {
        app: { save, audio: { cue() {} }, later() {} }, game: { race, view: { rider: () => null } }, riding: true, missed: new Missed(), key: "ABCDEF#4", tally: JSON.parse(sessionStorage.getItem("zest.tally")),
        room: { seat: 0, code: "ABCDEF", tick, say: (t, more) => said.push({ t, ...more }), clock: { ease() {} } }
    });
    return { friends, race, said, save };
}
const over = race => ({ race: { race, over: true, riders: [{ seat: 0, place: 1, finish: 9000 }, { seat: 1, place: 2, finish: 9100 }] } });

test("a clock set back in a race makes nothing happen twice", () => {
    const { friends, race } = visit();
    friends.room.tick = 1160;
    friends.advance({});
    assert.equal(race.tick, 1200);
    friends.room.tick = 1203;
    friends.advance({ throttle: 0, brake: 0, steer: 0 });
    assert.equal(race.tick, 1203);
});

test("he came home when he crossed the line, not when a slow machine had caught up", () => {
    const { friends, race, said } = visit({ tick: 7030 });
    race.player.finish = (7000 - race.start) * STEP;
    friends.event({ type: "finish", racer: race.player });
    assert.deepEqual(said, [{ t: "finish", tick: 7000 }]);
});

test("a refresh on the results costs no points, and another race's score is not paid", () => {
    const first = visit();
    Object.assign(first.race.player, { score: 4000, bonus: 1, finish: 100 });
    first.friends.event({ type: "finish", racer: first.race.player });
    const again = visit();
    again.friends.pay(over(4));
    assert.equal(again.save.data.points, 310);
    again.friends.pay(over(4));
    assert.equal(again.save.data.points, 310);
    again.friends.pay(over(5));
    assert.equal(again.save.data.points, 460);
});

test("a tab that was paid first is not written over", () => {
    const data = fresh(), save = { data, kept: true, read() { this.data = { ...fresh(), points: 700, paid: ["ABCDEF#4"] }; }, commit() {} };
    visit({ save }).friends.pay(over(4));
    assert.equal(save.data.points, 700);
});
