import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import type { AccountInfo, IdentityInfo, LoginOptionsInfo, SessionInfo } from "@skywar/common";
import { AccountProvider } from "../src/components/AccountProvider.tsx";
import { ROUTES } from "../src/routes.tsx";

/** What a fake route answers: a status and the primary data, or an error */
export interface FakeAnswer {
    status?: number;
    data?: unknown;
    /** The meta of a page of a list */
    meta?: unknown;
    error?: string;
}

/** The fake server: `"GET /me"` → its answer, from the request body */
export type FakeRoutes = Record<string, (body: unknown) => FakeAnswer>;

/** A request the site sent */
export interface SentRequest {
    route: string;
    body: unknown;
}

/**
 * Answer the site's fetch calls from the routes; a route not given answers 404
 * @returns the requests sent, in order
 */
export function fakeApi(routes: FakeRoutes): SentRequest[] {
    const sent: SentRequest[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn((input: string, init?: RequestInit) => {
            const route = `${init?.method ?? "GET"} ${input.replace(/^\/api/, "")}`;
            const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
            sent.push({ route, body });
            const answer = routes[route]?.(body) ?? { status: 404, error: "Not found" };
            const status = answer.status ?? 200;
            const document =
                answer.error === undefined
                    ? { data: answer.data ?? null, ...(answer.meta !== undefined && { meta: answer.meta }) }
                    : { errors: [{ status: status.toString(), title: "Error", detail: answer.error }] };
            return Promise.resolve(new Response(JSON.stringify(document), { status }));
        }),
    );
    return sent;
}

/** Show the site at a path, with the fake server answering */
export function renderSite(path: string) {
    const router = createMemoryRouter(ROUTES, { initialEntries: [path] });
    const view = render(
        <AccountProvider>
            <RouterProvider router={router} />
        </AccountProvider>,
    );
    return { ...view, router };
}

export function account(displayName = "Alice"): AccountInfo {
    return {
        type: "accounts",
        id: "1",
        attributes: { displayName, email: null, createdAt: "2026-12-01T10:00:00.000Z" },
    };
}

export function loginOptions(providers: LoginOptionsInfo["attributes"]["providers"], devLogin = false) {
    const info: LoginOptionsInfo = { type: "login-options", id: "login-options", attributes: { providers, devLogin } };
    return info;
}

export function identity(provider: string, subject: string, name: string): IdentityInfo {
    return {
        type: "identities",
        id: `${provider}:${subject}`,
        attributes: { provider, subject, name, email: null, createdAt: "2026-12-01T10:00:00.000Z" },
    };
}

export function session(id: string, current: boolean, userAgent: string | null = "Firefox"): SessionInfo {
    return {
        type: "sessions",
        id,
        attributes: {
            createdAt: "2026-12-01T10:00:00.000Z",
            lastSeenAt: "2026-12-20T10:00:00.000Z",
            expiresAt: "2027-01-19T10:00:00.000Z",
            userAgent,
            current,
        },
    };
}

/** The server's answer to GET /me when nobody is logged in */
export const LOGGED_OUT: FakeAnswer = { status: 401, error: "Not logged in" };
