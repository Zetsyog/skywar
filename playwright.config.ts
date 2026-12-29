import { defineConfig, devices } from "@playwright/test";

/** Ports used only by the end-to-end tests, so they can run next to `npm run dev` */
const SERVER_PORT = 3100;
/** The website, through which the tests open everything, the game at /play/ included, as players do */
const WEB_PORT = 5180;
const CLIENT_PORT = 5181;
/** A PostgreSQL of their own, made anew at each run (tools/postgres/db.sh run) */
const POSTGRES_PORT = 5434;
/** The specs that need technologies still in the research queue */
const RESEARCH_QUEUE_SPECS = ["research.spec.ts", "preferences.spec.ts"];

export default defineConfig({
    testDir: "e2e",
    // The specs share one game on one server, and the order changes its state
    fullyParallel: false,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: 0,
    // A CI machine has no GPU: with the game open in three browsers, one takes over 5 s, the default, to draw
    expect: { timeout: 15_000 },
    reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
    use: {
        baseURL: `http://localhost:${WEB_PORT}`,
        trace: "retain-on-failure",
    },
    projects: [
        // First, in the order of this list: the game's ticks go on during the run, and on a slow machine every
        // technology is researched before the last specs
        { name: "research queue", testMatch: RESEARCH_QUEUE_SPECS, use: { ...devices["Desktop Chrome"] } },
        { name: "chromium", testIgnore: RESEARCH_QUEUE_SPECS, use: { ...devices["Desktop Chrome"] } },
    ],
    webServer: [
        {
            command: "rm -rf .postgres-e2e && bash tools/postgres/db.sh run",
            port: POSTGRES_PORT,
            env: { SKYWAR_PG_DIR: ".postgres-e2e", SKYWAR_PG_PORT: String(POSTGRES_PORT) },
            reuseExistingServer: false,
        },
        {
            command: "npx tsx --conditions=source src/index.ts",
            cwd: "server",
            url: `http://localhost:${SERVER_PORT}/health`,
            env: {
                PORT: String(SERVER_PORT),
                DATABASE_URL: `postgres://skywar@localhost:${POSTGRES_PORT}/skywar`,
                PUBLIC_URL: `http://localhost:${WEB_PORT}`,
                DEV_SEED: "1",
                TICK_DURATION: "1",
                GAME_SEED: "e2e",
                LOG_LEVEL: "warn",
                LOG_DIR: "../test-results/logs",
                // The admin of e2e/admin.spec.ts
                ADMIN_ACCOUNTS: "dev:root",
            },
            reuseExistingServer: false,
        },
        {
            command: "npx vite",
            cwd: "client",
            url: `http://localhost:${CLIENT_PORT}/play/`,
            env: { SKYWAR_CLIENT_PORT: String(CLIENT_PORT), SKYWAR_API_TARGET: `http://localhost:${SERVER_PORT}` },
            reuseExistingServer: false,
        },
        {
            command: "npx vite",
            cwd: "web",
            url: `http://localhost:${WEB_PORT}`,
            env: {
                SKYWAR_WEB_PORT: String(WEB_PORT),
                SKYWAR_API_TARGET: `http://localhost:${SERVER_PORT}`,
                SKYWAR_PLAY_TARGET: `http://localhost:${CLIENT_PORT}`,
            },
            reuseExistingServer: false,
        },
    ],
});
