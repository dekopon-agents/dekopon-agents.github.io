// Render the game at a concept image's framing: node game/zest/tests/shots.mjs <shot,shot> <output folder> [webgl] [low|medium] [dark]
// Shots that say `into` are the pictures the menus show: they are also written to assets/.
// Needs a real GPU, so CI never runs it. TWEAK='{"fov":30}' overrides numbers in a pose.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { serve } from "./serve.mjs";
import { SHOTS } from "./shot-list.mjs";

/** Shrink the frame into assets/. cut shots are taken on black and on grey, and the difference is what shows through. */
async function keep(page, { into, size, cut, fine = 0.88 }) {
    const frames = [await page.screenshot()];
    if (cut) {
        await page.evaluate(async () => { const { game } = window; window.poses.plain(game, "#767676"); game.render(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); game.render(); });
        frames.push(await page.screenshot());
    }
    const data = await page.evaluate(async ({ frames, size: [width, height], fine }) => {
        const layers = await Promise.all(frames.map(async frame => {
            const picture = await createImageBitmap(await (await fetch("data:image/png;base64," + frame)).blob());
            const context = new OffscreenCanvas(width, height).getContext("2d");
            context.imageSmoothingQuality = "high";
            context.drawImage(picture, 0, 0, width, height);
            return { context, pixels: context.getImageData(0, 0, width, height) };
        }));
        const [{ context, pixels }, over] = layers;
        if (over) {
            const { data: dark } = pixels, { data: light } = over.pixels, room = light[0] - dark[0];
            for (let i = 0; i < dark.length; i += 4) {
                const through = Math.max(0, Math.min(1, (light[i] + light[i + 1] + light[i + 2] - dark[i] - dark[i + 1] - dark[i + 2]) / 3 / room)), solid = Math.max(0, Math.min(1, ((1 - through) - 0.16) / 0.8)); // the glow round bright things stays out
                for (let k = 0; k < 3; k++) dark[i + k] = solid ? dark[i + k] / solid : 0;
                dark[i + 3] = solid < 0.06 ? 0 : solid * 255;
            }
            context.putImageData(pixels, 0, 0);
        }
        const bytes = new Uint8Array(await (await context.canvas.convertToBlob({ type: "image/webp", quality: fine })).arrayBuffer());
        let text = "";
        for (const byte of bytes) text += String.fromCharCode(byte);
        return btoa(text);
    }, { frames: frames.map(frame => frame.toString("base64")), size, fine });
    await writeFile(path.join(import.meta.dirname, "../assets", into), Buffer.from(data, "base64"));
}

const [, , names = "", out = "_site-tests/shots", ...flags] = process.argv;
await mkdir(out, { recursive: true });
const { base, close, dress } = await serve({ webgl: flags.includes("webgl"), quality: flags.find(f => ["low", "medium"].includes(f)) ?? "high" });
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-webgpu", "--use-angle=metal", "--ignore-gpu-blocklist"] });
for (const name of names.split(",")) {
    const shot = SHOTS[name];
    const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height }, deviceScaleFactor: shot.phone ? 2 : 1, hasTouch: Boolean(shot.phone), isMobile: Boolean(shot.phone) });
    page.on("console", m => { if (["error", "warning"].includes(m.type())) console.log(name, m.type(), m.text().slice(0, 1200)); });
    page.on("pageerror", e => console.log(name, "pageerror", e.name, e.message, String(e.stack ?? "").slice(0, 1500)));
    page.on("response", r => { if (r.status() >= 400) console.log(name, r.status(), r.url()); });
    await dress(page, shot);
    await page.addInitScript(tweak => { window.tweak = tweak; }, JSON.parse(process.env.TWEAK ?? "{}"));
    page.setDefaultTimeout(120000); await page.goto(base + "/play/zest-coast/");
    await page.waitForFunction(() => window.game || window.failed, null, { timeout: 180000 });
    const failed = await page.evaluate(() => window.failed);
    if (failed) { console.log(name, "failed to start:", failed); await page.close(); continue; }
    try {
        const info = await page.evaluate(async ([source, dark]) => {
            const { game } = window;
            game.manual = true;
            game.dark = dark;
            if (game.app) game.app.save.data.settings.dark = dark;
            await new Function("game", "return (" + source + ")(game)")(game);
            game.render();
            const { renderer } = game.stage, { render } = renderer.info;
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            for (const move of document.getAnimations()) try { move.finish(); } catch { /* endless ones stay */ }
            game.render();
            return { gpu: renderer.backend.isWebGPUBackend ? "webgpu" : "webgl2", calls: render.drawCalls ?? render.calls, triangles: render.triangles };
        }, [shot.setup.toString(), flags.includes("dark")]);
        await page.screenshot({ path: path.join(out, name + ".png"), omitBackground: Boolean(shot.clear) });
        if (shot.into) await keep(page, shot);
        console.log(name, JSON.stringify(info));
    } catch (error) { console.log(name, "failed:", String(error).slice(0, 1500)); }
    await page.close();
}
await browser.close();
close();
