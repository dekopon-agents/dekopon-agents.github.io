import { build } from "esbuild";
import { oneThree } from "./one-three.mjs";
import { copyFile, cp, mkdir, watch } from "node:fs/promises";
import { spawn } from "node:child_process";

const output = "_site/assets/game";
const zest = "_site/assets/zest";

const font = "node_modules/@fontsource/press-start-2p";
async function compile() {
    await mkdir(output, { recursive: true });
    await mkdir(zest, { recursive: true });
    await Promise.all([
        build({ entryPoints: ["game/zest/main.js"], bundle: true, minify: true, splitting: true, format: "esm", target: "es2022",
            plugins: [oneThree], outdir: zest, chunkNames: "chunk-[hash]" }),
        cp("game/zest/assets", zest, { recursive: true }),
        copyFile("game/zest/zest.css", zest + "/zest.css"),
        copyFile("node_modules/three/LICENSE", zest + "/three-license.txt"),
        copyFile("node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff2", zest + "/fredoka.woff2"),
        copyFile("node_modules/@fontsource/fredoka/LICENSE", zest + "/fredoka-license.txt"),
        copyFile("node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2", zest + "/lilita.woff2"),
        copyFile("node_modules/@fontsource/lilita-one/LICENSE", zest + "/lilita-license.txt"),
        build({ entryPoints: ["game/main.js"], bundle: true, minify: true,
            format: "esm", target: "es2022", outfile: output + "/play.js" }),
        cp("game/art", output, { recursive: true }),
        copyFile("game/play.css", output + "/play.css"),
        copyFile(font + "/files/press-start-2p-latin-400-normal.woff2", output + "/arcade.woff2"),
        copyFile(font + "/LICENSE", output + "/font-license.txt"),
        copyFile("node_modules/phaser/LICENSE.md", output + "/phaser-license.txt")
    ]);
}

await compile();
if (process.argv.includes("--watch")) {
    const server = spawn(process.execPath, ["node_modules/@11ty/eleventy/cmd.cjs", "--serve"], { stdio: "inherit" });
    server.on("exit", code => process.exit(code ?? 0));
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
    for await (const event of watch("game", { recursive: true })) {
        try {
            await compile();
            console.log("Rebuilt game after", event.filename);
        } catch (error) {
            console.error(error);
        }
    }
}
