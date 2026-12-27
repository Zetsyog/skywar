import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
    AccountMeta,
    AdminAccountDetailInfo,
    AdminAccountInfo,
    AdminGameInfo,
    ChatReportInfo,
} from "@skywar/common";
import { account, fakeApi, LOGGED_OUT, loginOptions, renderSite, type FakeRoutes } from "./fakeApi.tsx";

const META: AccountMeta = { unreadMail: 0, unreadSocial: 0, credits: 0, currentGame: null, isAdmin: true };

const PAGE = { page: 1, pages: 1, total: 1 };

function site(path: string, routes: FakeRoutes, isAdmin = true) {
    const sent = fakeApi({
        "GET /me": () => ({ data: { ...account("Root"), meta: { ...META, isAdmin } } }),
        ...routes,
    });
    return { sent, ...renderSite(path) };
}

function bob(ban: AdminAccountInfo["attributes"]["ban"] = null): AdminAccountInfo {
    return {
        type: "admin-accounts",
        id: "2",
        attributes: {
            displayName: "Bob",
            email: null,
            createdAt: "2026-12-01T10:00:00.000Z",
            admin: null,
            ban,
            currentGame: { id: 4, status: "playing", creator: false },
        },
    };
}

function bobDetail(ban: AdminAccountInfo["attributes"]["ban"] = null): AdminAccountDetailInfo {
    const base = bob(ban);
    return {
        ...base,
        attributes: {
            ...base.attributes,
            identities: [{ provider: "github", name: "bobby" }],
            sessions: 2,
            games: 5,
            openReports: 1,
        },
    };
}

describe("AdminPage", () => {
    it("is forbidden to a player who is no admin, and not in their menu", async () => {
        site("/admin", {}, false);
        expect(await screen.findByRole("alert")).toHaveTextContent("This page is for the admins of the server.");
        expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    });

    it("finds an account and bans it, once confirmed", async () => {
        const confirm = vi.fn(() => true);
        vi.stubGlobal("confirm", confirm);
        let banned = false;
        const ban = { at: "2026-12-27T10:00:00.000Z", until: null, reason: "Insults" };
        const { sent } = site("/admin?tab=accounts&account=2", {
            "GET /admin/accounts?q=&page=1": () => ({ data: [bob(banned ? ban : null)], meta: PAGE }),
            "GET /admin/accounts/2": () => ({ data: bobDetail(banned ? ban : null) }),
            "POST /admin/accounts/2/ban": () => {
                banned = true;
                return { data: bob(ban) };
            },
        });
        expect(await screen.findByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
        expect(await screen.findByText("Logs in with github (bobby)")).toBeInTheDocument();
        expect(screen.getByText("2 browsers logged in")).toBeInTheDocument();
        expect(screen.getByText("In game 4")).toBeInTheDocument();

        await userEvent.type(screen.getByLabelText("Reason, shown to the player"), "Insults");
        await userEvent.click(screen.getByRole("button", { name: "Ban" }));
        expect(confirm).toHaveBeenCalledWith("Are you sure? Ban Bob.");
        expect(sent.find((r) => r.route === "POST /admin/accounts/2/ban")?.body).toEqual({
            reason: "Insults",
            days: null,
        });
        expect(await screen.findByText(/Banned since .*: Insults/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Lift the ban" })).toBeInTheDocument();
    });

    it("stops a game, and does nothing when the admin does not confirm", async () => {
        const confirm = vi.fn(() => false);
        vi.stubGlobal("confirm", confirm);
        const game: AdminGameInfo = {
            type: "admin-games",
            id: "4",
            attributes: {
                status: "playing",
                hosted: true,
                devGame: false,
                tick: 12,
                createdAt: "2026-12-27T10:00:00.000Z",
                savedAt: "2026-12-27T11:00:00.000Z",
                players: [{ accountId: "2", displayName: "Bob", playerId: 1 }],
            },
        };
        const { sent } = site("/admin?tab=games", {
            "GET /admin/games?page=1": () => ({ data: [game], meta: PAGE }),
            "POST /admin/games/4/stop": () => ({ data: [] }),
        });
        const row = (await screen.findByRole("link", { name: "Bob" })).closest("tr");
        await userEvent.click(within(row!).getByRole("button", { name: "Stop" }));
        expect(sent.map((r) => r.route)).not.toContain("POST /admin/games/4/stop");
        confirm.mockReturnValue(true);
        await userEvent.click(within(row!).getByRole("button", { name: "Stop" }));
        expect(sent.map((r) => r.route)).toContain("POST /admin/games/4/stop");
        expect(await screen.findByRole("status")).toHaveTextContent("Done.");
    });

    it("shows a chat report with its context, and dismisses it", async () => {
        const report: ChatReportInfo = {
            type: "chat-reports",
            id: "7",
            attributes: {
                gameId: 4,
                messageId: 1,
                reporter: { id: "1", displayName: "Ada" },
                reported: { id: "2", displayName: "Bob" },
                reason: "Insult",
                context: [
                    { id: 0, from: 0, fromName: "Ada", text: "hi all", time: 0 },
                    { id: 1, from: 1, fromName: "Bob", text: "you are bad", time: 1000 },
                ],
                createdAt: "2026-12-27T10:00:00.000Z",
                resolvedAt: null,
                resolvedBy: null,
                resolution: null,
            },
        };
        const { sent } = site("/admin?tab=reports", {
            "GET /admin/reports?status=open&page=1": () => ({ data: [report], meta: PAGE }),
            "POST /admin/reports/7/resolve": () => ({ data: report }),
        });
        const reported = await screen.findByText(/you are bad/);
        expect(reported.closest("li")).toHaveClass("reported");
        expect(screen.getByText("Reason: Insult")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
        expect(sent.find((r) => r.route === "POST /admin/reports/7/resolve")?.body).toEqual({
            resolution: "dismissed",
        });
    });
});

describe("LoginPage of a banned account", () => {
    it("says why, and until when", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions([]) }) });
        renderSite("/login?error=banned&reason=Insults&until=2027-01-05T10%3A00%3A00.000Z");
        expect(await screen.findByText("This account is banned: Insults")).toBeInTheDocument();
        expect(screen.getByText(/The ban ends on/)).toBeInTheDocument();
    });

    it("says when the ban has no end", async () => {
        fakeApi({ "GET /me": () => LOGGED_OUT, "GET /auth/providers": () => ({ data: loginOptions([]) }) });
        renderSite("/login?error=banned&reason=Cheat");
        expect(await screen.findByText("The ban has no end.")).toBeInTheDocument();
    });
});
