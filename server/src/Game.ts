import Island, { IslandBuilder } from "./Island";
import { PlayerProfile, Player } from "./Player";
import Lang from "Common/Lang"
import seedrandom from "seedrandom"
import { randomBytes } from "crypto";
import { BuildingType, Construction, GameInfo, GameStatus, PlayerStatus, Race, ShipType } from "Common/Data";
import { ClientToServerEvents, ServerToClientEvents, InterServerEvents } from "Common/Socket";
import { Socket } from "socket.io";
import { IslandInfo } from "Common/Data";
import { GameLogic } from "./GameLogic";
import { ServerSocketData } from "./Socket";
import { BuildingProduction } from "./Production";
import { Utils } from "./Utils";

export class Game {
    /* Rng seed for this game */
    seed: string;
    /* Game logic */
    logic: GameLogic;
    /* Players in this game */
    players: Player[] = [];
    /* Islands in this game */
    islands: Island[] = [];
    /* Random number generator */
    rng: seedrandom.PRNG;
    /* Game status */
    status: GameStatus = GameStatus.INSTALL;
    /* Last update timestamp */
    lastUpdate: number = 0;
    /* Last tick timestamp */
    lastTick: number = 0;

    /* Map size */
    mapWidth: number = 0;
    mapHeight: number = 0;

    constructor(logic: GameLogic, seed?: string) {
        if (seed) {
            this.seed = seed;
        } else {
            this.seed = randomBytes(32).toString();
        }
        this.rng = seedrandom(this.seed);
        this.logic = logic;
    }

    /**
     * Set game status
     * @param status 
     */
    setStatus(status: GameStatus) {
        // TODO: additional check
        this.status = status;
    }

    /**
     * Generate random world
     * This will create islands and players
     * TODO: move this to separate class
     */
    generateWorld() {
        console.log("generating world");
        // TODO remove this part
        // generate players
        for (let i = 0; i < 5; i++) {
            let player = new Player(i, Race.RACE0, new PlayerProfile("Player " + i));
            player.material = this.logic.config.START_MATERIAL;
            player.ether = this.logic.config.START_ETHER;
            this.players.push(player);
            console.log("Created player " + player.profile.name);
        }

        let availableNames = [...Lang.ISLANDS];

        // START island generation
        // TODO move this to separate class
        // TODO random number of islands (check if random or fixed)
        // This is original algorithm from Skywar game
        let list: { x: number, y: number, seed: string, range: number }[] = [];
        list.push({ x: 0, y: 0, seed: Utils.randSeed(this.rng), range: 0 });
        let planetMax = this.logic.config.MAX_ISLANDS * 2 + 1;

        let ray = 200;
        let tol = 35; // min dist between islands
        let to = 0;
        let malus = 0;
        let maxRange = 2;
        while (list.length < planetMax) {
            let base = list[Utils.randInt(this.rng, 0, list.length - 1)];
            let a = this.rng.quick() * 6.28; // Math.PI * 2;
            let x = base.x + Math.cos(a) * ray;
            let y = base.y + Math.sin(a) * ray;
            let flInsert = true;
            if (base.range < maxRange) {
                for (let pl of list) {
                    let dx = pl.x - x;
                    let dy = pl.y - y;
                    let dist = Math.sqrt(dx * dx + dy * dy);
                    let dif = Math.abs(dist - ray);
                    if (dif > tol && dist < 300) {
                        flInsert = false;
                        break;
                    }
                }
                if (flInsert) {
                    list.push({ x: x, y: y, seed: Utils.randSeed(this.rng), range: base.range + 1 });
                    console.log("x", x, "y", y);

                    to = 0;
                }
            }
            if (to++ > 180) {
                maxRange++;
            }
        }

        let margin = 80;
        let xMin = 0.0;
        let xMax = 0.0;
        let yMin = 0.0;
        let yMax = 0.0;
        for (let pl of list) {
            xMin = Math.min(xMin, pl.x);
            xMax = Math.max(xMax, pl.x);
            yMin = Math.min(yMin, pl.y);
            yMax = Math.max(yMax, pl.y);
        }
        let ww = Math.round(xMax + 2 * margin - xMin);
        let hh = Math.round(yMax + 2 * margin - yMin);
        let dw = 0.0;
        let dh = 0.0;
        if (ww < this.logic.config.WORLD_WIDTH) dw = this.logic.config.WORLD_WIDTH - ww;
        if (hh < this.logic.config.WORLD_HEIGHT) dh = (this.logic.config.WORLD_HEIGHT - this.logic.config.INTER_BH) - hh;
        for (let pl of list) {
            pl.x += Math.round(dw * 0.5 + margin - xMin);
            pl.y += Math.round(dh * 0.5 + margin - yMin);
        }
        ww += Math.round(dw);
        hh += Math.round(dh);

        this.mapWidth = ww;
        this.mapHeight = hh;
        console.log("xMin", xMin, "xMax", xMax, "yMin", yMin, "yMax", yMax, "ww", ww, "hh", hh, "dw", dw, "dh", dh);
        console.log("Generated ", list.length, " islands");

        let builder = new IslandBuilder(Utils.randSeed(this.rng));
        for (let pl of list) {
            let island = builder.generate(this, pl.x, pl.y);
            this.logic.computeAvailableBuildings(island);
            this.logic.computeAvailableShips(island);

            this.islands.push(island);
            console.log("Created island " + island.name + " at " + island.x + "," + island.y);
        }


        // END island generation

        // TODO remove this part
        this.attachIslandToPlayer(0, 0);
        for (let i = 0; i < 30; i++)
            this.logic.addShipToIsland(this.islands[0], ShipType.APICOPTER);
    }

    /**
     * Register a socket.io socket as a player of this game
     * This will subscribe to socket events
     * @param socket 
     */
    registerPlayer(socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, ServerSocketData>): void {
        console.log("registering player", socket.id);
        // TODO do not hardcode player id
        // TODO check if player is already registered
        // link socket to first player
        let player = this.players[0];
        socket.data.player = player;

        // register socket events
        socket.on("disconnect", () => {
            console.log("player", player.profile.name, "disconnected");
        });

        socket.on("islandStatus", (id: number) => {
            this.eventIslandStatus(socket, id);
        });

        socket.on("startThere", (id: number) => {
            // TODO
        });

        socket.on("buildBuilding", (id: number, x: number, y: number, type: string) => {
            this.eventBuildBuilding(socket, id, x, y, type);
        });

        socket.on("buildShip", (id: number, type: string) => {
            this.eventBuildShip(socket, id, type);
        });

        socket.on("gameStatus", () => {
            this.eventGameStatus(socket);
        });
    }


    /**
     * Get island by id
     * @param id 
     * @returns 
     */
    getIsland(id: number): Island | null {
        for (let island of this.islands) {
            if (island.id == id)
                return island;
        }
        return null;
    }

    /**
     * Update game state
     */
    update() {
        let now = Date.now();
        let delta = now - this.lastUpdate;
        for (let island of this.islands) {
            if (island.owner && island.owner.status == PlayerStatus.ALIVE) {
                this.logic.updateProductionQueue(delta, island);
                if (!island.isProducing && island.yard.length > 0) {
                    this.logic.startNextProduction(island);
                }
                if (island.isDirty) {
                    this.logic.computeAvailableBuildings(island);
                    this.logic.computeAvailableShips(island);
                    this.logic.computeModificators(island);
                    island.isDirty = false;
                }
                if (now - this.lastTick >= this.logic.config.TICK_DURATION * 1000) {
                    this.logic.produceResources(island.owner, island);

                    this.lastTick = now;
                }
            }
        }
        this.lastUpdate = now;
    }

    /**
     * Get player by id
     * @param id 
     * @returns 
     */
    getPlayer(id: number): Player | null {
        for (let player of this.players) {
            if (player.id == id)
                return player;
        }
        return null;
    }

    /**
     * Set player as owner of given island
     * @param player_id 
     * @param island_id 
     * @returns 
     */
    attachIslandToPlayer(player_id: number, island_id: number): boolean {
        let player = this.getPlayer(player_id);
        let island = this.getIsland(island_id);
        if (!player || !island) {
            console.log("cannot attach island", island_id, "to player", player_id);
            return false;
        }

        // check if island alreaty has an owner
        if (island.owner != null) {
            console.log("island", island_id, "already has an owner");
            return false;
        }

        island.owner = player;
        island.population = 1;
        player.ownedIslands.push(island);

        return true;

    }

    /* 
        Network events
    */
    eventBuildBuilding(
        socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, ServerSocketData>,
        id: number,
        x: number,
        y: number,
        type: string
    ): void {
        let island = this.getIsland(id);
        let player = socket.data.player;

        if (!player) {
            console.log("Received buildBuilding from anonymous socket");
            return;
        }

        if (!island) {
            console.log("player", player.profile.name, "tried to build on island", id, "but it does not exist");
            return;
        }
        if (!island.owner || island.owner.id != player.id) {
            console.log("player", player.profile.name, "tried to build on island", island.name, "but he is not the owner");
            return;
        }

        if (!Construction.isBuilding(type)) {
            console.log("[eventBuildBuilding]: ", type, " is not a building type");
            return;
        }

        if (this.logic.canConstructBuilding(player, island, type as BuildingType, x, y)) {
            this.logic.addBuildingToProductionQueue(island, type as BuildingType, x, y);
            this.logic.updateProductionQueue(0, island);
            socket.emit("islandStatus", island.getIslandInfo());
        }
    }

    eventIslandStatus(
        socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, ServerSocketData>,
        island_id: number
    ) {
        let island = this.getIsland(island_id);
        let player = socket.data.player;
        if (!player) {
            console.log("Received islandStatus from anonymous socket");
            return;
        }

        if (!island) {
            console.log("player", player.profile.name, "tried to get status of island", island_id, "but it does not exist");
            return;
        }

        socket.emit("islandStatus", island.getIslandInfo());
    }

    eventGameStatus(socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, ServerSocketData>) {
        let player = socket.data.player;
        if (!player) {
            console.log("Received gameStatus from anonymous socket");
            return;
        }

        let info: GameInfo = {
            status: this.status,
            players: [], // TODO
            islands: this.islands.map((i) => {
                return i.getIslandInfo();
            }),
            playerResources: {
                material: player.material,
                ether: player.ether
            },
            mapWidth: this.mapWidth,
            mapHeight: this.mapHeight
        };

        socket.emit("gameStatus", info);
    }

    eventBuildShip(socket: Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, ServerSocketData>, island_id: number, type: string) {
        // TODO
        let island = this.getIsland(island_id);
        let player = socket.data.player;

        if (!player) {
            console.log("Received buildBuilding from anonymous socket");
            return;
        }

        if (!island) {
            console.log("player", player.profile.name, "tried to build on island", island_id, "but it does not exist");
            return;
        }

        if (!island.owner || island.owner.id != player.id) {
            console.log("player", player.profile.name, "tried to build on island", island.name, "but he is not the owner");
            return;
        }

        if (!Construction.isShip(type)) {
            console.log("[eventBuildShip]: ", type, " is not a ship type");
            return;
        }

        if (this.logic.canConstructShip(player, island, type as ShipType)) {
            this.logic.addShipToProductionQueue(island, type as ShipType);
            this.logic.updateProductionQueue(0, island);
            socket.emit("islandStatus", island.getIslandInfo());
        }
    }
}