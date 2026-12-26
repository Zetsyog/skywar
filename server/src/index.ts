import { createConfig, setLogSink } from "@skywar/engine";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";
import { GameEvents } from "./events.ts";
import { InProcessGameHost } from "./gameHost.ts";
import { getLogger } from "./logger.ts";

// The engine's modules log through winston, as the server's own
setLogSink(getLogger);

const logger = getLogger("server");

const gameConfig = createConfig({
    TICK_DURATION: serverConfig.tickDuration,
    TIME_FACTOR: serverConfig.timeFactor,
    PLAYERS_MAX: serverConfig.playersMax,
    ...(serverConfig.devSeed && { START_MATERIAL: 9999, START_ETHER: 9999 }),
});

const host = new InProcessGameHost(gameConfig, { poolSize: 10 });
// A dev game starts at once; any other waits for its players to join and settle
host.create(serverConfig.seed, { devSeed: serverConfig.devSeed });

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

function shutdown(signal: string) {
    logger.info("received %s, shutting down", signal);
    host.stop();
    events.close();
    server.close(() => process.exit(0));
}
process.on("SIGINT", () => {
    shutdown("SIGINT");
});
process.on("SIGTERM", () => {
    shutdown("SIGTERM");
});
