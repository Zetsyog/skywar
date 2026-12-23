/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- winston types its transports as
   interfaces with a `new` signature, so their instances do not look constructed by the TransportStream class */
import winston from "winston";

const isTest = process.env.VITEST !== undefined;

/** One log line: "<timestamp> - <module> - <level> - <message>" */
const line = winston.format.printf(
    ({ level, message, timestamp, moduleName }) =>
        `${String(timestamp)} - ${String(moduleName)} - ${level} - ${String(message)}`,
);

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
            silent: isTest,
            format: winston.format.combine(winston.format.colorize({ all: true }), line),
        }),
    ],
});

if (!isTest) {
    root.add(
        new winston.transports.File({ dirname: process.env.LOG_DIR ?? "logs", filename: "skywar.log", format: line }),
    );
}

export function getLogger(moduleName: string): winston.Logger {
    return root.child({ moduleName });
}
