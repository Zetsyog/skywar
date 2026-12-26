/**
 * The engine's logging, with no dependency: each module gets a logger by name, and the host decides where the lines
 * go with setLogSink. Until it does, nothing is logged (so the tests stay quiet).
 *
 * Use printf-style formats: logger.debug("built %s at (%d, %d)", type, x, y).
 */
export interface Logger {
    debug(format: string, ...args: unknown[]): void;
    info(format: string, ...args: unknown[]): void;
    warn(format: string, ...args: unknown[]): void;
}

/** Makes the logger of a module, from its name */
export type LogSink = (moduleName: string) => Logger;

const silent: Logger = { debug: () => undefined, info: () => undefined, warn: () => undefined };

let sink: LogSink = () => silent;
/** The loggers made by the current sink, by module name */
let made = new Map<string, Logger>();

/** Send the engine's log lines to the sink; the modules' loggers follow it at their next line */
export function setLogSink(next: LogSink) {
    sink = next;
    made = new Map();
}

function resolve(moduleName: string): Logger {
    let logger = made.get(moduleName);
    if (!logger) {
        logger = sink(moduleName);
        made.set(moduleName, logger);
    }
    return logger;
}

/**
 * @returns the logger of a module. It finds the sink at each line, so a module may take it at import time,
 * before the host sets the sink.
 */
export function getLogger(moduleName: string): Logger {
    return {
        debug: (format, ...args) => {
            resolve(moduleName).debug(format, ...args);
        },
        info: (format, ...args) => {
            resolve(moduleName).info(format, ...args);
        },
        warn: (format, ...args) => {
            resolve(moduleName).warn(format, ...args);
        },
    };
}
