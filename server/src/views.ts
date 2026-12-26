/**
 * What each player is allowed to see. Turns the game state into the
 * documents sent to clients (types from @skywar/common), fog of war included: a player sees
 * other players' buildings, fleets and travels within the view range of their islands.
 */
import {
    GameEventKind,
    GameStatus,
    IslandNewsKind,
    type ChatMessage,
    type Counter,
    type GameEvent,
    type DataConstruct,
    type FightInfo,
    type IslandNews,
    type FleetAttribute,
    type FleetInfo,
    type GameInfo,
    type IslandInfo,
    type PlayerInfo,
    type ResearchInfo,
    type TravelInfo,
    type UnitInfo,
} from "@skywar/common";
import { getIsland, getPlayer, ownedIslands, ownerOf } from "./game.ts";
import { fleetOf } from "./island.ts";
import {
    channelBit,
    constructionOrders,
    cycleTicks,
    isPaused,
    islandCombatStats,
    islandIncome,
    islandModifiers,
    islandViewRange,
    maxUnits,
    NEVER,
    playerUnits,
    populationGrowTime,
    productionDuration,
    ranking,
    researchDuration,
    researchRate,
    researchTicksPerTime,
    targetPercents,
    travelTicksPerUnit,
    unitStats,
} from "./rules/index.ts";
import type { FightRecord, Fleet, Game, Island, Player, Travel, Unit } from "./state.ts";

function playerInfo(player: Player): PlayerInfo {
    return {
        id: player.id,
        name: player.name,
        race: player.race,
        status: player.status,
        frags: player.frags,
        power: player.power,
    };
}

function ownerInfo(game: Game, island: Island): PlayerInfo | null {
    const owner = ownerOf(game, island);
    return owner ? playerInfo(owner) : null;
}

function unitView(owner: Player, unit: Unit, attributes: readonly FleetAttribute[] = []): UnitInfo {
    const stats = unitStats(owner, unit, attributes);
    return { id: unit.id, type: unit.type, life: unit.life, status: [...unit.status], ...stats };
}

function fleetView(game: Game, fleet: Fleet): FleetInfo {
    const owner = getPlayer(game, fleet.ownerId);
    if (!owner) throw new Error(`fleet owner ${fleet.ownerId.toString()} is not a player`);
    return { ownerId: owner.id, units: fleet.units.map((u) => unitView(owner, u)) };
}

/**
 * A travel as its owner sees it, or as another player does: without its orders and where it was sent from
 */
function travelView(owner: Player, travel: Travel, viewer: Player): TravelInfo {
    const own = owner.id === viewer.id;
    return {
        id: travel.id,
        ownerId: travel.ownerId,
        units: travel.units.map((u) => unitView(owner, u, travel.attributes)),
        originId: own ? travel.originId : travel.startId,
        startId: travel.startId,
        destId: travel.destId,
        move: { start: travel.startTick, end: travel.endTick },
        isReturning: travel.isReturning,
        options: own
            ? { ...travel.options, priorities: [...travel.options.priorities] }
            : { oneShot: false, autoColonize: false, priorities: [] },
        attributes: [...travel.attributes],
    };
}

/** What a player sees of the map: a circle per island of theirs */
export type Sight = readonly { x: number; y: number; range: number }[];

function sightOf(game: Game, viewer: Player | undefined): Sight {
    if (!viewer) return [];
    return ownedIslands(game, viewer.id).map((i) => ({ x: i.x, y: i.y, range: islandViewRange(i) }));
}

function inSight(sight: Sight, x: number, y: number): boolean {
    return sight.some((c) => Math.hypot(c.x - x, c.y - y) <= c.range);
}

/**
 * @returns where the travel is at the current tick, on the way from its start to its destination
 */
function travelPosition(game: Game, travel: Travel): { x: number; y: number } | undefined {
    const start = getIsland(game, travel.startId);
    const dest = getIsland(game, travel.destId);
    if (!start || !dest) return undefined;
    const length = travel.endTick - travel.startTick;
    const progress = length <= 0 ? 1 : Math.min(1, Math.max(0, (game.currentTime - travel.startTick) / length));
    return { x: start.x + (dest.x - start.x) * progress, y: start.y + (dest.y - start.y) * progress };
}

/**
 * @returns whether the player sees the travel: their own, or one in sight of their islands
 */
function seesTravel(game: Game, travel: Travel, viewer: Player, sight: Sight): boolean {
    if (travel.ownerId === viewer.id) return true;
    const at = travelPosition(game, travel);
    return at !== undefined && inSight(sight, at.x, at.y);
}

/**
 * @returns whether the player sees what is on another player's island: it lies in sight of
 * one of their islands, or they have units there
 */
function seesIsland(island: Island, viewer: Player | undefined, sight: Sight): boolean {
    if (!viewer) return false;
    return fleetOf(island, viewer.id) !== undefined || inSight(sight, island.x, island.y);
}

/**
 * The yard with a counter per item, at the current duration: the expected
 * start and end ticks once started; while queued, start -1 and end - start
 * the duration.
 */
function yardView(game: Game, island: Island): DataConstruct[] {
    return island.yard.map((p) => {
        const duration = productionDuration(game, island, p);
        let counter = { start: -1, end: -1 + duration };
        if (p.started) {
            const end = game.currentTime + Math.ceil((1 - p.progress) * duration);
            counter = { start: end - duration, end };
        }
        const construct: DataConstruct = {
            id: p.id,
            type: p.type,
            counter,
            started: p.started,
            paused: isPaused(game, island, p),
            progress: p.progress,
        };
        if (p.kind === "building") {
            construct.x = p.x;
            construct.y = p.y;
        }
        return construct;
    });
}

/**
 * @returns when the island gains its next inhabitant, or null when it does not grow
 * (archive/client/jeu/src/inter/Board.hx getPopHint, from the `breed` counter)
 */
function populationGrowth(game: Game, island: Island, food: number): Counter | null {
    const growTime = populationGrowTime(game.config, food, island.population);
    if (growTime >= NEVER) return null;
    return { start: island.lastPopulationGainTick, end: island.lastPopulationGainTick + growTime };
}

/**
 * Full island state. Only meant for the island owner.
 */
export function fullIslandView(game: Game, island: Island): IslandInfo {
    const owner = ownerOf(game, island);
    const { food } = islandModifiers(island, owner?.technologies);
    const { attack, defense } = islandCombatStats(owner, island);
    return {
        type: "islands",
        id: island.id.toString(),
        attributes: {
            name: island.name,
            x: island.x,
            y: island.y,
            population: island.population,
            food,
            attack,
            defense,
            view: islandViewRange(island),
            grid: island.grid,
            availableConstructions: owner ? constructionOrders(game, owner, island) : [],
            placedBuildings: island.placedBuildings.map((b) => ({ ...b })),
            ruins: island.ruins.map((r) => ({ ...r })),
            fleets: island.fleets.map((fleet) => fleetView(game, fleet)),
            owner: owner ? playerInfo(owner) : null,
            events: island.news.map((n) => ({ ...n })),
            yard: yardView(game, island),
            growth: populationGrowth(game, island, food),
        },
    };
}

/**
 * @returns whether the news names the player: attacks, defeats and colonisations are shown to
 * the players involved, even when they do not own the island
 */
function concerns(news: IslandNews, playerId: number): boolean {
    switch (news.kind) {
        case IslandNewsKind.ATTACK:
        case IslandNewsKind.ARCHIMORTAR:
            return news.attack.attackerId === playerId || news.attack.defenderId === playerId;
        case IslandNewsKind.DEFEAT:
            return news.playerId === playerId || news.ownerId === playerId;
        case IslandNewsKind.COLONIZE:
            return news.playerId === playerId;
        case IslandNewsKind.STARVATION:
        case IslandNewsKind.NEW_BUILDING:
        case IslandNewsKind.NEW_SHIP:
            return false;
    }
}

/**
 * Another player's island: position, shape and owner, and the news that names the viewer.
 * When the viewer can see it, its buildings, ruins and every fleet; otherwise only the viewer's units there.
 * Population, food, stats and the yard stay hidden.
 */
export function publicIslandView(
    game: Game,
    island: Island,
    viewer: Player | undefined,
    sight: Sight = sightOf(game, viewer),
): IslandInfo {
    const seen = seesIsland(island, viewer, sight);
    const own = viewer && fleetOf(island, viewer.id);
    let fleets: FleetInfo[] = [];
    if (seen) fleets = island.fleets.map((fleet) => fleetView(game, fleet));
    else if (own) fleets = [fleetView(game, own)];
    return {
        type: "islands",
        id: island.id.toString(),
        attributes: {
            name: island.name,
            x: island.x,
            y: island.y,
            population: 0,
            food: 0,
            attack: 0,
            defense: 0,
            view: 0,
            grid: island.grid,
            availableConstructions: [],
            placedBuildings: seen ? island.placedBuildings.map((b) => ({ ...b })) : [],
            ruins: seen ? island.ruins.map((r) => ({ ...r })) : [],
            fleets,
            owner: ownerInfo(game, island),
            events: viewer ? island.news.filter((n) => concerns(n, viewer.id)).map((n) => ({ ...n })) : [],
            yard: [],
            growth: null,
        },
    };
}

/**
 * The island as seen by a player: full view for the owner, public view for everyone else
 * (and for someone who has not joined).
 */
export function islandView(
    game: Game,
    island: Island,
    viewer: Player | undefined,
    sight: Sight = sightOf(game, viewer),
): IslandInfo {
    return island.ownerId === viewer?.id ? fullIslandView(game, island) : publicIslandView(game, island, viewer, sight);
}

/**
 * The research queue with a counter per item, as yardView does
 */
function researchView(game: Game, player: Player): ResearchInfo[] {
    return player.research.map((r, index) => {
        const duration = researchDuration(game, player, r.technology);
        let counter = { start: -1, end: -1 + duration };
        if (index === 0) {
            const end = game.currentTime + Math.ceil((1 - r.progress) * duration);
            counter = { start: end - duration, end };
        }
        return { technology: r.technology, progress: r.progress, counter };
    });
}

function playerResources(game: Game, viewer: Player | undefined): GameInfo["attributes"]["playerResources"] {
    if (!viewer) {
        return {
            material: 0,
            ether: 0,
            units: 0,
            maxUnits: 0,
            income: { material: 0, ether: 0 },
            technologies: [],
            targetPercents: [],
            research: [],
            researchRate: 1,
            disabledTechnologies: [],
            researchModels: [],
        };
    }
    const income = { material: 0, ether: 0 };
    for (const island of ownedIslands(game, viewer.id)) {
        const islandResources = islandIncome(viewer, island);
        income.material += islandResources.material;
        income.ether += islandResources.ether;
    }
    return {
        material: viewer.material,
        ether: viewer.ether,
        units: playerUnits(game, viewer),
        maxUnits: maxUnits(game, viewer),
        income,
        technologies: [...viewer.technologies],
        targetPercents: targetPercents(viewer),
        research: researchView(game, viewer),
        researchRate: researchRate(game, viewer),
        disabledTechnologies: [...viewer.disabledTechnologies],
        researchModels: viewer.researchModels.map((m) => ({ name: m.name, technologies: [...m.technologies] })),
    };
}

/**
 * @returns whether the viewer may see a game event: everything but the others' research
 */
function isPublic(event: GameEvent, viewer: Player | undefined): boolean {
    return event.kind !== GameEventKind.SEARCH_DONE || event.playerId === viewer?.id;
}

/**
 * The game as seen by a player, or by someone who has not joined (a lobby view: the map,
 * the players and nothing of anyone's resources)
 */
export function gameView(game: Game, viewer: Player | undefined): GameInfo {
    const players = game.players.map(playerInfo);
    const sight = sightOf(game, viewer);
    return {
        type: "games",
        id: game.id.toString(),
        attributes: {
            status: game.status,
            playerId: viewer?.id ?? null,
            playersMax: game.config.PLAYERS_MAX,
            players,
            ranking: game.status === GameStatus.END ? ranking(players).map((p) => p.id) : null,
            events: game.events.filter((e) => isPublic(e, viewer)).map((e) => ({ ...e })),
            islands: game.islands.map((island) => islandView(game, island, viewer, sight)),
            playerResources: playerResources(game, viewer),
            travels: viewer ? visibleTravels(game, viewer, sight) : [],
            travelTicksPerUnit: travelTicksPerUnit(game.config),
            researchTicksPerTime: researchTicksPerTime(game.config),
            mapWidth: game.mapWidth,
            mapHeight: game.mapHeight,
            tickDuration: game.config.TICK_DURATION,
            cycleTicks: cycleTicks(game.config),
            lastChatId: viewer ? (chatView(game, viewer).at(-1)?.id ?? null) : null,
            currentTime: game.currentTime,
            startTime: game.startTime,
        },
    };
}

/**
 * @returns the travels the player sees: theirs, and the others' in sight of their islands
 */
function visibleTravels(game: Game, viewer: Player, sight: Sight): TravelInfo[] {
    const travels: TravelInfo[] = [];
    for (const travel of game.travels) {
        if (!seesTravel(game, travel, viewer, sight)) continue;
        const owner = getPlayer(game, travel.ownerId);
        if (owner) travels.push(travelView(owner, travel, viewer));
    }
    return travels;
}

/**
 * @returns the chat messages the player can read, oldest first: theirs, and those whose channel holds them;
 * only those after `sinceId` when given
 */
export function chatView(game: Game, viewer: Player, sinceId = -1): ChatMessage[] {
    const bit = channelBit(viewer.id);
    return game.chat
        .filter((m) => m.id > sinceId && (m.from === viewer.id || (m.channel & bit) !== 0))
        .map((m) => ({ ...m }));
}

/**
 * @returns the history of a fight, for its attacker and its defender only
 */
export function fightView(fight: FightRecord, viewer: Player): FightInfo | null {
    if (fight.attackerId !== viewer.id && fight.defenderId !== viewer.id) return null;
    return {
        type: "fights",
        id: fight.id.toString(),
        attributes: {
            tick: fight.tick,
            islandId: fight.islandId,
            attackerId: fight.attackerId,
            defenderId: fight.defenderId,
            units: fight.units.map((u) => ({ ...u })),
            buildings: fight.buildings.map((b) => ({ ...b })),
            history: structuredClone(fight.history),
        },
    };
}
