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
/** The programs made last: which, when, and how long the card took. */
const cooked = [];
if (GPUDevice) for (const name of ["createRenderPipeline", "createRenderPipelineAsync"]) {
    const real = GPUDevice.prototype[name];
    GPUDevice.prototype[name] = function (what) {
        const one = [what.label || "?", performance.now(), name.endsWith("Async") ? "not yet" : "at once"], made = real.call(this, what);
        cooked.push(one);
        if (name.endsWith("Async")) made.then(() => one[2] = performance.now() - one[1], () => {});
        return made;
    };
}
// The system remembers programs it has made before, whichever page asked. A number that is new every time makes them all new, as they are on a phone after an update.
if (plan.cold && GPUDevice) {
    const real = GPUDevice.prototype.createShaderModule, odd = (Math.random() * 1e-6).toExponential(6);
    GPUDevice.prototype.createShaderModule = function (what) {
        const [, out] = what.code.match(/output\.(color|output) = vec4/) ?? what.code.match(/(color|output) ?: vec4<f32>/) ?? [];
        let code = what.code.replace(/(\n\s*)return varyings;/, "$1varyings.builtinClipSpace.x = varyings.builtinClipSpace.x + " + odd + ";$1return varyings;");
        if (out) code = code.replace(/(\n\s*)return output;/, "$1output." + out + " = output." + out + " + vec4<f32>( " + odd + " );$1return output;");
        return real.call(this, { ...what, code });
    };
}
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
        const at = pauses.at(-1);
        if (plan.cold && at?.page === whole(now)) { at.cooked = cooked.filter(([, t]) => t > last - 1500).map(([what, t, took]) => [what, whole(t), Number(took) ? whole(took) : took]); }
        last = now; before = { ...count }; was = { ...time }; spentWas = spent.create;
        if (going) requestAnimationFrame(beat);
    };
    requestAnimationFrame(beat);
    if (plan.alone) { while (app.screen !== "title") await wait(50); } else { while (!app.friends?.riding) await wait(50); await wait(500); }
    await say({ about: { gpu: backend.isWebGPUBackend ? "webgpu" : "webgl2", level: stage.level, canvas: [game.canvas.width, game.canvas.height], agent: navigator.userAgent.slice(-60) } });
    const { renderer } = stage, courses = plan.course.split(","), rounds = [];
    /** What is held on to, in megabytes, and how many of each. */
    const held = () => { const { geometries, textures, programs, texturesSize, attributesSize, indexAttributesSize } = renderer.info.memory; return { geometries, textures, programs, textureMB: whole(texturesSize / 1048576), bufferMB: whole((attributesSize + indexAttributesSize) / 1048576), scriptMB: performance.memory && whole(performance.memory.usedJSHeapSize / 1048576) }; };
    /** How the picture went since n frames ago. */
    const went = n => { const list = gaps.slice(n); return { fps: whole(1000 * list.length / list.reduce((sum, gap) => sum + gap, 0)), longest: whole(Math.max(...list)) }; };
    let since = 0;
    if (plan.alone) for (let i = 0; i < plan.rounds - 1; i++) {
        await app.race(courses[i % courses.length], "tour");
        since = gaps.length;
        await wait(plan.each * 1000);
        const ridden = went(since);
        if (i % 3 === 2) { await app.go("title"); await wait(500); await app.go("wardrobe"); await wait(500); }
        rounds.push({ course: courses[i % courses.length], ...ridden, ...held() });
    }
    since = gaps.length;
    if (plan.alone) { await app.race(courses[(plan.rounds - 1) % courses.length], "tour"); game.race.laps = plan.laps; } else { app.friends.ready(true); while (game.race?.mode !== "tour") await wait(10); }
    const { race } = game;
    racing = race;
    void say({ go: true });
    await wait(plan.seconds * 1000);
    going = false;
    rounds.push({ course: race.world.course.id, ...went(since), ...held() });
    const report = game.report?.();
    const sorted = [...gaps].sort((a, b) => b - a), long = performance.now() - began;
    await say({ told: { fps: whole(gaps.length / long * 1000), worst: sorted.slice(0, 5).map(whole), over100: sorted.filter(g => g > 100).length, paused: whole(sorted.filter(g => g > 100).reduce((sum, g) => sum + g, 0)), longestStill: whole(stood), jumpsOfHis: moved, clock: jumps, most: { update: whole(most.update), render: whole(most.render) }, mean: { update: whole(time.update / gaps.length * 100) / 100, render: whole(time.render / gaps.length * 100) / 100 }, made: count, level: stage.level, scale: stage.scale, tries: app.friends?.room.tries, race: [race.player.travelled, race.player.finish, game.race === race], screen: app.screen, held: held(), rounds, pauses, report } });
}

main().catch(error => say({ error: String(error?.stack ?? error) }));
