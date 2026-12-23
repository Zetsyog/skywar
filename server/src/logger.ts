import winston from "winston";

/**
 * Root logger. Configured on first import, so every module that calls
 * getLogger() gets the same transports regardless of import order.
 *
 * Use printf-style formats: logger.debug("built %s at (%d, %d)", type, x, y).
 * Extra arguments without a matching % placeholder are dropped.
 */
const root = winston.createLogger({
    level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "debug"),
    format: winston.format.combine(winston.format.timestamp(), winston.format.splat()),
    transports: [
        new winston.transports.Console({
            silent: process.env.VITEST !== undefined,
            format: winston.format.combine(
                winston.format.colorize({ all: true }),
                winston.format.printf(
                    ({ level, message, timestamp, moduleName }) =>
                        `${timestamp} - ${moduleName} - ${level} - ${message}`,
                ),
            ),
        }),
    ],
});

if (process.env.VITEST === undefined) {
    root.add(
        new winston.transports.File({
            dirname: process.env.LOG_DIR ?? "logs",
            filename: "skywar.log",
            format: winston.format.printf(
                ({ level, message, timestamp, moduleName }) => `${timestamp} - ${moduleName} - ${level} - ${message}`,
            ),
        }),
    );
}

export function getLogger(moduleName: string): winston.Logger {
    return root.child({ moduleName });
}
