import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type AdminLogInfo, PageQuerySchema } from "@skywar/common";
import { adminApi } from "../../api.ts";
import { formatDateTime } from "../../i18n.ts";
import { useApi } from "../../useApi.ts";
import { Box } from "../Box.tsx";
import { LoadFailure } from "../LoadFailure.tsx";
import { Pager } from "../Pager.tsx";

/** The admin page's log: every admin action, the newest first */
export function LogTab() {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const page = PageQuerySchema.parse(params.get("page"));
    const log = useApi(page.toString(), () => adminApi.log(page));
    return (
        <Box title={t("admin.tabs.log")}>
            {log.state === "loading" && <p>{t("common.loading")}</p>}
            {log.state === "failed" && <LoadFailure error={log.error} />}
            {log.state === "done" && log.data.rows.length === 0 && <p>{t("admin.log.none")}</p>}
            {log.state === "done" && log.data.rows.length > 0 && (
                <>
                    <table className="games admin-table">
                        <thead>
                            <tr>
                                <th scope="col">{t("admin.log.date")}</th>
                                <th scope="col">{t("admin.log.admin")}</th>
                                <th scope="col">{t("admin.log.action")}</th>
                                <th scope="col">{t("admin.log.target")}</th>
                                <th scope="col">{t("admin.log.details")}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {log.data.rows.map((entry) => (
                                <tr key={entry.id}>
                                    <td>{formatDateTime(entry.attributes.createdAt)}</td>
                                    <td>{entry.attributes.admin?.displayName ?? t("admin.log.script")}</td>
                                    <td>{t(`admin.log.actions.${entry.attributes.action}`)}</td>
                                    <td>
                                        <Target entry={entry} />
                                    </td>
                                    <td className="row-detail">{details(entry.attributes.params)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <Pager meta={log.data.meta} />
                </>
            )}
        </Box>
    );
}

/** What the action was done to, linked to its tab */
function Target({ entry }: { entry: AdminLogInfo }) {
    const { t } = useTranslation("web");
    const { kind, id } = entry.attributes.target;
    const text = t(`admin.log.targets.${kind}`, { id });
    if (kind === "account") return <Link to={`?tab=accounts&account=${id.toString()}`}>{text}</Link>;
    if (kind === "report") return <Link to="?tab=reports&status=resolved">{text}</Link>;
    return <>{text}</>;
}

/** @returns the parameters of an action as `key: value` pairs */
function details(params: Record<string, unknown>): string {
    return Object.entries(params)
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
        .join(" · ");
}
