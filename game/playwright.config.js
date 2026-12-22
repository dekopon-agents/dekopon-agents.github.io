import { defineConfig } from "@playwright/test";

export default defineConfig({
    testDir: ".",
    testMatch: "**/tests/*.spec.js",
    outputDir: "../_site-tests",
    workers: 1,
    timeout: 120000,
    use: { actionTimeout: 5000, baseURL: "http://127.0.0.1:8314" },
    webServer: {
        command: "python3 -m http.server 8314 --bind 127.0.0.1 --directory ../_site",
        cwd: ".",
        url: "http://127.0.0.1:8314/play/",
        stdout: "ignore",
        stderr: "ignore",
    }
});
