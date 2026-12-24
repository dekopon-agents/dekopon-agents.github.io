// Runs inside the page for soak.mjs: plays through each state on the real animation loop and posts what it cost.
export { start } from "./stage.js";
import { QUALITY } from "../render/stage.js";

const { course, states, seconds, points, frames, without, pair, set, quality, dark = false, show = false, botanical = false, riders = 0, size: [width, height] } = JSON.parse(decodeURIComponent(location.hash.slice(1)));
const wait = ms => new Promise(done => setTimeout(done, ms));
const say = body => fetch("/heard", { method: "POST", body: JSON.stringify(body) });

// Anything named here can be left out, to see what it costs. The rest are features of the quality level.
const PARTS = {
    water: v => [v.water.mesh], breaker: v => [v.breaker.mesh], land: v => [v.land?.mesh], scenery: v => [v.scenery?.group], crowd: v => [v.crowd?.group],
    racers: v => v.racers.map(r => r.root), rivals: v => v.racers.slice(1).map(r => r.root), spray: v => v.spray.meshes ?? [v.spray.painted.mesh, v.spray.drops.mesh], clouds: v => [v.sky.clouds],
    life: v => [v.life?.group],
    floating: v => [...v.buoys, ...v.pickups, ...v.floats].map(x => x.swarm.group), larder: v => v.larder ? [v.larder.group] : []
};
const OFF = { occlusion: { occlusion: false }, bloom: { bloom: false }, shadow: { shadow: 0 }, msaa: { samples: 0 }, refraction: { refraction: false } };
Object.assign(QUALITY[quality], ...without.filter(name => OFF[name]).map(name => OFF[name]), set);
const hidden = without.filter(name => PARTS[name]);

// ---- counting, at the edge of the browser so every backend and library call is seen ----
const count = { draws: 0, passes: 0, copies: 0, uploads: 0, bytes: 0 };
const tap = (type, name, look) => {
    const real = type?.prototype[name];
    if (real) type.prototype[name] = function (...args) { look(...args); return real.apply(this, args); };
};
const up = bytes => { count.uploads++; count.bytes += bytes; };
const { GPUQueue, GPUDevice, GPUCommandEncoder, GPURenderPassEncoder, WebGL2RenderingContext: GL } = window;
tap(GPUQueue, "writeBuffer", (buffer, at, data, from = 0, long) => up(long === undefined ? data.byteLength - from * (data.BYTES_PER_ELEMENT ?? 1) : long * (data.BYTES_PER_ELEMENT ?? 1)));
tap(GPUQueue, "writeTexture", (to, data) => up(data.byteLength));
tap(GPUQueue, "copyExternalImageToTexture", (from, to, extent) => up((extent.width ?? extent[0]) * (extent.height ?? extent[1] ?? 1) * 4));
tap(GPUDevice, "createBuffer", ({ mappedAtCreation, size }) => { if (mappedAtCreation) up(size); });
tap(GPUCommandEncoder, "beginRenderPass", () => count.passes++);
tap(GPUCommandEncoder, "copyTextureToTexture", () => count.copies++);
for (const name of ["draw", "drawIndexed"]) tap(GPURenderPassEncoder, name, () => count.draws++);
for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) tap(GL, name, () => count.draws++);
for (const name of ["blitFramebuffer", "copyTexSubImage2D"]) tap(GL, name, () => count.copies++);
tap(GL, "bufferData", (target, data) => up(data?.byteLength ?? data ?? 0));
tap(GL, "bufferSubData", (target, at, data, from, long) => up(long ? long * data.BYTES_PER_ELEMENT : data.byteLength));

/** GPU time of every render pass, where the browser hands out timestamps. */
class Clock {
    constructor({ backend }) {
        this.device = backend.device;
        this.on = false;
        this.marks = [];
        if (!this.device?.features.has("timestamp-query")) return;
        this.set = this.device.createQuerySet({ type: "timestamp", count: 4096 });
        this.solved = this.device.createBuffer({ size: 32768, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
        backend.initTimestampQuery = (context, descriptor) => {
            if (!this.on || this.marks.length >= 2048) { descriptor.timestampWrites = undefined; return; }
            const [texture] = context.textures ?? [], at = this.marks.length * 2;
            this.marks.push((context.renderTarget ? (texture ? texture.name || "plain" : "shadow") + " " + context.width : "canvas") + (context.sampleCount > 1 ? " msaa" : ""));
            descriptor.timestampWrites = { querySet: this.set, beginningOfPassWriteIndex: at, endOfPassWriteIndex: at + 1 };
        };
    }

    get works() { return Boolean(this.set); }

    begin() { this.marks = []; this.on = true; }

    /** Milliseconds a frame: busy is time with any pass running. split shares it out: passes overlap, so each is charged from when the one before it ended. */
    async end(drawn) {
        this.on = false;
        const { device, marks } = this, bytes = marks.length * 16;
        if (!bytes || !drawn) return null;
        const read = device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder();
        encoder.resolveQuerySet(this.set, 0, marks.length * 2, this.solved, 0);
        encoder.copyBufferToBuffer(this.solved, 0, read, 0, bytes);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const times = new BigUint64Array(read.getMappedRange().slice(0));
        read.destroy();
        const spans = marks.map((name, i) => ({ name, from: Number(times[i * 2] - times[0]) / 1e6, to: Number(times[i * 2 + 1] - times[0]) / 1e6 })).filter(s => s.to > s.from && s.to - s.from < 1000);
        const passes = {};
        let busy = 0, end = -Infinity;
        for (const { name, from, to } of spans.sort((a, b) => a.to - b.to)) {
            const spent = Math.max(0, to - Math.max(from, end));
            passes[name] = (passes[name] ?? 0) + spent / drawn;
            busy += spent;
            end = to;
        }
        return { busy: round(busy / drawn), split: Object.fromEntries(Object.entries(passes).sort((a, b) => b[1] - a[1]).map(([name, ms]) => [name, round(ms)])) };
    }
}

const round = x => Math.round(x * 100) / 100;
const at = (list, p) => list.length ? round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))]) : null;

async function main() {
    const box = document.querySelector("#coast").style;
    Object.assign(box, { inset: "0 auto auto 0", width: width + "px", height: height + "px" });
    while (!window.game && !window.failed) await wait(100);
    if (window.failed) throw new Error(window.failed);
    const { game } = window, { app, stage: { renderer } } = game, clock = new Clock(renderer), { backend } = renderer;
    const log = { update: [], render: [], drawn: 0, calls: 0, triangles: 0 };
    for (const name of ["update", "render"]) {
        const real = game[name];
        game[name] = function (...args) {
            const parts = name === "render" ? hidden.flatMap(part => PARTS[part](game.view)).filter(o => o?.visible) : [], from = performance.now();
            for (const o of parts) o.visible = false;
            real.apply(game, args);
            for (const o of parts) o.visible = true;
            log[name].push(performance.now() - from);
            if (name !== "render") return;
            log.drawn++;
            log.calls = Math.max(log.calls, renderer.info.render.drawCalls);
            log.triangles = Math.max(log.triangles, Math.round(renderer.info.render.triangles));
        };
    }
    const fresh = () => { Object.assign(log, { update: [], render: [], drawn: 0, calls: 0, triangles: 0 }); for (const key in count) count[key] = 0; };
    const totals = () => {
        const n = Math.max(1, log.drawn), { geometries, textures, renderTargets, programs, texturesSize, attributesSize, indexAttributesSize } = renderer.info.memory;
        return { cpu: { update: at(log.update, 0.5), render: at(log.render, 0.5), renderP95: at(log.render, 0.95) }, draws: log.calls, triangles: log.triangles, passes: round(count.passes / n), copies: round(count.copies / n), uploads: Math.round(count.uploads / n), kb: Math.round(count.bytes / n / 1024),
            live: { geometries, textures, renderTargets, programs, textureMB: Math.round(texturesSize / 1048576), bufferMB: Math.round((attributesSize + indexAttributesSize) / 1048576) } };
    };
    // What drawing the insides of closed models costs.
    if (without.includes("backs")) { const real = game.render; game.render = () => { game.stage.scene.traverse(o => { if (o.isMesh && o.material.side === 2 && !o.material.transparent) { o.material.side = 0; o.material.needsUpdate = true; } }); real.call(game); }; }
    // The first few things Auto gives up.
    for (let i = Number(without.find(name => name.startsWith("eased"))?.slice(5) ?? 0); i > 0; i--) game.stage.ease();
    const settled = () => backend.device ? backend.device.queue.onSubmittedWorkDone() : new Promise(done => { const { gl } = backend; gl.finish(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); done(); });

    /** The game's own loop, left alone. */
    async function watch(ms) {
        game.manual = false;
        await wait(1200);
        fresh();
        let refreshes = 0, going = true, last = null;
        const gaps = [], from = performance.now();
        const beat = now => { if (last !== null) gaps.push(now - last); last = now; refreshes++; if (going) requestAnimationFrame(beat); };
        requestAnimationFrame(beat);
        if (clock.works) { await wait(ms / 2); const before = log.drawn; clock.begin(); await wait(Math.min(1500, ms / 2)); log.gpu = await clock.end(log.drawn - before); await wait(Math.max(0, ms / 2 - 1500)); } else await wait(ms);
        going = false;
        const took = (performance.now() - from) / 1000;
        return { screen: round(refreshes / took), fps: round(log.drawn / took), gapP99: at(gaps, 0.99), gpu: log.gpu?.busy ?? null, ...totals() };
    }

    /** The same moments back to back, so the GPU runs at full clock and two builds can be compared. */
    async function press(n = frames) {
        game.manual = true;
        await wait(60);
        const run = async n => {
            await settled();
            const from = performance.now();
            for (let i = 0; i < n; i++) { renderer.updateFrame(1 / 60); game.update(1 / 60); game.render(); if (i % 3 === 2) await settled(); }
            await settled();
            return (performance.now() - from) / n;
        };
        await run(8);
        fresh();
        if (clock.works) clock.begin();
        const wall = await run(n), gpu = clock.works ? await clock.end(n) : null;
        return { gpu: gpu?.busy ?? null, split: gpu?.split, wall: round(wall) };
    }
    /** One still moment drawn with and without a part, by turns, since the clock of a GPU wanders more between two runs than most parts cost. */
    async function weigh(part, turns = 40, n = 6) {
        const draw = async on => {
            const parts = on ? [] : PARTS[part](game.view).filter(o => o?.visible);
            for (const o of parts) o.visible = false;
            // Without a new frame the renderer leaves out every pass it has just drawn.
            const frame = () => { renderer.updateFrame(1 / 60); game.render(); };
            for (let i = 0; i < 3; i++) frame();
            await settled();
            clock.begin();
            for (let i = 0; i < n; i++) { frame(); if (i % 3 === 2) await settled(); }
            const { busy } = await clock.end(n);
            for (const o of parts) o.visible = true;
            return busy;
        };
        const pairs = [];
        for (let i = 0; i < turns; i++) { const first = i % 2 === 0, a = await draw(first), b = await draw(!first); pairs.push(first ? [a, b] : [b, a]); }
        const more = pairs.map(([on, off]) => (on / off - 1) * 100);
        return { with: at(pairs.map(p => p[0]), 0.5), without: at(pairs.map(p => p[1]), 0.5), percent: [0.25, 0.5, 0.75].map(p => at(more, p)) };
    }
    const merge = list => {
        const mean = pick => list.every(x => pick(x) !== null && pick(x) !== undefined) ? round(list.reduce((sum, x) => sum + pick(x), 0) / list.length) : null;
        const names = [...new Set(list.flatMap(x => Object.keys(x.split ?? {})))];
        return { gpu: mean(x => x.gpu), wall: mean(x => x.wall), each: list.map(x => x.gpu ?? x.wall), split: Object.fromEntries(names.map(name => [name, round(list.reduce((sum, x) => sum + (x.split?.[name] ?? 0), 0) / list.length)])) };
    };
    const ahead = async (long, stop = () => false) => { game.manual = true; for (let t = 0; t < long && !stop(); t += 1 / 60) { game.update(1 / 60); if (Math.round(t * 60) % 120 === 0) await wait(0); } };
    // Auras come and go by themselves, so they are stopped where they are made.
    if (without.includes("auras")) game.view.auras.update = () => {};
    const ride = async () => {
        app.panel.replaceChildren();
        await app.race(course, "tour");
        if (!riders) return game.autopilot = window.pilot(game.race);
        // A room full of friends in full kit.
        await game.start(course, { catchUp: true, riders: window.presets.slice(0, riders).map(({ outfit }, seat) => ({ seat, name: "Rider", outfit: window.dressed(outfit), mine: seat === 0 })) });
        const { race } = game, pilots = race.racers.map((_, i) => window.pilot(race, {}, i + 3));
        game.autopilot = { steer: (racer, ...more) => { race.racers.forEach((r, i) => { r.near = []; r.act = { ...pilots[i].steer(r, ...more) }; }); return race.player.act; } };
    };

    /** Eight friends in full kit, and with items all of them throwing whatever they can. Hits show but change nothing, so both ways are the same race. */
    const crowd = async items => {
        await ride();
        const riders = window.presets.slice(0, 8).map(({ outfit }, seat) => ({ seat, name: "Rider", outfit: window.dressed(outfit), mine: seat === 0 }));
        await game.start(course, { riders, items });
        const { race } = game, pilots = race.racers.map((_, i) => window.pilot(race, {}, i + 3)), food = race.items;
        if (food) food.hit = (racer, { kind, from, id }) => {
            if (food.safe(racer)) return false;
            Object.assign(racer.food, { safe: 3, struck: { kind, from, id, tick: food.tick, blocked: false } });
            food.tellHit(racer);
            return true;
        };
        game.autopilot = { steer: (racer, ...more) => {
            race.racers.forEach((r, i) => {
                if (r.food && !r.food.held && !r.food.using) r.food.held = 1 + (race.tick + i) % 6;
                r.hints = null;
                r.act = { ...pilots[i].steer(r, ...more), item: race.tick % 40 < 3 };
            });
            return race.player.act;
        } };
    };

    /** The most there can be to see at once: an animal in the air beside him, sparklers and fireworks. */
    const spectacle = async () => {
        const { race } = game, { leaps, player } = race;
        player.leapt = -Infinity;
        leaps.combo(player, { times: 4, paid: 3000 });
        await ahead(3, () => leaps.list.length);
        await ahead(0.5);
    };

    app.save.data.seen = { opening: true, buoys: true, tricks: true, boost: true };
    Object.assign(app.save.data.settings, { dark, botanical });
    app.audio.wake();
    app.panel.replaceChildren();
    const enter = {
        title: () => app.go("title"),
        race: ride,
        eight: () => crowd(false),
        food: () => crowd(true),
        pause: async () => { await ride(); await ahead(14); app.pause(); },
        wardrobe: () => app.go("wardrobe"),
        results: async () => { await ride(); await ahead(200, () => app.screen === "results"); }
    };
    await say({ about: { agent: navigator.userAgent, gpu: backend.isWebGPUBackend ? "webgpu" : "webgl2", timestamps: clock.works, canvas: [game.canvas.width, game.canvas.height], ratio: devicePixelRatio, level: game.stage.level, sound: app.audio.context?.state } });
    for (const state of states) {
        // Round and round the menus: whatever keeps growing is never let go.
        if (state === "churn") {
            const laps = [];
            game.manual = false;
            for (let i = 0; i < 6; i++) {
                await ride(); await wait(400); await app.go("title"); await wait(400); await app.go("wardrobe"); await wait(400);
                const { live } = totals();
                laps.push([live.geometries, live.textures, live.renderTargets, live.programs, live.textureMB, live.bufferMB].join("/"));
            }
            await say({ state, laps });
            continue;
        }
        await enter[state]();
        const loop = seconds ? await watch(seconds * 1000) : null, shots = [], weighed = [];
        let late;
        if (["race", "eight", "food"].includes(state)) {
            await enter[state]();
            let now = 0;
            // At the start line first: whatever is drawn there was made ready before the race.
            await press(3);
            const { programs } = renderer.info.memory;
            for (const t of points) { await ahead(t - now); now = t; if (show) await spectacle(); shots.push(await press()); if (pair && clock.works) weighed.push(await weigh(pair)); }
            // Shaders that were first needed in the middle of it.
            late = renderer.info.memory.programs - programs;
        } else for (let i = 0; i < 3; i++) shots.push(await press());
        await say({ state, loop, full: { ...merge(shots), ...totals(), late }, weighed, seen: document.visibilityState });
    }
    await say({ done: true });
}

main().catch(error => say({ error: String(error?.stack ?? error) }));
