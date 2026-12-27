import i18next from "i18next";
import { setI18n } from "react-i18next";
import { pickLocale, setLocale } from "@skywar/common";

// react-i18next's hooks read the instance @skywar/common set up, in English until the language is picked
setI18n(i18next);

/** Show the site in the browser's language, if there are texts for it */
export function showBrowserLanguage(): void {
    const locale = pickLocale(navigator.languages);
    setLocale(locale);
    document.documentElement.lang = locale;
}

/** @returns the date and time in the language shown: "27 Dec 2026, 14:05" */
export function formatDateTime(iso: string): string {
    return new Intl.DateTimeFormat(i18next.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** @returns the date in the language shown: "27 Dec 2026" */
export function formatDate(iso: string): string {
    return new Intl.DateTimeFormat(i18next.language, { dateStyle: "medium" }).format(new Date(iso));
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** @returns how long ago the time was, in the language shown: "this minute", "5 min. ago", "3 hr. ago", "2 days ago" */
export function formatAge(iso: string, now = Date.now()): string {
    const format = new Intl.RelativeTimeFormat(i18next.language, { numeric: "auto", style: "short" });
    const ms = Math.max(0, now - Date.parse(iso));
    if (ms < HOUR_MS) return format.format(-Math.floor(ms / MINUTE_MS), "minute");
    if (ms < DAY_MS) return format.format(-Math.floor(ms / HOUR_MS), "hour");
    return format.format(-Math.floor(ms / DAY_MS), "day");
}
