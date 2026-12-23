import { GameStatus } from "@skywar/common";
import { createApp } from "./app.ts";
import { registerOriginalBuildings } from "./BuildingLogic.ts";
import { serverConfig } from "./config.ts";
import { GameLogic } from "./GameLogic.ts";
import GameManager from "./GameManager.ts";
import { getLogger } from "./logger.ts";
import { registerOriginalShips } from "./ShipLogic.ts";

const logger = getLogger("server");

const gameLogic = new GameLogic();
gameLogic.config.TICK_DURATION = serverConfig.tickDuration;
gameLogic.config.TIME_FACTOR = serverConfig.timeFactor;
if (serverConfig.devSeed) {
    gameLogic.config.START_MATERIAL = 9999;
    gameLogic.config.START_ETHER = 9999;
}
registerOriginalBuildings(gameLogic);
registerOriginalShips(gameLogic);

const manager = new GameManager(gameLogic, 10);
const game = manager.startGame(serverConfig.seed, { devSeed: serverConfig.devSeed });
game.setStatus(GameStatus.PLAY);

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
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
