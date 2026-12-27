import { GameStatus } from "@skywar/common";
import type { GameStore } from "./db/gameStore.ts";
import type { GameHost } from "./game/gameHost.ts";
import type { PersistentHistory } from "./game/history.ts";
import { getLogger } from "./logger.ts";

const logger = getLogger("persistence");

/** How often the persister looks for games to save */
const CHECK_MS = 1000;

export interface GamePersisterOptions {
    /** A game that changed is saved at most this often, in ms */
    saveIntervalMs: number;
    /**
     * How long an ended game stays hosted once saved, in ms, so its players still see its end: then the host lets
     * it go. 10 minutes by default.
     */
    endedKeepMs?: number;
}

const ENDED_KEEP_MS = 10 * 60 * 1000;

/** The game cannot be restored: it has ended */
export class RestoreRefusedError extends Error {}

/**
 * Saves the host's games to the database as snapshots: a game that changed is written once its last save is
 * `saveIntervalMs` old (a new game at once), so each game saves at its own times; every game on stop. Its chat and
 * fights are written as they come by the PersistentHistory, not here.
 */
export class GamePersister {
    /** For each game: the revision last saved, its status then, and when */
    private readonly saved = new Map<number, { revision: string; status: GameStatus; at: number }>();
    /** The saves being written */
    private readonly saving = new Map<number, Promise<void>>();
    /** When each ended game was first seen ended */
    private readonly endedAt = new Map<number, number>();
    private timer: NodeJS.Timeout | undefined;

    constructor(
        private readonly host: GameHost,
        private readonly store: GameStore,
        private readonly history: PersistentHistory,
        private readonly options: GamePersisterOptions,
    ) {}

    /**
     * Host again the games the database holds that are not over, with their chat and fights. Their saves are
     * spread over the save interval, so they do not all come at the same moment.
     * @returns how many games it restored
     */
    async restore(): Promise<number> {
        const snapshots = await this.store.loadRunning();
        for (const snapshot of snapshots) {
            const id = snapshot.state.id;
            this.history.load(id, await this.store.loadRecords(id));
            this.host.restore(snapshot);
            this.saved.set(id, {
                revision: this.host.revision(id),
                status: this.host.status(id),
                at: Date.now() - Math.random() * this.options.saveIntervalMs,
            });
        }
        return snapshots.length;
    }

    /**
     * Host the game again from its last snapshot: a hosted game goes back to it, one not hosted comes back. The
     * chat messages and fights written since are forgotten, so the ids the game gives again are free.
     * @throws SnapshotUnreadableError when it has no snapshot this server can read
     * @throws RestoreRefusedError when the game, or its snapshot, has ended: its results are written
     * @throws Error "Game pool is full" when the host has no room for it
     */
    async restoreGame(gameId: number): Promise<void> {
        await this.saving.get(gameId);
        await this.history.flush();
        if (this.host.has(gameId) && this.host.status(gameId) === GameStatus.END) {
            throw new RestoreRefusedError("This game has ended: its results are written");
        }
        const snapshot = await this.store.load(gameId);
        if (snapshot.state.status === GameStatus.END) {
            throw new RestoreRefusedError("This game was saved ended: its results are written");
        }
        await this.store.dropRecordsFrom(gameId, snapshot.state.nextChatId, snapshot.state.nextFightId);
        this.history.forget(gameId);
        this.history.load(gameId, await this.store.loadRecords(gameId));
        this.host.restore(snapshot);
        this.saved.set(gameId, { revision: this.host.revision(gameId), status: snapshot.state.status, at: Date.now() });
        this.endedAt.delete(gameId);
        logger.info("game %d restored from its snapshot at tick %d", gameId, snapshot.state.currentTime);
    }

    /**
     * Forget the game: no longer hosted, and gone from the database with its chat, fights and players
     * @returns the accounts that were in it
     */
    async deleteGame(gameId: number): Promise<number[]> {
        if (this.host.has(gameId)) this.host.remove(gameId, { force: true });
        await this.saving.get(gameId);
        await this.history.flush();
        this.saved.delete(gameId);
        this.endedAt.delete(gameId);
        this.history.forget(gameId);
        const accounts = await this.store.delete(gameId);
        logger.info("game %d deleted", gameId);
        return accounts;
    }

    start() {
        this.timer = setInterval(() => void this.saveDue(), CHECK_MS);
        this.timer.unref();
    }

    /** Stop looking for games to save, then save every game that changed and finish writing the history */
    async stop(): Promise<void> {
        clearInterval(this.timer);
        this.timer = undefined;
        await Promise.all(this.host.gameIds().map((id) => this.save(id)));
        await this.history.flush();
    }

    /**
     * Save the games that changed and whose last save is old enough, or whose status changed (it started, it ended:
     * the website reads it from the database), and stop hosting the games ended long enough ago, once their end is
     * saved
     */
    async saveDue(now = Date.now()): Promise<void> {
        const due = this.host.gameIds().filter((id) => {
            const last = this.saved.get(id);
            return !last || now - last.at >= this.options.saveIntervalMs || last.status !== this.host.status(id);
        });
        await Promise.all(due.map((id) => this.save(id)));
        this.removeEnded(now);
    }

    private removeEnded(now: number) {
        const keepMs = this.options.endedKeepMs ?? ENDED_KEEP_MS;
        for (const id of this.host.gameIds()) {
            if (this.host.status(id) !== GameStatus.END) continue;
            const endedAt = this.endedAt.get(id) ?? now;
            this.endedAt.set(id, endedAt);
            if (now - endedAt < keepMs || this.saved.get(id)?.revision !== this.host.revision(id)) continue;
            this.host.remove(id);
            this.saved.delete(id);
            this.endedAt.delete(id);
        }
    }

    /**
     * Save the game if it changed since its last save, after the save being written if there is one; a failed save
     * is logged and tried again later
     */
    private async save(gameId: number): Promise<void> {
        await this.saving.get(gameId);
        const revision = this.host.revision(gameId);
        if (this.saved.get(gameId)?.revision === revision) return;
        const snapshot = this.host.snapshot(gameId);
        const write = this.store
            .save(snapshot)
            .then(() => {
                this.saved.set(gameId, { revision, status: snapshot.state.status, at: Date.now() });
            })
            .catch((e: unknown) => {
                logger.error("game %d: save failed: %s", gameId, e instanceof Error ? e.stack : e);
            })
            .finally(() => {
                this.saving.delete(gameId);
            });
        this.saving.set(gameId, write);
        await write;
    }
}
