import { useReducer, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { type AdminAccountDetailInfo, MAX_ADMIN_TEXT, MAX_BAN_DAYS } from "@skywar/common";
import { type ActionMessage, useAdminAction } from "../../adminAction.ts";
import { adminApi } from "../../api.ts";
import { formatDateTime } from "../../i18n.ts";
import { useApi } from "../../useApi.ts";
import { Box } from "../Box.tsx";
import { LoadFailure } from "../LoadFailure.tsx";

/**
 * An account as the admins see it (its identities, sessions, games, reports of its messages) and what they can do
 * to it: ban or lift the ban, force a new display name, send a warning
 * @param onChange told when an action went through, so the list shows it
 */
export function AccountPanel({ id, onChange }: { id: string; onChange: () => void }) {
    const { t } = useTranslation("web");
    const [params] = useSearchParams();
    const [version, reload] = useReducer((v: number) => v + 1, 0);
    const account = useApi(`${id}/${version.toString()}`, () => adminApi.account(id));
    const action = useAdminAction(() => {
        reload();
        onChange();
    });

    const close = new URLSearchParams(params);
    close.delete("account");

    if (account.state === "loading") return <p>{t("common.loading")}</p>;
    if (account.state === "failed") return <LoadFailure error={account.error} />;
    const { attributes: a } = account.data;
    return (
        <Box
            title={t("admin.account.title", { id, name: a.displayName })}
            actions={
                <Link className="box-action" to={`?${close.toString()}`}>
                    {t("admin.account.close")}
                </Link>
            }
        >
            <AccountFacts account={account.data} />
            <Message message={action.message} />
            {a.ban ? (
                <button
                    type="button"
                    className="action-button action-confirm"
                    disabled={action.busy}
                    onClick={() => void action.run(() => adminApi.unban(id))}
                >
                    {t("admin.account.unban.submit")}
                </button>
            ) : (
                <BanForm
                    busy={action.busy}
                    onBan={(reason, days) =>
                        action.run(
                            () => adminApi.ban(id, { reason, days }),
                            t("admin.account.ban.confirm", { name: a.displayName }),
                        )
                    }
                />
            )}
            <TextForm
                key={`rename-${a.displayName}`}
                title={t("admin.account.rename.title")}
                label={t("admin.account.rename.label")}
                submit={t("admin.account.rename.submit")}
                initial={a.displayName}
                maxLength={20}
                busy={action.busy}
                onSubmit={(name) => action.run(() => adminApi.rename(id, name))}
            />
            <TextForm
                title={t("admin.account.warn.title")}
                label={t("admin.account.warn.label")}
                submit={t("admin.account.warn.submit")}
                initial=""
                maxLength={MAX_ADMIN_TEXT}
                busy={action.busy}
                onSubmit={(text) => action.run(() => adminApi.warn(id, text))}
            />
        </Box>
    );
}

function AccountFacts({ account }: { account: AdminAccountDetailInfo }) {
    const { t } = useTranslation("web");
    const a = account.attributes;
    return (
        <ul className="admin-facts">
            {a.admin && <li>{t(a.admin === "role" ? "admin.accounts.adminRole" : "admin.accounts.adminConfig")}</li>}
            {a.email && <li>{a.email}</li>}
            <li>
                {t("admin.account.identities")} {a.identities.map((i) => `${i.provider} (${i.name})`).join(", ")}
            </li>
            <li>{t("admin.account.sessions", { count: a.sessions })}</li>
            <li>
                {t("admin.account.games", { count: a.games })}
                {a.currentGame && <> · {t("admin.accounts.inGame", { id: a.currentGame.id })}</>}
            </li>
            <li>
                <Link to={`?tab=reports`}>{t("admin.account.reports", { count: a.openReports })}</Link>
            </li>
            {a.ban && (
                <li className="admin-ban">
                    {t("admin.account.bannedSince", { date: formatDateTime(a.ban.at), reason: a.ban.reason })}{" "}
                    {a.ban.until
                        ? t("admin.account.bannedUntil", { date: formatDateTime(a.ban.until) })
                        : t("admin.account.bannedForGood")}
                </li>
            )}
        </ul>
    );
}

function Message({ message }: { message: ActionMessage | null }) {
    if (!message) return null;
    return (
        <p className={message.error ? "message error" : "message"} role={message.error ? "alert" : "status"}>
            {message.text}
        </p>
    );
}

function BanForm({ busy, onBan }: { busy: boolean; onBan: (reason: string, days: number | null) => Promise<boolean> }) {
    const { t } = useTranslation("web");
    const [reason, setReason] = useState("");
    const [days, setDays] = useState("");

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (await onBan(reason.trim(), days === "" ? null : Number(days))) {
            setReason("");
            setDays("");
        }
    }

    return (
        <form className="admin-form" onSubmit={(e) => void submit(e)}>
            <h3>{t("admin.account.ban.title")}</h3>
            <p className="row-detail">{t("admin.account.ban.text")}</p>
            <label>
                {t("admin.account.ban.reason")}
                <input
                    value={reason}
                    onChange={(e) => {
                        setReason(e.target.value);
                    }}
                    maxLength={MAX_ADMIN_TEXT}
                    required
                />
            </label>
            <label>
                {t("admin.account.ban.days")}
                <input
                    type="number"
                    min={1}
                    max={MAX_BAN_DAYS}
                    value={days}
                    onChange={(e) => {
                        setDays(e.target.value);
                    }}
                />
            </label>
            <button type="submit" className="action-button action-confirm" disabled={busy}>
                {t("admin.account.ban.submit")}
            </button>
        </form>
    );
}

/** A form of one line of text, sent by its button; emptied once it went through, unless it starts with a value */
function TextForm(props: {
    title: string;
    label: string;
    submit: string;
    initial: string;
    maxLength: number;
    busy: boolean;
    onSubmit: (text: string) => Promise<boolean>;
}) {
    const [text, setText] = useState(props.initial);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if ((await props.onSubmit(text.trim())) && props.initial === "") setText("");
    }

    return (
        <form className="admin-form" onSubmit={(e) => void submit(e)}>
            <h3>{props.title}</h3>
            <div className="inline-form">
                <label>
                    {props.label}
                    <input
                        value={text}
                        onChange={(e) => {
                            setText(e.target.value);
                        }}
                        maxLength={props.maxLength}
                        required
                    />
                </label>
                <button type="submit" className="action-button action-confirm" disabled={props.busy}>
                    {props.submit}
                </button>
            </div>
        </form>
    );
}
