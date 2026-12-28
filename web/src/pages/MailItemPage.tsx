import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import type { MailInfo } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { OutcomeArt } from "../components/OutcomeArt.tsx";
import { Panel } from "../components/Panel.tsx";
import { errorText } from "../errors.ts";
import { formatDateTime } from "../i18n.ts";
import { mailSubject } from "../mail.ts";
import { useApi } from "../useApi.ts";
import { browserText } from "../userAgent.ts";

/** `/mail/:id`: one message, read as it opens; it can be deleted */
export function MailItemPage() {
    const { id = "" } = useParams();
    const { refresh } = useAccount();
    const { t } = useTranslation("web");
    // Opening it marks it read; the header learns it at once
    const mail = useApi(id, async () => {
        const read = await api.readMail(id);
        refresh();
        return read;
    });
    const [deleted, setDeleted] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function remove() {
        setError(null);
        try {
            await api.deleteMail(id);
            setDeleted(true);
        } catch (e) {
            setError(errorText(e));
        }
    }

    if (deleted) {
        return (
            <Panel kind="confirm" title={t("mail.deleted")}>
                <Link to="/mail">{t("mail.back")}</Link>
            </Panel>
        );
    }
    if (mail.state === "loading") return <p className="loading">{t("common.loading")}</p>;
    if (mail.state === "failed") return <LoadFailure error={mail.error} />;
    return (
        <Box title={mailSubject(mail.data)}>
            <p className="row-detail">{formatDateTime(mail.data.attributes.createdAt)}</p>
            <MailBody mail={mail.data} />
            <p className="actions">
                <Link to="/mail" className="with-icon-before icon-back">
                    {t("mail.back")}
                </Link>
                <button type="button" className="link with-icon-before icon-delete" onClick={() => void remove()}>
                    {t("mail.delete")}
                </button>
            </p>
            {error && (
                <p className="message error" role="alert">
                    {error}
                </p>
            )}
        </Box>
    );
}

/** The text of a mail, and the page it leads to */
function MailBody({ mail }: { mail: MailInfo }) {
    const { t } = useTranslation("web");
    const content = mail.attributes;
    switch (content.kind) {
        case "gameJoined":
            return (
                <>
                    <p>{t("mail.gameJoined.body", content.params)}</p>
                    <a href={`/play/${content.params.gameId.toString()}`}>{t("mail.play")}</a>
                </>
            );
        case "gameStarted":
            return (
                <>
                    <p>{t("mail.gameStarted.body", content.params)}</p>
                    <a href={`/play/${content.params.gameId.toString()}`}>{t("mail.play")}</a>
                </>
            );
        case "gameCancelled":
            return (
                <>
                    <p>{t("mail.gameCancelled.body", content.params)}</p>
                    <Link to="/">{t("mail.gameCancelled.link")}</Link>
                </>
            );
        case "settleTimeout": {
            const { gameId, minutes } = content.params;
            return (
                <>
                    <p>{t("mail.settleTimeout.body", { gameId, count: minutes })}</p>
                    <Link to="/">{t("mail.gameCancelled.link")}</Link>
                </>
            );
        }
        case "gameDefeated":
            return (
                <>
                    <OutcomeArt won={false} />
                    <p>{t("mail.gameDefeated.body", content.params)}</p>
                    <Link to={`/results/${content.params.gameId.toString()}`}>{t("mail.gameEnded.link")}</Link>
                </>
            );
        case "gameEnded":
            return (
                <>
                    <OutcomeArt won={content.params.rank === 1} />
                    <p>{t("mail.gameEnded.body", { ...content.params, ordinal: true, count: content.params.rank })}</p>
                    <Link to={`/results/${content.params.gameId.toString()}`}>{t("mail.gameEnded.link")}</Link>
                </>
            );
        case "newBrowser":
            return (
                <>
                    <p>{t("mail.newBrowser.body", { browser: browserText(content.params.userAgent) })}</p>
                    <Link to="/settings">{t("mail.newBrowser.link")}</Link>
                </>
            );
        case "identityLinked":
            return <p>{t("mail.identityLinked.body", content.params)}</p>;
        case "identityUnlinked":
            return <p>{t("mail.identityUnlinked.body", content.params)}</p>;
        case "gameStopped":
            return (
                <>
                    <p>{t("mail.gameStopped.body", content.params)}</p>
                    <Link to={`/results/${content.params.gameId.toString()}`}>{t("mail.gameEnded.link")}</Link>
                </>
            );
        case "gameDeleted":
            return (
                <>
                    <p>{t("mail.gameDeleted.body", content.params)}</p>
                    <Link to="/">{t("mail.gameCancelled.link")}</Link>
                </>
            );
        case "renamedByAdmin":
            return (
                <>
                    <p>{t("mail.renamedByAdmin.body", content.params)}</p>
                    <Link to="/settings">{t("menu.settings")}</Link>
                </>
            );
        case "adminWarning":
            return (
                <>
                    <p>{t("mail.adminWarning.body")}</p>
                    <blockquote className="mail-quote">{content.params.text}</blockquote>
                </>
            );
        case "banLifted":
            return <p>{t("mail.banLifted.body")}</p>;
    }
}
