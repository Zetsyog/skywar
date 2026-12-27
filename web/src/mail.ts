import i18next from "i18next";
import type { MailInfo } from "@skywar/common";

/** @returns the subject of a mail, from its kind and parameters, in the language shown */
export function mailSubject(mail: MailInfo): string {
    const content = mail.attributes;
    switch (content.kind) {
        case "gameEnded":
            return i18next.t("web:mail.gameEnded.subject", { gameId: content.params.gameId });
        case "newBrowser":
            return i18next.t("web:mail.newBrowser.subject");
        case "identityLinked":
            return i18next.t("web:mail.identityLinked.subject", content.params);
        case "identityUnlinked":
            return i18next.t("web:mail.identityUnlinked.subject", content.params);
    }
}
