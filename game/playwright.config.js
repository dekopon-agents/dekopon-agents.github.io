import { defineConfig } from "@playwright/test";

/** Two checkouts can test at once, each on a port of its own. */
const port = process.env.PLAY_PORT ?? "8314";

export default defineConfig({
    testDir: ".",
    testMatch: "**/tests/*.spec.js",
    outputDir: "../_site-tests",
    workers: 1,
    timeout: 120000,
    use: { actionTimeout: 5000, baseURL: "http://127.0.0.1:" + port },
    webServer: {
        command: "python3 -m http.server " + port + " --bind 127.0.0.1 --directory ../_site",
        cwd: ".",
        url: "http://127.0.0.1:" + port + "/play/",
        stdout: "ignore",
        stderr: "ignore",
    }
});
