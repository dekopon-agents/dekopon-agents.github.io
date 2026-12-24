// Does the game hold up on a phone, on a bad line? By hand only; it needs a built _site and the server's program.
//   node game/zest/tests/phone.mjs --server path/to/zest-coast-server [--course sunny-side-up] [--browser chromium|webkit] [--webgl] [--slow 6] [--friends 3] [--seconds 60] [--laps 2]
//     [--quality auto] [--stall down:12:5,up:30:3] [--cut 40] [--alone [--rounds 8] [--each 12]] [--cold] [--dark] [--botanical] [--headed] [--trace file.json] [--out file.json] [--shots folder]
// rounds, each: alone, that many races of so many seconds on the courses named, one after another, with a look at what is held on to. slow: how many times slower than this machine the page runs, where the browser can do that. stall: way:from:seconds, counted from Go.
// Prints every pause of the picture over 100 ms: when, how long, and what was made in it.
import { chromium, webkit } from "@playwright/test";
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { serve } from "./serve.mjs";
import { Rider, line } from "./line.mjs";

const { values: ask } = parseArgs({ options: {
    server: { type: "string" }, course: { type: "string", default: "sunny-side-up" }, browser: { type: "string", default: "chromium" }, webgl: { type: "boolean", default: false }, slow: { type: "string", default: "6" },
    friends: { type: "string", default: "3" }, seconds: { type: "string", default: "60" }, laps: { type: "string", default: "2" }, quality: { type: "string", default: "auto" }, stall: { type: "string", default: "" }, cut: { type: "string", default: "" }, trace: { type: "string" }, rtt: { type: "string", default: "100" }, rounds: { type: "string", default: "1" }, each: { type: "string", default: "12" },
    alone: { type: "boolean", default: false }, cold: { type: "boolean", default: false }, dark: { type: "boolean", default: false }, botanical: { type: "boolean", default: false }, headed: { type: "boolean", default: false }, out: { type: "string" }, shots: { type: "string" }
} });
const wait = ms => new Promise(done => setTimeout(done, ms));
let heard = () => {};
const site = await serve({ quality: ask.quality === "auto" ? undefined : ask.quality, webgl: ask.webgl, self: { entry: "game/zest/tests/phone-page.js", options: { manual: false, quality: ask.quality === "auto" ? undefined : ask.quality }, heard: news => heard(news) } });
const ends = [site.close], stop = async () => { for (const end of ends.splice(0).reverse()) await end(); };
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.once(signal, () => stop().finally(() => process.exit(code)));
try {
    const origin = "http://localhost", port = 18000 + process.pid % 2000, riders = [];
    let link = null, code = "";
    if (!ask.alone) {
        const server = spawn(ask.server, { env: { ...process.env, ORIGINS: "http://localhost,http://127.0.0.1", LISTEN: "127.0.0.1:" + port, METRICS_LISTEN: "127.0.0.1:" + (port + 2000) }, stdio: "ignore" });
        ends.push(() => server.kill());
        await wait(500);
        link = await line({ to: port, rtt: Number(ask.rtt) });
        ends.push(() => link.close());
        const url = "ws://127.0.0.1:" + port + "/play";
        for (let i = 0; i < Number(ask.friends); i++) {
            const rider = new Rider({ url, origin, name: "R" + i, code: code || null, swift: 0.97 + i * 0.01, setup: { course: ask.course, laps: Number(ask.laps), catch_up: true, more: ask.botanical ? '{"botanical":true}' : "" } });
            riders.push(rider);
            ends.push(() => rider.close());
            code = await rider.inside;
        }
    }
    const flat = ask.browser === "webkit";
    const browser = await (flat ? webkit : chromium).launch(flat ? { headless: !ask.headed } : { channel: "chromium", headless: !ask.headed, args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
    ends.push(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 874, height: 402 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    page.on("pageerror", e => console.log("page:", String(e.stack ?? e).slice(0, 800)));
    page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log("console:", m.text().slice(0, 600)); });
    if (!flat && Number(ask.slow) > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(ask.slow) });
    const news = [], hear = kind => new Promise((yes, no) => {
        const look = () => { const one = news.find(n => n[kind] || n.error); if (!one) return false; one.error ? no(new Error(one.error)) : yes(one[kind]); return true; };
        if (look()) return;
        const timer = setTimeout(() => no(new Error("never heard " + kind)), 400000), before = heard;
        heard = said => { before(said); if (look()) { clearTimeout(timer); heard = before; } };
    });
    heard = said => news.push(said);
    if (ask.trace) { await browser.startTracing(page, { path: ask.trace, categories: ["devtools.timeline", "v8", "disabled-by-default-v8.gc", "disabled-by-default-v8.cpu_profiler", "gpu", "blink.user_timing"] }); ends.push(() => browser.stopTracing()); }
    const plan = { alone: ask.alone, cold: ask.cold, course: ask.course, dark: ask.dark, botanical: ask.botanical, seconds: Number(ask.seconds), laps: Number(ask.laps), rounds: Number(ask.rounds), each: Number(ask.each) };
    const began = Date.now();
    await page.goto(site.base + "/play/zest-coast/?plan=" + encodeURIComponent(JSON.stringify(plan)) + (link ? "&server=127.0.0.1:" + link.port + "#" + code : ""));
    console.log("about", JSON.stringify(await hear("about")), "after", Date.now() - began, "ms");
    for (const rider of riders) rider.room.say("ready", { on: true });
    await hear("go");
    console.log("racing after", Date.now() - began, "ms");
    const from = Date.now(), at = s => wait(Math.max(0, from + s * 1000 - Date.now()));
    const todo = ask.stall.split(",").filter(Boolean).map(async one => { const [way, start, long] = one.split(":"); await at(Number(start)); link.hold(way); await wait(Number(long) * 1000); link.let(way); });
    if (ask.cut) todo.push(at(Number(ask.cut)).then(() => link.cut()));
    if (ask.shots) todo.push((async () => { for (let i = 0; i < Number(ask.seconds) / 5; i++) { await at(i * 5 + 1); await page.screenshot({ path: ask.shots + "/phone-" + i + ".png" }).catch(() => {}); } })());
    const told = await hear("told");
    await Promise.allSettled(todo);
    const { pauses, report, rounds, ...rest } = told;
    console.log(JSON.stringify(rest));
    for (const round of rounds) console.log("  ", JSON.stringify(round));
    for (const pause of pauses) console.log("  ", JSON.stringify(pause));
    if (report) console.log(report);
    if (ask.out) await writeFile(ask.out, JSON.stringify(told, null, 1));
} catch (error) { console.log(String(error.stack ?? error)); process.exitCode = 1; } finally { await stop(); }
// What the riders still had to say would keep this open for half a minute.
process.exit();
