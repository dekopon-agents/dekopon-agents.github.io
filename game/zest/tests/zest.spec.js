import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { oneThree } from "../../../scripts/one-three.mjs";

test.beforeEach(async ({ page, baseURL }) => {
    page.errors = [];
    page.on("pageerror", error => page.errors.push(String(error)));
    page.on("console", message => { if (message.type() === "error") page.errors.push(message.text()); });
    page.on("request", request => {
        if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL + "/")) page.errors.push(request.url());
    });
    page.on("response", response => { if (response.status() >= 400) page.errors.push(response.url()); });
});
test.afterEach(async ({ page }) => expect(page.errors).toEqual([]));

test("the page loads the game on demand and draws it with WebGL2", async ({ page }) => {
    // CI has no GPU: take the light path and step time by hand.
    await page.route("**/play/zest-coast/", async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace("await start({ canvas });", 'window.game = await start({ canvas, webgl: true, quality: "low", manual: true });');
        await route.fulfill({ response, body });
    });
    const loaded = [];
    page.on("request", request => { if (request.url().includes("/assets/zest/")) loaded.push(request.url()); });
    await page.goto("/play/zest-coast/");
    await expect(page.locator("#start")).toBeVisible();
    expect(loaded.filter(url => /\.(js|glb|webp)$/.test(url))).toEqual([]);
    await page.click("#start");
    await page.waitForFunction(() => window.game, null, { timeout: 90000 });
    const drawn = await page.evaluate(() => {
        for (let i = 0; i < 3; i++) window.game.update(1 / 60);
        window.game.render();
        const { renderer } = window.game.stage;
        return { webgl: renderer.backend.isWebGLBackend, triangles: renderer.info.render.triangles };
    });
    expect(drawn.webgl).toBe(true);
    expect(drawn.triangles).toBeGreaterThan(10000);
});

test("the sea the craft rides is the sea on screen", async ({ page }) => {
    const { outputFiles } = await build({
        stdin: {
            resolveDir: import.meta.dirname, contents: `
                import * as THREE from "three/webgpu";
                import { uv, vec2, vec4 } from "three/tsl";
                import { SeaNodes } from "../render/water.js";
                import { Sea } from "../sim/waves.js";
                window.compare = async () => {
                    const renderer = new THREE.WebGPURenderer({ forceWebGL: true });
                    await renderer.init();
                    const waves = {
                        swells: [{ toward: 20, length: 26, height: 1.4, sharp: 1.8 }, { toward: -35, length: 13, height: 0.6, sharp: 1.6 }, { toward: 75, length: 7, height: 0.2 }],
                        roller: { x: 5, z: -3, toward: 200, height: 3, width: 50, crest: 4, every: 20, speed: 6 }
                    };
                    const sea = new Sea(waves), nodes = new SeaNodes();
                    nodes.load(sea.waves);
                    const t = 9.3, span = 60, size = 24;
                    nodes.update(sea, t);
                    const material = new THREE.MeshBasicNodeMaterial();
                    material.fragmentNode = vec4(nodes.surface(uv().sub(0.5).mul(span)).xyz, 1);
                    const target = new THREE.RenderTarget(size, size, { type: THREE.FloatType, depthBuffer: false });
                    renderer.setRenderTarget(target);
                    new THREE.QuadMesh(material).render(renderer);
                    const pixels = await renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size);
                    let worst = 0, tallest = 0;
                    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
                        const x = ((col + 0.5) / size - 0.5) * span, z = (0.5 - (row + 0.5) / size) * span;
                        const h = sea.height(x, z, t);
                        const i = (row * size + col) * 4;
                        tallest = Math.max(tallest, h);
                        worst = Math.max(worst, Math.min(Math.abs(h - pixels[i]), 99));
                    }
                    return { worst, tallest };
                };`
        },
        bundle: true, write: false, format: "iife", plugins: [oneThree]
    });
    await page.goto("/play/zest-coast/");
    await page.addScriptTag({ content: outputFiles[0].text });
    const { worst, tallest } = await page.evaluate(() => window.compare());
    expect(tallest).toBeGreaterThan(2);
    expect(worst).toBeLessThan(0.02);
});
