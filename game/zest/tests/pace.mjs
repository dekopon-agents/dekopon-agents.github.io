// How fast does a race draw on this machine? node game/zest/tests/pace.mjs <course> <quality> <width>x<height>x<ratio> [webgl] [eight]
import { chromium } from "@playwright/test";
import { serve } from "./serve.mjs";

const [, , course = "sunny-side-up", quality = "high", screen = "1512x860x2", ...flags] = process.argv;
const [width, height, ratio] = screen.split("x").map(Number);
const { base, close, dress } = await serve({ quality, webgl: flags.includes("webgl") });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ratio });
page.on("pageerror", e => console.log(String(e.stack ?? e)));
await dress(page);
await page.goto(base + "/play/zest-coast/");
await page.waitForFunction(() => window.game || window.failed, null, { timeout: 60000 });
const result = await page.evaluate(async ({ course, eight }) => {
    const { game } = window;
    game.manual = true;
    // Eight friends in full kit, all on boost and hopping together: as much water as there can be.
    const riders = eight && window.presets.slice(0, 8).map(({ outfit }, seat) => ({ seat, name: "Rider", outfit: window.dressed(outfit), mine: seat === 0 }));
    await game.start(course, riders ? { riders } : { mode: "tour" });
    const { race } = game, pilots = race.racers.map((_, i) => window.pilot(race, {}, i + 3));
    game.autopilot = riders ? { steer: (racer, ...more) => {
        race.racers.forEach((r, i) => { r.near = []; r.craft.meter = 1; r.act = { ...pilots[i].steer(r, ...more), boost: true, hop: race.tick % 200 < 5 }; });
        return race.player.act;
    } } : window.pilot(race);
    const { renderer } = game.stage, cpu = [], frame = [];
    let calls = 0, triangles = 0, last = performance.now();
    for (let i = 0; i < 900; i++) {
        const t0 = performance.now();
        game.update(1 / 30);
        game.render();
        cpu.push(performance.now() - t0);
        calls = Math.max(calls, renderer.info.render.drawCalls);
        triangles = Math.max(triangles, renderer.info.render.triangles);
        if (renderer.backend.device && i % 2) await renderer.backend.device.queue.onSubmittedWorkDone(); else await new Promise(r => requestAnimationFrame(r));
        const now = performance.now();
        if (i > 60) frame.push(now - last);
        last = now;
    }
    const at = (list, p) => +[...list].sort((a, b) => a - b)[Math.floor(list.length * p)].toFixed(1);
    return { gpu: renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2", calls, triangles, cpu: { half: at(cpu, 0.5), p95: at(cpu, 0.95) }, frame: { half: at(frame, 0.5), p95: at(frame, 0.95), p99: at(frame, 0.99) } };
}, { course, eight: flags.includes("eight") });
console.log(course, quality, screen, ...flags, JSON.stringify(result));
await browser.close();
close();
