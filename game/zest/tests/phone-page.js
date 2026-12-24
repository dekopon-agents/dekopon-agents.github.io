// Runs inside the page for phone.mjs: rides along and writes down every time the picture stood still.
export { start } from "./stage.js";
import { KEY, fresh } from "../save.js";

const plan = JSON.parse(new URLSearchParams(location.search).get("plan"));
const wait = ms => new Promise(done => setTimeout(done, ms)), whole = Math.round;
const say = body => fetch("/heard", { method: "POST", body: JSON.stringify(body) });
const save = fresh();
Object.assign(save, { name: "Phone", seen: { opening: true, buoys: true, tricks: true, boost: true, drive: true } });
localStorage.setItem(KEY, JSON.stringify(save));

const count = { pipelines: 0, later: 0, modules: 0, textures: 0, buffers: 0, node: 0 }, spent = { create: 0 };
const tap = (type, name, key) => {
    const real = type?.prototype[name];
    if (real) type.prototype[name] = function (...args) { const from = performance.now(); try { return real.apply(this, args); } finally { count[key]++; spent.create += performance.now() - from; } };
};
const { GPUDevice, WebGL2RenderingContext: GL } = window;
tap(GPUDevice, "createRenderPipeline", "pipelines"); tap(GPUDevice, "createRenderPipelineAsync", "later"); tap(GPUDevice, "createShaderModule", "modules"); tap(GPUDevice, "createTexture", "textures"); tap(GPUDevice, "createBuffer", "buffers");
tap(GL, "linkProgram", "pipelines"); tap(GL, "compileShader", "modules"); tap(GL, "texStorage2D", "textures"); tap(GL, "createBuffer", "buffers"); tap(GL, "getProgramParameter", "node");

async function main() {
    while (!window.game && !window.failed) await wait(50);
    if (window.failed) throw new Error(window.failed);
    const { game } = window, { app, stage } = game, { backend } = stage.renderer;
    const pilot = { steer: (...args) => (game.race !== pilot.race ? (pilot.race = game.race, pilot.driver = window.pilot(game.race)) : pilot.driver).steer(...args) };
    game.autopilot = pilot;
    Object.assign(app.save.data.settings, { dark: plan.dark, botanical: plan.botanical });
    const time = { update: 0, render: 0 }, most = { update: 0, render: 0 };
    for (const name of ["update", "render"]) { const real = game[name]; game[name] = function (...args) { const from = performance.now(); real.apply(game, args); const took = performance.now() - from; time[name] += took; most[name] = Math.max(most[name], took); }; }
    const began = performance.now(), pauses = [], gaps = [];
    let last = null, before = { ...count }, was = { ...time }, tick = 0, still = null, stood = 0, offset, jumps = [], spentWas = 0, going = true, place = null, moved = 0, racing = null;
    const beat = now => {
        const { race } = game, veiled = app.behindIt > 0 || !["race", "pause", "results"].includes(app.screen);
        if (last !== null && race) {
            const gap = now - last, { player: { craft: c } } = race, tour = race === racing, at = tour ? whole(race.time * 10) / 10 : (veiled ? "veiled" : "before the race");
            if (!veiled) gaps.push(gap);
            const made = Object.fromEntries(Object.entries(count).map(([key, n]) => [key, n - before[key]]).filter(([, n]) => n));
            if (gap > 100) pauses.push({ at, page: whole(now), ms: whole(gap), update: whole(time.update - was.update), render: whole(time.render - was.render), create: whole(spent.create - spentWas), ticks: tour ? (race.tick ?? 0) - tick : 0, ...made });
            // The picture goes on but he doesn't.
            if (tour && race.time > 0.5 && race.player.finish === null) {
                const gone = place ? Math.hypot(c.x - place.x, c.z - place.z) : 1;
                if (gone < 1e-6) still ??= last; else { if (still !== null && last - still > 100) pauses.push({ at, stoodFor: whole(last - still) }); if (still !== null) stood = Math.max(stood, last - still); still = null; }
                if (place && gone > 45 * Math.max(gap, 17) / 1000 + 3) moved++;
                place = { x: c.x, z: c.z };
            }
            const clock = app.friends?.room.clock.offset;
            if (typeof clock === "number" && typeof offset === "number" && Math.abs(clock - offset) > 60) jumps.push([at, whole(clock - offset)]);
            offset = clock;
            tick = race.tick ?? 0;
        }
        last = now; before = { ...count }; was = { ...time }; spentWas = spent.create;
        if (going) requestAnimationFrame(beat);
    };
    requestAnimationFrame(beat);
    if (plan.alone) { while (app.screen !== "title") await wait(50); } else { while (!app.friends?.riding) await wait(50); await wait(500); }
    await say({ about: { gpu: backend.isWebGPUBackend ? "webgpu" : "webgl2", level: stage.level, canvas: [game.canvas.width, game.canvas.height], agent: navigator.userAgent.slice(-60) } });
    if (plan.alone) await app.race(plan.course, "tour"); else { app.friends.ready(true); while (game.race?.mode !== "tour") await wait(10); }
    const { race } = game;
    racing = race;
    void say({ go: true });
    await wait(plan.seconds * 1000);
    going = false;
    const report = game.report?.();
    const sorted = [...gaps].sort((a, b) => b - a), long = performance.now() - began;
    await say({ told: { fps: whole(gaps.length / long * 1000), worst: sorted.slice(0, 5).map(whole), over100: sorted.filter(g => g > 100).length, paused: whole(sorted.filter(g => g > 100).reduce((sum, g) => sum + g, 0)), longestStill: whole(stood), jumpsOfHis: moved, clock: jumps, most: { update: whole(most.update), render: whole(most.render) }, made: count, level: stage.level, scale: stage.scale, tries: app.friends?.room.tries, race: [race.player.travelled, race.player.finish, game.race === race], programs: stage.renderer.info.memory.programs, pauses, report } });
}

main().catch(error => say({ error: String(error?.stack ?? error) }));
