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
}

/**
 * Saves the host's games to the database as snapshots: a game that changed is written once its last save is
 * `saveIntervalMs` old (a new game at once), so each game saves at its own times; every game on stop. Its chat and
 * fights are written as they come by the PersistentHistory, not here.
 */
export class GamePersister {
    /** For each game: the revision last saved, and when */
    private readonly saved = new Map<number, { revision: string; at: number }>();
    /** The saves being written */
    private readonly saving = new Map<number, Promise<void>>();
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
                at: Date.now() - Math.random() * this.options.saveIntervalMs,
            });
        }
        return snapshots.length;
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

    /** Save the games that changed and whose last save is old enough */
    async saveDue(now = Date.now()): Promise<void> {
        const due = this.host.gameIds().filter((id) => {
            const last = this.saved.get(id);
            return !last || now - last.at >= this.options.saveIntervalMs;
        });
        await Promise.all(due.map((id) => this.save(id)));
    }

    /**
     * Save the game if it changed since its last save, after the save being written if there is one; a failed save
     * is logged and tried again later
     */
    private async save(gameId: number): Promise<void> {
        await this.saving.get(gameId);
        const revision = this.host.revision(gameId);
        if (this.saved.get(gameId)?.revision === revision) return;
        const write = this.store
            .save(this.host.snapshot(gameId))
            .then(() => {
                this.saved.set(gameId, { revision, at: Date.now() });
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
