// The opening's pictures, posed from the live game: node game/zest/tests/shots.mjs panel-2,panel-3 <folder>
// Square, so one file fills a wide panel and a tall one. Keep faces within the middle 60 % each way.
import { Crowd } from "../render/crowd.js";
import { rivals } from "../render/poses.js";

const rad = degrees => degrees * Math.PI / 180;

/** Everyone standing on an empty stretch of beach, or sat on their craft: [toward the sea, along the beach] from where the sand is `high`. */
async function scene(game, { z = 84, high = 1.0, eye, at, fov, time = 8, cast = [], fans = [], props = [], outfit = {}, kits = [] }) {
    await game.start("sunny-side-up", { mode: "tour" });
    const { view } = game, { terrain } = view.world, { camera } = view.stage;
    await view.props.load(...kits);
    let x = -70;
    while (terrain.height(x, z) < high) x -= 0.05;
    const spot = ([sea, along], lift = 0) => { const px = x + sea, pz = z + along; return [px, Math.max(terrain.height(px, pz), view.sea.height(px, pz, time + 1)) + lift, pz]; };
    const from = (p, [sea, up, along]) => p.set(x + sea, high + up, z + along);
    view.marker.visible = false;
    view.crowd.group.visible = false;
    await view.racers[0].wear({ ...game.outfit, ...outfit });
    view.racers.forEach(racer => { racer.root.visible = false; });
    for (const { who, place, yaw = 0, ride, face = "smile", hands = {}, lift = 0, tip = 0, size = 1, wind = [0, 0], ...pose } of cast) {
        const racer = view.racers.find(r => r.who === who), { deke, root } = racer;
        root.visible = true;
        root.position.set(...spot(place, lift));
        root.scale.setScalar(size);
        racer.tilt.rotation.set(-rad(tip), rad(yaw), 0, "YXZ");
        racer.spin.rotation.set(0, 0, 0);
        racer.hold.scale.set(1, 1, 1);
        racer.craft.visible = Boolean(ride);
        racer.recede(0);
        if (ride) deke.ride(pose); else deke.stand(pose);
        for (const [side, [hx, hy, hz]] of Object.entries(hands)) {
            const s = side === "L" ? 1 : -1, { p } = deke.joints["hand" + side];
            deke.reach("arm" + side, "fore" + side, "hand" + side, p.clone().set(hx * s, hy, hz), p.clone().set(0.95 * s, 0.5, -0.25));
        }
        deke.face(face);
        for (let i = 0; i < 40; i++) { deke.leaf.x += (wind[0] - deke.leaf.x) * 0.2; deke.leaf.z += (wind[1] - deke.leaf.z) * 0.2; }
        deke.leaf.vx = deke.leaf.vz = 0;
        deke.flutter(0, 0, 0, time);
    }
    for (const { name, place, yaw = 0, size = 1, lift = 0, roll = 0 } of props) {
        const prop = view.props.single(name);
        prop.position.set(...spot(place, lift));
        prop.rotation.set(0, rad(yaw), rad(roll));
        prop.scale.setScalar(size);
        view.place.add(prop);
    }
    if (fans.length) {
        const crowd = new Crowd(view.crowd.model, fans.map(({ kind, place, yaw = 0, size = 1, lift = 0 }) => { const [px, y, pz] = spot(place, lift); return { kind, size, x: px, y, z: pz, yaw: rad(yaw) }; }));
        crowd.update(9, 0);
        view.place.add(crowd.group);
    }
    camera.fov = fov;
    from(camera.position, eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(from(view.watch, at));
    camera.updateProjectionMatrix();
    view.focus = view.racers[0].root.position;
    view.time = time;
    view.calm = true;
    for (let i = 0; i < 60; i++) view.update(1 / 60, {});
}

const TOURIST = { torso: "floral-shirt", back: "surfboard", waist: "board-shorts" };

const CRATE = { name: "crate", place: [-0.1, 0.1], yaw: 8, size: 0.85 };

/** Saturday: a lemon, a crate and one question. */
export const customs = (game, tweak = {}) => scene(game, {
    kits: ["camp", "beach", "pickups"], outfit: TOURIST,
    eye: [-1.0, 1.5, 6.4], at: [0, 1.4, 0], fov: 34,
    cast: [{ who: "deke", place: [0.95, 0], yaw: -40, look: -0.2 }],
    fans: [{ kind: "lemon", place: [-0.95, -0.25], yaw: 88, size: 1.5, lift: 0.02 }],
    props: [{ ...CRATE, lift: 0.34 }, { name: "rubber-duck", place: [-0.22, 0.05], lift: 0.87, yaw: 60, size: 0.36 }, { name: "beach-hut", place: [-3.4, -3.6], yaw: 30, size: 1.3 }, { name: "umbrella-coral", place: [3.6, -5], size: 1.1 }],
    ...tweak
});

/** Over the lemon's shoulder at the bump. */
export const bump = (game, tweak = {}) => scene(game, {
    kits: ["camp", "beach", "pickups"], outfit: TOURIST,
    eye: [-2.2, 1.5, 1.9], at: [0.62, 1.32, 0.12], fov: 36,
    cast: [{ who: "deke", place: [0.95, 0], yaw: -58 }],
    fans: [{ kind: "lemon", place: [-0.85, 0.02], yaw: 85, size: 1.5, lift: 0.02 }],
    props: [{ ...CRATE, lift: 0.08 }, { name: "umbrella-coral", place: [3.2, -5], size: 1.1 }],
    ...tweak
});

/** How far below the surface they stand. */
const PADDLE = -0.36;

/** Pip, Berry and Limey, up to their knees. */
export const friends = (game, tweak = {}) => scene(game, {
    kits: ["camp", "beach"], high: -0.75,
    eye: [-5.2, 2.0, 0.4], at: [0, 1.86, 0.05], fov: 37,
    cast: [
        { who: "pip", place: [0, -0.78], yaw: -78, lift: PADDLE, hands: { L: [0.33, 0.52, 0.02], R: [0.33, 0.52, 0.02] } },
        { who: "berry", place: [0.1, 0.02], yaw: -84, lift: PADDLE, hands: { L: [0.1, 0.62, 0.26], R: [0.1, 0.6, 0.3] } },
        { who: "limey", place: [0, 0.82], yaw: -92, lift: PADDLE, emote: "wave", time: 0.2, face: "laugh" }
    ],
    ...tweak
});

/** Engines idling. Deke has a tip for everyone. */
export const squeeze = (game, tweak = {}) => scene(game, {
    high: -0.9, z: 84, eye: [4.6, 2.0, 2.7], at: [0, 2.2, 0], fov: 37,
    cast: [
        { who: "deke", place: [0.6, 0.55], yaw: 62, ride: true, lift: -0.17, face: "laugh", lean: 0.1, look: 0.15 },
        { who: "berry", place: [-0.5, -1.2], yaw: 50, ride: true, lift: -0.17, look: 0.5 }
    ],
    ...tweak
});

/** Flat out, and nobody is being nice about it. */
export const race = (game, tweak = {}) => rivals(game, { limey: [0.9, -8, 40, 1.5, 0.5], pip: [1.45, -3.2, -10], berry: [-2.1, -3.4, 14], red: [30, 0, 0.6], yellow: [-30, 1, 0.5], eye: [0.1, 5.2, 1.5], look: [-0.05, 1.35], fov: 40, ...tweak });
