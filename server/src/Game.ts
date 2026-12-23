import { GameStatus, type GameInfo } from "@skywar/common";
import seedrandom from "seedrandom";
import { getLogger } from "./logger.ts";
import type Island from "./Island.ts";
import type { Player } from "./Player.ts";

const logger = getLogger("Game");

export class Game {
    /* Unique id of this game in the manager */
    id: number;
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
    /* Timestamp (ms) of the first tick */
    startTime: number = 0;

    /* Map size */
    mapWidth: number = 0;
    mapHeight: number = 0;

    /* Tick duration in seconds */
    tickDuration: number;
    /* Clock time in tick */
    currentTime: number = 0;

    /* Id counters, scoped to this game */
    private nextUnitId = 0;
    private nextBuildingId = 0;

    constructor(id: number, seed: string, tickDuration: number) {
        this.id = id;
        this.seed = seed;
        this.rng = seedrandom(this.seed);
        this.tickDuration = tickDuration;
    }

    newUnitId(): number {
        return this.nextUnitId++;
    }

    newBuildingId(): number {
        return this.nextBuildingId++;
    }

    /**
     * Set game status
     */
    setStatus(status: GameStatus) {
        // TODO: check allowed transitions
        this.status = status;
    }

    getIsland(id: number): Island | undefined {
        return this.islands.find((island) => island.id === id);
    }

    getPlayer(id: number): Player | undefined {
        return this.players.find((player) => player.id === id);
    }

    /**
     * Set player as owner of given island
     */
    attachIslandToPlayer(playerId: number, islandId: number): boolean {
        const player = this.getPlayer(playerId);
        const island = this.getIsland(islandId);
        if (!player || !island) {
            logger.warn("cannot attach island %d to player %d", islandId, playerId);
            return false;
        }

        if (island.owner != null) {
            logger.warn("island %d already has an owner", islandId);
            return false;
        }

        island.owner = player;
        island.population = 1;
        island.lastPopulationGainTick = this.currentTime;
        island.dirty = true;
        player.ownedIslands.push(island);

        return true;
    }

    getGameInfo(player: Player): GameInfo {
        return {
            type: "games",
            id: this.id.toString(),
            attributes: {
                status: this.status,
                players: this.players.map((p) => ({ id: p.id, name: p.profile.name, status: p.status })),
                islands: this.islands.map((i) => (i.owner === player ? i.getIslandInfo() : i.getPublicIslandInfo())),
                playerResources: {
                    material: player.material,
                    ether: player.ether,
                },
                mapWidth: this.mapWidth,
                mapHeight: this.mapHeight,
                tickDuration: this.tickDuration,
                currentTime: this.currentTime,
                startTime: this.startTime,
            },
        };
    }
}
