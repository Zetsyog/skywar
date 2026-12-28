import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
    type AccountInfo,
    type AccountMeta,
    type HistoryGameInfo,
    type MailInfo,
    type OpenGameInfo,
    Race,
    type ResultsInfo,
} from "@skywar/common";
import { account, fakeApi, renderSite, type FakeRoutes } from "./fakeApi.tsx";

const NO_META: AccountMeta = { unreadMail: 0, unreadSocial: 0, credits: 0, currentGame: null, isAdmin: false };

/** The answer of GET /me for Alice (account 1), with the header's meta */
function me(meta: Partial<AccountMeta> = {}): { data: AccountInfo } {
    return { data: { ...account("Alice"), meta: { ...NO_META, ...meta } } };
}

const PAGE = { page: 1, pages: 1, total: 1 };

/** The meta of GET /games: the speeds of a server in production */
const SPEEDS = { speeds: ["normal", "fast"], settleMinutes: 30 };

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
        site("/", {}, { currentGame: { id: 3, status: "playing", creator: false } });
        expect(await screen.findByText("Your game 3 is running.")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Back to my game" })).toHaveAttribute("href", "/play/3");
        expect(screen.getAllByRole("link", { name: "Play" })[0]).toHaveAttribute("href", "/play/3");
        expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Leave this game" })).not.toBeInTheDocument();
    });

    it("lets a player leave a game waiting for its players", async () => {
        const { sent } = site(
            "/",
            { "POST /games/3/leave": () => ({ data: [] }) },
            { currentGame: { id: 3, status: "waiting", creator: false } },
        );
        await userEvent.click(await screen.findByRole("button", { name: "Leave this game" }));
        expect(sent.map((r) => r.route)).toContain("POST /games/3/leave");
    });

    it("lets the creator cancel a game waiting for its players", async () => {
        vi.stubGlobal("confirm", () => true);
        const { sent } = site(
            "/",
            { "POST /games/3/cancel": () => ({ data: [] }) },
            { currentGame: { id: 3, status: "waiting", creator: true } },
        );
        await userEvent.click(await screen.findByRole("button", { name: "Cancel this game" }));
        expect(sent.map((r) => r.route)).toContain("POST /games/3/cancel");
    });

    it("offers a new game with the Skatch, the Dangren not yet", async () => {
        site("/", { "GET /games": () => ({ data: [], meta: SPEEDS }) });
        const races = await screen.findByRole("radiogroup", { name: "Your race" });
        expect(within(races).getByRole("radio", { name: "Skatch" })).toBeChecked();
        expect(within(races).getByRole("radio", { name: "Dangren" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Create the game" })).toBeEnabled();
    });
});

describe("the game browser of the home page", () => {
    const open: OpenGameInfo = {
        type: "open-games",
        id: "7",
        attributes: {
            players: [{ name: "Bob", race: Race.RACE0, settled: true }],
            playersMax: 4,
            islands: 15,
            tickSeconds: 60,
            createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
        },
    };

    function playing() {
        const assign = vi.fn();
        vi.stubGlobal("location", { assign, href: "http://localhost/", origin: "http://localhost" });
        return assign;
    }

    it("lists the games waiting, and joins one with the race chosen", async () => {
        const assign = playing();
        const { sent } = site("/", {
            "GET /games": () => ({ data: [open], meta: SPEEDS }),
            "POST /games/7/join": () => ({ data: { type: "games", id: "7" } }),
        });
        const row = await screen.findByRole("row", { name: /Bob/ });
        expect(row).toHaveTextContent("1 / 4");
        expect(row).toHaveTextContent("15 islands");
        expect(row).toHaveTextContent("5 min. ago");
        await userEvent.click(within(row).getByRole("button", { name: "Join" }));
        expect(sent.find((r) => r.route === "POST /games/7/join")?.body).toEqual({ race: Race.RACE0 });
        expect(assign).toHaveBeenCalledWith("/play/7");
    });

    it("creates a game with the race and the settings", async () => {
        const assign = playing();
        const { sent } = site("/", {
            "GET /games": () => ({ data: [], meta: SPEEDS }),
            "POST /games": () => ({ data: { type: "games", id: "8" } }),
        });
        expect(await screen.findByText("No game is waiting for its players. Create one!")).toBeInTheDocument();
        await userEvent.selectOptions(screen.getByLabelText("Players"), "2");
        await userEvent.click(screen.getByRole("radio", { name: "Large" }));
        await userEvent.click(screen.getByRole("radio", { name: "Fast" }));
        await userEvent.click(screen.getByRole("button", { name: "Create the game" }));
        expect(sent.find((r) => r.route === "POST /games")?.body).toEqual({
            players: 2,
            map: "large",
            speed: "fast",
            race: Race.RACE0,
        });
        expect(assign).toHaveBeenCalledWith("/play/8");
    });

    it("shows a player in a game only their game", async () => {
        const { sent } = site(
            "/",
            { "GET /games": () => ({ data: [open], meta: SPEEDS }) },
            { currentGame: { id: 3, status: "waiting", creator: false } },
        );
        expect(await screen.findByText("Your game 3 is waiting for its players.")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Join" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Create the game" })).not.toBeInTheDocument();
        expect(sent.map((r) => r.route)).not.toContain("GET /games");
    });

    it("says why a join is refused", async () => {
        playing();
        site("/", {
            "GET /games": () => ({ data: [open], meta: SPEEDS }),
            "POST /games/7/join": () => ({ status: 409, error: "An account plays one game at a time" }),
        });
        await userEvent.click(await screen.findByRole("button", { name: "Join" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("You are in a game already");
    });

    it("sends the old /games to the home page", async () => {
        const { router } = site("/games", { "GET /games": () => ({ data: [], meta: SPEEDS }) });
        expect(await screen.findByRole("button", { name: "Create the game" })).toBeInTheDocument();
        expect(router.state.location.pathname).toBe("/");
    });

    it("asks the open games again on Refresh", async () => {
        let games: OpenGameInfo[] = [];
        site("/", { "GET /games": () => ({ data: games, meta: SPEEDS }) });
        expect(await screen.findByText("No game is waiting for its players. Create one!")).toBeInTheDocument();
        games = [open];
        await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
        expect(await screen.findByRole("row", { name: /Bob/ })).toBeInTheDocument();
    });

    it("says how long a player has to choose an island, when the server has a limit", async () => {
        site("/", { "GET /games": () => ({ data: [], meta: SPEEDS }) });
        expect(await screen.findByText(/choose your island within 30 minutes/)).toBeInTheDocument();
    });

    it("offers ultra fast only when the server does", async () => {
        site("/", {
            "GET /games": () => ({ data: [], meta: { speeds: ["normal", "fast", "ultrafast"], settleMinutes: 0 } }),
        });
        expect(await screen.findByRole("radio", { name: "Ultra fast" })).toBeInTheDocument();
    });

    it("leaves ultra fast out on a server that does not offer it", async () => {
        site("/", { "GET /games": () => ({ data: [], meta: SPEEDS }) });
        expect(await screen.findByText("No game is waiting for its players. Create one!")).toBeInTheDocument();
        expect(screen.getByRole("radio", { name: "Fast" })).toBeInTheDocument();
        expect(screen.queryByRole("radio", { name: "Ultra fast" })).not.toBeInTheDocument();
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

    it("marks all the mail read, and deletes all of it", async () => {
        const { sent } = site("/mail", {
            "GET /mail?page=1": () => ({ data: [mail], meta: PAGE }),
            "PATCH /mail": () => ({}),
            "DELETE /mail": () => ({}),
        });
        await userEvent.click(await screen.findByRole("button", { name: "Mark all read" }));
        vi.stubGlobal("confirm", () => true);
        await userEvent.click(await screen.findByRole("button", { name: "Delete all" }));
        await vi.waitFor(() => {
            expect(sent.map((r) => r.route)).toContain("DELETE /mail");
        });
        expect(sent.map((r) => r.route)).toContain("PATCH /mail");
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
