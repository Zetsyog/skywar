import { PlayerProfile, Player } from "./Player";
import Lang from "Common/Lang"
import seedrandom from "seedrandom"
import { randomBytes } from "crypto";
import { BuildingType, Construction, GameInfo, GameStatus, PlayerStatus, Race, ShipType } from "Common/Data";
import winston from "winston";
import Island from "./Island";

const logger = winston.loggers.get("skywar").child({ moduleName: "Game" });

export class Game {
    /* Rng seed for this game */
    seed: string;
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

    startTime: number = 0;

    /* Map size */
    mapWidth: number = 0;
    mapHeight: number = 0;

    tickDuration: number;
    /* Clock time in tick */
    currentTime: number = 0;

    constructor(seed: string, tickDuration: number) {
        this.seed = seed;
        this.rng = seedrandom(this.seed);
        this.tickDuration = tickDuration;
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
            logger.warn("cannot attach island", island_id, "to player", player_id);
            return false;
        }

        // check if island alreaty has an owner
        if (island.owner != null) {
            logger.warn("island", island_id, "already has an owner");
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
                mapHeight: this.mapHeight,
                tickDuration: this.tickDuration,
                currentTime: this.currentTime,
                startTime: this.startTime,
            }
        };
    }
}