// A moment of the game, frame by frame, for judging how something moves:
//   node game/zest/tests/strip.mjs <moment,moment> <output folder> [webgl] [low|medium] [dark] [calm]
// SIZE=1600x900 for larger ones. Needs a real GPU, so CI never runs it. Each moment sets the scene in the page and then says how many frames to take and how many ticks apart.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { serve } from "./serve.mjs";

/** Racing round until just past s, with the pilot at the bars and then a combo as good as they get. */
const leap = (course, s, more = {}) => ({ frames: 12, apart: 9, wait: 16, ...more, setup: async (game, { course, s, animal, small }) => {
    if (animal) window.course(course).animal = animal;
    await game.start(course, { mode: "tour" });
    const { race } = game, { player } = race;
    game.autopilot = window.pilot(race);
    for (let i = 0; i < 60 * 80 && !(race.time > 5 && player.s > s && player.s < s + 40 && !player.craft.flying); i++) game.update(1 / 60);
    // On an even keel, so that it is the animal that moves.
    Object.assign(game.autopilot.taste, { hops: 0, boost: 0 });
    for (let i = 0; i < 120 && (player.craft.flying || i < 30); i++) game.update(1 / 60);
    Object.assign(race.leaps, { list: [], waiting: [] });
    player.leapt = -99;
    race.leaps.combo(player, small ? { times: 3, paid: 1500 } : { times: 4, paid: 3000 });
}, with: { course, s, ...more } });

/** Riding along the shore, or parked on it, by the crabs. */
const shore = (course, park, more = {}) => ({ frames: 12, apart: park ? 14 : 8, wait: park ? 30 : 0, ...more, setup: async (game, { course, park, pick = 0 }) => {
    await game.start(course, { mode: "free" });
    const { race, view } = game, { player, world, crabs } = race, c = player.craft;
    for (let i = 0; i < 200; i++) game.update(1 / 60);
    const home = crabs.homes.filter(h => !h.follows).map(h => ({ h, n: crabs.homes.filter(o => Math.hypot(o.x - h.x, o.z - h.z) < 14).length })).sort((a, b) => b.n - a.n)[pick].h;
    const out = park ? 3 : 7, back = park ? 0 : 14, along = home.yaw + Math.PI / 2;
    Object.assign(c, { x: home.x + Math.sin(home.yaw) * out - Math.sin(along) * back, z: home.z + Math.cos(home.yaw) * out - Math.cos(along) * back, yaw: park ? home.yaw + Math.PI * 0.8 : along - 0.12, vx: 0, vz: 0, vy: 0, flying: false });
    if (!park) Object.assign(c, { vx: Math.sin(c.yaw) * 13, vz: Math.cos(c.yaw) * 13 });
    c.y = world.surface(c.x, c.z, race.clock);
    view.chase.reset(c);
    view.own.jump(c);
    game.autopilot = { steer: () => ({ throttle: park ? 0 : 0.6, brake: 0, steer: 0, hop: false, boost: false }) };
}, with: { course, park, ...more } });

/** Along the wave of a course that has one, from s onwards on lap one. high: from the air. shoulder: beside him, looking along the wall. */
const surf = (course, s, { lap = 0, ...more } = {}) => ({ frames: 12, apart: 40, wait: 1, ...more, setup: async (game, { course, s, lap = 0 }) => {
    await game.start(course, { mode: "tour" });
    const { race } = game, { player } = race;
    game.autopilot = window.pilot(race);
    for (let i = 0; i < 60 * 120 && !(race.time > 1 && player.lap === lap && player.s > s && player.s < s + 40); i++) game.update(1 / 60);
}, with: { course, s, lap } });

const MOMENTS = {
    "surf-hang": surf("hang-tangerine", 330),
    // Every other tick of a whole ride, to make a film of: ffmpeg -framerate 30 -pattern_type glob -i 'surf-hang-film-*.png' -pix_fmt yuv420p film.mp4
    "surf-hang-film": surf("hang-tangerine", 290, { frames: 480, apart: 2 }),
    // The same with a late thumb that is hard over or not there at all, coming to the wave at another moment.
    "surf-hang-thumb": { ...surf("hang-tangerine", 262), frames: 480, apart: 2, setup: async (game, { course, s }) => {
        await game.start(course, { mode: "tour" });
        const { race } = game, { player } = race, late = [];
        game.autopilot = window.pilot(race);
        for (let i = 0; i < 60 * 60 && !(race.time > 1 && player.s > s && player.s < s + 40); i++) game.update(1 / 60);
        game.autopilot = { steer: ({ s, offset, craft: c }, { route, sea }, t) => {
            const pace = Math.max(8, Math.hypot(c.vx, c.vz)), ahead = 8 + pace * 0.6, best = s > 335 ? sea.ridden(route.at(s + ahead, 0), t + ahead / pace, offset) : null;
            const aim = route.at(s + ahead, best === null ? 0 : Math.max(-24, Math.min(24, best))), off = Math.atan2(aim.x - c.x, aim.z - c.z) - c.yaw, want = -3 * Math.atan2(Math.sin(off), Math.cos(off));
            late.push(Math.abs(want) < 0.25 ? 0 : Math.sign(want));
            return { throttle: 1, brake: 0, steer: late.length > 15 ? late.at(-16) : 0, hop: false, boost: false };
        } };
    } },
    "surf-hang-high": surf("hang-tangerine", 330, { frames: 4, apart: 120, from: game => { const { x, z } = game.race.player.craft; return { eye: [x + 30, 42, z - 55], at: [x - 25, 0, z] }; } }),
    "surf-hang-side": surf("hang-tangerine", 400, { frames: 4, apart: 60, from: game => { const { x, y, z } = game.race.player.craft; return { eye: [x - 14, y + 1.2, z - 9], at: [x, y + 0.6, z] }; } }),
    "flying-fish": leap("sunny-side-up", 470), salmon: leap("cedar-cove", 590), frog: leap("sandbox-shoals", 250), manta: leap("sunset-zest", 250),
    // It has no course of its own yet, so it borrows one.
    sailfish: leap("sunny-side-up", 470, { animal: "sailfish" }),
    crabs: shore("sunny-side-up", false), pinch: shore("sunny-side-up", true), "crabs-shoals": shore("sandbox-shoals", false), "pinch-cove": shore("cedar-cove", true),
    fireworks: { ...leap("sunny-side-up", 470), wait: 40, apart: 12 },
    // The vegetables at racing speed, from the start, and one after another from in front.
    patch: { frames: 9, apart: 40, wait: 60, setup: async game => { game.botanical = true; await game.start("sunny-side-up", { mode: "tour" }); game.autopilot = window.pilot(game.race); }, with: {} },
    ...Object.fromEntries(["sunny-side-up", "cedar-cove"].map(course => ["faces-" + course, { frames: 6, apart: 25, wait: 60 * 9, setup: async (game, { course }) => { game.botanical = true; await game.start(course, { mode: "tour" }); game.autopilot = window.pilot(game.race); }, with: { course }, from: (game, frame) => {
        const rider = game.view.racers[1 + frame % 3].at, { yaw } = rider, side = frame < 3 ? 0.5 : -0.5;
        return { eye: [rider.x + Math.sin(yaw + side) * 4.2, rider.y + 1.5, rider.z + Math.cos(yaw + side) * 4.2], at: [rider.x, rider.y + 1.05, rider.z] };
    } }])),
    // What the menus and the race have to say about them.
    menu: { app: true, frames: 1, apart: 10, wait: 30, setup: async game => { game.app.save.data.seen = { opening: true, buoys: true, tricks: true, boost: true }; game.app.save.data.settings.botanical = true; await game.app.go("courses", { mode: "tour" }); }, with: {} },
    said: { app: true, frames: 12, apart: 45, wait: 40, setup: async game => { game.app.save.data.seen = { opening: true, buoys: true, tricks: true, boost: true }; game.app.save.data.settings.botanical = true; game.app.panel.replaceChildren(); await game.app.race("sunny-side-up", "tour"); game.autopilot = window.pilot(game.race); }, with: {} },
    won: { app: true, frames: 2, apart: 60, wait: 60, setup: async game => { game.app.save.data.settings.botanical = true; game.app.panel.replaceChildren(); await game.app.race("sandbox-shoals", "tour"); game.autopilot = window.pilot(game.race); for (let i = 0; i < 60 * 240 && game.app.screen !== "results"; i++) { game.update(1 / 60); if (i % 600 === 0) await new Promise(r => setTimeout(r)); } }, with: {} },
    party: { frames: 3, apart: 20, wait: 30, setup: async game => { game.botanical = true; await game.start("sunny-side-up", { mode: "tour" }); }, with: {}, from: (game, frame) => {
        const spots = game.view.fanSpots, near = s => spots.filter(o => Math.hypot(o.x - s.x, o.z - s.z) < 6), s = spots.reduce((best, s) => near(s).length > near(best).length ? s : best), all = near(s);
        const x = all.reduce((sum, o) => sum + o.x, 0) / all.length, z = all.reduce((sum, o) => sum + o.z, 0) / all.length, y = game.race.world.terrain.height(x, z), yaw = (s.yaw ?? 0) + (frame - 1) * 0.4;
        return { eye: [x + Math.sin(yaw) * 8, y + 2, z + Math.cos(yaw) * 8], at: [x, y + 0.6, z] };
    } }
};

const [width, height] = (process.env.SIZE ?? "960x540").split("x").map(Number);
const [, , names = "", out = "_site-tests/strips", ...flags] = process.argv;
await mkdir(out, { recursive: true });
const { base, close, dress } = await serve({ webgl: flags.includes("webgl"), quality: flags.find(f => ["low", "medium"].includes(f)) ?? "high" });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
for (const name of names.split(",")) {
    const moment = { ...MOMENTS[name] }, page = await browser.newPage({ viewport: { width, height } });
    page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log(name, m.type(), m.text().slice(0, 1200)); });
    page.on("pageerror", e => console.log(name, "pageerror", String(e.stack ?? e).slice(0, 1500)));
    page.on("response", r => { if (r.status() >= 400) console.log(name, r.status(), r.url()); });
    page.setDefaultTimeout(180000);
    try {
        await dress(page, { app: moment.app });
        await page.goto(base + "/play/zest-coast/");
        await page.waitForFunction(() => window.game || window.failed, null, { timeout: 180000 });
        await page.evaluate(async ([setup, given, wait, dark, calm]) => {
            const { game } = window;
            game.manual = true;
            game.dark = dark;
            game.view.calm = calm;
            await new Function("return " + setup)()(game, given);
            for (let i = 0; i < wait; i++) game.update(1 / 60);
        }, [moment.setup.toString(), { ...moment.with, ...JSON.parse(process.env.TWEAK ?? "{}") }, moment.wait, flags.includes("dark"), flags.includes("calm")]);
        for (let i = 0; i < moment.frames; i++) {
            const told = await page.evaluate(async ([apart, from, frame]) => {
                const { game } = window, { race } = game;
                for (let i = 0; i < apart; i++) game.update(1 / 60);
                const look = from && new Function("return " + from)()(game, frame), { camera } = game.view;
                if (look) { camera.position.set(...look.eye); camera.lookAt(...look.at); camera.updateMatrixWorld(); }
                game.render();
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                game.render();
                return { leaps: race.leaps.list.length, waiting: race.leaps.waiting.length, out: [...race.crabs.out.values()].map(c => c.stage), s: Math.round(race.player.s) };
            }, [moment.apart, moment.from?.toString(), i]);
            await page.screenshot({ path: path.join(out, name + "-" + String(i).padStart(3, "0") + ".png") });
            if (i % Math.max(4, Math.floor(moment.frames / 4)) === 0) console.log(name, i, JSON.stringify(told));
        }
    } catch (error) { console.log(name, "failed:", String(error).slice(0, 1500)); }
    await page.close();
}
await browser.close();
close();
