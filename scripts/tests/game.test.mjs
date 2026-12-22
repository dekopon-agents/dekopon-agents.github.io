import test from "node:test";
import assert from "node:assert/strict";
import { course, cards, evaluate, canMerge, run, sandbox, pipe, validPipe, score } from "../../game/rules.js";

test("each gate offers exactly one minimal scope, one excess and one denial", () => {
    for (const [index, {grant}] of course.entries()) {
        if (!grant) continue;
        const results = cards(index).map(option => evaluate(grant, option));
        assert.deepEqual(results.sort(), ["broad", "denied", "narrow"]);
        assert.equal(evaluate(grant, [grant[0], "wrong endpoint", grant[2]]), "denied");
    }
});

test("new sandbox clears transient permissions and unfinished pipes", () => {
    const first = sandbox();
    first.grant = cards(1)[0];
    first.parts.push(...pipe);
    first.fragments.push(0, 1, 2);
    assert.ok(validPipe(first.parts));
    assert.ok(!validPipe(first.parts.reverse()));
    assert.deepEqual(sandbox(), { grant: null, parts: [], fragments: [] });
});

test("both distinct reviews and both checks are mandatory", () => {
    const state = run();
    state.approvals.add("Kit").add("Kit");
    state.checks.add("Build").add("Test");
    assert.ok(!canMerge(state));
    state.approvals.add("Jo");
    assert.ok(canMerge(state));
    for (const check of ["Build", "Test"]) {
        state.checks.delete(check);
        assert.ok(!canMerge(state));
        state.checks.add(check);
    }
});

test("speed, minimal scope and checks improve score, excess scope costs points", () => {
    const state = run();
    const initial = score(state);
    assert.ok(score({...state, seconds: 30}) < initial);
    assert.ok(score({...state, broad: 1}) < initial);
    assert.ok(score({...state, narrow: 1}) > initial);
    state.checks.add("Build");
    assert.ok(score(state) > initial);
});
