/**
 * Server configuration read from the environment.
 * Every value has a default so the server starts without a .env file.
 */
function envNumber(name: string, fallback: number): number {
    const raw = process.env[name];
    if (raw === undefined || raw === "") return fallback;
    const value = Number(raw);
    if (Number.isNaN(value)) throw new Error(`Environment variable ${name} must be a number, got "${raw}"`);
    return value;
}

function envBool(name: string, fallback: boolean): boolean {
    const raw = process.env[name];
    if (raw === undefined || raw === "") return fallback;
    return raw === "1" || raw.toLowerCase() === "true";
}

const isProduction = process.env.NODE_ENV === "production";

export const serverConfig = {
    isProduction,
    port: envNumber("PORT", 3000),
    /** Allowed CORS origin. Unset means same-origin only (dev goes through the Vite proxy). */
    clientOrigin: process.env.CLIENT_ORIGIN,
    /** Seed a playable dev game: fake players, a starting fleet and lots of resources */
    devSeed: envBool("DEV_SEED", !isProduction),
    tickDuration: envNumber("TICK_DURATION", isProduction ? 60 : 5),
    timeFactor: envNumber("TIME_FACTOR", isProduction ? 1 : 0.01),
    seed: process.env.GAME_SEED ?? "skywardabest",
    /** Players a game waits for before it starts */
    playersMax: envNumber("PLAYERS_MAX", 5),
    logDir: process.env.LOG_DIR ?? "logs",
    /**
     * PostgreSQL to keep the games in (`postgres://…`): they are saved as they change and restored on start.
     * Unset, the games live in memory only and a restart loses them.
     */
    databaseUrl: process.env.DATABASE_URL === "" ? undefined : process.env.DATABASE_URL,
    /** A game that changed is saved at most this often, in seconds */
    saveInterval: envNumber("SAVE_INTERVAL", 60),
} as const;
