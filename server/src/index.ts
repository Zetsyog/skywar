import { createConfig, setLogSink } from "@skywar/engine";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";
import { AccountStore } from "./db/accountStore.ts";
import { CreditStore } from "./db/creditStore.ts";
import { connectPostgres } from "./db/db.ts";
import { GamePlayerStore } from "./db/gamePlayerStore.ts";
import { GameStore } from "./db/gameStore.ts";
import { MailStore } from "./db/mailStore.ts";
import { migrate } from "./db/migrations.ts";
import { PlayerStore } from "./db/playerStore.ts";
import { SessionStore } from "./db/sessionStore.ts";
import { GameEvents } from "./game/events.ts";
import { InProcessGameHost } from "./game/gameHost.ts";
import { PersistentHistory } from "./game/history.ts";
import { getLogger } from "./logger.ts";
import { GamePersister } from "./persistence.ts";
import { configuredProviders } from "./platform/auth/providers.ts";
import type { AuthContext } from "./platform/auth/sessions.ts";
import { seedDevAccount } from "./platform/dev/devAccounts.ts";
import { recordGameEnd } from "./platform/results/results.ts";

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

const db = connectPostgres(serverConfig.databaseUrl);
await migrate(db);
const store = new GameStore(db);
const history = new PersistentHistory(store, (gameId, e) => {
    logger.error("game %d: history write failed: %s", gameId, e instanceof Error ? e.stack : e);
});
let nextId = await store.nextGameId();
const host = new InProcessGameHost(gameConfig, { poolSize: POOL_SIZE, newGameId: () => nextId++, history });
const persister = new GamePersister(host, store, history, { saveIntervalMs: serverConfig.saveInterval * 1000 });
const restored = await persister.restore();
logger.info("%d game(s) restored from the database", restored);
// A dev game starts at once; any other waits for its players to join and settle. A restored game takes its place.
if (host.gameIds().length === 0) host.create(serverConfig.seed, { devSeed: serverConfig.devSeed });
persister.start();

const { auth } = serverConfig;
const accounts: AuthContext = {
    accounts: new AccountStore(db),
    sessions: new SessionStore(db),
    players: new PlayerStore(db),
    gamePlayers: new GamePlayerStore(db),
    mail: new MailStore(db),
    credits: new CreditStore(db),
    publicUrl: auth.publicUrl,
    sessionDays: auth.sessionDays,
};
// The end of a game is written for its accounts; a failure is logged, the game stays ended
host.onGameEnded((end) => {
    recordGameEnd(db, accounts, end).catch((e: unknown) => {
        logger.error("game %d: writing its results failed: %s", end.gameId, e instanceof Error ? e.stack : e);
    });
});

const providers = configuredProviders(auth, auth.publicUrl);
logger.info(
    "login with: %s",
    [...providers.map((p) => p.id), ...(auth.devLogin ? ["dev"] : [])].join(", ") || "nothing (no provider configured)",
);

/** Forget the sessions and signups that expired, and the old mail */
async function purgeExpired() {
    try {
        const sessions = await accounts.sessions.purge();
        const signups = await accounts.accounts.purgeSignups();
        const mail = await accounts.mail.purge();
        if (sessions + signups + mail > 0) {
            logger.info("purged %d expired session(s), %d signup(s), %d old mail", sessions, signups, mail);
        }
    } catch (e) {
        logger.error("purging the expired sessions failed: %s", e instanceof Error ? e.stack : e);
    }
}
await purgeExpired();
const purgeTimer = setInterval(() => void purgeExpired(), 60 * 60 * 1000);

const events = new GameEvents();
const app = createApp(host, {
    clientOrigin: serverConfig.clientOrigin,
    events,
    accounts: {
        context: accounts,
        auth: {
            providers,
            devLogin: auth.devLogin,
            // In dev, a dev account gets a made-up past: games, credits, mail
            ...(serverConfig.devSeed && { onDevLogin: (account) => seedDevAccount(db, accounts, account) }),
        },
    },
    trustProxy: serverConfig.trustProxy,
});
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
    clearInterval(purgeTimer);
    events.close();
    server.close();
    try {
        await persister.stop();
        await db.close();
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
