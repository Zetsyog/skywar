import { useEffect, useReducer, useState, type SubmitEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import type { IdentityInfo, ProviderInfo, SessionInfo } from "@skywar/common";
import { useAccount, useLogout } from "../account.ts";
import { api, linkUrl } from "../api.ts";
import { Box } from "../components/Box.tsx";
import { errorText } from "../errors.ts";
import { formatDateTime } from "../i18n.ts";
import { browserName } from "../userAgent.ts";

const LINK_ERRORS = ["cancelled", "state", "provider", "taken"] as const;
type LinkError = (typeof LINK_ERRORS)[number];

function isLinkError(code: string | null): code is LinkError {
    return LINK_ERRORS.includes(code as LinkError);
}

/** `/settings`: the display name, the linked accounts and the sessions of the account logged in */
export function SettingsPage() {
    const { t } = useTranslation("web");
    return (
        <>
            <h1>{t("settings.title")}</h1>
            <NameBox />
            <IdentitiesBox />
            <SessionsBox />
            <LogoutBox />
        </>
    );
}

function NameBox() {
    const { account, setAccount } = useAccount();
    const { t } = useTranslation("web");
    const [name, setName] = useState(account?.attributes.displayName ?? "");
    const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
    const [busy, setBusy] = useState(false);

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        setMessage(null);
        setBusy(true);
        try {
            const renamed = await api.rename(name);
            setAccount(renamed);
            setName(renamed.attributes.displayName);
            setMessage({ error: false, text: t("settings.name.saved", { name: renamed.attributes.displayName }) });
        } catch (e) {
            setMessage({ error: true, text: errorText(e) });
        } finally {
            setBusy(false);
        }
    }

    return (
        <Box title={t("settings.name.title")}>
            <form className="inline-form" onSubmit={(e) => void submit(e)}>
                <label>
                    {t("settings.name.label")}
                    <input
                        value={name}
                        onChange={(e) => {
                            setName(e.target.value);
                        }}
                        autoComplete="nickname"
                        required
                    />
                </label>
                <button type="submit" disabled={busy}>
                    {t("common.save")}
                </button>
            </form>
            {message && (
                <p className={message.error ? "message error" : "message"} role={message.error ? "alert" : "status"}>
                    {message.text}
                </p>
            )}
        </Box>
    );
}

function IdentitiesBox() {
    const { t } = useTranslation("web");
    const [params] = useSearchParams();
    const [identities, setIdentities] = useState<IdentityInfo[] | null>(null);
    const [providers, setProviders] = useState<ProviderInfo[]>([]);
    const [error, setError] = useState<string | null>(null);

    const [version, reload] = useReducer((v: number) => v + 1, 0);

    useEffect(() => {
        api.identities().then(setIdentities, (e: unknown) => {
            setError(errorText(e));
        });
    }, [version]);

    useEffect(() => {
        api.loginOptions().then(
            (options) => {
                setProviders(options.attributes.providers);
            },
            () => undefined,
        );
    }, []);

    function label(provider: string): string {
        if (provider === "dev") return t("settings.identities.dev");
        return providers.find((p) => p.id === provider)?.label ?? provider;
    }

    async function unlink(identity: IdentityInfo) {
        setError(null);
        try {
            await api.unlink(identity);
        } catch (e) {
            setError(errorText(e));
        }
        reload();
    }

    const linked = params.get("linked");
    const linkError = params.get("error");
    const last = identities?.length === 1;
    return (
        <Box title={t("settings.identities.title")}>
            <p>{t("settings.identities.text")}</p>
            {linked && (
                <p className="message" role="status">
                    {t("settings.identities.linked", { provider: label(linked) })}
                </p>
            )}
            {isLinkError(linkError) && (
                <p className="message error" role="alert">
                    {t(`login.error.${linkError}`)}
                </p>
            )}
            {identities === null && !error && <p>{t("common.loading")}</p>}
            {identities && (
                <ul className="rows">
                    {identities.map((identity) => (
                        <li key={identity.id}>
                            <span className="row-main">
                                <strong>{label(identity.attributes.provider)}</strong> {identity.attributes.name}
                                {identity.attributes.email && (
                                    <span className="row-detail"> {identity.attributes.email}</span>
                                )}
                            </span>
                            <button
                                type="button"
                                disabled={last}
                                title={last ? t("settings.identities.unlinkLast") : undefined}
                                onClick={() => void unlink(identity)}
                            >
                                {t("settings.identities.unlink")}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {last && <p className="hint">{t("settings.identities.unlinkLast")}</p>}
            {providers.length > 0 && (
                <ul className="providers">
                    {providers.map((provider) => (
                        <li key={provider.id}>
                            <a className="button" href={linkUrl(provider.id)}>
                                {t("settings.identities.link", { provider: provider.label })}
                            </a>
                        </li>
                    ))}
                </ul>
            )}
            {error && (
                <p className="message error" role="alert">
                    {error}
                </p>
            )}
        </Box>
    );
}

function SessionsBox() {
    const { t } = useTranslation("web");
    const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    const [version, reload] = useReducer((v: number) => v + 1, 0);

    useEffect(() => {
        api.sessions().then(setSessions, (e: unknown) => {
            setError(errorText(e));
        });
    }, [version]);

    async function revoke(action: () => Promise<unknown>) {
        setError(null);
        try {
            await action();
        } catch (e) {
            setError(errorText(e));
        }
        reload();
    }

    /** @returns "Chrome on Windows", or the User-Agent itself when it is not a browser known */
    function browserText(userAgent: string | null): string {
        if (!userAgent) return t("settings.sessions.unknownBrowser");
        const { browser, system } = browserName(userAgent);
        if (browser && system) return t("settings.sessions.browserOn", { browser, system });
        return browser ?? userAgent;
    }

    const others = sessions?.some((session) => !session.attributes.current) ?? false;
    return (
        <Box title={t("settings.sessions.title")}>
            <p>{t("settings.sessions.text")}</p>
            {sessions === null && !error && <p>{t("common.loading")}</p>}
            {sessions && (
                <ul className="rows">
                    {sessions.map((session) => (
                        <li key={session.id}>
                            <span className="row-main">
                                <strong title={session.attributes.userAgent ?? undefined}>
                                    {browserText(session.attributes.userAgent)}
                                </strong>
                                <span className="row-detail">
                                    {" "}
                                    {t("settings.sessions.created", {
                                        date: formatDateTime(session.attributes.createdAt),
                                    })}
                                    {t("settings.sessions.separator")}
                                    {t("settings.sessions.lastSeen", {
                                        date: formatDateTime(session.attributes.lastSeenAt),
                                    })}
                                </span>
                            </span>
                            {session.attributes.current ? (
                                <span className="badge">{t("settings.sessions.current")}</span>
                            ) : (
                                <button type="button" onClick={() => void revoke(() => api.revokeSession(session.id))}>
                                    {t("settings.sessions.revoke")}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {others && (
                <button type="button" onClick={() => void revoke(api.revokeOtherSessions)}>
                    {t("settings.sessions.revokeOthers")}
                </button>
            )}
            {error && (
                <p className="message error" role="alert">
                    {error}
                </p>
            )}
        </Box>
    );
}

function LogoutBox() {
    const logout = useLogout();
    const { t } = useTranslation("web");

    return (
        <Box title={t("settings.logout")}>
            <button type="button" onClick={() => void logout()}>
                {t("settings.logout")}
            </button>
        </Box>
    );
}
