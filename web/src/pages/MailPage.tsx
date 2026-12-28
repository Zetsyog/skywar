import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { PageQuerySchema } from "@skywar/common";
import { useAccount } from "../account.ts";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { Pager } from "../components/Pager.tsx";
import { errorText } from "../errors.ts";
import { formatDateTime } from "../i18n.ts";
import { mailSubject } from "../mail.ts";
import { useApi } from "../useApi.ts";

/** `/mail?page=`: the messages of the instance, the newest first, the unread in bold */
export function MailPage() {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const page = PageQuerySchema.parse(params.get("page"));
    const { refresh } = useAccount();
    // Bumped after a bulk action, to ask the list again
    const [version, setVersion] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const mail = useApi(`${page.toString()}:${version.toString()}`, () => api.mail(page));

    async function bulk(action: () => Promise<unknown>) {
        setError(null);
        try {
            await action();
            refresh();
            setVersion((v) => v + 1);
        } catch (e) {
            setError(errorText(e));
        }
    }
    return (
        <Box title={t("mail.title")}>
            {mail.state === "loading" && <p>{t("common.loading")}</p>}
            {mail.state === "failed" && <LoadFailure error={mail.error} />}
            {mail.state === "done" && mail.data.rows.length === 0 && <p>{t("mail.none")}</p>}
            {mail.state === "done" && mail.data.rows.length > 0 && (
                <>
                    <ul className="rows mail-list">
                        {mail.data.rows.map((item) => (
                            <li key={item.id} className={item.attributes.readAt ? undefined : "unread"}>
                                <img
                                    src={`/assets/icons/${item.attributes.readAt ? "mailoff" : "mailon"}.gif`}
                                    alt={t(item.attributes.readAt ? "mail.read" : "mail.unread")}
                                    width={17}
                                    height={17}
                                />
                                <Link to={`/mail/${item.id}`}>{mailSubject(item)}</Link>
                                <span className="row-detail">{formatDateTime(item.attributes.createdAt)}</span>
                            </li>
                        ))}
                    </ul>
                    <Pager meta={mail.data.meta} />
                    <p className="actions">
                        <button type="button" className="link" onClick={() => void bulk(api.readAllMail)}>
                            {t("mail.readAll")}
                        </button>
                        <button
                            type="button"
                            className="link with-icon-before icon-delete"
                            onClick={() => {
                                if (window.confirm(t("mail.deleteAllConfirm"))) void bulk(api.deleteAllMail);
                            }}
                        >
                            {t("mail.deleteAll")}
                        </button>
                    </p>
                    {error && (
                        <p className="message error" role="alert">
                            {error}
                        </p>
                    )}
                </>
            )}
        </Box>
    );
}
