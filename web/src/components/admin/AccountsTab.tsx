import { useReducer, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type AdminAccountInfo, PageQuerySchema } from "@skywar/common";
import { adminApi } from "../../api.ts";
import { formatDate } from "../../i18n.ts";
import { useApi } from "../../useApi.ts";
import { Box } from "../Box.tsx";
import { LoadFailure } from "../LoadFailure.tsx";
import { Pager } from "../Pager.tsx";
import { AccountPanel } from "./AccountPanel.tsx";

/** The admin page's accounts: a search, and the account chosen with what can be done to it */
export function AccountsTab() {
    const [params, setParams] = useSearchParams();
    const { t } = useTranslation("web");
    const query = params.get("q") ?? "";
    const page = PageQuerySchema.parse(params.get("page"));
    const chosen = params.get("account");
    const [text, setText] = useState(query);
    const [version, reload] = useReducer((v: number) => v + 1, 0);
    const found = useApi(`${query}/${page.toString()}/${version.toString()}`, () => adminApi.accounts(query, page));

    function search(event: SubmitEvent) {
        event.preventDefault();
        setParams({ tab: "accounts", q: text.trim() });
    }

    /** @returns the link that opens the account, keeping the search */
    function accountLink(id: string): string {
        const next = new URLSearchParams(params);
        next.set("account", id);
        return `?${next.toString()}`;
    }

    return (
        <>
            {chosen !== null && <AccountPanel id={chosen} onChange={reload} />}
            <Box title={t("admin.tabs.accounts")}>
                <form className="inline-form" onSubmit={search} role="search">
                    <label>
                        {t("admin.accounts.search")}
                        <input
                            value={text}
                            onChange={(e) => {
                                setText(e.target.value);
                            }}
                            maxLength={200}
                        />
                    </label>
                    <button type="submit" className="action-button action-confirm">
                        {t("admin.accounts.submit")}
                    </button>
                </form>
                {found.state === "loading" && <p>{t("common.loading")}</p>}
                {found.state === "failed" && <LoadFailure error={found.error} />}
                {found.state === "done" && found.data.rows.length === 0 && <p>{t("admin.accounts.none")}</p>}
                {found.state === "done" && found.data.rows.length > 0 && (
                    <>
                        <table className="games admin-table">
                            <thead>
                                <tr>
                                    <th scope="col">{t("admin.accounts.id")}</th>
                                    <th scope="col">{t("admin.accounts.name")}</th>
                                    <th scope="col">{t("admin.accounts.email")}</th>
                                    <th scope="col">{t("admin.accounts.since")}</th>
                                    <th scope="col">{t("admin.accounts.state")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {found.data.rows.map((account) => (
                                    <tr key={account.id} aria-current={account.id === chosen ? "true" : undefined}>
                                        <td>{account.id}</td>
                                        <td>
                                            <Link to={accountLink(account.id)}>{account.attributes.displayName}</Link>
                                        </td>
                                        <td>{account.attributes.email}</td>
                                        <td>{formatDate(account.attributes.createdAt)}</td>
                                        <td>
                                            <AccountBadges account={account} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <Pager meta={found.data.meta} />
                    </>
                )}
            </Box>
        </>
    );
}

/** What sets the account apart: admin, banned, in a game */
function AccountBadges({ account }: { account: AdminAccountInfo }) {
    const { t } = useTranslation("web");
    const { admin, ban, currentGame } = account.attributes;
    return (
        <>
            {admin && <span className="badge">{t("admin.accounts.admin")}</span>}{" "}
            {ban && <span className="badge badge-alert">{t("admin.accounts.banned")}</span>}{" "}
            {currentGame && <span className="badge">{t("admin.accounts.inGame", { id: currentGame.id })}</span>}
        </>
    );
}
