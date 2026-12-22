// Render the game at a concept image's framing: node game/zest/tests/shots.mjs <shot> <output folder>
// Serves _site itself. Needs a real GPU, so CI never runs it.
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { SHOTS } from "./shot-list.mjs";

const [, , names = "", out = "_site-tests/shots", ...flags] = process.argv;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".glb": "model/gltf-binary", ".woff2": "font/woff2", ".json": "application/json" };
const server = createServer(async (request, response) => {
    let file = path.join("_site", decodeURIComponent(new URL(request.url, "http://x").pathname));
    if (!path.extname(file)) file = path.join(file, "index.html");
    try {
        const body = await readFile(file);
        response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
        response.end(body);
    } catch { response.writeHead(404); response.end(); }
}).listen(0);
await new Promise(resolve => server.once("listening", resolve));
const base = "http://127.0.0.1:" + server.address().port;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
for (const name of names.split(",")) {
    const shot = SHOTS[name];
    const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height }, deviceScaleFactor: 1 });
    page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log(name, m.type(), m.text().slice(0, 1200)); });
    page.on("pageerror", e => console.log(name, "pageerror", e.name, e.message, String(e.stack ?? "").slice(0, 1500)));
    page.on("response", r => { if (r.status() >= 400) console.log(name, r.status(), r.url()); });
    await page.route("**/play/zest-coast/", async route => {
        const reply = await route.fetch();
        const body = (await reply.text()).replace(/await start\(\{ canvas \}\);/, "window.game = await start({ " + (flags.includes("webgl") ? "webgl: true, " : "") + (flags.includes("low") ? "quality: 'low', " : flags.includes("medium") ? "quality: 'medium', " : "") + "canvas }).catch(e => { window.failed = [e?.type, e?.message, e?.stack, String(e)].join(' | '); });");
        await route.fulfill({ response: reply, body });
    });
    await page.goto(base + "/play/zest-coast/");
    await page.waitForFunction(() => window.game || window.failed, null, { timeout: 60000 });
    const failed = await page.evaluate(() => window.failed);
    if (failed) { console.log(name, "failed to start:", failed); await page.close(); continue; }
    const info = await page.evaluate(async source => {
        const game = window.game;
        game.manual = true;
        const run = new Function("game", "return (" + source + ")(game)");
        await run(game);
        const t0 = performance.now();
        game.render();
        const gpu = game.stage.renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2";
        const { render } = game.stage.renderer.info;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        game.render();
        return { gpu, calls: render.drawCalls ?? render.calls, triangles: render.triangles, ms: Math.round(performance.now() - t0) };
    }, shot.setup.toString());
    await page.screenshot({ path: path.join(out, name + ".png") });
    console.log(name, JSON.stringify(info));
    await page.close();
}
await browser.close();
server.close();
