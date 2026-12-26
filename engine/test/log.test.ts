import { afterEach, describe, expect, it } from "vitest";
import { getLogger, type Logger, setLogSink } from "../src/log.ts";

afterEach(() => {
    setLogSink(() => ({ debug: () => undefined, info: () => undefined, warn: () => undefined }));
});

/** A sink that writes "<module> <level> <format> <args>" lines to the array */
function recordingSink(lines: string[]) {
    return (moduleName: string): Logger => {
        const write =
            (level: string) =>
            (format: string, ...args: unknown[]) =>
                lines.push([moduleName, level, format, ...args.map(String)].join(" "));
        return { debug: write("debug"), info: write("info"), warn: write("warn") };
    };
}

describe("the engine's logger", () => {
    it("is silent until the host sets a sink", () => {
        expect(() => {
            getLogger("quiet").info("nothing %d", 1);
        }).not.toThrow();
    });

    it("sends each level to the sink set after the logger was taken", () => {
        const logger = getLogger("travel");
        const lines: string[] = [];
        setLogSink(recordingSink(lines));
        logger.debug("travel %d", 3);
        logger.info("start");
        logger.warn("late %s", "x");
        expect(lines).toEqual(["travel debug travel %d 3", "travel info start", "travel warn late %s x"]);
    });

    it("makes one logger per module and sink", () => {
        const made: string[] = [];
        setLogSink((name) => {
            made.push(name);
            return { debug: () => undefined, info: () => undefined, warn: () => undefined };
        });
        getLogger("a").info("1");
        getLogger("a").info("2");
        getLogger("b").info("3");
        expect(made).toEqual(["a", "b"]);
    });
});
