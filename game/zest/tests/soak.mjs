// What does the whole game cost while somebody plays it? By hand only; it needs a real GPU and a built _site.
//   node game/zest/tests/soak.mjs sunny-side-up,sunset-zest [--browser chromium|firefox] [--quality high] [--seconds 6] [--states title,race,eight,food,pause,wardrobe,results,churn]
//     [--without occlusion,water] [--set ratio=1.5,wake=512] [--sweep occlusion,bloom,water] [--pair larder] [--repeat 3] [--size 1728x1117x2] [--headless] [--webgl] [--dark] [--show] [--botanical] [--riders 8] [--out file.json]
// loop: the game's own animation loop, with the frames it really drew. full: fixed moments drawn back to back at full GPU clock, which is the
// number to compare between builds. GPU time comes from timestamps; where the browser has none, wall is the time from submitting to finishing.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { serve } from "./serve.mjs";

const { values: ask, positionals: [courses = "sunny-side-up"] } = parseArgs({ allowPositionals: true, options: {
    browser: { type: "string", default: "chromium" }, quality: { type: "string", default: "high" }, seconds: { type: "string", default: "6" }, states: { type: "string", default: "title,race,pause,wardrobe,results" },
    without: { type: "string", default: "" }, pair: { type: "string", default: "" }, set: { type: "string", default: "" }, sweep: { type: "string" }, repeat: { type: "string", default: "1" }, size: { type: "string", default: "1728x1117x2" },
    points: { type: "string", default: "2,8,16,26,38" }, frames: { type: "string", default: "18" }, headless: { type: "boolean", default: false }, webgl: { type: "boolean", default: false }, dark: { type: "boolean", default: false }, show: { type: "boolean", default: false }, botanical: { type: "boolean", default: false }, riders: { type: "string", default: "0" }, out: { type: "string" }
} });
const list = text => text.split(",").filter(Boolean), [width, height, ratio] = ask.size.split("x").map(Number);
let heard = () => {};
const { base, close } = await serve({ quality: ask.quality, webgl: ask.webgl, self: { entry: "game/zest/tests/soak-page.js", options: { manual: false }, heard: news => heard(news) } });

/** Opens an address in a browser of its own and returns how to shut it. */
const OPEN = {
    async chromium(url) {
        const browser = await chromium.launch({ channel: "chromium", headless: ask.headless, args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--disable-dawn-features=timestamp_quantization", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ratio });
        page.on("pageerror", e => console.log(String(e.stack ?? e)));
        page.on("console", m => { if (m.type() === "error") console.log(m.text().slice(0, 600)); });
        await page.goto(url);
        return () => browser.close();
    },
    async firefox(url) {
        const profile = await mkdtemp(path.join(tmpdir(), "zest-soak-"));
        const prefs = { "browser.shell.checkDefaultBrowser": false, "browser.aboutwelcome.enabled": false, "browser.preonboarding.enabled": false, "termsofuse.bypassNotification": true, "datareporting.policy.dataSubmissionEnabled": false, "app.update.disabledForTesting": true, "browser.sessionstore.resume_from_crash": false,
            "privacy.reduceTimerPrecision": false, "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0, "media.volume_scale": "0.0", "layout.css.devPixelsPerPx": String(ratio) };
        await writeFile(path.join(profile, "user.js"), Object.entries(prefs).map(([key, value]) => "user_pref(" + JSON.stringify(key) + ", " + JSON.stringify(value) + ");").join("\n"));
        const app = spawn("/Applications/Firefox.app/Contents/MacOS/firefox", ["-no-remote", "-profile", profile, ...(ask.headless ? ["-headless"] : []), "-width", "1500", "-height", "950", url], { stdio: "ignore" });
        const gone = new Promise(done => app.once("exit", done));
        return async () => { app.kill(); await gone; await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
    }
};

/** Whatever is open, closed: also when somebody stops us half way. */
let open = null;
async function shut() {
    const close = await open?.catch(() => null);
    open = null;
    await close?.();
}
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.once(signal, () => shut().finally(() => process.exit(code)));

async function run(course, without) {
    const set = Object.fromEntries(list(ask.set).map(pair => { const [key, value] = pair.split("="); return [key, JSON.parse(value)]; }));
    const plan = { course, states: list(ask.states), seconds: Number(ask.seconds), points: list(ask.points).map(Number), frames: Number(ask.frames), without, pair: ask.pair, set, quality: ask.quality, dark: ask.dark, show: ask.show, botanical: ask.botanical, riders: Number(ask.riders), size: [width, height] };
    const result = { course, browser: ask.browser, without, set, states: {} };
    try {
        await new Promise((done, fail) => {
            let timer;
            const patience = () => { clearTimeout(timer); timer = setTimeout(() => fail(new Error("nothing heard for four minutes")), 240000); };
            patience();
            heard = news => {
                patience();
                if (news.about) Object.assign(result, news.about);
                if (news.state) { const { state, ...rest } = news; result.states[state] = rest; print(result, state); }
                if (news.error) { clearTimeout(timer); fail(new Error(news.error)); }
                if (news.done) { clearTimeout(timer); done(); }
            };
            open = OPEN[ask.browser](base + "/play/zest-coast/#" + encodeURIComponent(JSON.stringify(plan)));
            open.catch(fail);
        });
    } finally { await shut(); }
    return result;
}

function print({ course, browser, gpu, without, states }, state) {
    const { loop, full, weighed, seen, laps } = states[state];
    if (laps) return console.log(course, browser + "/" + gpu, "churn  geometries/textures/targets/programs/texture MB/buffer MB", laps.join("  "));
    console.log([course, browser + "/" + gpu, state, without.length ? "without " + without.join("+") : "", seen === "visible" ? "" : seen].filter(Boolean).join("  "));
    if (loop) console.log("  loop", JSON.stringify(loop));
    console.log("  full", JSON.stringify(full));
    if (weighed?.length) console.log("  with and without " + ask.pair, JSON.stringify(weighed));
}

const results = [], cases = ask.sweep ? [[], ...list(ask.sweep).map(name => name.split("+"))] : [list(ask.without)];
try {
    for (let i = 0; i < Number(ask.repeat); i++) for (const course of list(courses)) for (const without of cases) {
        results.push(await run(course, without));
        if (ask.out) await writeFile(ask.out, JSON.stringify(results, null, 1));
    }
} finally { close(); }
