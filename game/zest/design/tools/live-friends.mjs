// Two browsers on the live page and the live server: a race, a switch of course in the middle, and the next race.
//   node game/zest/design/tools/live-friends.mjs      pictures go to _site-tests/live
import { chromium } from "@playwright/test";
const shots = "_site-tests/live/";
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
const bad = [], heard = { a: [], b: [] };
const come = async (id, url) => {
    const page = await (await browser.newContext({ viewport: { width: 960, height: 540 }, reducedMotion: "reduce" })).newPage();
    page.on("console", m => { if (m.type() === "error") bad.push(id + " " + m.text()); });
    page.on("pageerror", e => bad.push(id + " " + e));
    page.on("websocket", ws => {
        ws.on("framereceived", f => { if (typeof f.payload === "string" && f.payload.includes('"t":"room"')) heard[id].push({ at: Date.now(), ...JSON.parse(f.payload) }); });
        ws.on("framesent", f => { if (typeof f.payload === "string" && /"t":"(switch|item)"/.test(f.payload)) heard[id].push({ at: Date.now(), sent: f.payload }); });
        ws.on("close", () => heard[id].push({ at: Date.now(), closed: true }));
    });
    await page.goto(url); await page.click("#start"); return page;
};
const button = (page, name) => page.getByRole("button", { name });
const until = async (what, check, ms = 90000) => { const end = Date.now() + ms; while (Date.now() < end) { const got = await check(); if (got) return got; await new Promise(r => setTimeout(r, 100)); } throw new Error("never: " + what); };
const last = id => heard[id].filter(m => m.t).at(-1);
let a, b;
try {
    a = await come("a", "https://dekopon-agents.github.io/play/zest-coast/");
    await until("title", async () => { if (await button(a, /friends/i).first().isVisible().catch(() => false)) return true; await a.keyboard.press("Escape"); await a.waitForTimeout(1200); });
    await button(a, /friends/i).first().click();
    await a.getByLabel("Your name").fill("Pip");
    await a.waitForTimeout(500);
    await button(a, "Go").click();
    await until("room", () => last("a")); const code = await until("code", () => new URL(a.url()).hash);
    b = await come("b", "https://dekopon-agents.github.io/play/zest-coast/" + code);
    await until("name", async () => { if (await b.getByLabel("Your name").isVisible().catch(() => false)) return true; await b.keyboard.press("Escape"); await b.waitForTimeout(1200); });
    await b.getByLabel("Your name").fill("Mel"); await button(b, "Join").click();
    await until("two riders", () => last("a").players.length === 2);
    await until("loaded", () => last("a").players.every(p => p.loaded));
    await button(b, "Ready").click(); await button(a, "Ready").click();
    const first = await until("race", () => last("b").phase === "race" && last("b").race);
    console.log("race", first.race, first.course, "server knows more:", typeof last("a").setup.more);
    await a.waitForTimeout(6000); await a.keyboard.down("w"); await b.keyboard.down("w"); await a.waitForTimeout(6000);
    await b.screenshot({ path: shots + "live-friends-1.png" }); await a.keyboard.up("w");
    await a.keyboard.press("Escape"); await button(a, "Change course").click(); await a.waitForTimeout(1500); await a.screenshot({ path: shots + "live-friends-2.png" });
    const tap = Date.now(); await button(a, /^Sunset Zest/).click();
    const next = await until("next race", () => last("b").phase === "race" && last("b").race.race !== first.race && last("b"));
    console.log("switched to", next.race.course, "race", next.race.race, "ms from tap to next race:", next.at - tap, "called off:", heard.b.some(m => m.phase === "loading" && m.race === null), "points", next.players.map(p => p.points));
    await b.waitForTimeout(1200); await b.screenshot({ path: shots + "live-friends-3.png" });
    await a.waitForTimeout(6000); await a.keyboard.down("w"); await a.waitForTimeout(4000); await a.screenshot({ path: shots + "live-friends-4.png" });
    console.log("still in:", !heard.a.some(m => m.closed) && !heard.b.some(m => m.closed));
} catch (e) { console.log(String(e)); for (const [n, p] of [["a", a], ["b", b]]) if (p) { await p.screenshot({ path: shots + "live-friends-fail-" + n + ".png" }); console.log(n, (await p.getByRole("button").allInnerTexts()).join(" | ").slice(0, 500)); } }
console.log("errors", JSON.stringify(bad)); await browser.close();
