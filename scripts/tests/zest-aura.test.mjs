import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import { Auras } from "../../game/zest/render/aura.js";

/** The player at the origin heading along +z, the eye behind him, and others somewhere ahead. land is how high it is over the water. */
function show({ others, tow = 0, land = -5, calm = false, party = false, speed = 10 }) {
    const auras = new Auras(uniform(0)), at = (x, z) => ({ x, y: 0, z, vx: 0, vz: speed }), me = { who: "deke", seat: 0, craft: at(0, 0), tow, towedBy: null };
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

test("the air goes past whenever he is quick, more of it the quicker he is, and none with less motion", () => {
    const lines = (speed, more) => show({ others: [], speed, ...more }).count;
    assert.equal(lines(8), 0);
    assert.ok(lines(18) > 5 && lines(25) > lines(18) + 10);
    assert.equal(lines(25, { calm: true }), 0);
});

const { Chase } = await import("../../game/zest/render/camera.js"), { Markers } = await import("../../game/zest/render/markers.js");
const FLAT = { surface: () => 0, terrain: { height: () => -5 } };
const riding = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 20, rush: 0, boosting: false, flying: false, air: 0, lean: 0 };

test("riding fast widens the view well before any boost", () => {
    const wide = (vz, steady = false) => { const chase = new Chase(new THREE.PerspectiveCamera(57, 1.6)); chase.steady = steady; for (let i = 0; i < 180; i++) chase.update(1 / 60, riding, { ...riding, vz }, FLAT, i / 60); return chase.camera.fov; };
    assert.ok(wide(22) > wide(6) + 15);
    assert.ok(wide(22, true) < wide(22) - 5);
});

test("fast water and his own boost widen the view alike, and less motion keeps most of it away", () => {
    const wide = (more, steady = false) => { const chase = new Chase(new THREE.PerspectiveCamera(57, 1.6)); chase.steady = steady; for (let i = 0; i < 60; i++) chase.update(1 / 60, riding, { ...riding, ...more }, FLAT, i / 60); return chase.camera.fov; };
    const plain = wide({});
    assert.ok(wide({ rush: 1 }) > plain + 12);
    assert.ok(wide({ boosting: true }) > plain + 12);
    assert.ok(wide({ rush: 1 }, true) < plain + 6);
});

test("over the line the camera lets him go, and he is still to be seen when the results come", () => {
    const chase = new Chase(new THREE.PerspectiveCamera(57, 1.6)), c = { ...riding };
    for (let i = 0; i < 60; i++) { c.z += 20 / 60; chase.update(1 / 60, c, c, FLAT, 0); }
    chase.part(c);
    const away = [0, 1, 2, 3].map(() => { for (let i = 0; i < 70; i++) { c.z += 15 / 60; chase.update(1 / 60, c, c, FLAT, 0); } return Math.hypot(chase.camera.position.x - c.x, chase.camera.position.z - c.z); });
    assert.ok(away.every((d, i) => i === 0 || d > away[i - 1]) && away[3] > 25, away.join());
    // His height as a share of the picture's.
    assert.ok(2 / (2 * away[3] * Math.tan(chase.camera.fov * Math.PI / 360)) > 0.06);
    chase.reset(c);
    assert.equal(chase.parted, null);
});

test("nothing points the way between the walls of the lock", () => {
    const race = { mode: "tour", player: { cut: true, finish: null }, finale: { line: () => ({ x: 1, z: 2 }) } }, next = course => Markers.prototype.next.call({ view: {}, world: { course, buoys: [] } }, race);
    assert.equal(next({ guides: true }), null);
    assert.equal(next({}).x, 1);
});
