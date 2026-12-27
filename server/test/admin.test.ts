import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
    type AccountInfo,
    type AdminAccountDetailInfo,
    type AdminAccountInfo,
    type AdminGameInfo,
    type AdminLogInfo,
    type ChatReportInfo,
    GameStatus,
    PlayerStatus,
    Race,
    Tile,
} from "@skywar/common";
import { type AccountsServer, Browser, startAccountsServer } from "./accounts.ts";

let server: AccountsServer;

beforeEach(async () => {
    server = await startAccountsServer({}, { poolSize: 5, adminAccounts: "dev:root, boss@site.test" });
});

afterEach(async () => {
    await server.close();
});

/** A browser logged in with the dev login, and the id of its account */
async function player(name: string): Promise<{ browser: Browser; id: number }> {
    const browser = new Browser(server.base);
    const answer = await browser.post("/auth/dev", { name });
    return { browser, id: Number((answer.body?.data as { id: string }).id) };
}

/** The admin of ADMIN_ACCOUNTS */
const admin = () => player("Root");

/** @returns the game Ada creates and Bob and Cid join, each settled, running */
async function runningGame(): Promise<{ gameId: number; players: { browser: Browser; id: number }[] }> {
    const players = [await player("Ada"), await player("Bob"), await player("Cid")];
    const [ada] = players;
    const answer = await ada!.browser.post("/games", { players: 3, map: "small", speed: "fast", race: Race.RACE0 });
    const gameId = Number((answer.body?.data as { id: string }).id);
    for (const island of server.host.getGame(gameId)?.islands ?? []) {
        island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
    }
    for (const [i, p] of players.entries()) {
        if (i > 0) await p.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 });
        await p.browser.post(`/game/${gameId.toString()}/settle`, { islandId: i, x: 12, y: 12 });
    }
    expect(server.host.status(gameId)).toBe(GameStatus.PLAY);
    await server.persister.saveDue();
    return { gameId, players };
}

/** @returns the game Ada creates and Bob joins, waiting for a third player */
async function waitingGame() {
    const ada = await player("Ada");
    const bob = await player("Bob");
    const answer = await ada.browser.post("/games", { players: 3, map: "small", speed: "fast", race: Race.RACE0 });
    const gameId = Number((answer.body?.data as { id: string }).id);
    await bob.browser.post(`/games/${gameId.toString()}/join`, { race: Race.RACE0 });
    await server.persister.saveDue();
    return { gameId, ada, bob };
}

async function mailKinds(accountId: number): Promise<string[]> {
    return (await server.context.mail.list(accountId, 1)).rows.map((m) => m.kind);
}

async function logActions(browser: Browser): Promise<string[]> {
    return ((await browser.get("/admin/log")).body?.data as AdminLogInfo[]).map((e) => e.attributes.action);
}

describe("the admin role", () => {
    it("keeps the admin routes from everyone else", async () => {
        expect((await new Browser(server.base).get("/admin/accounts")).status).toBe(401);
        const ada = await player("Ada");
        expect((await ada.browser.get("/admin/accounts")).status).toBe(403);
        expect(((await ada.browser.get("/me")).body?.data as AccountInfo).meta?.isAdmin).toBe(false);
    });

    it("comes from an identity or an email of ADMIN_ACCOUNTS, or from the role", async () => {
        const root = await admin();
        expect((await root.browser.get("/admin/accounts")).status).toBe(200);
        expect(((await root.browser.get("/me")).body?.data as AccountInfo).meta?.isAdmin).toBe(true);

        const boss = await player("Boss");
        await server.db.query("UPDATE accounts SET email = 'Boss@site.test' WHERE id = $1", [boss.id]);
        expect((await boss.browser.get("/admin/accounts")).status).toBe(200);

        const ada = await player("Ada");
        await server.context.accounts.setAdmin(ada.id, true);
        expect((await ada.browser.get("/admin/accounts")).status).toBe(200);
        const found = (await root.browser.get("/admin/accounts")).body?.data as AdminAccountInfo[];
        expect(found.map((a) => [a.attributes.displayName, a.attributes.admin])).toEqual([
            ["Root", "config"],
            ["Boss", "config"],
            ["Ada", "role"],
        ]);
    });
});

describe("the accounts", () => {
    it("are searched by the start of a name, an id or an email", async () => {
        const root = await admin();
        const ada = await player("Ada");
        await player("Adam");
        const names = async (q: string) =>
            (
                (await root.browser.get(`/admin/accounts?q=${encodeURIComponent(q)}`)).body?.data as AdminAccountInfo[]
            ).map((a) => a.attributes.displayName);
        expect(await names("ad")).toEqual(["Ada", "Adam"]);
        expect(await names(ada.id.toString())).toEqual(["Ada"]);
        expect(await names("%")).toEqual([]);
        const detail = (await root.browser.get(`/admin/accounts/${ada.id.toString()}`)).body
            ?.data as AdminAccountDetailInfo;
        expect(detail.attributes).toMatchObject({
            identities: [{ provider: "dev", name: "Ada" }],
            sessions: 1,
            games: 0,
            openReports: 0,
            ban: null,
        });
        expect((await root.browser.get("/admin/accounts/999")).status).toBe(404);
    });

    it("are banned: logged out, no login, out of their running game as if they gave up", async () => {
        const root = await admin();
        const { gameId, players } = await runningGame();
        const bob = players[1]!;
        const ban = await root.browser.post(`/admin/accounts/${bob.id.toString()}/ban`, { reason: "Insults", days: 3 });
        expect(ban.status).toBe(200);
        expect((ban.body?.data as AdminAccountInfo).attributes.ban).toMatchObject({ reason: "Insults" });
        expect((await bob.browser.get("/me")).status).toBe(401);
        const login = await new Browser(server.base).post("/auth/dev", { name: "Bob" });
        expect(login.status).toBe(403);
        expect(login.body?.errors?.[0]?.detail).toMatch(/Insults/);
        expect(server.host.getGame(gameId)?.players[1]?.status).toBe(PlayerStatus.ABANDON);
        expect(server.host.status(gameId)).toBe(GameStatus.PLAY);
        expect(await logActions(root.browser)).toEqual(["ban"]);
    });

    it("lift a ban when it runs out, or when an admin lifts it", async () => {
        const root = await admin();
        const ada = await player("Ada");
        await root.browser.post(`/admin/accounts/${ada.id.toString()}/ban`, { reason: "Spam" });
        expect((await new Browser(server.base).post("/auth/dev", { name: "Ada" })).status).toBe(403);
        await server.db.query("UPDATE accounts SET banned_until = now() - interval '1 second' WHERE id = $1", [ada.id]);
        expect((await new Browser(server.base).post("/auth/dev", { name: "Ada" })).status).toBe(200);
        expect(await server.context.accounts.purgeBans()).toBe(1);

        await root.browser.post(`/admin/accounts/${ada.id.toString()}/ban`, { reason: "Spam" });
        expect((await root.browser.request("DELETE", `/admin/accounts/${ada.id.toString()}/ban`)).status).toBe(200);
        expect((await root.browser.request("DELETE", `/admin/accounts/${ada.id.toString()}/ban`)).status).toBe(404);
        expect((await new Browser(server.base).post("/auth/dev", { name: "Ada" })).status).toBe(200);
        expect(await mailKinds(ada.id)).toEqual(["banLifted"]);
        expect(await logActions(root.browser)).toEqual(["unban", "ban", "ban"]);
    });

    it("are taken out of a waiting game when banned: the creator's is cancelled", async () => {
        const root = await admin();
        const { gameId, ada, bob } = await waitingGame();
        await root.browser.post(`/admin/accounts/${bob.id.toString()}/ban`, { reason: "Cheat" });
        expect(server.host.getGame(gameId)?.players.map((p) => p.name)).toEqual(["Ada"]);
        expect(await server.context.gamePlayers.current(bob.id)).toBeNull();
        await root.browser.post(`/admin/accounts/${ada.id.toString()}/ban`, { reason: "Cheat" });
        expect(server.host.status(gameId)).toBe(GameStatus.END);
        expect(await server.context.gamePlayers.current(ada.id)).toBeNull();
    });

    it("cannot ban their admin or an admin", async () => {
        const root = await admin();
        expect((await root.browser.post(`/admin/accounts/${root.id.toString()}/ban`, { reason: "x" })).status).toBe(
            400,
        );
        const ada = await player("Ada");
        await server.context.accounts.setAdmin(ada.id, true);
        expect((await root.browser.post(`/admin/accounts/${ada.id.toString()}/ban`, { reason: "x" })).status).toBe(409);
    });

    it("get a new display name, and a warning, by mail", async () => {
        const root = await admin();
        const ada = await player("Ada");
        await player("Bob");
        const path = `/admin/accounts/${ada.id.toString()}`;
        expect((await root.browser.request("PATCH", path, { displayName: "bob" })).status).toBe(409);
        expect((await root.browser.request("PATCH", path, { displayName: "Ada Lovelace" })).status).toBe(200);
        expect((await server.context.accounts.byId(ada.id))?.displayName).toBe("Ada Lovelace");
        expect((await root.browser.post(`${path}/warn`, { text: "Be nice" })).status).toBe(200);
        expect(await mailKinds(ada.id)).toEqual(["adminWarning", "renamedByAdmin"]);
        expect(await logActions(root.browser)).toEqual(["warn", "rename"]);
    });
});

describe("the games", () => {
    it("are listed from the database, with their accounts", async () => {
        const root = await admin();
        const { gameId } = await runningGame();
        const [game] = (await root.browser.get("/admin/games")).body?.data as AdminGameInfo[];
        expect(game).toMatchObject({
            id: gameId.toString(),
            attributes: { status: "playing", hosted: true, devGame: false },
        });
        expect(game?.attributes.players.map((p) => p.displayName)).toEqual(["Ada", "Bob", "Cid"]);
    });

    it("are stopped: a running one ends with its results", async () => {
        const root = await admin();
        const { gameId, players } = await runningGame();
        server.host.getGame(gameId)!.players[2]!.frags = 3;
        expect((await root.browser.post(`/admin/games/${gameId.toString()}/stop`)).status).toBe(200);
        expect(server.host.status(gameId)).toBe(GameStatus.END);
        const ranks = await server.context.gamePlayers.players(gameId);
        expect(ranks.map((p) => [p.displayName, p.rank])).toEqual([
            ["Cid", 1],
            ["Ada", 2],
            ["Bob", 3],
        ]);
        expect((await mailKinds(players[0]!.id)).slice(0, 3)).toEqual(["gameStopped", "gameEnded", "gameStarted"]);
        expect((await root.browser.post(`/admin/games/${gameId.toString()}/stop`)).status).toBe(400);
        expect(await logActions(root.browser)).toEqual(["stopGame"]);
    });

    it("are stopped: a waiting one is cancelled", async () => {
        const root = await admin();
        const { gameId, bob } = await waitingGame();
        expect((await root.browser.post(`/admin/games/${gameId.toString()}/stop`)).status).toBe(200);
        expect(await server.context.gamePlayers.current(bob.id)).toBeNull();
        expect(await mailKinds(bob.id)).toEqual(["gameStopped", "gameCancelled"]);
    });

    it("are deleted, with their records, and their players are free", async () => {
        const root = await admin();
        const { gameId, players } = await runningGame();
        await players[0]!.browser.post(`/game/${gameId.toString()}/chat`, { text: "hello", channel: 0b111 });
        expect((await root.browser.request("DELETE", `/admin/games/${gameId.toString()}`)).status).toBe(200);
        expect(server.host.has(gameId)).toBe(false);
        expect(await server.db.query("SELECT 1 FROM games WHERE id = $1", [gameId])).toEqual([]);
        expect(await server.db.query("SELECT 1 FROM chat_messages WHERE game_id = $1", [gameId])).toEqual([]);
        expect(await server.context.gamePlayers.current(players[1]!.id)).toBeNull();
        expect(await mailKinds(players[1]!.id)).toContain("gameDeleted");
        expect((await root.browser.request("DELETE", `/admin/games/${gameId.toString()}`)).status).toBe(404);
    });

    it("are restored from their last snapshot, without what came after", async () => {
        const root = await admin();
        const { gameId, players } = await runningGame();
        const path = `/game/${gameId.toString()}`;
        await players[0]!.browser.post(`${path}/chat`, { text: "before", channel: 0b111 });
        await server.persister.saveDue(Date.now() + 120_000);
        const saved = server.host.getGame(gameId)!.currentTime;
        server.host.update();
        await players[0]!.browser.post(`${path}/chat`, { text: "after", channel: 0b111 });
        expect(server.host.getGame(gameId)!.currentTime).toBe(saved + 1);

        expect((await root.browser.post(`/admin/games/${gameId.toString()}/restore`)).status).toBe(200);
        expect(server.host.getGame(gameId)!.currentTime).toBe(saved);
        const chat = async () =>
            ((await players[1]!.browser.get(`${path}/chat`)).body?.data as { text: string }[]).map((m) => m.text);
        expect(await chat()).toEqual(["before"]);
        await players[0]!.browser.post(`${path}/chat`, { text: "again", channel: 0b111 });
        await server.persister.stop();
        expect(
            (await server.db.query<{ text: string }>("SELECT text FROM chat_messages ORDER BY id")).map((r) => r.text),
        ).toEqual(["before", "again"]);
        expect(await logActions(root.browser)).toEqual(["restoreGame"]);
    });

    it("are not restored once ended", async () => {
        const root = await admin();
        const { gameId } = await runningGame();
        await root.browser.post(`/admin/games/${gameId.toString()}/stop`);
        expect((await root.browser.post(`/admin/games/${gameId.toString()}/restore`)).status).toBe(409);
        expect((await root.browser.post("/admin/games/99/restore")).status).toBe(404);
    });
});

describe("the chat reports", () => {
    it("keep a message another player wrote and the messages around it, once per player", async () => {
        const { gameId, players } = await runningGame();
        const [ada, bob, cid] = players;
        const path = `/game/${gameId.toString()}/chat`;
        await ada!.browser.post(path, { text: "hi all", channel: 0b111 });
        await bob!.browser.post(path, { text: "you are bad", channel: 0b111 });
        await bob!.browser.post(path, { text: "secret to Ada", channel: 0b001 });
        await ada!.browser.post(path, { text: "rude", channel: 0b111 });

        expect((await ada!.browser.post(`${path}/1/report`, { reason: "Insult" })).status).toBe(200);
        expect((await ada!.browser.post(`${path}/1/report`, { reason: "Insult" })).status).toBe(409);
        expect((await ada!.browser.post(`${path}/0/report`, { reason: "Mine" })).status).toBe(400);
        expect((await cid!.browser.post(`${path}/2/report`, { reason: "Unseen" })).status).toBe(404);
        expect((await cid!.browser.post(`${path}/1/report`, { reason: "" })).status).toBe(400);

        const root = await admin();
        const [report] = (await root.browser.get("/admin/reports")).body?.data as ChatReportInfo[];
        expect(report?.attributes).toMatchObject({
            gameId,
            messageId: 1,
            reporter: { displayName: "Ada" },
            reported: { displayName: "Bob" },
            reason: "Insult",
            resolution: null,
        });
        expect(report?.attributes.context.map((m) => [m.fromName, m.text])).toEqual([
            ["Ada", "hi all"],
            ["Bob", "you are bad"],
            ["Bob", "secret to Ada"],
            ["Ada", "rude"],
        ]);
        const detail = (await root.browser.get(`/admin/accounts/${bob!.id.toString()}`)).body
            ?.data as AdminAccountDetailInfo;
        expect(detail.attributes.openReports).toBe(1);

        const resolve = `/admin/reports/${report?.id ?? ""}/resolve`;
        expect((await root.browser.post(resolve, { resolution: "dismissed" })).status).toBe(200);
        expect((await root.browser.post(resolve, { resolution: "dismissed" })).status).toBe(409);
        expect((await root.browser.get("/admin/reports")).body?.data).toEqual([]);
        const [resolved] = (await root.browser.get("/admin/reports?status=resolved")).body?.data as ChatReportInfo[];
        expect(resolved?.attributes).toMatchObject({ resolution: "dismissed", resolvedBy: { displayName: "Root" } });
        expect(await logActions(root.browser)).toEqual(["resolveReport"]);
    });
});
