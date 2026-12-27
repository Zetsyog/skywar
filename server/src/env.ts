/**
 * Reading the environment: an empty variable is an unset one, and a wrong value throws an error that names the
 * variable. Shared by the configuration and the logger, which cannot import the configuration (it needs a database).
 */
export function env(name: string): string | undefined {
    const raw = process.env[name];
    return raw === undefined || raw === "" ? undefined : raw;
}

export function envNumber(name: string, fallback: number): number {
    const raw = env(name);
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (Number.isNaN(value)) throw new Error(`Environment variable ${name} must be a number, got "${raw}"`);
    return value;
}

export function envBool(name: string, fallback: boolean): boolean {
    const raw = env(name);
    if (raw === undefined) return fallback;
    return raw === "1" || raw.toLowerCase() === "true";
}

/** @throws Error when the variable is set to none of the values */
export function envChoice<T extends string>(name: string, values: readonly T[], fallback: T): T {
    const raw = env(name);
    if (raw === undefined) return fallback;
    if (!(values as readonly string[]).includes(raw)) {
        throw new Error(`Environment variable ${name} must be one of ${values.join(", ")}, got "${raw}"`);
    }
    return raw as T;
}

/** The winston levels LOG_LEVEL takes */
export const LOG_LEVELS = ["error", "warn", "info", "http", "verbose", "debug", "silly"] as const;

/** How the server logs: read by the logger on load, and checked again with the rest of the configuration */
export function logEnv() {
    const isProduction = process.env.NODE_ENV === "production";
    return {
        level: envChoice("LOG_LEVEL", LOG_LEVELS, isProduction ? "info" : "debug"),
        /** Write skywar.log too; off where the logs are kept from stdout (Docker, systemd) */
        file: envBool("LOG_FILE", true),
        dir: env("LOG_DIR") ?? "logs",
    };
}
