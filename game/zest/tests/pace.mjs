// How fast does a race draw on this machine? node game/zest/tests/pace.mjs <course> <quality> <width>x<height>x<ratio>
import { chromium } from "@playwright/test";
import { serve } from "./serve.mjs";

const [, , course = "sunny-side-up", quality = "high", screen = "1512x860x2", flag] = process.argv;
const [width, height, ratio] = screen.split("x").map(Number);
const { base, close, dress } = await serve({ quality, webgl: flag === "webgl" });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ratio });
page.on("pageerror", e => console.log(String(e.stack ?? e)));
await dress(page);
await page.goto(base + "/play/zest-coast/");
await page.waitForFunction(() => window.game || window.failed, null, { timeout: 60000 });
const result = await page.evaluate(async course => {
    const { game } = window;
    game.manual = true;
    await game.start(course, { mode: "tour" });
    game.autopilot = window.pilot(game.race);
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
}, course);
console.log(course, quality, screen, JSON.stringify(result));
await browser.close();
close();
