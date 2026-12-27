import { createConfig, setLogSink } from "@skywar/engine";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";
import { connectPostgres, type Db } from "./db/db.ts";
import { GameStore } from "./db/gameStore.ts";
import { migrate } from "./db/migrations.ts";
import { GameEvents } from "./game/events.ts";
import { InProcessGameHost } from "./game/gameHost.ts";
import { PersistentHistory } from "./game/history.ts";
import { getLogger } from "./logger.ts";
import { GamePersister } from "./persistence.ts";

// The engine's modules log through winston, as the server's own
setLogSink(getLogger);

const logger = getLogger("server");

const gameConfig = createConfig({
    TICK_DURATION: serverConfig.tickDuration,
    TIME_FACTOR: serverConfig.timeFactor,
    PLAYERS_MAX: serverConfig.playersMax,
    ...(serverConfig.devSeed && { START_MATERIAL: 9999, START_ETHER: 9999 }),
});

const POOL_SIZE = 10;

/** The database, and what saves the games in it; none without DATABASE_URL */
let db: Db | undefined;
let persister: GamePersister | undefined;
let host: InProcessGameHost;
if (serverConfig.databaseUrl) {
    db = connectPostgres(serverConfig.databaseUrl);
    await migrate(db);
    const store = new GameStore(db);
    const history = new PersistentHistory(store, (gameId, e) => {
        logger.error("game %d: history write failed: %s", gameId, e instanceof Error ? e.stack : e);
    });
    let nextId = await store.nextGameId();
    host = new InProcessGameHost(gameConfig, { poolSize: POOL_SIZE, newGameId: () => nextId++, history });
    persister = new GamePersister(host, store, history, { saveIntervalMs: serverConfig.saveInterval * 1000 });
    const restored = await persister.restore();
    logger.info("%d game(s) restored from the database", restored);
} else {
    host = new InProcessGameHost(gameConfig, { poolSize: POOL_SIZE });
    logger.warn("no DATABASE_URL: the games live in memory only");
}
// A dev game starts at once; any other waits for its players to join and settle. A restored game takes its place.
if (host.gameIds().length === 0) host.create(serverConfig.seed, { devSeed: serverConfig.devSeed });
persister?.start();

const events = new GameEvents();
const app = createApp(host, { clientOrigin: serverConfig.clientOrigin, events });
const server = app.listen(serverConfig.port, () => {
    logger.info(
        "server listening on port %d (tick %ds, time factor %d)",
        serverConfig.port,
        serverConfig.tickDuration,
        serverConfig.timeFactor,
    );
});

host.start();

async function shutdown(signal: string) {
    logger.info("received %s, shutting down", signal);
    host.stop();
    events.close();
    server.close();
    try {
        await persister?.stop();
        await db?.close();
    } catch (e) {
        logger.error("saving the games on shutdown failed: %s", e instanceof Error ? e.stack : e);
        process.exit(1);
    }
    process.exit(0);
}
process.on("SIGINT", () => {
    void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
});
