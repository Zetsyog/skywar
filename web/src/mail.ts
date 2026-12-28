import i18next from "i18next";
import type { MailInfo } from "@skywar/common";

/** @returns the subject of a mail, from its kind and parameters, in the language shown */
export function mailSubject(mail: MailInfo): string {
    const content = mail.attributes;
    switch (content.kind) {
        case "gameJoined":
            return i18next.t("web:mail.gameJoined.subject", content.params);
        case "gameStarted":
            return i18next.t("web:mail.gameStarted.subject", content.params);
        case "gameCancelled":
            return i18next.t("web:mail.gameCancelled.subject", content.params);
        case "settleTimeout":
            return i18next.t("web:mail.settleTimeout.subject", { gameId: content.params.gameId });
        case "gameDefeated":
            return i18next.t("web:mail.gameDefeated.subject", content.params);
        case "gameEnded":
            return i18next.t("web:mail.gameEnded.subject", { gameId: content.params.gameId });
        case "newBrowser":
            return i18next.t("web:mail.newBrowser.subject");
        case "identityLinked":
            return i18next.t("web:mail.identityLinked.subject", content.params);
        case "identityUnlinked":
            return i18next.t("web:mail.identityUnlinked.subject", content.params);
        case "gameStopped":
            return i18next.t("web:mail.gameStopped.subject", content.params);
        case "gameDeleted":
            return i18next.t("web:mail.gameDeleted.subject", content.params);
        case "renamedByAdmin":
            return i18next.t("web:mail.renamedByAdmin.subject", content.params);
        case "adminWarning":
            return i18next.t("web:mail.adminWarning.subject");
        case "banLifted":
            return i18next.t("web:mail.banLifted.subject");
    }
}
