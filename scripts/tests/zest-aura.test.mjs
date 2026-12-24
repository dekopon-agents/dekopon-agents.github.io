import assert from "node:assert/strict";
import test from "node:test";
import { uniform } from "three/tsl";
import { Auras } from "../../game/zest/render/aura.js";

/** The player at the origin heading along +z, the eye behind him, and others somewhere ahead. land is how high it is over the water. */
function show({ others, tow = 0, land = -5, calm = false, party = false }) {
    const auras = new Auras(uniform(0)), at = (x, z) => ({ x, y: 0, z, vx: 0, vz: 18 }), me = { who: "deke", seat: 0, craft: at(0, 0), tow, towedBy: null };
    const racers = [me, ...others.map(({ ahead, guest = true, ...more }, i) => ({ who: "r" + i, seat: i + 1, guest, craft: at(0, ahead), ...more }))];
    if (tow) me.towedBy = racers[1];
    auras.update({ camera: { position: { x: 0, y: 2, z: -5 } }, world: { terrain: { height: (x, z) => z > 20 ? land : -5 } }, calm, party }, { player: me, racers });
    const [spot, tone] = auras.buffers, count = auras.mesh.geometry.instanceCount;
    return { auras, racers, count, visible: auras.mesh.visible, strong: i => tone.getW(i), size: i => spot.getW(i), color: i => [tone.getX(i), tone.getY(i), tone.getZ(i)] };
}

test("everybody else has an aura in his own colour, stronger far off, and a friend's most of all", () => {
    const friends = show({ others: [{ ahead: 3 }, { ahead: 60 }, { ahead: 150 }] }), rivals = show({ others: [{ ahead: 3, guest: false, seat: undefined, who: "pip" }, { ahead: 60, guest: false, seat: undefined, who: "berry" }] });
    assert.equal(friends.count, 3);
    assert.ok(friends.strong(0) < 0.4 && friends.strong(1) === 1 && friends.strong(2) === 1);
    assert.ok(friends.size(2) > friends.size(1) && friends.size(1) > friends.size(0));
    assert.notDeepEqual(friends.color(0), friends.color(1));
    for (const i of [0, 1]) assert.ok(rivals.strong(i) < friends.strong(i) * 0.7);
});

test("nobody has one alone, on the podium or gone quiet, and land in the way dims it", () => {
    for (const how of [{ others: [] }, { others: [{ ahead: 50 }], party: true }, { others: [{ ahead: 50, silent: true }] }]) assert.equal(show(how).visible, false);
    const open = show({ others: [{ ahead: 100 }] }), hill = show({ others: [{ ahead: 100 }], land: 30 });
    assert.equal(open.auras.blocked(open.racers[1]), false);
    assert.equal(hill.auras.blocked(hill.racers[1]), true);
    assert.ok(hill.strong(0) < open.strong(0) / 2);
});

test("a tow can be seen, except with less motion", () => {
    const others = [{ ahead: 8 }];
    assert.ok(show({ others, tow: 1 }).count > 10);
    assert.equal(show({ others, tow: 1, calm: true }).count, 1);
    assert.equal(show({ others }).count, 1);
});
