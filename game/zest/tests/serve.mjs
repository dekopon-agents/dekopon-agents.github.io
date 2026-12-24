// Serves _site and swaps the page's game for the posable build. For local tools only.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";
import { inlineWorker } from "../../../scripts/inline-worker.mjs";
import { oneThree } from "../../../scripts/one-three.mjs";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".glb": "model/gltf-binary", ".woff2": "font/woff2", ".json": "application/json" };

/** Start the game by itself, with its handle on window.game. */
const wire = (body, options) => body
    .replace("await start({ canvas, progress });", "document.body.classList.add('playing'); window.game = await start({ canvas, ..." + JSON.stringify(options) + " }).catch(e => { window.failed = [e?.type, e?.message, e?.stack, String(e)].join(' | '); });")
    .replace("play.onclick = async", "setTimeout(() => play.click()); play.onclick = async");

/** self: serve the dressed page to any browser, with no help from Playwright: { entry, options, heard }. heard gets what the page posts back. */
export async function serve({ quality = "high", webgl = false, self = null } = {}) {
    const server = createServer(async (request, response) => {
        const { pathname } = new URL(request.url, "http://x");
        if (self && request.method === "POST") {
            let text = "";
            for await (const part of request) text += part;
            response.end();
            return self.heard(JSON.parse(text));
        }
        if (self && pathname === "/assets/zest/main.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(bundle.text);
        if (self && pathname === "/play/zest-coast/") return response.writeHead(200, { "content-type": "text/html" }).end(wire(await readFile("_site/play/zest-coast/index.html", "utf8"), { webgl, quality, ...self.options }));
        let file = path.join("_site", decodeURIComponent(pathname));
        if (!path.extname(file)) file = path.join(file, "index.html");
        try {
            const body = await readFile(file);
            response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
            response.end(body);
        } catch { response.writeHead(404); response.end(); }
    }).listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const { outputFiles: [bundle] } = await build({ entryPoints: [self?.entry ?? "game/zest/tests/stage.js"], bundle: true, write: false, format: "esm", target: "es2022", plugins: [oneThree, inlineWorker] });
    /** app: with menus and saves; otherwise just the scene. */
    async function dress(page, { app = false } = {}) {
        const options = { bare: !app, manual: true, webgl, quality };
        // Straight from disk: a busy machine can run out of ports.
        await page.route(url => url.port === String(server.address().port), async route => {
            const { pathname } = new URL(route.request().url());
            try { await route.fulfill({ path: path.join("_site", decodeURIComponent(pathname)), contentType: types[path.extname(pathname)] }); } catch { await route.fulfill({ status: 404 }); }
        });
        await page.route("**/play/zest-coast/", async route => route.fulfill({ contentType: "text/html", body: wire(await readFile("_site/play/zest-coast/index.html", "utf8"), options) }));
        await page.route("**/assets/zest/main.js*", route => route.fulfill({ contentType: "text/javascript", body: bundle.text }));
    }
    return { base: "http://127.0.0.1:" + server.address().port, close: () => server.close(), dress };
}
