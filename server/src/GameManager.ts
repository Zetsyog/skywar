import { Construction, Race, ShipType } from "Common/Data";
import { Game } from "./Game";
import { GameLogic } from "./GameLogic";
import { Request, Router } from "express";
import { BuildRequest, Network } from "./Network";
import { ResponseWithErrors, ResourceObject, Response } from 'ts-json-api';
import { StatusCodes } from "http-status-codes";
import winston from "winston";
import Player, { PlayerProfile } from "./Player";
import WorldGenerator from "./WorldGenerator";

const logger = winston.loggers.get("skywar").child({ moduleName: "GameManager" });

export default class GameManager {
    logic: GameLogic;
    poolSize: number;
    runningGames: number = 0;
    games: Game[] = [];
    router: Router = Router();
    worldGenerator: WorldGenerator;

    constructor(gameConfig: GameLogic, poolSize: number) {
        this.logic = gameConfig;
        this.poolSize = poolSize;
        this.worldGenerator = new WorldGenerator();
        this.initRouter();
    }

    initRouter() {
        function getPlayerIdFromReq(req: any): number {
            // TODO
            return 0;
        }
        // island info
        this.router.get("/:gid/island/:id", (req, res) => {
            const gid = Number(req.params.gid)
            if (isNaN(gid)) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid game id", "Game id must be a valid number", req.url);
                return;
            }

            const game = this.getGame(gid);
            if (!game) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Game not found", "Cannot find any game with the given id", req.url);
                return
            }

            let playerId = getPlayerIdFromReq(req);
            if (playerId == -1) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Not logged in", "Cannot find any player with the given id", req.url);
                return;
            }

            const id = Number(req.params.id);
            if (isNaN(id)) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid island id", "Island id must be a valid number", req.url);
                return;
            }

            const island = game.getIsland(id);
            if (!island) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Island not found", "Cannot find any island with the given id", req.url);
                return;
            }
            // TODO: hide some info if player is the not owner
            Network.sendOkResponseWithData(res, island.getIslandInfo());
        });

        // game info
        this.router.get("/:gid", (req, res) => {
            const gid = Number(req.params.gid)
            if (isNaN(gid)) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid game id", "Game id must be a valid number", req.url);
                return;
            }

            const game = this.getGame(gid);
            if (!game) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Game not found", "Cannot find any game with the given id", req.url);
                return
            }

            let playerId = getPlayerIdFromReq(req);
            if (playerId == -1) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Not logged in", "Cannot find any player with the given id", req.url);
                return;
            }

            Network.sendOkResponseWithData(res, game.getGameInfo(playerId));
        });

        // start a construction
        this.router.post("/:gid/build", (req: Request, res) => {
            const gid = Number(req.params.gid)
            if (isNaN(gid)) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid game id", "Game id must be a valid number", req.url);
                return;
            }

            const game = this.getGame(gid);
            if (!game) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Game not found", "Cannot find any game with the given id", req.url);
                return
            }

            let playerId = getPlayerIdFromReq(req);
            if (playerId == -1) {
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Not logged in", "Cannot find any player with the given id", req.url);
                return;
            }

            let buildRequest = new BuildRequest(req.body);
            try {
                buildRequest.validate();
            } catch (e) {
                let message = "Error validating request: ";
                if (e instanceof Error) {
                    message += e.message;
                }
                Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid request body", message, req.url);
                return;
            }
            if (Construction.isBuilding(buildRequest.type)) {
                if (!buildRequest.x || !buildRequest.y) {
                    Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid request body", "Request body must be a valid BuildRequest", req.url);
                    return;
                }
                try {
                    this.logic.enqueueBuildingConstructionOrder(game, playerId, buildRequest.islandId, buildRequest.type, buildRequest.x, buildRequest.y);
                    Network.sendEmptyOkResponse(res);
                } catch (e) {
                    let message = "Error building building: ";
                    if (e instanceof Error) {
                        message += e.message;
                    }
                    Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid request body", message, req.url);
                }
            }
            if (Construction.isShip(buildRequest.type)) {
                try {
                    this.logic.enqueueShipConstructionOrder(game, playerId, buildRequest.islandId, buildRequest.type);
                    Network.sendEmptyOkResponse(res);
                } catch (e) {
                    let message = "Error building ship: ";
                    if (e instanceof Error) {
                        message += e.message;
                    }
                    Network.sendErrorResponseWithPointer(res, StatusCodes.BAD_REQUEST, "Invalid request body", message, req.url);
                }
            }

        });


    }

    update() {
        logger.debug("Update !");
        for (let game of this.games) {
            this.logic.update(game);
        }
    }

    idle() {
        this.update();
        setInterval(() => {
            this.update();
        }, this.logic.config.TICK_DURATION * 1000);
    }

    startGame(seed: string) {

        if (this.runningGames >= this.poolSize)
            throw new Error("Game pool is full");


        let game = new Game(seed, this.logic.config.TICK_DURATION);
        let { islands, mapHeight, mapWidth } = this.worldGenerator.generate(game.rng, this.logic.config);
        game.islands = islands;
        game.mapHeight = mapHeight;
        game.mapWidth = mapWidth;

        // TODO remove this part
        // generate players
        for (let i = 0; i < 5; i++) {
            let player = new Player(i, Race.RACE0, new PlayerProfile("Player " + i));
            player.material = this.logic.config.START_MATERIAL;
            player.ether = this.logic.config.START_ETHER;
            game.players.push(player);
            logger.debug("Created player " + player.profile.name);
        }

        // TODO remove this part
        // DEV MODE ONLY
        game.attachIslandToPlayer(0, 0);
        for (let i = 0; i < 30; i++)
            this.logic.addShipToIsland(game.islands[0], ShipType.APICOPTER);

        game.lastUpdate = Date.now();

        this.games.push(game);
        this.runningGames++;

    }

    getGame(id: number) {
        return this.games[id];
    }





}