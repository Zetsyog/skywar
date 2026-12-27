/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- winston types its transports as
   interfaces with a `new` signature, so their instances do not look constructed by the TransportStream class */
import winston from "winston";
import { logEnv } from "./env.ts";

const isTest = process.env.VITEST !== undefined;
const settings = logEnv();
/** Colours for a terminal only: not in a file, docker logs or the journal */
const colours = process.stdout.isTTY;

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
    level: settings.level,
    format: winston.format.combine(winston.format.timestamp(), winston.format.splat()),
    transports: [
        new winston.transports.Console({
            silent: isTest,
            format: colours ? winston.format.combine(winston.format.colorize({ all: true }), line) : line,
        }),
    ],
});

if (!isTest && settings.file) {
    root.add(new winston.transports.File({ dirname: settings.dir, filename: "skywar.log", format: line }));
}

export function getLogger(moduleName: string): winston.Logger {
    return root.child({ moduleName });
}
