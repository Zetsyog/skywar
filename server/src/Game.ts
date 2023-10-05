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

    getGameInfo(playerId: number): GameInfo | null {
        let player = this.getPlayer(playerId);
        if (!player) {
            return null
        }
        return {
            type: "games",
            // TODO
            id: "0",
            attributes: {
                status: this.status,
                players: [], // TODO
                islands: this.islands.map((i) => {
                    let info = i.getPublicIslandInfo();
                    info.attributes.placedBuildings = [];
                    return info;
                }),
                playerResources: {
                    material: player.material,
                    ether: player.ether
                },
                mapWidth: this.mapWidth,
                mapHeight: this.mapHeight
            }
        };
    }

    /**
     * Try to build a building on an island at given coordinates
     * Raise an error if building cannot be built with information about the reason
     * @param playerId 
     * @param islandId 
     * @param type 
     * @param x 
     * @param y 
     */
    buildBuilding(playerId: number, islandId: number, type: BuildingType, x: number, y: number) {
        let player = this.getPlayer(playerId);
        let island = this.getIsland(islandId);
        if (!player) {
            throw new Error("Player not found");
        }
        if (!island) {
            throw new Error("Island not found");
        }

        if (island.owner != player) {
            throw new Error("You must own the island to start construction on it");
        }

        // TODO better error handling
        if (!this.logic.canConstructBuilding(player, island, type, x, y))
            throw new Error("Cannot build this building");

        this.logic.addBuildingToProductionQueue(island, type, x, y);
        this.logic.updateProductionQueue(0, island);

    }

    /**
     * Try to build a ship on an island
     * Raise an error if ship cannot be built with information about the reason
     * @param playerId 
     * @param islandId 
     * @param type 
     */
    buildShip(playerId: number, islandId: number, type: ShipType) {
        let player = this.getPlayer(playerId);
        let island = this.getIsland(islandId);
        if (!player) {
            throw new Error("Player not found");
        }
        if (!island) {
            throw new Error("Island not found");
        }

        if (!island.owner || island.owner.id != player.id) {
            throw new Error("You must own the island to start construction on it");
        }

        if (!Construction.isShip(type)) {
            throw new Error("Invalid ship type");
        }

        if (!this.logic.canConstructShip(player, island, type as ShipType))
            throw new Error("Cannot build this ship");

        this.logic.addShipToProductionQueue(island, type as ShipType);
        this.logic.updateProductionQueue(0, island);
    }


}