// How much a first visit downloads, before Play, after it and with the first race. Needs a built _site.
import { chromium } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { spawn } from "node:child_process";
const server = spawn("python3", ["-m", "http.server", "8399", "--bind", "127.0.0.1", "--directory", "_site"], { stdio: "ignore" });
await new Promise(r => setTimeout(r, 900));
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let list = [];
page.on("response", async r => { try { const b = await r.body(); const u = r.url().replace(/.*8399/, ""); list.push([u, /\.(js|css|html)$|\/$/.test(u) ? gzipSync(b).length : b.length, r.status()]); } catch {} });
const report = (label) => { const t = list.reduce((a, x) => a + x[1], 0); console.log("==", label, (t / 1e6).toFixed(2), "MB in", list.length); for (const x of list.toSorted((a, b) => b[1] - a[1]).slice(0, 14)) console.log("  ", (x[1] / 1e3).toFixed(0), x[0], x[2] >= 400 ? x[2] : ""); list = []; };
await page.route("**/play/zest-coast/", async route => { const response = await route.fetch(); const body = (await response.text()).replace("await start({ canvas, progress });", "window.game = await start({ canvas, progress });"); await route.fulfill({ response, body }); });
await page.goto("http://127.0.0.1:8399/play/zest-coast/"); await page.waitForTimeout(800); report("page before Play");
const t0 = Date.now(); await page.click("#start"); await page.waitForFunction(() => window.game?.app?.screen); console.log("ready ms", Date.now() - t0); await page.waitForTimeout(2500); report("after Play");
await page.evaluate(() => window.game.app.go("title")); await page.waitForTimeout(500);
const t1 = Date.now(); await page.evaluate(() => window.game.app.race("sunny-side-up", "tour")); console.log("race ms", Date.now() - t1); await page.waitForTimeout(1500); report("first race");
await browser.close(); server.kill();
