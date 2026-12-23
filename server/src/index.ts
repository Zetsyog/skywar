import { GameStatus } from "@skywar/common";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";
import { setStatus } from "./game.ts";
import { GameManager } from "./gameManager.ts";
import { getLogger } from "./logger.ts";
import { createConfig } from "./state.ts";

const logger = getLogger("server");

const gameConfig = createConfig({
    TICK_DURATION: serverConfig.tickDuration,
    TIME_FACTOR: serverConfig.timeFactor,
    ...(serverConfig.devSeed && { START_MATERIAL: 9999, START_ETHER: 9999 }),
});

const manager = new GameManager(gameConfig, 10);
const game = manager.startGame(serverConfig.seed, { devSeed: serverConfig.devSeed });
setStatus(game, GameStatus.PLAY);

const app = createApp(manager, { clientOrigin: serverConfig.clientOrigin });
const server = app.listen(serverConfig.port, () => {
    logger.info(
        "server listening on port %d (tick %ds, time factor %d)",
        serverConfig.port,
        serverConfig.tickDuration,
        serverConfig.timeFactor,
    );
});

manager.start();

function shutdown(signal: string) {
    logger.info("received %s, shutting down", signal);
    manager.stop();
    server.close(() => process.exit(0));
}
process.on("SIGINT", () => {
    shutdown("SIGINT");
});
process.on("SIGTERM", () => {
    shutdown("SIGTERM");
});
