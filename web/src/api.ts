import {
    readApiDocument,
    readApiDocumentWithMeta,
    type AccountInfo,
    type AdminAccountDetailInfo,
    type AdminAccountInfo,
    type AdminGameInfo,
    type AdminLogInfo,
    type BanRequest,
    type ChatReportInfo,
    type CreateGameRequest,
    type HistoryGameInfo,
    type IdentityInfo,
    type LoginOptionsInfo,
    type MailInfo,
    type OpenGameInfo,
    type OpenGamesMeta,
    type PageMeta,
    type PlayerSummaryInfo,
    type ProfileInfo,
    type Race,
    type ReportResolution,
    type ReportStatus,
    type ResultsInfo,
    type SessionInfo,
    type SignupInfo,
} from "@skywar/common";

/**
 * Call the server's API (`/api/...`, same origin: the session cookie goes with it)
 * @returns the primary data of the answer, whose shape the route gives by contract
 * @throws ApiError when the server refuses (with its status: 401 not logged in, 409 a name taken, …)
 */
async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const { response, document } = await send(path, method, body);
    return readApiDocument(response, document) as T;
}

/** A page of a list, and where it is among the others */
export interface Paged<T> {
    rows: T[];
    meta: PageMeta;
}

/** Call a route that answers a page of a list @returns its rows and its meta */
async function requestPage<T>(path: string): Promise<Paged<T>> {
    const { response, document } = await send(path, "GET");
    const { data, meta } = readApiDocumentWithMeta(response, document);
    return { rows: data as T[], meta: meta as PageMeta };
}

/** The games waiting for their players, and the speeds a game may be created with on this server */
export interface OpenGames {
    games: OpenGameInfo[];
    meta: OpenGamesMeta;
}

/** @returns the open games and their meta */
async function requestOpenGames(): Promise<OpenGames> {
    const { response, document } = await send("/games", "GET");
    const { data, meta } = readApiDocumentWithMeta(response, document);
    return { games: data as OpenGameInfo[], meta: meta as OpenGamesMeta };
}

async function send(path: string, method: string, body?: unknown) {
    const response = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const document: unknown = await response.json().catch(() => null);
    return { response, document };
}

const q = encodeURIComponent;

export const api = {
    me: () => request<AccountInfo>("/me"),
    rename: (displayName: string) => request<AccountInfo>("/me", "PATCH", { displayName }),
    loginOptions: () => request<LoginOptionsInfo>("/auth/providers"),
    signup: () => request<SignupInfo>("/auth/signup"),
    completeSignup: (displayName: string) => request<AccountInfo>("/auth/signup", "POST", { displayName }),
    devLogin: (name: string) => request<AccountInfo>("/auth/dev", "POST", { name }),
    logout: () => request<unknown>("/auth/logout", "POST", {}),
    identities: () => request<IdentityInfo[]>("/me/identities"),
    unlink: (identity: IdentityInfo) =>
        request<unknown>(
            `/me/identities/${encodeURIComponent(identity.attributes.provider)}/${encodeURIComponent(identity.attributes.subject)}`,
            "DELETE",
        ),
    sessions: () => request<SessionInfo[]>("/me/sessions"),
    revokeSession: (id: string) => request<unknown>(`/me/sessions/${encodeURIComponent(id)}`, "DELETE"),
    revokeOtherSessions: () => request<unknown>("/me/sessions", "DELETE"),
    searchPlayers: (text: string, page: number) =>
        requestPage<PlayerSummaryInfo>(`/players?q=${q(text)}&page=${page.toString()}`),
    profile: (id: string) => request<ProfileInfo>(`/players/${q(id)}`),
    history: (page: number) => requestPage<HistoryGameInfo>(`/me/games?page=${page.toString()}`),
    results: (gameId: string) => request<ResultsInfo>(`/results/${q(gameId)}`),
    mail: (page: number) => requestPage<MailInfo>(`/mail?page=${page.toString()}`),
    readAllMail: () => request<unknown>("/mail", "PATCH", {}),
    deleteAllMail: () => request<unknown>("/mail", "DELETE"),
    readMail: (id: string) => request<MailInfo>(`/mail/${q(id)}`, "PATCH", {}),
    deleteMail: (id: string) => request<unknown>(`/mail/${q(id)}`, "DELETE"),
    openGames: requestOpenGames,
    createGame: (game: CreateGameRequest) => request<{ id: string }>("/games", "POST", game),
    joinGame: (gameId: string, race: Race) => request<{ id: string }>(`/games/${q(gameId)}/join`, "POST", { race }),
    cancelGame: (gameId: string) => request<unknown>(`/games/${q(gameId)}/cancel`, "POST", {}),
    leaveGame: (gameId: string) => request<unknown>(`/games/${q(gameId)}/leave`, "POST", {}),
};

/** The admin page's routes, for the admins only */
export const adminApi = {
    accounts: (text: string, page: number) =>
        requestPage<AdminAccountInfo>(`/admin/accounts?q=${q(text)}&page=${page.toString()}`),
    account: (id: string) => request<AdminAccountDetailInfo>(`/admin/accounts/${q(id)}`),
    ban: (id: string, ban: BanRequest) => request<AdminAccountInfo>(`/admin/accounts/${q(id)}/ban`, "POST", ban),
    unban: (id: string) => request<AdminAccountInfo>(`/admin/accounts/${q(id)}/ban`, "DELETE"),
    rename: (id: string, displayName: string) =>
        request<AdminAccountInfo>(`/admin/accounts/${q(id)}`, "PATCH", { displayName }),
    warn: (id: string, text: string) => request<unknown>(`/admin/accounts/${q(id)}/warn`, "POST", { text }),
    games: (page: number) => requestPage<AdminGameInfo>(`/admin/games?page=${page.toString()}`),
    stopGame: (id: string) => request<unknown>(`/admin/games/${q(id)}/stop`, "POST", {}),
    restoreGame: (id: string) => request<unknown>(`/admin/games/${q(id)}/restore`, "POST", {}),
    deleteGame: (id: string) => request<unknown>(`/admin/games/${q(id)}`, "DELETE"),
    reports: (status: ReportStatus, page: number) =>
        requestPage<ChatReportInfo>(`/admin/reports?status=${status}&page=${page.toString()}`),
    resolveReport: (id: string, resolution: ReportResolution) =>
        request<ChatReportInfo>(`/admin/reports/${q(id)}/resolve`, "POST", { resolution }),
    log: (page: number) => requestPage<AdminLogInfo>(`/admin/log?page=${page.toString()}`),
};

/** @returns where the game client plays the game */
export function playUrl(gameId: number | string): string {
    return `/play/${gameId.toString()}`;
}

/** @returns where the browser goes to log in with a provider, coming back to `returnTo` */
export function loginUrl(provider: string, returnTo: string): string {
    return `/api/auth/login/${encodeURIComponent(provider)}?return=${encodeURIComponent(returnTo)}`;
}

/** @returns where the browser goes to link a provider's account to the account logged in */
export function linkUrl(provider: string): string {
    return `/api/auth/link/${encodeURIComponent(provider)}`;
}
