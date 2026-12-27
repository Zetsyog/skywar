import { describe, expect, it } from "vitest";
import { buildingFootprint, BuildingType, GameEventKind, GameStatus, PlayerStatus, Race, Tile } from "@skywar/common";
import { seedDevGame } from "../src/devGame.ts";
import { createGame, setStatus } from "../src/game.ts";
import {
    cancelGame,
    checkGameEnd,
    endGame,
    giveUp,
    joinGame,
    leaveGame,
    maxUnits,
    playerUnits,
    ranking,
    settle,
    startEarly,
    tick,
    updatePlayerStatuses,
} from "../src/rules/index.ts";
import { createConfig } from "../src/state.ts";
import { gameView } from "../src/views.ts";
import { createTestConfig } from "./helpers.ts";

/** A new game of two players whose islands are entirely land */
function newGame(playersMax = 2) {
    const game = createGame(0, "lifecycle", createConfig({ ...createTestConfig(), PLAYERS_MAX: playersMax }));
    for (const island of game.islands) island.grid = island.grid.map((col) => col.map(() => Tile.DIRT));
    return game;
}

describe("game status", () => {
    it("waits for its players once the world is installed", () => {
        expect(newGame().status).toBe(GameStatus.WAIT);
    });

    it("only moves forward", () => {
        const game = newGame();
        setStatus(game, GameStatus.WAIT);
        setStatus(game, GameStatus.PLAY);
        expect(() => {
            setStatus(game, GameStatus.WAIT);
        }).toThrow(/cannot go/);
        setStatus(game, GameStatus.END);
        expect(game.status).toBe(GameStatus.END);
    });
});

describe("joining", () => {
    it("adds a player with the starting resources", () => {
        const game = newGame();
        const player = joinGame(game, "  Ada ", Race.RACE0);
        expect(player).toMatchObject({ id: 0, name: "Ada", material: 100, ether: 30, status: PlayerStatus.ALIVE });
    });

    it("refuses a taken name, a full game, a game that started and the Dangren", () => {
        const game = newGame();
        joinGame(game, "Ada", Race.RACE0);
        expect(() => joinGame(game, "ada", Race.RACE0)).toThrow(/taken/);
        expect(() => joinGame(game, " ", Race.RACE0)).toThrow(/characters/);
        expect(() => joinGame(game, "Bob", Race.RACE1)).toThrow(/Dangren/);
        joinGame(game, "Bob", Race.RACE0);
        expect(() => joinGame(game, "Cid", Race.RACE0)).toThrow(/full/);
        const started = newGame();
        setStatus(started, GameStatus.PLAY);
        expect(() => joinGame(started, "Cid", Race.RACE0)).toThrow(/started/);
    });
});

describe("settling", () => {
    it("gives a free island with a finished townhall and one inhabitant", () => {
        const game = newGame();
        const ada = joinGame(game, "Ada", Race.RACE0);
        settle(game, ada.id, 3, 12, 12);
        const island = game.islands[3]!;
        expect(island.ownerId).toBe(ada.id);
        expect(island.population).toBe(1);
        expect(island.placedBuildings).toMatchObject([{ type: BuildingType.TOWNHALL, x: 12, y: 12, progress: 1 }]);
        expect(game.status).toBe(GameStatus.WAIT);
    });

    it("refuses a second island, a taken island and a bad tile", () => {
        const game = newGame();
        const ada = joinGame(game, "Ada", Race.RACE0);
        const bob = joinGame(game, "Bob", Race.RACE0);
        settle(game, ada.id, 0, 12, 12);
        expect(() => {
            settle(game, ada.id, 1, 12, 12);
        }).toThrow(/already have/);
        expect(() => {
            settle(game, bob.id, 0, 20, 20);
        }).toThrow(/owner/);
        game.islands[1]!.grid[5]![5] = Tile.EMPTY;
        expect(() => {
            settle(game, bob.id, 1, 5, 5);
        }).toThrow(/void/);
    });

    it("starts the game once every player has settled", () => {
        const game = newGame();
        const ada = joinGame(game, "Ada", Race.RACE0);
        const bob = joinGame(game, "Bob", Race.RACE0);
        settle(game, ada.id, 0, 12, 12);
        settle(game, bob.id, 1, 12, 12);
        expect(game.status).toBe(GameStatus.PLAY);
        expect(() => {
            settle(game, bob.id, 2, 12, 12);
        }).toThrow(/started/);
    });
});

describe("before the start", () => {
    it("lets the creator start early once every player has settled", () => {
        const game = newGame(4);
        const ada = joinGame(game, "Ada", Race.RACE0);
        expect(() => {
            startEarly(game, ada.id);
        }).toThrow(/2 players/);
        const bob = joinGame(game, "Bob", Race.RACE0);
        settle(game, ada.id, 0, 12, 12);
        expect(() => {
            startEarly(game, ada.id);
        }).toThrow(/start island/);
        settle(game, bob.id, 1, 12, 12);
        expect(() => {
            startEarly(game, bob.id);
        }).toThrow(/creator/);
        startEarly(game, ada.id);
        expect(game.status).toBe(GameStatus.PLAY);
        expect(() => {
            startEarly(game, ada.id);
        }).toThrow(/started/);
    });

    it("lets the creator cancel the game, and no one else", () => {
        const game = newGame();
        const ada = joinGame(game, "Ada", Race.RACE0);
        const bob = joinGame(game, "Bob", Race.RACE0);
        expect(() => {
            cancelGame(game, bob.id);
        }).toThrow(/creator/);
        cancelGame(game, ada.id);
        expect(game.status).toBe(GameStatus.END);
    });

    it("frees the island of a player who leaves, and never gives their id again", () => {
        const game = newGame(3);
        const ada = joinGame(game, "Ada", Race.RACE0);
        const bob = joinGame(game, "Bob", Race.RACE0);
        const cid = joinGame(game, "Cid", Race.RACE0);
        settle(game, bob.id, 2, 12, 12);
        leaveGame(game, bob.id);
        expect(game.players.map((p) => p.id)).toEqual([ada.id, cid.id]);
        expect(game.islands[2]).toMatchObject({ ownerId: null, population: 0, placedBuildings: [] });
        expect(joinGame(game, "Dan", Race.RACE0).id).toBe(3);
        expect(() => {
            leaveGame(game, ada.id);
        }).toThrow(/cancels/);
    });

    it("refuses to let a player leave a game that started", () => {
        const { game, players } = playing();
        expect(() => {
            leaveGame(game, players[1]!.id);
        }).toThrow(/started/);
    });
});

function playing() {
    const game = newGame(3);
    const players = ["Ada", "Bob", "Cid"].map((name, i) => {
        const player = joinGame(game, name, Race.RACE0);
        settle(game, player.id, i, 12, 12);
        return player;
    });
    return { game, players };
}

describe("leaving", () => {
    it("gives up: the islands stay, the game goes on while two players are alive", () => {
        const { game, players } = playing();
        giveUp(game, players[2]!.id);
        expect(players[2]!.status).toBe(PlayerStatus.ABANDON);
        expect(game.islands[2]!.ownerId).toBe(2);
        expect(game.events).toContainEqual({ tick: 0, kind: GameEventKind.GIVE_UP, playerId: 2 });
        expect(game.status).toBe(GameStatus.PLAY);
        expect(() => {
            giveUp(game, players[2]!.id);
        }).toThrow(/no longer/);
    });

    it("ends the game when one player is left, with a ranking", () => {
        const { game, players } = playing();
        players[0]!.frags = 1;
        players[1]!.power = 50;
        giveUp(game, players[2]!.id);
        game.islands[1]!.ownerId = null;
        updatePlayerStatuses(game);
        expect(players[1]!.status).toBe(PlayerStatus.DEAD);
        expect(game.status).toBe(GameStatus.END);
        expect(gameView(game, players[0]).attributes.ranking).toEqual([0, 1, 2]);
    });

    it("does not end a game of one player", () => {
        const game = newGame(1);
        const ada = joinGame(game, "Ada", Race.RACE0);
        settle(game, ada.id, 0, 12, 12);
        checkGameEnd(game);
        tick(game);
        expect(game.status).toBe(GameStatus.PLAY);
    });

    it("ranks the living first, then by frags, then by power", () => {
        const info = (id: number, status: PlayerStatus, frags: number, power: number) => ({
            id,
            name: "",
            race: Race.RACE0,
            status,
            frags,
            power,
        });
        expect(
            ranking([
                info(0, PlayerStatus.DEAD, 5, 0),
                info(1, PlayerStatus.ALIVE, 0, 10),
                info(2, PlayerStatus.ABANDON, 1, 0),
                info(3, PlayerStatus.ABANDON, 1, 30),
            ]).map((p) => p.id),
        ).toEqual([1, 0, 3, 2]);
    });
});

describe("the dev game", () => {
    it("is seeded through joins and settles, and starts at once", () => {
        const game = createGame(0, "dev", createTestConfig());
        seedDevGame(game);
        expect(game.status).toBe(GameStatus.PLAY);
        expect(game.players).toHaveLength(game.config.PLAYERS_MAX);
        for (const player of game.players) {
            const owned = game.islands.filter((i) => i.ownerId === player.id);
            expect(owned).toHaveLength(1);
            expect(owned[0]!.placedBuildings[0]!.type).toBe(BuildingType.TOWNHALL);
        }
        // player 0 has only the townhall; the fake players have more buildings, a fleet and the power for them
        const home = game.islands.find((i) => i.ownerId === 0)!;
        expect(home.placedBuildings).toHaveLength(1);
        for (const rival of game.players.slice(1)) {
            const island = game.islands.find((i) => i.ownerId === rival.id)!;
            expect(island.placedBuildings.length).toBeGreaterThan(5);
            expect(island.placedBuildings.every((b) => b.progress === 1)).toBe(true);
            const units = island.fleets.find((f) => f.ownerId === rival.id)?.units ?? [];
            expect(units.length).toBeGreaterThanOrEqual(8);
            expect(rival.power).toBeGreaterThan(0);
            expect(playerUnits(game, rival)).toBeLessThanOrEqual(maxUnits(game, rival));
        }
        // the townhall stays out of the 3×3 centre, where the end-to-end tests build
        const townhall = game.islands[0]!.placedBuildings[0]!;
        const inCentre = (v: number) => v >= 11 && v <= 13;
        expect(buildingFootprint(townhall.x, townhall.y, 2).some((t) => inCentre(t.x) && inCentre(t.y))).toBe(false);
        expect(game.islands[0]!.ownerId).toBe(0);
    });
});

describe("stopping a game", () => {
    it("ends a running game with its players as they are", () => {
        const { game, players } = playing();
        game.players[1]!.frags = 2;
        endGame(game);
        expect(game.status).toBe(GameStatus.END);
        expect(players.every((p) => p.status === PlayerStatus.ALIVE)).toBe(true);
        expect(ranking(game.players).map((p) => p.id)[0]).toBe(1);
        expect(() => {
            endGame(game);
        }).toThrow(/already ended/);
    });

    it("ends a waiting game, which was never played", () => {
        const game = newGame();
        joinGame(game, "Ada", Race.RACE0);
        endGame(game);
        expect(game.status).toBe(GameStatus.END);
    });
});
