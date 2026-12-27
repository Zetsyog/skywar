import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
    type AccountInfo,
    type AccountMeta,
    type HistoryGameInfo,
    type MailInfo,
    Race,
    type ResultsInfo,
} from "@skywar/common";
import { account, fakeApi, renderSite, type FakeRoutes } from "./fakeApi.tsx";

const NO_META: AccountMeta = { unreadMail: 0, unreadSocial: 0, credits: 0, currentGame: null };

/** The answer of GET /me for Alice (account 1), with the header's meta */
function me(meta: Partial<AccountMeta> = {}): { data: AccountInfo } {
    return { data: { ...account("Alice"), meta: { ...NO_META, ...meta } } };
}

const PAGE = { page: 1, pages: 1, total: 1 };

function site(path: string, routes: FakeRoutes, meta: Partial<AccountMeta> = {}) {
    const sent = fakeApi({ "GET /me": () => me(meta), ...routes });
    return { sent, ...renderSite(path) };
}

describe("PlayerLayout", () => {
    it("shows the credits and blinks the mail while some is unread", async () => {
        site("/", {}, { unreadMail: 2, credits: 1234 });
        const mail = await screen.findByRole("link", { name: "Mail: 2 unread" });
        expect(mail).toHaveClass("unread");
        expect(mail).toHaveAttribute("href", "/mail");
        expect(screen.getByTitle("1234 credits")).toHaveTextContent("999+");
        expect(screen.getByRole("link", { name: "Alice" })).toHaveAttribute("href", "/players/1");
    });
});

describe("HomePage", () => {
    it("leads back to the game the player is in", async () => {
        site("/", {}, { currentGame: { id: 3, status: "playing" } });
        expect(await screen.findByText("Your game 3 is running.")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Back to my game" })).toHaveAttribute("href", "/play/");
        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    });

    it("offers a new game with the Skatch, the Dangren not yet", async () => {
        site("/", {});
        const races = await screen.findByRole("radiogroup", { name: "Your race" });
        expect(within(races).getByRole("radio", { name: "Skatch" })).toBeChecked();
        expect(within(races).getByRole("radio", { name: "Dangren" })).toBeDisabled();
    });
});

describe("PlayersPage", () => {
    it("finds the players by the start of their name", async () => {
        const { router } = site("/players", {
            "GET /players?q=al&page=1": () => ({
                data: [
                    {
                        type: "players",
                        id: "4",
                        attributes: { displayName: "Albert", memberSince: "2026-11-02T10:00:00Z" },
                    },
                ],
                meta: PAGE,
            }),
        });
        await userEvent.type(await screen.findByLabelText("Name starts with"), "al");
        await userEvent.click(screen.getByRole("button", { name: "Search" }));

        expect(await screen.findByRole("link", { name: "Albert" })).toHaveAttribute("href", "/players/4");
        expect(router.state.location.search).toBe("?q=al");
    });

    it("says when no name starts so", async () => {
        site("/players?q=zz", { "GET /players?q=zz&page=1": () => ({ data: [], meta: { ...PAGE, total: 0 } }) });
        expect(await screen.findByText("No player's name starts with “zz”.")).toBeInTheDocument();
    });
});

describe("ProfilePage", () => {
    const profile = (id: string, name: string) => ({
        data: {
            type: "players",
            id,
            attributes: {
                displayName: name,
                memberSince: "2026-12-01T10:00:00Z",
                games: { played: 5, won: 2, lost: 2, gaveUp: 1 },
            },
        },
    });

    it("counts a player's games", async () => {
        site("/players/4", { "GET /players/4": () => profile("4", "Albert") });
        expect(await screen.findByRole("heading", { name: "Albert" })).toBeInTheDocument();
        expect(screen.getByRole("row", { name: "Won 2" })).toBeInTheDocument();
        expect(screen.getByRole("row", { name: "Given up 1" })).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Change my name and my accounts" })).not.toBeInTheDocument();
    });

    it("leads a player's own profile to the settings", async () => {
        site("/players/1", { "GET /players/1": () => profile("1", "Alice") });
        expect(await screen.findByRole("link", { name: "Change my name and my accounts" })).toHaveAttribute(
            "href",
            "/settings",
        );
    });

    it("shows a player not found", async () => {
        site("/players/9", {});
        expect(await screen.findByRole("alert")).toHaveTextContent("Page not found");
    });
});

describe("HistoryPage", () => {
    it("lists the player's games, each to its results", async () => {
        const game: HistoryGameInfo = {
            type: "history-games",
            id: "7",
            attributes: {
                joinedAt: "2026-12-20T10:00:00Z",
                endedAt: "2026-12-23T10:00:00Z",
                race: Race.RACE0,
                players: 4,
                rank: 2,
                result: "lost",
            },
        };
        site("/history", { "GET /me/games?page=1": () => ({ data: [game], meta: PAGE }) });
        const row = (await screen.findAllByRole("row"))[1]!;
        expect(within(row).getByRole("link")).toHaveAttribute("href", "/results/7");
        expect(row).toHaveTextContent("2nd lost");
        expect(row).toHaveTextContent("Skatch");
    });

    it("says when there is no game yet", async () => {
        site("/history", { "GET /me/games?page=1": () => ({ data: [], meta: { ...PAGE, total: 0 } }) });
        expect(await screen.findByText("You have not played a game yet.")).toBeInTheDocument();
    });
});

describe("ResultsPage", () => {
    const results: ResultsInfo = {
        type: "results",
        id: "7",
        attributes: {
            createdAt: "2026-12-20T10:00:00Z",
            endedAt: "2026-12-23T10:00:00Z",
            running: false,
            players: [
                {
                    accountId: "2",
                    displayName: "Carl",
                    race: Race.RACE0,
                    rank: 1,
                    result: "won",
                    stats: { frags: 3, power: 5400, islands: 9 },
                },
                {
                    accountId: "1",
                    displayName: "Alice",
                    race: Race.RACE0,
                    rank: 2,
                    result: "lost",
                    stats: { frags: 1, power: 3200, islands: 0 },
                },
            ],
        },
    };

    it("puts the first on the podium and every player in the table", async () => {
        site("/results/7", { "GET /results/7": () => ({ data: results }) });
        const podium = await screen.findByRole("list", { name: "Podium" });
        expect(
            within(podium)
                .getAllByRole("listitem")
                .map((li) => li.textContent),
        ).toEqual(["Carl", "Alice"]);
        const carl = screen.getAllByRole("row")[1]!;
        expect(carl).toHaveTextContent("1st won");
        expect(carl).toHaveTextContent("5400");
    });

    it("is not found by someone who did not play the game", async () => {
        site("/results/8", {});
        expect(await screen.findByRole("alert")).toHaveTextContent("Page not found");
    });
});

describe("Mail", () => {
    const mail: MailInfo = {
        type: "mail",
        id: "5",
        attributes: {
            kind: "gameEnded",
            params: { gameId: 7, rank: 2, players: 4 },
            createdAt: "2026-12-23T10:00:00Z",
            readAt: null,
        },
    };

    it("lists the mail, the unread in bold", async () => {
        site("/mail", { "GET /mail?page=1": () => ({ data: [mail], meta: PAGE }) });
        const link = await screen.findByRole("link", { name: "Game 7 is over" });
        expect(link.closest("li")).toHaveClass("unread");
        expect(link).toHaveAttribute("href", "/mail/5");
    });

    it("marks a mail read as it opens, and deletes it", async () => {
        const read = { ...mail, attributes: { ...mail.attributes, readAt: "2026-12-27T10:00:00Z" } };
        const { sent } = site("/mail/5", { "PATCH /mail/5": () => ({ data: read }), "DELETE /mail/5": () => ({}) });

        expect(await screen.findByText("Game 7 is over: you ranked 2nd of 4.")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "See the results" })).toHaveAttribute("href", "/results/7");
        await userEvent.click(screen.getByRole("button", { name: "Delete" }));

        expect(await screen.findByRole("status")).toHaveTextContent("Mail deleted");
        expect(sent.map((r) => r.route)).toContain("DELETE /mail/5");
    });
});
