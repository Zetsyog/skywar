import i18next from "i18next";
import { describe, expect, it } from "vitest";
import { LOCALES, pickLocale, setLocale } from "../src/index.ts";

/** @returns every key of a nested texts object, with the path to it */
function keysOf(texts: object, prefix = ""): string[] {
    return Object.entries(texts).flatMap(([key, value]) =>
        typeof value === "string" ? [prefix + key] : keysOf(value as object, `${prefix}${key}.`),
    );
}

describe("i18n", () => {
    it("is ready on import, in English", () => {
        expect(i18next.isInitialized).toBe(true);
        expect(i18next.language).toBe("en");
        expect(i18next.t("capacityWithNumber", { ns: "game", name: "Bomber", n: 3 })).toBe("Bomber(3)");
    });

    it("gives every language the keys of English, no more, no less", () => {
        const english = keysOf(LOCALES.en).sort();
        for (const [locale, texts] of Object.entries(LOCALES)) {
            expect(keysOf(texts).sort(), locale).toEqual(english);
        }
    });

    it("names the same placeholders in every language", () => {
        const placeholders = (text: string) => [...text.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
        const english = new Map(keysOf(LOCALES.en).map((k) => [k, k]));
        for (const locale of Object.keys(LOCALES)) {
            for (const key of english.keys()) {
                const [ns, ...rest] = key.split(".");
                const at = (lng: string) => String(i18next.getResource(lng, ns ?? "", rest.join(".")));
                expect(placeholders(at(locale)), `${locale} ${key}`).toEqual(placeholders(at("en")));
            }
        }
    });

    it("picks the first preferred language there are texts for, else English", () => {
        expect(pickLocale(["en-GB", "fr"])).toBe("en");
        expect(pickLocale(["xx", "EN"])).toBe("en");
        expect(pickLocale(["xx"])).toBe("en");
        expect(pickLocale([])).toBe("en");
    });

    it("switches the language", () => {
        setLocale("en");
        expect(i18next.language).toBe("en");
    });
});
