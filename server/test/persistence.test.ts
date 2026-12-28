import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GameStatus, Race } from "@skywar/common";
import { type FightRecord, STATE_VERSION, setStatus } from "@skywar/engine";
import type { Db } from "../src/db/db.ts";
import { GameStore } from "../src/db/gameStore.ts";
import { migrate } from "../src/db/migrations.ts";
import { InProcessGameHost } from "../src/game/gameHost.ts";
import { MAX_FIGHT_RECORDS, PersistentHistory } from "../src/game/history.ts";
import { GamePersister } from "../src/persistence.ts";
import { testDb } from "./db.ts";
import { createTestConfig } from "./helpers.ts";

const SAVE_MS = 60_000;

// One database for the file (PGlite takes a second to start), emptied before each test
let db: Db;
beforeAll(async () => {
    db = await testDb();
});
beforeEach(async () => {
    await db.query("TRUNCATE games, chat_messages, fights");
    await db.query("DROP TABLE IF EXISTS kept");
});
afterAll(async () => {
    await db.close();
});

function fight(id: number): FightRecord {
    return { id, tick: id, islandId: 0, attackerId: 0, defenderId: 1, units: [], buildings: [], history: [] };
}

/** A host and its persister on the test database, as the server sets them up */
function server(store = new GameStore(db), onError = vi.fn()) {
    const history = new PersistentHistory(store, onError);
    const host = new InProcessGameHost(createTestConfig(), { poolSize: 5, history });
    const persister = new GamePersister(host, store, history, { saveIntervalMs: SAVE_MS });
    return { host, history, persister, store, onError };
}

describe("migrations", () => {
    it("run once, in order", async () => {
        const fresh = await testDb(false);
        expect(await migrate(fresh)).toEqual([
            "0001_games",
            "0002_accounts",
            "0003_site",
            "0004_credits",
            "0005_preferences",
            "0006_admin",
            "0007_left_games",
        ]);
        expect(await migrate(fresh)).toEqual([]);
        await fresh.close();
    });

    it("keep the players of the games when they learn who is out", async () => {
        const old = await testDb();
        // Back to the schema before 0007_left_games; dropping the column drops its index
        await old.query("ALTER TABLE game_players DROP COLUMN left_at");
        await old.query("CREATE UNIQUE INDEX game_players_current ON game_players (account_id) WHERE result IS NULL");
        await old.query("DELETE FROM schema_migrations WHERE name = '0007_left_games'");
        await old.query("INSERT INTO accounts (display_name) VALUES ('Ada')");
        await old.query(
            "INSERT INTO game_players (game_id, account_id, player_id, race) SELECT 4, id, 0, 'race0' FROM accounts",
        );
        expect(await migrate(old)).toEqual(["0007_left_games"]);
        expect(await old.query("SELECT game_id, left_at FROM game_players")).toEqual([{ game_id: 4, left_at: null }]);
        await old.close();
    });

    it("roll back a migration that fails", async () => {
        await expect(db.transaction(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
        await db.query("CREATE TABLE kept (id integer)");
        await expect(
            db.transaction(async (tx) => {
                await tx.query("INSERT INTO kept VALUES (1)");
                throw new Error("boom");
            }),
        ).rejects.toThrow("boom");
        expect(await db.query("SELECT * FROM kept")).toEqual([]);
    });
});

describe("game store", () => {
    it("saves a game in place of its last save, and gives back the games not over", async () => {
        const { host, store } = server();
        const id = host.create("saved", { devSeed: true });
        await store.save(host.snapshot(id));
        host.update();
        await store.save(host.snapshot(id));
        const [loaded, ...rest] = await store.loadRunning();
        expect(rest).toEqual([]);
        expect(loaded).toEqual(host.snapshot(id));

        setStatus(host.getGame(id)!, GameStatus.END);
        await store.save(host.snapshot(id));
        expect(await store.loadRunning()).toEqual([]);
        expect(await store.nextGameId()).toBe(id + 1);
    });

    it("leaves out a game saved with another state version", async () => {
        const { host, store } = server();
        await store.save(host.snapshot(host.create("old")));
        await db.query("UPDATE games SET state_version = $1", [STATE_VERSION + 1]);
        expect(await store.loadRunning()).toEqual([]);
    });

    it("numbers the first game 0", async () => {
        expect(await new GameStore(db).nextGameId()).toBe(0);
    });

    it("keeps the chat and the last fights of each game, once each", async () => {
        const store = new GameStore(db);
        const message = { id: 0, from: 1, channel: 3, text: "hi", time: 1_766_000_000_000 };
        await store.appendRecords(0, { chat: [message], fights: [fight(0)] });
        await store.appendRecords(0, { chat: [message], fights: [] });
        await store.appendRecords(1, { chat: [], fights: [] });
        expect(await store.loadRecords(0)).toEqual({ chat: [message], fights: [fight(0)] });
        expect(await store.loadRecords(1)).toEqual({ chat: [], fights: [] });

        const many = Array.from({ length: MAX_FIGHT_RECORDS + 1 }, (_, i) => fight(i + 1));
        await store.appendRecords(0, { chat: [], fights: many });
        const { fights } = await store.loadRecords(0);
        expect(fights).toHaveLength(MAX_FIGHT_RECORDS);
        expect(fights[0]?.id).toBe(2);
        expect(fights.at(-1)?.id).toBe(MAX_FIGHT_RECORDS + 1);
    });
});

describe("persistent history", () => {
    it("writes what it is given, in order, but not what it loads", async () => {
        const { history, store } = server();
        const message = { id: 0, from: 0, channel: 1, text: "kept", time: 5 };
        history.append(3, { chat: [message], fights: [] });
        history.load(3, { chat: [{ ...message, id: 1 }], fights: [] });
        history.append(3, { chat: [], fights: [] });
        await history.flush();
        expect((await store.loadRecords(3)).chat).toEqual([message]);
        expect(history.chat(3).map((m) => m.id)).toEqual([0, 1]);
    });

    it("tells of a write that failed, and goes on", async () => {
        const failing = new GameStore(db);
        vi.spyOn(failing, "appendRecords").mockRejectedValueOnce(new Error("disk full"));
        const { history, onError } = server(failing);
        history.append(0, { chat: [{ id: 0, from: 0, channel: 1, text: "lost", time: 0 }], fights: [] });
        history.append(0, { chat: [{ id: 1, from: 0, channel: 1, text: "kept", time: 0 }], fights: [] });
        await history.flush();
        expect(onError).toHaveBeenCalledWith(0, expect.any(Error));
        expect((await failing.loadRecords(0)).chat.map((m) => m.text)).toEqual(["kept"]);
    });
});

describe("game persister", () => {
    it("saves a new game at once, then a changed game once its last save is old enough", async () => {
        const { host, persister, store } = server();
        const save = vi.spyOn(store, "save");
        const id = host.create("fresh", { devSeed: true });
        const start = Date.now();
        await persister.saveDue(start);
        expect(save).toHaveBeenCalledTimes(1);
        await persister.saveDue(start + SAVE_MS); // unchanged: nothing to write
        expect(save).toHaveBeenCalledTimes(1);
        host.update();
        await persister.saveDue(start + 1000); // changed, but saved too recently
        expect(save).toHaveBeenCalledTimes(1);
        await persister.saveDue(Date.now() + SAVE_MS);
        expect(save).toHaveBeenCalledTimes(2);
        expect((await store.loadRunning())[0]?.state.currentTime).toBe(host.getGame(id)!.currentTime);
    });

    it("logs a save that failed and tries again at the next check", async () => {
        const { host, persister, store } = server();
        const save = vi.spyOn(store, "save").mockRejectedValueOnce(new Error("down"));
        host.create("retry");
        await persister.saveDue();
        await persister.saveDue();
        expect(save).toHaveBeenCalledTimes(2);
        expect(await store.loadRunning()).toHaveLength(1);
    });

    it("saves every changed game on stop, and the next server goes on with them", async () => {
        const first = server();
        first.persister.start();
        const id = first.host.create("kept", { devSeed: true });
        const other = first.host.create("lobby");
        first.host.update();
        first.host.applyOrder(id, 0, { kind: "writeChat", text: "still here?", channel: 1, time: 5 });
        const before = first.host.snapshot(id);
        await first.persister.stop();

        const next = server();
        expect(await next.persister.restore()).toBe(2);
        expect(next.host.gameIds()).toEqual([id, other]);
        expect(next.host.isDevGame(id)).toBe(true);
        const restored = next.host.snapshot(id);
        expect({ ...restored.state, startTime: 0 }).toEqual({ ...before.state, startTime: 0 });
        expect(next.host.view(id, 0, { kind: "chat", since: -1 }).map((m) => m.text)).toEqual(["still here?"]);
        expect(await next.store.nextGameId()).toBe(other + 1);
        // just restored: nothing to write until it changes
        const save = vi.spyOn(next.store, "save");
        await next.persister.saveDue(Date.now() + SAVE_MS);
        expect(save).not.toHaveBeenCalled();
    });

    it("saves a game at once when its status changes", async () => {
        const { host, persister, store } = server();
        const save = vi.spyOn(store, "save");
        const id = host.create("lobby");
        const start = Date.now();
        await persister.saveDue(start);
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        await persister.saveDue(start + 1000); // changed, saved too recently, same status
        expect(save).toHaveBeenCalledTimes(1);
        host.applyOrder(id, 0, { kind: "cancelGame" });
        await persister.saveDue(start + 2000);
        expect(save).toHaveBeenCalledTimes(2);
        expect(await store.loadRunning()).toEqual([]);
    });

    it("stops hosting an ended game once its end is saved and old enough", async () => {
        const { host, persister, store } = server();
        const id = host.create("over");
        const kept = host.create("lobby");
        host.applyOrder(id, null, { kind: "join", name: "Ada", race: Race.RACE0 });
        host.applyOrder(id, 0, { kind: "cancelGame" });
        const now = Date.now();
        await persister.saveDue(now);
        expect(host.has(id)).toBe(true);
        await persister.saveDue(now + 10 * 60 * 1000);
        expect(host.gameIds()).toEqual([kept]);
        expect(await store.loadRunning()).toHaveLength(1);
    });
});
