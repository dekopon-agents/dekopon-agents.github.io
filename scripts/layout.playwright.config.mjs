import { defineConfig } from "@playwright/test";

const port = process.env.LAYOUT_PORT ?? "8315";

export default defineConfig({
    testDir: "./layout-tests",
    outputDir: "../_site-tests/layout",
    use: {
        baseURL: "http://127.0.0.1:" + port,
        reducedMotion: "reduce",
    },
    webServer: {
        command: "python3 -m http.server " + port + " --bind 127.0.0.1 --directory ../_site",
        cwd: ".",
        url: "http://127.0.0.1:" + port + "/",
        stdout: "ignore",
        stderr: "ignore",
    },
});
