import i18next from "i18next";
import { en } from "./en/index.ts";

/**
 * The translation layer of the website and the game client: i18next, with the texts of each language in
 * `common/src/i18n/<language>/`. A language is a folder that has the same keys as `en/` (Translation), added to
 * LOCALES. The apps read texts with react-i18next's useTranslation, or `i18next.t` outside React; the game's own
 * texts (buildings, units, technologies) go through the functions of lang.ts.
 */

/** A language's texts: the same keys as English, any string in each */
export type Translation<T = typeof en> = { [K in keyof T]: T[K] extends string ? string : Translation<T[K]> };

/** The languages there are texts for, the first the fallback */
export const LOCALES = { en } satisfies Record<string, Translation>;

export type Locale = keyof typeof LOCALES;

export const DEFAULT_LOCALE: Locale = "en";

/** The namespaces: the game's texts, the client's and the website's */
export const NAMESPACES = ["game", "client", "web"] as const;

declare module "i18next" {
    interface CustomTypeOptions {
        defaultNS: "client";
        resources: typeof en;
    }
}

/**
 * @returns the language to show, from the browser's preferred ones (`navigator.languages`): the first there are
 * texts for, by its full tag (`pt-BR`) or its language (`pt`), else English
 */
export function pickLocale(preferred: readonly string[]): Locale {
    const locales = Object.keys(LOCALES) as Locale[];
    for (const tag of preferred) {
        const lower = tag.toLowerCase();
        const found = locales.find((l) => l.toLowerCase() === lower) ?? locales.find((l) => l === lower.split("-")[0]);
        if (found) return found;
    }
    return DEFAULT_LOCALE;
}

// Ready on import, in English, so that any text read before an app picks the language is still a text. The
// resources are bundled: init is synchronous.
if (!i18next.isInitialized) {
    void i18next.init({
        resources: LOCALES,
        lng: DEFAULT_LOCALE,
        fallbackLng: DEFAULT_LOCALE,
        supportedLngs: Object.keys(LOCALES),
        ns: NAMESPACES,
        defaultNS: "client",
        // React escapes what it renders; the texts are no HTML
        interpolation: { escapeValue: false },
        initAsync: false,
        returnNull: false,
    });
}

/** Show the texts in the language, one of LOCALES */
export function setLocale(locale: Locale): void {
    void i18next.changeLanguage(locale);
}
