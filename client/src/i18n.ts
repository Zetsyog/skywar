import i18next from "i18next";
import { setI18n } from "react-i18next";
import { pickLocale, setLocale } from "@skywar/common";

// react-i18next's hooks read the instance @skywar/common set up, in English until the language is picked
setI18n(i18next);

/** The client's texts outside React (the hooks take useTranslation): `t("help.screen.map.title")` */
export const t = i18next.getFixedT(null, "client");

/** Show the client in the browser's language, if there are texts for it */
export function showBrowserLanguage(): void {
    const locale = pickLocale(navigator.languages);
    setLocale(locale);
    document.documentElement.lang = locale;
}
