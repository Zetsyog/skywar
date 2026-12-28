import { GAME_SPEEDS } from "@skywar/common";
import { createConfig, setLogSink } from "@skywar/engine";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";
import { AccountStore } from "./db/accountStore.ts";
import { AdminStore } from "./db/adminStore.ts";
import { CreditStore } from "./db/creditStore.ts";
import { connectPostgres } from "./db/db.ts";
import { GamePlayerStore } from "./db/gamePlayerStore.ts";
import { GameStore } from "./db/gameStore.ts";
import { MailStore } from "./db/mailStore.ts";
import { migrate } from "./db/migrations.ts";
import { PlayerStore } from "./db/playerStore.ts";
import { PreferenceStore } from "./db/preferenceStore.ts";
import { SessionStore } from "./db/sessionStore.ts";
import { GameEvents } from "./game/events.ts";
import { InProcessGameHost } from "./game/gameHost.ts";
import { PersistentHistory } from "./game/history.ts";
import { getLogger } from "./logger.ts";
import { GamePersister } from "./persistence.ts";
import { configuredProviders } from "./platform/auth/providers.ts";
import type { AuthContext } from "./platform/auth/sessions.ts";
import { seedDevAccount } from "./platform/dev/devAccounts.ts";
import { Seats } from "./platform/games/seats.ts";
import { removeUnsettled } from "./platform/games/settleTimeout.ts";
import { GameLives } from "./platform/results/results.ts";

// The engine's modules log through winston, as the server's own
setLogSink(getLogger);

const logger = getLogger("server");

const gameConfig = createConfig({
    TICK_DURATION: serverConfig.tickDuration,
    TIME_FACTOR: serverConfig.timeFactor,
    PLAYERS_MAX: serverConfig.playersMax,
    ...(serverConfig.devSeed && { START_MATERIAL: 9999, START_ETHER: 9999 }),
});

const db = connectPostgres(serverConfig.databaseUrl);
try {
    await db.query("SELECT 1");
} catch (e) {
    // Never log the URL itself: it may hold the password
    let target = "DATABASE_URL";
    try {
        const u = new URL(serverConfig.databaseUrl);
        target = `${u.hostname}:${u.port || 5432}/${u.pathname.slice(1)}`;
    } catch {
        // not a URL: keep the generic name
    }
    const first: unknown = e instanceof AggregateError ? e.errors[0] : undefined;
    const reason = first instanceof Error ? first.message : e instanceof Error ? e.message : e;
    logger.error(
        "cannot reach the database at %s (%s). Is PostgreSQL running? In dev, start it with `npm run db:start`; otherwise check DATABASE_URL.",
        target,
        reason,
    );
    process.exit(1);
}
await migrate(db);
const store = new GameStore(db);
const history = new PersistentHistory(store, (gameId, e) => {
    logger.error("game %d: history write failed: %s", gameId, e instanceof Error ? e.stack : e);
});
let nextId = await store.nextGameId();
const host = new InProcessGameHost(gameConfig, { poolSize: serverConfig.gamePool, newGameId: () => nextId++, history });
const persister = new GamePersister(host, store, history, { saveIntervalMs: serverConfig.saveInterval * 1000 });
const restored = await persister.restore();
logger.info("%d game(s) restored from the database", restored);
// In dev, a dev game, which starts at once; the other games come from the game browser
if (serverConfig.devSeed && !host.gameIds().some((id) => host.isDevGame(id))) {
    host.create(serverConfig.seed, { devSeed: true });
}
persister.start();

const { auth } = serverConfig;
const accounts: AuthContext = {
    accounts: new AccountStore(db),
    sessions: new SessionStore(db),
    players: new PlayerStore(db),
    gamePlayers: new GamePlayerStore(db),
    mail: new MailStore(db),
    credits: new CreditStore(db),
    preferences: new PreferenceStore(db),
    admin: new AdminStore(db),
    adminAccounts: serverConfig.adminAccounts,
    publicUrl: auth.publicUrl,
    sessionDays: auth.sessionDays,
};
const seats = new Seats(accounts.gamePlayers);
// The life of a game is written for its accounts: its end, and the mail
const lives = new GameLives(host, db, accounts, seats);

const providers = configuredProviders(auth, auth.publicUrl);
logger.info(
    "login with: %s",
    [...providers.map((p) => p.id), ...(auth.devLogin ? ["dev"] : [])].join(", ") || "nothing (no provider configured)",
);

/** Forget the sessions, signups and bans that expired, and the old mail */
async function purgeExpired() {
    try {
        const sessions = await accounts.sessions.purge();
        const signups = await accounts.accounts.purgeSignups();
        const mail = await accounts.mail.purge();
        const bans = await accounts.accounts.purgeBans();
        if (sessions + signups + mail + bans > 0) {
            logger.info(
                "purged %d expired session(s), %d signup(s), %d old mail, %d ban(s) run out",
                sessions,
                signups,
                mail,
                bans,
            );
        }
    } catch (e) {
        logger.error("purging the expired sessions failed: %s", e instanceof Error ? e.stack : e);
    }
}
await purgeExpired();
const purgeTimer = setInterval(() => void purgeExpired(), 60 * 60 * 1000);

const serverStart = Date.now();
const settleTimer = setInterval(() => {
    void removeUnsettled(accounts, host, seats, { minutes: serverConfig.settleTimeout, serverStart });
}, 60 * 1000);

const events = new GameEvents();
const app = createApp(host, {
    clientOrigin: serverConfig.clientOrigin,
    allowLocalNetwork: serverConfig.allowLocalNetwork,
    events,
    accounts: {
        context: accounts,
        db,
        adminGames: {
            list: (page) => store.list(page),
            isSaved: (gameId) => store.isSaved(gameId),
            restore: (gameId) => persister.restoreGame(gameId),
            delete: (gameId) => persister.deleteGame(gameId),
        },
        seats,
        lives,
        // Ultra fast is for debugging: not in production
        speeds: GAME_SPEEDS.filter((speed) => !serverConfig.isProduction || speed !== "ultrafast"),
        settleMinutes: serverConfig.settleTimeout,
        auth: {
            providers,
            devLogin: auth.devLogin,
            // In dev, a dev account gets a made-up past: games, credits, mail
            ...(serverConfig.devSeed && { onDevLogin: (account) => seedDevAccount(db, accounts, account) }),
        },
    },
    trustProxy: serverConfig.trustProxy,
    staticDir: serverConfig.staticDir,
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
    clearInterval(settleTimer);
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
