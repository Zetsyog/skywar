/** What a session's browser is, read from its User-Agent: the name of the browser and of its system */
export interface BrowserName {
    browser: string | null;
    system: string | null;
}

// Most specific first: Edge and Opera say Chrome too, Chrome says Safari
const BROWSERS: [RegExp, string][] = [
    [/Edg(e|A|iOS)?\//, "Edge"],
    [/OPR\/|Opera/, "Opera"],
    [/Firefox\/|FxiOS/, "Firefox"],
    [/Chrome\/|CriOS/, "Chrome"],
    [/Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
    [/Android/, "Android"],
    [/iPhone|iPad|iPod/, "iOS"],
    [/Windows/, "Windows"],
    [/Mac OS X|Macintosh/, "macOS"],
    [/CrOS/, "ChromeOS"],
    [/Linux/, "Linux"],
];

/** @returns the browser and system of a User-Agent, each null when it is not a known one */
export function browserName(userAgent: string): BrowserName {
    const find = (table: [RegExp, string][]) => table.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null;
    return { browser: find(BROWSERS), system: find(SYSTEMS) };
}
