import { build } from "esbuild";
import { copyFile, cp, mkdir, watch } from "node:fs/promises";
import { spawn } from "node:child_process";

const output = "_site/assets/game";
const font = "node_modules/@fontsource/press-start-2p";
async function compile() {
    await mkdir(output, { recursive: true });
    await Promise.all([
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
