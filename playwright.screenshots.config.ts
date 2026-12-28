import { defineConfig } from "@playwright/test";
import e2e from "./playwright.config.ts";

/** `npm run screenshots`: the pictures of docs/screenshots, taken on the servers of the end-to-end tests */
export default defineConfig({
    testDir: "tools/screenshots",
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 120_000,
    reporter: "list",
    outputDir: "test-results/screenshots",
    // The size of the original's frame: the game with nothing around it
    use: {
        ...e2e.use,
        browserName: "chromium",
        viewport: { width: 990, height: 650 },
    },
    webServer: e2e.webServer,
});
