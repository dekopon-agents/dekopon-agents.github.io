import { test, expect } from "@playwright/test";
import { build } from "esbuild";
import { oneThree } from "../../../scripts/one-three.mjs";

test.setTimeout(300000);

test("the sea is drawn over the ground that is there on a grid of any size, and a picture may hold fewer than three cards", async ({ page }) => {
    const { outputFiles } = await build({
        stdin: {
            resolveDir: import.meta.dirname, contents: `
                import * as THREE from "three/webgpu";
                import { Fn, float, normalize, uv, vec3, vec4 } from "three/tsl";
                import { View } from "../render/view.js";
                import { World } from "../sim/world.js";
                const round = [[0, -80], [60, -40], [60, 40], [0, 80], [-60, 40], [-60, -40]], size = 24, span = 180;
                const map = (cells, x) => ({ id: "grid-" + cells, route: round, buoys: [0, 1, 2, 3, 4, 5].map(i => ({ s: 30 + i * 60, color: i % 2 ? "red" : "yellow" })), waves: {}, land: { size: 200, cells, deep: 8, islands: [{ x, z: 20, rx: 24, rz: 14, height: 3 }] } });
                window.look = async () => {
                    const view = await new View(document.createElement("canvas"), { webgl: true, quality: "low" }).load(), { renderer } = view.stage, seen = {};
                    const target = new THREE.RenderTarget(size, size, { type: THREE.FloatType, depthBuffer: false }), material = new THREE.MeshBasicNodeMaterial(), quad = new THREE.QuadMesh(material);
                    const read = async () => { renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(null); return renderer.readRenderTargetPixelsAsync(target, 0, 0, size, size); };
                    material.fragmentNode = vec4(view.nodes.depth(uv().sub(0.5).mul(span)), 0, 0, 1);
                    for (const [cells, x] of [[512, 30], [128, -30], [700, 0], [512, 10]]) {
                        const world = new World(map(cells, x));
                        await view.enter(world, { stocked: false });
                        const pixels = await read();
                        let worst = 0;
                        for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) worst = Math.max(worst, Math.abs(pixels[(row * size + col) * 4] - world.terrain.depth(((col + 0.5) / size - 0.5) * span, (0.5 - (row + 0.5) / size) * span)));
                        seen[cells + "@" + x] = worst;
                    }
                    // Two cards, red far off and green in front of its foot, seen from the horizon up to 0.4.
                    const { backdrop } = view.sky, paint = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255, 255, 0, 0, 255]), 1, 2);
                    paint.needsUpdate = true;
                    const cards = [{ round: 2, high: 0.3 }, { round: 2, high: 0.05 }], quadMaterial = new THREE.MeshBasicNodeMaterial();
                    quadMaterial.fragmentNode = Fn(() => backdrop.toward(normalize(vec3(0.3, uv().y.mul(0.4), 1)), float(0)))();
                    quad.material = quadMaterial;
                    const strip = async (cards, picture) => { backdrop.apply({ cards }, picture); const pixels = await read(); return [1, 4, 12, 22].map(up => [...pixels.slice((size - 1 - up) * size * 4, (size - 1 - up) * size * 4 + 4)].map(v => Math.round(v))); };
                    seen.two = await strip(cards, paint);
                    return seen;
                };`
        },
        bundle: true, write: false, format: "iife", plugins: [oneThree]
    });
    await page.goto("/play/zest-coast/");
    await page.addScriptTag({ content: outputFiles[0].text });
    const { two, ...grids } = await page.evaluate(() => window.look());
    // The picture of the bed is a little smoother than the bed. That of another map is metres out.
    for (const [grid, worst] of Object.entries(grids)) expect.soft(worst, grid).toBeLessThan(0.3);
    expect(two).toEqual([[0, 1, 0, 1], [1, 0, 0, 1], [1, 0, 0, 1], [0, 0, 0, 0]]);
});
