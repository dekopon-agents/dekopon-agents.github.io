// How long from picking another course until it can be raced, and does the picture ever freeze? By hand only; it needs a real GPU and a built _site.
//   node game/zest/tests/switch.mjs [sunny-side-up,cedar-cove,sandbox-shoals,sunny-side-up,cedar-cove] [--quality high] [--webgl] [--dark] [--headed] [--times 30] [--out file.json]
// --times goes round the courses until it has switched that often, and then says what the second and the last switch left in memory. Files come from this machine, so nothing waits for a download. The first course is only the start; each one after it is a switch.
import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { serve } from "./serve.mjs";

const { values: ask, positionals: [courses = "sunny-side-up,cedar-cove,sandbox-shoals,sunny-side-up,cedar-cove"] } = parseArgs({ allowPositionals: true, options: {
    quality: { type: "string", default: "high" }, webgl: { type: "boolean", default: false }, dark: { type: "boolean", default: false }, headed: { type: "boolean", default: false }, times: { type: "string" }, out: { type: "string" }
} });
const list = courses.split(","), route = ask.times ? Array.from({ length: Number(ask.times) + 1 }, (_, i) => list[i % list.length]) : list;
let heard = () => {};
const { base, close } = await serve({ quality: ask.quality, webgl: ask.webgl, self: { entry: "game/zest/tests/switch-page.js", options: { manual: false }, heard: news => heard(news) } });
const browser = await chromium.launch({ channel: "chromium", headless: !ask.headed, args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const stop = async code => { await browser.close(); close(); if (code) process.exit(code); };
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.once(signal, () => stop(code));
try {
    const page = await browser.newPage({ viewport: { width: 1728, height: 1117 }, deviceScaleFactor: 2 });
    page.on("pageerror", e => console.log(String(e.stack ?? e)));
    page.on("console", m => { if (m.type() === "error") console.log(m.text().slice(0, 600)); });
    const switches = [], done = new Promise((yes, no) => {
        const wait = () => setTimeout(() => no(new Error("nothing heard for five minutes")), 300000);
        let timer = wait();
        heard = news => {
            if (news.error) { clearTimeout(timer); return no(new Error(news.error)); }
            if (news.done) { clearTimeout(timer); return yes(); }
            clearTimeout(timer);
            timer = wait();
            switches.push(news);
            console.log(JSON.stringify(news));
        };
    });
    await page.goto(base + "/play/zest-coast/#" + encodeURIComponent(JSON.stringify({ courses: route, dark: ask.dark })));
    await done;
    // Files stay once they are loaded, so the first time round adds to memory. After that each course should leave what it left before.
    if (ask.times) {
        console.log("switch 2: " + JSON.stringify(switches[1].live) + "\nswitch " + ask.times + ": " + JSON.stringify(switches.at(-1).live));
        for (const course of new Set(list)) console.log(course.padEnd(16) + ["geometries", "textures", "bufferMB", "textureMB"].map(what => what + " " + switches.filter(s => s.course === course).map(s => s.live[what]).join(" ")).join("  "));
    }
    if (ask.out) await writeFile(ask.out, JSON.stringify(switches, null, 1));
} finally { await stop(); }
