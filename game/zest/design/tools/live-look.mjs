// One course on the live page, by day or after dark: node game/zest/design/tools/live-look.mjs "Cedar Cove" [dark]
import { chromium } from "@playwright/test";
const [, , name, dark] = process.argv, out = "_site-tests/live/live-" + name.toLowerCase().replaceAll(" ", "-") + (dark ? "-dark" : "") + ".png";
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), bad = [];
page.on("console", m => { if (m.type() === "error") bad.push(m.text()); }); page.on("pageerror", e => bad.push(String(e)));
await page.goto("https://dekopon-agents.github.io/play/zest-coast/"); await page.click("#start");
const free = page.getByRole("button", { name: "Free Ride" });
for (let i = 0; i < 60 && !await free.isVisible().catch(() => false); i++) { await page.waitForTimeout(1000); if (i % 4 === 3) await page.keyboard.press("Escape"); }
await free.click(); await page.waitForTimeout(800);
if (dark) await page.getByText("After dark").first().click();
console.log((await page.getByRole("button").allInnerTexts()).join(" | ").replaceAll("\n", ", "));
await page.getByRole("button", { name: new RegExp("^" + name) }).click(); await page.waitForTimeout(9000);
await page.keyboard.down("w"); await page.waitForTimeout(5000); await page.screenshot({ path: out });
console.log("errors", JSON.stringify(bad)); await browser.close();
