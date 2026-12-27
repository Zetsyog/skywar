import {
    readApiDocument,
    type AccountInfo,
    type IdentityInfo,
    type LoginOptionsInfo,
    type SessionInfo,
    type SignupInfo,
} from "@skywar/common";

/**
 * Call the server's API (`/api/...`, same origin: the session cookie goes with it)
 * @returns the primary data of the answer, whose shape the route gives by contract
 * @throws ApiError when the server refuses (with its status: 401 not logged in, 409 a name taken, …)
 */
async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(`/api${path}`, {
        method,
        credentials: "same-origin",
        ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const document: unknown = await response.json().catch(() => null);
    return readApiDocument(response, document) as T;
}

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
};

/** @returns where the browser goes to log in with a provider, coming back to `returnTo` */
export function loginUrl(provider: string, returnTo: string): string {
    return `/api/auth/login/${encodeURIComponent(provider)}?return=${encodeURIComponent(returnTo)}`;
}

/** @returns where the browser goes to link a provider's account to the account logged in */
export function linkUrl(provider: string): string {
    return `/api/auth/link/${encodeURIComponent(provider)}`;
}
