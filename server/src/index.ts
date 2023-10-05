import express, { Express, Request, Response } from "express";
import cors from "cors";
import { createServer } from "http";

import { ClientToServerEvents, ServerToClientEvents, InterServerEvents } from "Common/Socket";
import path from "path";
import dotenv from "dotenv";
import { Game } from "./Game";
import { GameLogic } from "./GameLogic";
import { ServerSocketData } from "./Socket";
import { GameStatus } from "Common/Data";
import { registerOriginalBuildings } from "./BuildingLogic";
import { registerOriginalShips } from "./ShipLogic";
import GameManager from "./GameManager";

// Check if running prod or dev
const ENV = process.env.NODE_ENV || "dev";

// Load .env file
const envPath = path.join(__dirname, "../.env." + ENV);
console.log("Loading env from: " + envPath);
dotenv.config({ path: envPath });

// Retrieve config env vars
const port = process.env.PORT || 3000;

const app: Express = express();
const server = createServer(app);
app.use(express.json());
app.use(cors({
    origin: "*"
}));

app.get('/', (req: Request, res: Response) => {
    res.send('Express + TypeScript Server');
});

server.listen(port, () => {
    console.log(`[server]: Server is running at http://localhost:${port}`);
});

const seed = "skywardabest"
const gameLogic = new GameLogic();
gameLogic.config.TICK_DURATION = 15;
gameLogic.config.BUILDING_BTIME_RATIO = 0.001;
gameLogic.config.SHIP_BTIME_RATIO = 0.001;
gameLogic.config.POPULATION_GROW_TIME_RATIO = 0.001;
gameLogic.config.START_MATERIAL = 9999;
gameLogic.config.START_ETHER = 9999;
registerOriginalBuildings(gameLogic);
registerOriginalShips(gameLogic);

const manager = new GameManager(gameLogic, 10);
app.use("/game", manager.router);
manager.startGame(seed);

manager.games[0].setStatus(GameStatus.PLAY);


function gameLoop() {
    manager.update();
}
// TODO config update time
setInterval(gameLoop, 1000);