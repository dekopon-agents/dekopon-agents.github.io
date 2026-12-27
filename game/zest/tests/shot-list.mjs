import { readFileSync } from "node:fs";

// Each setup runs in the page with the live game and leaves it framed like one concept image.
const ride = (id, seconds, extra = "") => new Function("game", "return (async () => {" +
    "await game.start('" + id + "', { mode: 'tour' }); game.autopilot = window.pilot(game.race);" +
    "for (let t = 0; t < " + seconds + "; t += 1 / 60) game.update(1 / 60);" + extra + "})()");

// The HUD after he has been put somewhere: `where` sets x, z and yaw from the world.
const put = (mode, seconds, where, id = "sunny-side-up") => new Function("game", "return (async () => {" +
    "game.app.save.data.seen.buoys = true; game.app.panel.replaceChildren(); await game.app.race('" + id + "', '" + mode + "'); game.autopilot = null;" +
    "for (let t = 0; t < 4; t += 1 / 60) game.update(1 / 60);" +
    "const c = game.race.player.craft, world = game.race.world; Object.assign(c, (" + where + ")(world), { vx: 0, vz: 0, vy: 0, flying: false }); c.y = world.surface(c.x, c.z, game.race.clock);" +
    "game.view.chase.reset(c); game.view.racers[0].jump(c); document.querySelector('.hud-tip').replaceChildren();" +
    "for (let t = 0; t < " + seconds + "; t += 1 / 60) game.update(1 / 60);" +
    "})()");
const offshore = () => ({ x: 230, z: -40, yaw: -0.6 });
// The first dry sand out from the start line, looking along the beach.
const ashore = world => { for (let d = 0; d < 80; d += 0.5) for (const side of [1, -1]) { const at = world.route.at(40, side * d); if (world.terrain.height(at.x, at.z) > 0.55) return { x: at.x, z: at.z, yaw: at.yaw }; } };

// Flat out against the course.
const against = world => { game.autopilot = { steer: () => ({ throttle: 1, brake: 0, steer: 0, hop: false, boost: false }) }; const at = world.route.at(200); return { x: at.x, z: at.z, yaw: at.yaw + Math.PI }; };

// The last lap's surprise, ridden by the autopilot. `near` is found by the rules alone, `then` on screen, and `more` seconds follow.
const surprise = (id, near, then = "true", more = 0, extra = "") => ({ width: 1440, height: 810, app: true, setup: new Function("game", "return (async () => {" +
    "game.app.save.data.seen = { buoys: true, tricks: true, boost: true }; game.app.panel.replaceChildren(); await game.app.race('" + id + "', window.tweak.mode ?? 'tour');" +
    "const { race, view } = game, { finale, player } = race, { site } = finale, c = player.craft, u = () => site.spot.along(c.x, c.z);" +
    "const pilot = game.autopilot = window.pilot(race, { dare: true }, window.tweak.seed ?? 1);" +
    "for (let i = 0; i < 12000 && !(" + near + "); i++) race.step(pilot.steer(player, race.world, race.clock, finale)); race.drain();" +
    "document.body.classList.add('calm'); game.app.hud.mark.classList.toggle('on', finale.open);" +
    "race.racers.forEach((racer, i) => view.racers[i].jump(racer.craft)); view.chase.reset(c); view.wake.clear(); view.spray.clear();" +
    "for (let i = 0; i < 600 && (i < 12 || !(" + then + ")); i++) game.update(1 / 60);" +
    "for (let t = 0; t < " + more + "; t += 1 / 60) game.update(1 / 60);" + extra + "})()") });

const { presets: PRESETS, base: BASE } = JSON.parse(readFileSync(new URL("../data/customizer.json", import.meta.url)));

export const SHOTS = {
    // Past the wrong side of a buoy, a moment later.
    cough: { width: 1440, height: 810, app: true, setup: new Function("game", "return (async () => {" +
        "game.app.save.data.seen = { buoys: true, tricks: true, boost: true }; game.app.panel.replaceChildren(); await game.app.race('sunny-side-up', 'tour');" +
        "const { race } = game, { player, world } = race, c = player.craft, pilot = game.autopilot = window.pilot(race);" +
        "for (let t = 0; t < 12; t += 1 / 60) game.update(1 / 60);" +
        "const buoy = world.buoys[player.next % world.buoys.length], at = world.route.at(buoy.s - 2, buoy.offset - buoy.side * 3.5);" +
        "Object.assign(c, { x: at.x, z: at.z, yaw: at.yaw, vx: Math.sin(at.yaw) * 18, vz: Math.cos(at.yaw) * 18 }); player.s = buoy.s - 2; c.y = world.surface(c.x, c.z, race.clock);" +
        "game.view.chase.reset(c); game.view.racers[0].jump(c);" +
        "for (let t = 0; t < (window.tweak.wait ?? 0.75); t += 1 / 60) game.update(1 / 60);" +
        "})()") },
    keyart: { width: 1774, height: 887, setup: () => window.poses.keyArt(window.game, window.tweak) },
    ...Object.fromEntries([["front", 0], ["three", 38], ["side", 90], ["back", 180]].map(([name, yaw]) => ["deke-" + name, {
        width: 444, height: 887, setup: new Function("game", "return window.poses.studio(game, { yaw: " + yaw + ", outfit: window.plain })")
    }])),
    // One of the wardrobe sheet's outfits, or whatever TWEAK puts on him.
    look: { width: 560, height: 700, setup: () => window.poses.studio(window.game, { yaw: 24, ...window.tweak }) },
    ...Object.fromEntries([4, 12, 20, 28, 36, 44].map(t => ["race-" + t, { width: 1280, height: 720, setup: ride("sunny-side-up", t + 3) }])),
    ...Object.fromEntries(["cedar-cove", "sandbox-shoals", "sunset-zest", "yangzest"].flatMap(id => [6, 25].map(t => [id + "-" + t, { width: 1280, height: 720, setup: ride(id, t + 3) }]))),
    ...Object.fromEntries([0, 1, 1.8, 2.6].map(t => ["start-" + t, { width: 1280, height: 720, setup: ride("sunny-side-up", t + 0.02) }])),
    // The course postcards.
    ...Object.fromEntries(["sunny-side-up", "cedar-cove", "sandbox-shoals", "sunset-zest", "yangzest"].map(id => ["course-" + id, { width: 1280, height: 640, setup: new Function("game", "return window.poses.vista(game, '" + id + "', window.tweak)") }])),
    // Shore cliffs up close, and the trees on top of them.
    ...Object.fromEntries([["shore-cedar-cove", [-96, 2.2, -75], [-110, 3.5, -82]], ["trees-cedar-cove", [18, 4, 45], [2, 7, 29]], ["shore-sunny-side-up", [133, 2.2, -105], [147, 4, -112]], ["trees-sunny-side-up", [71, 5, -198], [78, 8, -224]]].map(([name, eye, at]) => [name, { width: 1280, height: 720, setup: new Function("game", "return window.poses.vista(game, '" + name.slice(6) + "', { ...window.tweak, eye: " + JSON.stringify(eye) + ", at: " + JSON.stringify(at) + ", props: [], friends: [], roller: null })") }])),
    // What the menus show: a picture of each course and one of each preset outfit.
    ...Object.fromEntries(["sunny-side-up", "cedar-cove", "sandbox-shoals", "sunset-zest", "yangzest"].map(id => ["thumb-" + id, { width: 1280, height: 720, into: "art/course-" + id + ".webp", size: [640, 360], setup: new Function("game", "return window.poses.vista(game, '" + id + "')") }])),
    ...Object.fromEntries(PRESETS.map(({ id, outfit }) => ["preset-" + id, { width: 768, height: 768, into: "cards/preset-" + id + ".webp", size: [256, 256], cut: true, setup: new Function("game", "return window.poses.studio(game, { backdrop: '#000000', yaw: 8, from: [0, 0.95, 5.3], at: [0, 0.80, 0], outfit: " + JSON.stringify({ ...BASE, ...outfit }) + " })") }])),
    // The wardrobe, craft and props sheets, cell by cell.
    ...Object.fromEntries(PRESETS.map(({ id, outfit }) => ["sheet-" + id, { width: 584, height: 816, setup: new Function("game", "return window.poses.studio(game, { backdrop: '#fdf3ea', yaw: 4, from: [0, 0.92, 5.45], at: [0, 0.775, 0], outfit: " + JSON.stringify({ ...BASE, ...outfit }) + " })") }])),
    ...Object.fromEntries(["zest-runner", "cedar-cutter", "broker-bullet", "sandbox-skiff", "duck-craft", "disco-deco"].map(id => ["sheet-" + id, { width: 1016, height: 1016, setup: new Function("game", "return window.poses.studio(game, { backdrop: '#b9fbf7', craft: 'only', yaw: -43, fov: 17, from: [0, 2.0, 5.1], at: [0, 0.68, 0], outfit: { craft: '" + id + "' } })") }])),
    ...Object.fromEntries([["zest-segment", "pickups", 0], ["golden-dekopon", "pickups", 0], ["buoy-red", "course", 0], ["buoy-yellow", "course", 0], ["dekopon-seed", "seeds", 0], ["cedar-arch", "cove", 0], ["leaf-shield", "pickups", 0], ["rubber-duck", "pickups", -40], ["bucket-spade", "pickups", 0], ["token-mustache", "pickups", 0], ["token-sunglasses", "pickups", 0], ["token-boot", "pickups", -50], ["trophy", "pickups", 0], ["trophy-cup", "pickups", 0]].map(([name, kit, yaw]) => ["sheet-" + name, { width: 720, height: 720, setup: new Function("game", "return window.poses.exhibit(game, { name: '" + name + "', kit: '" + kit + "', yaw: " + yaw + " })") }])),
    // The opening's own pictures. Panel one is painted.
    ...Object.fromEntries(["customs", "bump", "friends", "squeeze", "race"].map((name, i) => ["panel-" + (i + 2), { width: 1200, height: 1200, into: "art/story-" + (i + 2) + ".webp", size: [1200, 1200], fine: 0.72, setup: new Function("game", "return window.poses.story." + name + "(game, window.tweak)") }])),
    // Storyboard panels three to six.
    "story-3": { width: 1160, height: 870, setup: () => window.poses.rivals(window.game, window.tweak) },
    "story-4": { width: 1160, height: 870, setup: () => window.poses.leap(window.game, window.tweak) },
    "story-5": { width: 1160, height: 870, setup: ride("sandbox-shoals", 4, "const c = game.race.player.craft; const { x = 12.5, z = 89.75, yaw = 3.0, pip = [-2.6, -8.5], berry = [2.3, -7.6], mine = [-2.0, -1.9] } = window.tweak; Object.assign(c, { x, z, yaw, vx: 1, vz: -6 }); game.race.wipeout(game.race.player, 'landing'); for (let i = 0; i < 80; i++) game.update(1 / 60); const s = game.view.racers[0].sat, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw); [[game.race.player, mine, 1.0], [game.race.racers[1], pip, 0.55], [game.race.racers[2], berry, -0.5]].forEach(([racer, [across, on], turn], i) => { Object.assign(racer.craft, { x: s.x + cos * across + sin * on, z: s.z - sin * across + cos * on, yaw: s.yaw + turn, vx: 0, vz: 0, vy: 0, lean: 0 }); racer.craft.y = game.race.world.surface(racer.craft.x, racer.craft.z, game.race.clock); game.view.racers[i].jump(racer.craft); }); for (let i = 0; i < 3; i++) game.update(1 / 60);") },
    "story-6": { width: 1160, height: 870, setup: ride("sunny-side-up", 1, "await game.view.painted('dusk'); game.party({ place: 1 }); for (let i = 0; i < 80; i++) game.update(1 / 60);") },
    title: { width: 1440, height: 810, app: true, setup: async game => { game.app.save.data.seen.opening = true; game.app.panel.replaceChildren(); await game.app.go("title"); for (let i = 0; i < 90; i++) game.update(1 / 60); } },
    courses: { width: 1440, height: 810, app: true, setup: async game => { game.app.save.data.medals = { "sunny-side-up": "gold", "cedar-cove": "silver", "sandbox-shoals": "bronze", "sunset-zest": "gold" }; game.app.panel.replaceChildren(); await game.app.go("courses", { mode: "tour" }); for (let i = 0; i < 10; i++) game.update(1 / 60); } },
    paused: { width: 1440, height: 810, app: true, setup: async game => { game.app.panel.replaceChildren(); await game.app.race("sunny-side-up", "tour"); game.autopilot = window.pilot(game.race); for (let t = 0; t < 14; t += 1 / 60) game.update(1 / 60); await game.app.pause(); } },
    hud: { width: 1440, height: 810, app: true, setup: async game => { game.app.panel.replaceChildren(); await game.app.race("sunny-side-up", "tour"); game.autopilot = window.pilot(game.race); for (let t = 0; t < 19; t += 1 / 60) game.update(1 / 60); } },
    "hud-off": { width: 1440, height: 810, app: true, setup: put("free", 0.5, offshore) },
    "hud-wrong": { width: 1440, height: 810, app: true, setup: put("tour", 2.6, against) },
    "hud-sand": { width: 1440, height: 810, app: true, setup: put("tour", 4.5, ashore) },
    "hud-free-sand": { width: 1440, height: 810, app: true, setup: put("free", 4.5, ashore) },
    results: { width: 1440, height: 810, app: true, setup: async game => { game.app.panel.replaceChildren(); await game.app.race("sunny-side-up", "tour"); game.autopilot = window.pilot(game.race); for (let t = 0; t < 130 && !game.race.done; t += 1 / 60) game.update(1 / 60); for (let t = 0; t < 5; t += 1 / 60) { game.update(1 / 60); if (!(Math.round(t * 60) % 60)) await new Promise(r => setTimeout(r, 30)); } } },
    ...Object.fromEntries(["sunny-side-up", "cedar-cove", "sandbox-shoals", "sunset-zest", "yangzest"].map(id => ["party-" + id, { width: 1160, height: 870, setup: ride(id, 1, "await game.view.painted('dusk'); game.party({ place: 1 }); for (let i = 0; i < 80; i++) game.update(1 / 60);") }])),
    "finale-cedar-cove-before": surprise("cedar-cove", "race.time > 2 && player.s > 60", "player.s > 70 && Math.abs(Math.sin(Math.atan2(site.spot.x - c.x, site.spot.z - c.z) - c.yaw)) < 0.2", 0.45),
    "finale-cedar-cove-open": surprise("cedar-cove", "player.lap === 1 && u() > -58", "u() > -33"),
    "finale-cedar-cove-leap": surprise("cedar-cove", "player.lap === 1 && u() > -34", "player.leap && u() > -6"),
    "finale-cedar-cove-paid": surprise("cedar-cove", "player.lap === 1 && u() > -34", "player.bonus", 0.25),
    "finale-sunny-side-up-before": surprise("sunny-side-up", "race.time > 2 && player.s > 330 && player.s < 400", "player.gap > -30 && player.gap < -14"),
    "finale-sunny-side-up-open": surprise("sunny-side-up", "player.lap === 1 && player.s > 330", "player.gap > -30 && player.gap < -14"),
    "finale-sunny-side-up-top": surprise("sunny-side-up", "player.lap === 1 && player.s > 330", "player.leap"),
    "finale-sunny-side-up-paid": surprise("sunny-side-up", "player.lap === 1 && player.s > 330", "player.bonus", 0.25),
    "finale-sandbox-shoals-before": surprise("sandbox-shoals", "race.time > 2 && player.s > 440", "player.s > 456"),
    "finale-sandbox-shoals-open": surprise("sandbox-shoals", "player.lap === 1 && player.s > 442 && player.s < 600", "player.s > 456"),
    "finale-sandbox-shoals-across": surprise("sandbox-shoals", "player.lap === 1 && player.s > 450", "player.cut && player.leap && player.s > 500"),
    "finale-sandbox-shoals-paid": surprise("sandbox-shoals", "player.lap === 1 && player.s > 580", "player.bonus", 0.25),
    "finale-sunset-zest-before": surprise("sunset-zest", "race.time > 2 && player.s > 560", "player.s > 580"),
    "finale-sunset-zest-open": surprise("sunset-zest", "player.lap === 1 && player.s > 480 && player.s < 640", "u() > -26"),
    "finale-sunset-zest-leap": surprise("sunset-zest", "player.lap === 1 && player.s > 540 && u() > -40", "player.leap && player.craft.air > 1.3"),
    "finale-sunset-zest-paid": surprise("sunset-zest", "player.lap === 1 && player.s > 540 && u() > -40", "player.bonus", 1.9),
    "flow-strip": surprise("yangzest", "race.time > 2 && player.s > 106 && player.s < 120", "player.s > 114"),
    "flow-far": surprise("yangzest", "race.time > 2 && player.s > 180 && player.s < 200", "player.s > 184"),
    "flow-rush": surprise("yangzest", "race.time > 2 && player.s > 500 && !player.cut && player.craft.rush > 1", "player.craft.rush > 0.6", 0.2),
    "flow-sunny": surprise("sunny-side-up", "race.time > 2 && player.s > 120 && player.s < 132", "player.s > 128"),
    "flow-cedar": surprise("cedar-cove", "race.time > 2 && player.s > 214 && player.s < 224", "player.s > 218"),
    "flow-sandbox": surprise("sandbox-shoals", "race.time > 2 && player.s > 78 && player.s < 90", "player.s > 84"),
    "flow-sunset": surprise("sunset-zest", "race.time > 2 && player.s > 94 && player.s < 104", "player.s > 98"),
    "flow-home": surprise("yangzest", "player.lap === race.laps - 1 && player.s > race.world.route.length - 14", "player.finish !== null", 2.2),
    "flow-boost": surprise("yangzest", "race.time > 2 && player.s > 214 && player.s < 240", "player.s > 218", 0, "player.craft.meter = 1; const steer = pilot.steer.bind(pilot); pilot.steer = (...a) => ({ ...steer(...a), throttle: 1, boost: true }); for (let i = 0; i < 45; i++) game.update(1 / 60); game.app.hud.glow();"),
    "flow-loose": surprise("yangzest", "race.time > 2 && player.s > 214 && player.s < 240", "player.s > 218"),
    "flow-spin": surprise("yangzest", "race.time > 2 && player.s > 300 && player.s < 315", "player.s > 316", 0.3, "const b = race.world.buoys[1]; race.spun(player, b); b.kick = 1; for (let i = 0; i < 16; i++) game.update(1 / 60);"),
    "finale-yangzest-before": surprise("yangzest", "!finale.open && !finale.makes(player) && player.s > 440 && player.s < 455", "player.s > 462"),
    "finale-yangzest-open": surprise("yangzest", "finale.makes(player) && player.s > 440 && player.s < 455", "player.s > 462"),
    "finale-yangzest-through": surprise("yangzest", "player.cut", "player.cut && player.s > 500"),
    "finale-yangzest-paid": surprise("yangzest", "player.cut && player.s > 560", "player.bonus", 0.25),
    // What is hidden far out to sea, from where he first gets the news.
    ...Object.fromEntries(["sunny-side-up", "cedar-cove", "sandbox-shoals", "sunset-zest", "yangzest"].map(id => ["secret-" + id, { width: 1440, height: 810, app: true, setup: put("free", 0.1, "world => { document.body.classList.add('calm'); document.querySelector('.hud-big').replaceChildren(); const { x, z } = world.course.secret, { from = world.course.secret.from ?? [-36, 14], up = 0 } = window.tweak; return { x: x + from[0], z: z + from[1], yaw: Math.atan2(-from[0], -from[1]) }; }", id) }])),
    // Each panel of the opening, every bubble out.
    ...Object.fromEntries([0, 1, 2, 3, 4, 5].map(panel => ["opening-" + (panel + 1), { width: 1440, height: 810, app: true, setup: new Function("game", "return (async () => { game.app.panel.replaceChildren(); await game.app.go('opening'); for (let i = 0; i < 30 && !document.querySelector('.story-count').textContent.startsWith('" + (panel + 1) + "'); i++) { document.querySelector('.story-bar .hot').click(); await new Promise(r => setTimeout(r, 300)); } await new Promise(r => setTimeout(r, 7000)); })()") }])),
    failed: { width: 1440, height: 810, app: true, setup: async game => { game.app.panel.replaceChildren(); await game.app.go("title"); await game.app.behind(() => Promise.reject(new Error("offline")), () => {}); for (let i = 0; i < 10; i++) game.update(1 / 60); } },
    settings: { width: 1440, height: 810, app: true, setup: async game => { game.app.panel.replaceChildren(); await game.app.go("title"); game.app.go("settings"); for (let i = 0; i < 10; i++) game.update(1 / 60); } },
    wardrobe: { width: 1672, height: 941, app: true, setup: async game => { game.app.panel.replaceChildren(); await game.app.go("wardrobe"); await game.dressUp({ ...game.outfit, face: "none", eyewear: "sunglasses", torso: "peel-jacket" }); for (let i = 0; i < 30; i++) game.update(1 / 60); } }
};

// The same screens on a phone, both ways up.
for (const name of ["title", "opening-1", "opening-2", "opening-3", "opening-4", "opening-5", "opening-6", "failed", "courses", "hud", "hud-off", "hud-wrong", "hud-sand", "hud-free-sand", "paused", "results", "settings", "wardrobe", ...Object.keys(SHOTS).filter(name => name.startsWith("finale-"))]) {
    SHOTS[name + "-tall"] = { ...SHOTS[name], width: 390, height: 844, phone: true };
    SHOTS[name + "-wide"] = { ...SHOTS[name], width: 844, height: 390, phone: true };
}
