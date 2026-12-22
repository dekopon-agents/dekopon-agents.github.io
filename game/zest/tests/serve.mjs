// Serves _site and swaps the page's game for the posable build. For local tools only.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { oneThree } from "../../../scripts/one-three.mjs";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".glb": "model/gltf-binary", ".woff2": "font/woff2", ".json": "application/json" };

export async function serve({ quality = "high", webgl = false } = {}) {
    const server = createServer(async (request, response) => {
        let file = path.join("_site", decodeURIComponent(new URL(request.url, "http://x").pathname));
        if (!path.extname(file)) file = path.join(file, "index.html");
        try {
            const body = await readFile(file);
            response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
            response.end(body);
        } catch { response.writeHead(404); response.end(); }
    }).listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const { outputFiles: [bundle] } = await build({ entryPoints: ["game/zest/tests/stage.js"], bundle: true, write: false, format: "esm", target: "es2022", plugins: [oneThree] });
    /** app: with menus and saves; otherwise just the scene. */
    async function dress(page, { app = false } = {}) {
        const options = JSON.stringify({ bare: !app, manual: true, webgl, quality });
        await page.route("**/play/zest-coast/", async route => {
            const reply = await route.fetch();
            const body = (await reply.text())
                .replace("await start({ canvas, progress });", "document.body.classList.add('playing'); window.game = await start({ canvas, ..." + options + " }).catch(e => { window.failed = [e?.type, e?.message, e?.stack, String(e)].join(' | '); });")
                .replace("play.onclick = async", "setTimeout(() => play.click()); play.onclick = async");
            await route.fulfill({ response: reply, body });
        });
        await page.route("**/assets/zest/main.js", route => route.fulfill({ contentType: "text/javascript", body: bundle.text }));
    }
    return { base: "http://127.0.0.1:" + server.address().port, close: () => server.close(), dress };
}
