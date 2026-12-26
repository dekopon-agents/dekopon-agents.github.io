// What is drawn in one frame of a race, by name, most often first.
//   node game/zest/design/tools/calls.mjs <course> [quality]
import { chromium } from "@playwright/test";
import { serve } from "../../tests/serve.mjs";
const s = await serve({ quality: process.argv[3] ?? "high" });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", e => console.log(String(e.stack ?? e).slice(0,600)));
await s.dress(page);
await page.goto(s.base + "/play/zest-coast/");
await page.waitForFunction(() => window.game || window.failed);
console.log(await page.evaluate(async id => {
  const { game } = window; await game.start(id, { mode: "tour" }); game.autopilot = window.pilot(game.race);
  for (let t = 0; t < 9; t += 1/60) game.update(1/60);
  const { renderer } = game.stage, tally = {}; const old = renderer.backend.draw.bind(renderer.backend);
  renderer.backend.draw = (ro, info) => {
    const { object, material, camera } = ro; const names = []; for (let o = object; o && o.parent; o = o.parent) if (o.name) names.push(o.name);
    const cam = camera.isOrthographicCamera ? "shadow" : camera.layers.mask === 1 ? "before" : "main";
    const kind = (ro.context?.textures?.length ?? 0) + (ro.context?.depthTexture ? "d" : "");
    const key = cam + kind + " " + (names.slice(0, 2).join("<") || object.type) + " | " + (material.name || material.type) + (object.count > 1 ? " x" + object.count : "");
    tally[key] = (tally[key] ?? 0) + 1; old(ro, info);
  };
  game.render();
  const total = Object.values(tally).reduce((a, b) => a + b, 0);
  return total + "\n" + Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 150).map(([k, v]) => v + "  " + k).join("\n");
}, process.argv[2] ?? "sunny-side-up"));
await browser.close(); s.close();
