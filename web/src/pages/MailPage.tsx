import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { PageQuerySchema } from "@skywar/common";
import { api } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { LoadFailure } from "../components/LoadFailure.tsx";
import { Pager } from "../components/Pager.tsx";
import { formatDateTime } from "../i18n.ts";
import { mailSubject } from "../mail.ts";
import { useApi } from "../useApi.ts";

/** `/mail?page=`: the messages of the instance, the newest first, the unread in bold */
export function MailPage() {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const page = PageQuerySchema.parse(params.get("page"));
    const mail = useApi(page.toString(), () => api.mail(page));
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
                </>
            )}
        </Box>
    );
}
