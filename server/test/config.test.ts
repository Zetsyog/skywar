import { afterEach, describe, expect, it, vi } from "vitest";

/** serverConfig is read from the environment once, when its module loads */
async function loadConfig(env: Record<string, string | undefined>) {
    vi.resetModules();
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    return (await import("../src/config.ts")).serverConfig;
}

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("server config", () => {
    it("uses fast dev defaults outside production", async () => {
        const config = await loadConfig({ NODE_ENV: "development", TICK_DURATION: "", DEV_SEED: undefined });
        expect(config).toMatchObject({ isProduction: false, devSeed: true, tickDuration: 5, timeFactor: 0.01 });
    });

    it("uses real-time defaults in production", async () => {
        const config = await loadConfig({ NODE_ENV: "production", TICK_DURATION: "", DEV_SEED: undefined });
        expect(config).toMatchObject({ isProduction: true, devSeed: false, tickDuration: 60, timeFactor: 1 });
    });

    it("reads numbers and booleans from the environment", async () => {
        const config = await loadConfig({ PORT: "8080", DEV_SEED: "true", TIME_FACTOR: "0.5", GAME_SEED: "abc" });
        expect(config).toMatchObject({ port: 8080, devSeed: true, timeFactor: 0.5, seed: "abc" });
    });

    it("treats anything but 1 and true as false", async () => {
        expect((await loadConfig({ DEV_SEED: "yes" })).devSeed).toBe(false);
        expect((await loadConfig({ DEV_SEED: "TRUE" })).devSeed).toBe(true);
    });

    it("refuses a number variable that is not a number", async () => {
        await expect(loadConfig({ PORT: "eighty" })).rejects.toThrow('PORT must be a number, got "eighty"');
    });
});
