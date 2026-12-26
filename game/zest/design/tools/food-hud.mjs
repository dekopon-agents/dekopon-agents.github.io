// Everything the food fight says on the screen, in five sizes. Needs the food fight and a built _site.
//   node game/zest/design/tools/food-hud.mjs <out folder>
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
const { serve } = await import(process.cwd() + "/game/zest/tests/serve.mjs");
const [, , out] = process.argv; await mkdir(out, { recursive: true });
const { base, close, dress } = await serve({ quality: "high" });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist", "--mute-audio"] });
const T = { hasTouch: true, isMobile: true }, SIZES = { desk: { viewport: { width: 1280, height: 720 } }, land: { viewport: { width: 844, height: 390 }, ...T }, small: { viewport: { width: 667, height: 375 }, ...T }, port: { viewport: { width: 390, height: 844 }, ...T }, swap: { viewport: { width: 844, height: 390 }, ...T, reducedMotion: "reduce" } };
try { for (const [name, how] of Object.entries(SIZES)) {
  const page = await (await browser.newContext(how)).newPage();
  page.on("pageerror", e => console.log(name, String(e.stack ?? e).slice(0, 900)));
  page.on("console", m => { if (m.type() === "error") console.log(name, m.text().slice(0, 500)); });
  await dress(page, { app: true }); page.setDefaultTimeout(180000);
  await page.goto(base + "/play/zest-coast/"); await page.waitForFunction(() => window.game?.app || window.failed);
  await page.evaluate(async name => {
    const { game } = window, { app } = game; app.save.data.seen = { drive: true, opening: true, buoys: true, tricks: true, boost: true, thumbs: true, hop: true }; if (name === "swap") app.save.data.settings.swapped = true; app.panel.replaceChildren();
    await app.race("sunny-side-up", "tour"); game.autopilot = window.pilot(game.race);
    window.run = async n => { for (let i = 0; i < n; i++) game.update(1 / 60); game.render(); app.tick(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); game.render(); };
    await window.run(300);
  }, name);
  const shot = async (id, setup, n, wait = 350) => { await page.evaluate(async ({ setup, n }) => { const { game } = window, { race } = game; new Function("race", "items", "me", "foe", setup)(race, race.items, race.player, race.racers.find(r => r !== race.player)); await window.run(n); }, { setup, n }); await page.waitForTimeout(wait); await page.evaluate(() => window.run(0)); await page.screenshot({ path: out + "/" + name + "-" + id + ".png" }); };
  await shot("1hold", "me.food.held = 3; race.emit('crate', me, { item: 'banana', crate: 0, x: me.craft.x, z: me.craft.z });", 20);
  await shot("2fruit", "me.food.safe = 0; me.food.held = 1; items.hit(me, { kind: 2, from: foe.food.slot, id: 3 }, 1, 0);", 12);
  await shot("3warn", "me.food.held = 0; const t = items.put(foe.food.slot, { kind: 6, id: 9, born: items.tick, x: foe.craft.x, z: foe.craft.z, dx: me.food.slot / 2, dz: 0, span: 200, lift: 4 }); race.emit('throw', foe, { item: 'reamer', thing: t });", 110);
  await shot("4hop", "", 62, 0);
  await shot("5net", "me.food.safe = 0; me.food.held = 6; items.hit(me, { kind: 4, from: foe.food.slot, id: 5 }, 1, 0);", 14);
  await shot("6block", "me.food.safe = 0; me.shield = 9; me.craft.netted = 0; items.hit(me, { kind: 5, from: foe.food.slot, id: 6 }, 1, 0);", 14);
  await shot("7got", "race.emit('hit', foe, { item: 'mine', by: me, own: false, id: 2, blocked: false, x: foe.craft.x, y: 0, z: foe.craft.z });", 12);
  await page.close();
} } finally { await browser.close(); close(); }
