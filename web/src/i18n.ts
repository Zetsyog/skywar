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
