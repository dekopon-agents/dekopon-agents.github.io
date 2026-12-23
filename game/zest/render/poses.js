// Scenes that match a concept picture's framing, for tests/shots.mjs.
import * as THREE from "three/webgpu";
import { vec4 } from "three/tsl";
import { depth } from "./stage.js";
import { DAY, GOLDEN, STUDIO } from "./sky.js";
import { WATERS } from "./water.js";
import { Crowd } from "./crowd.js";
import { RacerView } from "./racer.js";
import { Sea } from "../sim/waves.js";
import { World } from "../sim/world.js";

export function plain(game, color) {
    // Undo the tone curve, which would grey anything this pale.
    const { r, g, b } = new THREE.Color(color), peak = Math.max(r, g, b), up = peak > 0.8 ? (0.6 + 0.04 / Math.max(0.012, 1 - peak)) / peak : 1;
    game.view.stage.scene.backgroundNode = vec4(r * up, g * up, b * up, 1);
}

/** Deke alone on a plain backdrop. */
export async function studio(game, { yaw = 0, craft = false, outfit = game.outfit, backdrop = "#fdf0e2", fov = 20, from = [0, 0.95, 5.6], at = [0, 0.793, 0], sit = false } = {}) {
    const { view } = game, { stage: { camera, scene } } = view;
    view.setSea(new Sea({}));
    view.setLook(STUDIO, WATERS.bright);
    view.water.mesh.visible = view.breaker.mesh.visible = view.sky.clouds.visible = false;
    if (view.stage.bloom) view.stage.bloom.strength.value = 0;
    depth.value = 0;
    view.breaker.update = () => {};
    plain(game, backdrop);
    const racer = game.posed ??= new RacerView(view, "deke");
    await racer.wear({ ...game.outfit, ...outfit });
    scene.add(racer.root);
    racer.root.rotation.y = yaw * Math.PI / 180;
    racer.craft.visible = craft;
    racer.deke.root.visible = craft !== "only";
    if (sit) racer.deke.ride({}); else racer.deke.stand();
    camera.fov = fov;
    camera.position.set(...from);
    camera.lookAt(...at);
    camera.updateProjectionMatrix();
    for (let i = 0; i < 2; i++) view.update(1 / 60, {});
}

/** One prop on the props sheet's backdrop, scaled to fill the frame. */
export async function exhibit(game, { name, kit, yaw = 0, up = 0.16, fill = 1.5, lift = 0 }) {
    await studio(game, { backdrop: "#b9fbf7" });
    game.posed.root.visible = false;
    const { view } = game, { stage: { camera, scene } } = view;
    await view.props.load([kit]);
    const prop = view.props.single(name);
    prop.rotation.y = yaw * Math.PI / 180;
    prop.updateMatrixWorld(true);
    const ball = new THREE.Box3().setFromObject(prop, true).getBoundingSphere(new THREE.Sphere());
    prop.scale.setScalar(fill / ball.radius);
    prop.position.copy(ball.center).multiplyScalar(-fill / ball.radius);
    scene.add(prop);
    camera.fov = 20;
    camera.position.set(0, Math.sin(up) * 6.4 + lift, Math.cos(up) * 6.4);
    camera.lookAt(0, lift, 0);
    camera.updateProjectionMatrix();
    view.sky.light.position.copy(view.sky.sunward).multiplyScalar(20);
    for (let i = 0; i < 2; i++) view.stage.render();
}

/** The poster's shore: a sandy spit with his fans on it, wooded islands behind, buoys near and far. */
export const POSTER = {
    id: "poster", sky: GOLDEN, water: "bright", route: [[-20, 90], [20, 90], [20, 110], [-20, 110]], buoys: [], waves: {},
    kits: ["course", "beach", "land"],
    land: { size: 256, cells: 512, deep: 7, islands: [
        { path: [[-26, -20, 9], [-12, -9.6, 6.4], [-5.4, -6.7, 3.2], [-3.1, -5.8, 1.3], [-2.2, -5.3, 0.5]], height: 0.13, beach: 5, shelf: 6, wobble: 0.3 },
        { path: [[-84, -84, 14], [-52, -98, 10], [-34, -106, 5]], height: 9, beach: 1.6, shelf: 9, inland: 8, wobble: 2, rugged: 2.2 },
        { x: -23, z: -116, rx: 7, rz: 5, height: 3.4, beach: 1.2, shelf: 8, inland: 4, wobble: 1, rugged: 1.4 },
        { path: [[38, -112, 3], [50, -106, 7], [72, -96, 12]], height: 8, beach: 1.6, shelf: 9, inland: 8, wobble: 2, rugged: 2 },
        { x: 32, z: -119, rx: 10, rz: 4, height: 3.4, beach: 1.2, shelf: 8, inland: 5, wobble: 1, rugged: 1.4 }
    ] },
    garden: { trees: 1.6, palms: 0, stone: "pink", boulders: 0.45, scale: 0.6, cell: 2.1 },
    keep: [{ x: -12, z: -11, r: 14 }],
    props: [
        { name: "palm-1", x: -9.6, z: -11.8, yaw: 20, size: 0.66 },
        { name: "umbrella-coral", x: -7.35, z: -9.4, yaw: 10, size: 0.62 },
        { name: "umbrella-coral", x: -6.0, z: -13.2, yaw: 40, size: 0.56 },
        { name: "umbrella-teal", x: -10.5, z: -16, yaw: 40, size: 0.6 },
        { name: "bunting", x: -8.0, z: -10.9, yaw: 6, size: 0.62 }, { name: "bunting", x: -5.05, z: -11.3, yaw: 8, size: 0.5 },
        ...[[-6.9, -7.75, -22], [-5.65, -7.0, -36], [-4.55, -6.15, -38], [-3.45, -5.3, -38], [-2.5, -4.55, -38]].map(([x, z, yaw]) => ({ name: "rope-fence", x, z, yaw, size: 0.58 })),
        { name: "boulder-grey-1", x: -4.35, z: -4.5, yaw: 40, size: 0.34, sink: 0.3 }, { name: "boulder-grey-2", x: -3.4, z: -4.1, yaw: 90, size: 0.24, sink: 0.4 }, { name: "boulder-grey-3", x: -3.75, z: -4.0, yaw: 10, size: 0.12, sink: 0.3 }
    ],
    crowd: [["pineapple", -5.95, -8.5, 1.28], ["strawberry", -5.75, -7.2, 0.86], ["banana", -4.75, -7.2, 1.1], ["grape", -4.15, -6.75, 1.05], ["watermelon", -3.2, -5.6, 0.80]],
    floating: [["red", -1.62, -1.45, 0.31], ["yellow", -1.95, -6.6, 0.30], ["red", -1.75, -8.6, 0.30], ["red", 2.75, -5.0, 0.30], ["red", 4.7, -11.0, 0.34], ["yellow", 5.4, -16, 0.45], ["yellow", 4.8, -24, 0.6], ["yellow", 6.4, -21, 0.5]]
};

/** The poster: Deke bursting off a wave at golden hour. Overrides let tests/shots.mjs try variations. */
export async function keyArt(game, tweak = {}) {
    const p = {
        roller: { x: 7.0, z: -9, toward: 250, height: 4.6, width: 38, crest: 2.4 }, wait: 0, tall: 1.0, coat: 0.55, froth: 0.28,
        place: [-0.14, 0.14, 0], turn: [-0.28, -0.85, -0.42],
        near: [1.08, 0.16, 1.68, 0.37],
        ride: { crouch: 0, lean: -0.5, look: 0.42, nod: 0.06 }, eye: [0, 0.66, 3.85], tilt: 0.095, fov: 33, sky: GOLDEN, sea: WATERS.gold, ring: 0, ...tweak
    };
    const { view } = game, { stage: { camera, scene } } = view;
    const shore = new World(POSTER);
    shore.buoys = POSTER.floating.map(([color, x, z, big], id) => ({ id, color, x, z, big, yaw: id * 0.7 }));
    await view.enter(shore);
    view.fanSpots = POSTER.crowd.map(([kind, x, z, size]) => ({ kind, x, z, size, y: shore.terrain.height(x, z) - 0.02, yaw: Math.atan2(-x, 4 - z) + 0.2 }));
    view.crowd = new Crowd(await view.stage.model("cast/fans"), view.fanSpots);
    view.place.add(view.crowd.group);
    view.crowd.update(9, 1);
    const near = view.props.single("buoy-yellow");
    near.position.set(...p.near);
    near.rotation.set(0.1, 2.6, -0.22);
    near.scale.setScalar(p.near[3]);
    view.place.add(near);
    await view.painted("dusk");
    view.setLook(p.sky, p.sea, p.tall);
    const every = 26, speed = 7;
    view.setSea(new Sea({
        swells: [{ toward: 250, length: 17, height: 0.55, sharp: 1.9 }, { toward: 300, length: 8, height: 0.26, sharp: 1.7 }, { toward: 215, length: 4.3, height: 0.12, sharp: 1.5 }, { toward: 275, length: 30, height: 0.3, sharp: 1.6 }],
        roller: { ...p.roller, every, speed }
    }));
    const racer = new RacerView(view, "deke");
    await racer.wear(game.outfit);
    scene.add(racer.root);
    racer.root.position.set(...p.place);
    racer.root.rotation.set(...p.turn, "YXZ");
    racer.deke.face("laugh");
    racer.deke.ride({ ...p.ride, time: 0 });
    racer.deke.flutter(0.01, 30, 30, 0, 0.7);
    racer.deke.billow(p.coat, 0.2);
    view.focus = racer.root.position;
    view.time = every / 2 - 50 / 60 + p.wait;
    camera.fov = p.fov;
    camera.position.set(...p.eye);
    camera.rotation.set(p.tilt, 0, 0);
    camera.updateProjectionMatrix();
    view.calm = true;
    view.quality.spray = 0;
    const out = new THREE.Vector3(), stern = new THREE.Vector3(), { spray } = view;
    for (let i = 0; i < 50; i++) {
        // The hull has just torn out of the water: froth all along its low side, thickest at the stern.
        if (i > 14) for (const [side, along, amount] of [[1, 0.5, 0.35], [1, 0.0, 0.6], [1, -0.5, 1.0], [0.6, -1.0, 1.5], [-0.4, -1.1, 1.2], [-1, 0.6, 0.5], [-1, 0.0, 0.5]]) {
            stern.set(side * 0.42, -0.15, along).applyMatrix4(racer.root.matrixWorld);
            out.set(side * 1.4, 0, -0.5 + along * 0.3).transformDirection(racer.root.matrixWorld);
            spray.burst(stern.x, 0.02, stern.z, out.x * 1.6, 1.5 + amount * 0.7, out.z * 0.9, amount * p.froth, 0.55);
        }
        // Water flung round him by the spin, thinning along its tail.
        if (p.ring && i > 35) for (let k = 0; k < 9; k++) {
            const at = f => { const turn = f / 14 * Math.PI * 1.6 + 1.3, wide = p.ring * (1 + Math.sin(turn * 0.5) * 0.12); return [Math.cos(turn) * wide, Math.sin(turn) * wide * 0.80, 0]; };
            const { x, y, z } = racer.root.position, now = at(i - 36 + k / 9), last = at(i - 36 + (k - 1) / 9);
            spray.trail([x + 0.2, y + 0.75, z - 0.5], now, now.map((v, n) => v - last[n]), [0, 0.6, 0]);
        }
        view.update(1 / 60, {});
    }
}

/** Storyboard panel four: thrown off the big wave in daylight, waving on the way up. */
export const leap = (game, tweak = {}) => keyArt(game, {
    sky: { ...DAY, toward: -38, up: 44 }, sea: { ...WATERS.bright, clear: 0.8 }, froth: 0, ring: 1.12, coat: 0.5,
    place: [0.22, 1.30, 0.2], turn: [-0.42, -0.72, -0.36], ride: { crouch: 0, lean: -0.3, look: 0.25, nod: 0.02, emote: "wave", ease: 1 },
    roller: { x: 5.7, z: -6.5, toward: 262, height: 3.2, width: 30, crest: 2.2 }, near: [-1.55, 0.02, -0.2, 0.34], eye: [0, 0.8, 4.6], tilt: 0.14, fov: 45, ...tweak
});

/** A course from its postcard spot, nobody riding: { eye, at, fov, roller, props, friends } in the course file. */
export async function vista(game, id, tweak = {}) {
    const { view } = game, { camera } = view.stage;
    const world = await game.enter(id), { eye, at, fov = 46, time = 8, roller, props = [], friends = [] } = { ...world.course.postcard, ...tweak };
    if (roller) view.setSea(new Sea({ ...world.course.waves, roller: { ...world.course.waves.roller, ...roller } }, (x, z) => world.terrain.depth(x, z)));
    for (const { name, x, z, y = 0, yaw = 0, tip = 0, size = 1 } of props) {
        const prop = view.props.single(name);
        prop.position.set(x, y + (name.startsWith("buoy") ? view.sea.height(x, z, time + 1) : 0), z);
        prop.rotation.set(tip, yaw * Math.PI / 180, tip);
        prop.scale.setScalar(size);
        view.place.add(prop);
    }
    view.root(props.map(({ name, x, z, y = 0, yaw = 0, size = 1 }) => ({ name, matrix: new THREE.Matrix4().makeRotationY(yaw * Math.PI / 180).scale(new THREE.Vector3().setScalar(size)).setPosition(x, y, z) })));
    if (friends.length && view.crowd) view.place.add((view.pals = new Crowd(view.crowd.model, friends.map(([kind, x, z, size, yaw = Math.atan2(eye[0] - x, eye[2] - z) * 180 / Math.PI]) => ({ kind, x, z, size, y: world.terrain.height(x, z) - 0.02, yaw: yaw * Math.PI / 180 })))).group);
    view.pals?.update(9, 1);
    view.time = time;
    view.watch.set(...at);
    camera.fov = fov;
    camera.position.set(...eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(...at);
    camera.updateProjectionMatrix();
    view.marker.visible = false;
    for (let i = 0; i < 60; i++) view.update(1 / 60, {});
}

/** Storyboard panel three: everyone flat out toward the camera, buoys either side. */
export async function rivals(game, tweak = {}) {
    const p = { at: [44, -16], yaw: 112, speed: 17, eye: [-1.55, 3.15, 1.30], look: [-0.10, 0.70], fov: 41, pip: [4.3, -4.8, -14], berry: [-0.75, -4.3, 20], limey: [0, -60, 0], red: [2.35, -0.4, 0.62], yellow: [-1.75, 1.05, 0.46], lean: -0.30, ...tweak };
    await game.start("sunny-side-up", { mode: "tour" });
    const { view, race } = game, { camera } = view.stage, turn = p.yaw * Math.PI / 180, dt = 1 / 60;
    const ahead = (right, on) => [Math.sin(turn) * on - Math.cos(turn) * right, Math.cos(turn) * on + Math.sin(turn) * right];
    const places = { deke: [0, 0, 0], pip: p.pip, berry: p.berry, limey: p.limey };
    const buoys = [["buoy-red", p.red], ["buoy-yellow", p.yellow]].map(([name, spot]) => { const o = view.props.single(name); o.scale.setScalar(spot[2]); view.place.add(o); return [o, spot]; });
    view.marker.visible = false;
    race.clock = 20;
    let [x, z] = p.at;
    for (let i = 0; i < 100; i++) {
        race.clock += dt;
        x += Math.sin(turn) * p.speed * dt;
        z += Math.cos(turn) * p.speed * dt;
        for (const [n, racer] of race.racers.entries()) {
            const [right, on, way, up = 0, flip = 0] = places[racer.who], [dx, dz] = ahead(right, on), c = racer.craft, yaw = turn + way * Math.PI / 180;
            const high = (a, b) => race.world.surface(x + dx + a, z + dz + b, race.clock);
            const sin = Math.sin(yaw), cos = Math.cos(yaw);
            Object.assign(c, { x: x + dx, z: z + dz, yaw, vx: Math.sin(turn) * p.speed, vz: Math.cos(turn) * p.speed, y: high(0, 0) + 0.05 + up, flip, pitch: Math.atan(high(sin, cos) - high(-sin, -cos)) * 0.3 + 0.16, lean: racer.who === "deke" ? p.lean : 0.12, flying: up > 0, down: 0, level: 3 });
            racer.cheer = racer.who === "deke" ? 1 : 0;
            view.racers[n].jump(c);
        }
        view.update(dt, { race, ease: 1, time: race.clock });
        for (const [o, [right, on]] of buoys) { const [dx, dz] = ahead(right, on); o.position.set(x + dx, race.world.surface(x + dx, z + dz, race.clock), z + dz); o.rotation.set(0.12, turn, 0.1); }
        const [ex, ez] = ahead(p.eye[0], p.eye[1]), [lx, lz] = ahead(p.look[0], 0), y = race.world.surface(x, z, race.clock) * 0.6;
        camera.position.set(x + ex, y + p.eye[2], z + ez);
        camera.up.set(0, 1, 0);
        camera.lookAt(x + lx, y + p.look[1], z + lz);
    }
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
}
