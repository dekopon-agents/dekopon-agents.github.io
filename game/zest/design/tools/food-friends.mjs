// Many real browsers in one race over a bad line: everybody throws everything, and afterwards all compare notes.
//   node game/zest/design/tools/food-friends.mjs <riders> <course> <server port> <out folder> [phone] [clean] [stalls]
// Needs the food fight, a built _site, and zest-coast-server running with ORIGINS=http://localhost
import { chromium } from "@playwright/test";
import { createServer, connect } from "node:net";
import { mkdir } from "node:fs/promises";
const { serve } = await import(process.cwd() + "/game/zest/tests/serve.mjs");
const [, , many = "2", course = "sunny-side-up", port = "18080", out = ".", ...flags] = process.argv, count = Number(many), clean = flags.includes("clean");
await mkdir(out, { recursive: true });
// The bad line: 40 to 160 ms each way, a stall of up to 0.7 s now and then, and every rider cut off once.
const cuts = [], stalls = flags.includes("stalls"), until0 = Array(count).fill(0);
const lines = Array.from({ length: count }, (_, who) => createServer(near => {
    const far = connect(Number(port), "127.0.0.1"), n = cuts.length;
    cuts.push(() => { near.destroy(); far.destroy(); });
    for (const [from, to] of [[near, far], [far, near]]) {
        let last = 0;
        from.on("data", data => {
            const wait = clean ? 0 : 40 + Math.random() * 60 + (Math.random() < 0.01 ? 300 + Math.random() * 400 : 0), at = Math.max(last, Date.now() + wait, until0[who]);
            last = at;
            setTimeout(() => { if (!to.destroyed) to.write(data); }, at - Date.now());
        });
        from.on("close", () => setTimeout(() => to.destroy(), 200));
        from.on("error", () => {});
    }
}).listen(0));
await new Promise(r => setTimeout(r, 300));
const { base, close } = await serve({ quality: flags.includes("phone") ? "medium" : "low", self: { entry: "game/zest/tests/stage.js", options: { manual: false }, heard() {} } });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--mute-audio", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"] });
const pages = [], names = ["Pip", "Mel", "Berry", "Limey", "Nana", "Grape", "Peach", "Kiwi"], bad = [];
const until = async (what, check, ms = 240000) => { const end = Date.now() + ms; while (Date.now() < end) { const got = await check().catch(() => null); if (got) return got; await new Promise(r => setTimeout(r, 150)); } throw new Error("never: " + what); };
try {
    let hash = "";
    for (let i = 0; i < count; i++) {
        const page = await (await browser.newContext(flags.includes("phone") ? { viewport: i % 4 === 3 ? { width: 390, height: 844 } : i % 4 === 2 ? { width: 667, height: 375 } : { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 640, height: 400 } })).newPage();
        pages.push(page);
        page.on("console", m => { if (m.type() === "error" && !/WebSocket|ERR_/.test(m.text())) bad.push(names[i] + " " + m.text().slice(0, 300)); });
        page.on("pageerror", e => bad.push(names[i] + " " + String(e.stack ?? e).slice(0, 500)));
        await page.goto(base.replace("127.0.0.1", "localhost") + "/play/zest-coast/?server=localhost:" + lines[i].address().port + hash);
        await until("game", () => page.evaluate(() => { if (window.failed) throw new Error(window.failed); return Boolean(window.game?.app); }));
        await until("name", async () => { if (await page.getByLabel("Your name").isVisible()) return true; const b = page.getByRole("button", { name: /friends/i }).first(); if (!hash && await b.isVisible()) await b.click(); else await page.keyboard.press("Escape"); await page.waitForTimeout(700); return false; });
        await page.getByLabel("Your name").fill(names[i]);
        await page.getByRole("button", { name: hash ? "Join" : "Go", exact: true }).click();
        hash ||= await until("code", () => page.evaluate(() => /^#[A-Z2-9]{6}$/i.test(location.hash) && location.hash));
        if (!i) { await until("setup", () => page.evaluate(() => window.game.app.friends?.room?.state)); await page.evaluate(({ course, stalled }) => { const { room } = window.game.app.friends; room.say("setup", { ...room.state.setup, course, laps: stalled ? 2 : 1 }); }, { course, stalled: stalls }); await page.screenshot({ path: out + "/room.png" }); }
        await until("in", () => page.evaluate(() => window.game.app.friends.room.in));
    }
    await until("loaded", () => pages[0].evaluate(n => { const s = window.game.app.friends.room.state; return s.players.length === n && s.players.every(p => p.loaded); }, count));
    for (const page of pages) await page.getByRole("button", { name: "Ready", exact: true }).click();
    await until("race", async () => (await Promise.all(pages.map(p => p.evaluate(() => Boolean(window.game.race?.friends && window.game.race.items && window.game.app.friends.room.state.phase === "race"))))).every(Boolean));
    for (const [i, page] of pages.entries()) await page.evaluate(({ i }) => {
        const { game } = window, { race } = game, { items } = race, pilot = window.pilot(race, {}, i + 3);
        setInterval(() => { const r = game.app.friends?.room?.state?.race; if (r) window.notes.race = JSON.stringify(r.riders.map(({ seat, finish, place, points }) => ({ seat, finish, place, points }))); }, 50);
        window.notes = { hits: [], throws: 0, thrown: {}, used: {}, crates: 0, frames: 0 };
        // What a screen knows, acted out or not, and when it learned it.
        window.notes.known = {}; window.notes.away = []; window.notes.slow = 0;
        const told = items.suffered.bind(items);
        items.suffered = (racer, s, at) => { told(racer, s, at); window.notes.known[[racer.food.slot, s.from, s.kind, s.id, s.blocked].join(":")] ??= race.tick - at; };
        let lastTick = race.tick, gone = null;
        setInterval(() => {
            const lost = !game.app.friends?.room?.in;
            if (lost && gone === null) gone = race.tick; if (!lost && gone !== null) { window.notes.away.push([gone, race.tick]); gone = null; }
            window.notes.slow = Math.max(window.notes.slow, race.tick - lastTick); lastTick = race.tick;
        }, 50);
        const emit = race.emit.bind(race);
        race.emit = (type, racer, data) => {
            if (type === "hit") { const { from, id, kind, blocked, tick } = racer.food.struck; window.notes.hits.push([racer.food.slot, from, kind, id, blocked, racer === race.player, tick]); }
            if (type === "throw") { if (racer === race.player) window.notes.throws++; else window.notes.thrown[data.item] = (window.notes.thrown[data.item] ?? 0) + 1; }
            if (type === "use" && racer === race.player) window.notes.used[data.item] = (window.notes.used[data.item] ?? 0) + 1;
            return emit(type, racer, data);
        };
        // What the crates give goes round, so that everybody gets everything.
        let turn = i, empty = 0, held = 0; items.pick = () => 1 + turn++ % 6;
        game.autopilot = { steer: (...more) => {
            const me = race.player, { food } = me, act = pilot.steer(...more), gaps = race.racers.filter(r => r !== me && r.finish === null).map(r => me.travelled - r.travelled);
            empty = food.held || food.using ? 0 : empty + 1; held = food.held ? held + 1 : 0;
            // Crates are out of a pilot's way, so he gets something every two seconds all the same.
            if (empty > 120 && race.time > 3) food.held = items.pick(me);
            // They wait for each other, or there would be nobody to throw at.
            const ahead = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
            return { ...act, boost: act.boost && ahead < 0, throttle: ahead > 10 ? 0.45 : act.throttle, item: held > 50 && held % 20 < 3 };
        } };
    }, { i });
    const start = Date.now(); let shots = 0;
    if (stalls) { const at = (s, what) => setTimeout(what, s * 1000), freeze = (n, ms) => pages[n].evaluate(ms => { const end = performance.now() + ms; while (performance.now() < end); }, ms).catch(() => {});
        at(12, () => { until0[0] = Date.now() + 3000; }); at(20, () => { until0[1] = Date.now() + 20000; }); at(46, () => freeze(2, 3000)); at(56, () => freeze(0, 20000)); }
    else if (!clean) cuts.forEach((cut, n) => setTimeout(cut, 22000 + n * 3500));
    await until("everybody home", async () => {
        if (shots < 12 && Date.now() - start > 9000 + shots * 5000) { await pages[shots % count].screenshot({ path: out + "/race-" + shots + ".png" }); shots++; }
        return (await pages[0].evaluate(() => { const { state } = window.game.app.friends.room; return !state.race || state.race.over; }));
    });
    await new Promise(r => setTimeout(r, 2500));
    const told = await Promise.all(pages.map(p => p.evaluate(() => { const { room } = window.game.app.friends, s = room.state; return { seat: room.seat, notes: window.notes, last: window.notes.race + JSON.stringify(s.players.map(p => p.points)), keys: Object.keys(s) }; })));
    await pages[0].screenshot({ path: out + "/after.png" });
    const key = h => h.slice(0, 5).join(":"), truth = new Set(told.flatMap(t => t.notes.hits.filter(h => h[5]).map(key)));
    const when = new Map(told.flatMap(t => t.notes.hits.filter(h => h[5]).map(h => [key(h), h[6]]))), of = Object.fromEntries(told.map((t, i) => [t.notes.hits.find(h => h[5])?.[0] ?? "x" + i, t]));
    for (const t of told) console.log("seat", t.seat, "offline (ticks)", JSON.stringify(t.notes.away), "longest gap between looks, ticks", t.notes.slow, "never knew", JSON.stringify([...truth].filter(k => !(k in t.notes.known) && !t.notes.hits.some(h => h[5] && key(h) === k)).map(k => k + "@" + when.get(k) + " victim offline " + JSON.stringify(of[k.split(":")[0]]?.notes.away))), "learned latest after ticks", Math.max(0, ...Object.values(t.notes.known)));
    const kinds = {}; for (const k of truth) { const kind = k.split(":")[2]; kinds[kind] = (kinds[kind] ?? 0) + 1; }
    console.log("riders", count, course, clean ? "clean line" : "bad line", "| hits judged by whoever was hit:", truth.size, JSON.stringify(kinds));
    for (const t of told) { const mine = new Set(t.notes.hits.map(key)); console.log("seat", t.seat, "knows", mine.size, "missing", JSON.stringify([...truth].filter(k => !mine.has(k))), "extra", JSON.stringify([...mine].filter(k => !truth.has(k))), "used", JSON.stringify(t.notes.used), "saw thrown", JSON.stringify(t.notes.thrown)); }
    const near = told.flatMap(t => { const own = t.notes.hits.filter(h => h[5]).map(h => h[6]).sort((a, b) => a - b); return own.slice(1).map((v, i) => v - own[i]); });
    console.log("shortest time between two hits on one rider, seconds:", near.length ? (Math.min(...near) / 60).toFixed(2) : "none");
    console.log("results the same everywhere:", new Set(told.map(t => t.last)).size === 1, told[0].last?.slice(0, 700), told[0].keys.join());
} catch (e) { console.log(String(e.stack ?? e)); for (const [i, p] of pages.entries()) await p.screenshot({ path: out + "/fail-" + i + ".png" }).catch(() => {}); }
finally { console.log("errors", JSON.stringify(bad)); await browser.close(); close(); for (const line of lines) line.close(); for (const cut of cuts) cut(); }
process.exit(0);
