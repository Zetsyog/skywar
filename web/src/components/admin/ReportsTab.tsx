import { useReducer } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type ChatReportInfo, PageQuerySchema, ReportStatusSchema } from "@skywar/common";
import { useAdminAction } from "../../adminAction.ts";
import { adminApi } from "../../api.ts";
import { formatDateTime } from "../../i18n.ts";
import { useApi } from "../../useApi.ts";
import { Box } from "../Box.tsx";
import { LoadFailure } from "../LoadFailure.tsx";
import { Pager } from "../Pager.tsx";

/** The admin page's chat reports: the open ones, oldest first, to dismiss or act on; or those resolved */
export function ReportsTab() {
    const [params] = useSearchParams();
    const { t } = useTranslation("web");
    const status = ReportStatusSchema.parse(params.get("status"));
    const page = PageQuerySchema.parse(params.get("page"));
    const [version, reload] = useReducer((v: number) => v + 1, 0);
    const reports = useApi(`${status}/${page.toString()}/${version.toString()}`, () => adminApi.reports(status, page));
    const action = useAdminAction(reload);

    return (
        <Box title={t("admin.tabs.reports")}>
            <nav className="admin-subtabs">
                {(["open", "resolved"] as const).map((s) => (
                    <Link key={s} to={`?tab=reports&status=${s}`} aria-current={s === status ? "page" : undefined}>
                        {t(`admin.reports.${s}`)}
                    </Link>
                ))}
            </nav>
            {action.message && (
                <p
                    className={action.message.error ? "message error" : "message"}
                    role={action.message.error ? "alert" : "status"}
                >
                    {action.message.text}
                </p>
            )}
            {reports.state === "loading" && <p>{t("common.loading")}</p>}
            {reports.state === "failed" && <LoadFailure error={reports.error} />}
            {reports.state === "done" && reports.data.rows.length === 0 && <p>{t("admin.reports.none")}</p>}
            {reports.state === "done" &&
                reports.data.rows.map((report) => (
                    <Report
                        key={report.id}
                        report={report}
                        busy={action.busy}
                        onResolve={(resolution) => void action.run(() => adminApi.resolveReport(report.id, resolution))}
                    />
                ))}
            {reports.state === "done" && <Pager meta={reports.data.meta} />}
        </Box>
    );
}

function Report({
    report,
    busy,
    onResolve,
}: {
    report: ChatReportInfo;
    busy: boolean;
    onResolve: (resolution: "dismissed" | "actioned") => void;
}) {
    const { t } = useTranslation("web");
    const r = report.attributes;
    return (
        <article className="admin-report">
            <h3>{t("admin.reports.title", { id: report.id, gameId: r.gameId })}</h3>
            <p className="row-detail">
                {t("admin.reports.by", { name: r.reporter.displayName, date: formatDateTime(r.createdAt) })}
                {" · "}
                {t("admin.reports.against")}{" "}
                {r.reported ? (
                    <Link to={`?tab=accounts&account=${r.reported.id}`}>{r.reported.displayName}</Link>
                ) : (
                    t("admin.reports.noAccount")
                )}
            </p>
            <p>{t("admin.reports.reason", { reason: r.reason })}</p>
            <ol className="admin-chat">
                {r.context.map((m) => (
                    <li key={m.id} className={m.id === r.messageId ? "reported" : undefined}>
                        <span className="row-detail">{formatDateTime(new Date(m.time).toISOString())}</span>{" "}
                        <strong>{m.fromName}</strong>: {m.text}
                    </li>
                ))}
            </ol>
            {r.resolution ? (
                <p className="row-detail">
                    {t("admin.reports.resolvedBy", {
                        name: r.resolvedBy?.displayName ?? "?",
                        date: formatDateTime(r.resolvedAt ?? r.createdAt),
                        resolution: t(`admin.reports.resolutions.${r.resolution}`),
                    })}
                </p>
            ) : (
                <span className="admin-actions">
                    <button
                        type="button"
                        className="link-button"
                        disabled={busy}
                        onClick={() => {
                            onResolve("dismissed");
                        }}
                    >
                        {t("admin.reports.dismiss")}
                    </button>
                    <button
                        type="button"
                        className="link-button"
                        disabled={busy}
                        onClick={() => {
                            onResolve("actioned");
                        }}
                    >
                        {t("admin.reports.action")}
                    </button>
                </span>
            )}
        </article>
    );
}
