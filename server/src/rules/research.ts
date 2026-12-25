/**
 * Research: each player researches the technologies of its queue one after the other.
 * The server code is not in the archive: the queue follows the protocol (`SearchOrder`,
 * `SearchSwap`, `EnableTec`, `SaveTecModels`) and the research rate is inferred
 * (docs/ROADMAP.md, Technologies).
 */
import {
    canBeDisabled,
    GameEventKind,
    getBuildingDef,
    getTechnologyDef,
    MAX_PLAYER_NAME,
    MAX_RESEARCH_MODELS,
    researchTicks,
    SHIELD_DRAKKAR_LIFE,
    ShipStatus,
    ShipType,
    STEROID_OAT_LIFE,
    Technology,
    VARNISH_LIFE,
    type BuildingType,
} from "@skywar/common";
import { addGameEvent, ownedIslands } from "../game.ts";
import { fleetOf } from "../island.ts";
import { getLogger } from "../logger.ts";
import type { Game, GameConfig, Player, ResearchModel, Unit } from "../state.ts";
import { NEVER } from "./economy.ts";
import { GameRuleError } from "./errors.ts";
import { requirePlayer } from "./fleet.ts";
import { unitStats } from "./units.ts";

const logger = getLogger("research");

/** Research bonus of ZORETH_STONE (archive/com/GamePlay.hx ZORETH_STONE_BONUS) */
export const ZORETH_STONE_BONUS = 0.25;
/** Material given once by DANGREN_HERITAGE (archive/com/Lang.hx IGH_RESEARCH) */
export const DANGREN_HERITAGE_MATERIAL = 200;
/** Resources given by CONCLAVE_AID for each research completed after it (Lang.hx IGH_RESEARCH) */
export const CONCLAVE_AID_RESOURCES = 40;

/** Units that STEROID_OAT strengthens: the summoned ones (archive/com/GamePlay.hx doSteroid) */
const SUMMONED: readonly ShipType[] = [
    ShipType.TURTLE,
    ShipType.HIPPOCAMP,
    ShipType.SNAIL,
    ShipType.GIANT_TURTLE,
    ShipType.SQUID,
];

/**
 * @returns whether the player has researched the technology and not switched it off
 */
export function isTechnologyActive(player: Player, technology: Technology): boolean {
    return player.technologies.includes(technology) && !player.disabledTechnologies.includes(technology);
}

/**
 * @returns the research time multiplier of a player, below 1 when faster (inferred: `_searchRate`):
 * 1 / (1 + bonuses). A building with a per-player bonus (School, University) counts once,
 * one with a bonus per building (Laboratory, Hot spring) counts each time; ZORETH_STONE adds 0.25.
 */
export function researchRate(game: Game, player: Player): number {
    let bonus = player.technologies.includes(Technology.ZORETH_STONE) ? ZORETH_STONE_BONUS : 0;
    const counted = new Set<BuildingType>();
    for (const island of ownedIslands(game, player.id)) {
        for (const building of island.placedBuildings) {
            if (building.progress < 1) continue;
            const modifier = getBuildingDef(building.type)?.playerModifier;
            if (!modifier) continue;
            if (modifier.uniqueResearchBonus !== undefined && !counted.has(building.type)) {
                counted.add(building.type);
                bonus += modifier.uniqueResearchBonus;
            }
            bonus += modifier.researchBonus ?? 0;
        }
    }
    return 1 / (1 + bonus);
}

/**
 * @returns the ticks per unit of research time in the technology table
 */
export function researchTicksPerTime(config: GameConfig): number {
    return config.TIME_FACTOR * config.SEARCH_TIME_RATIO;
}

/**
 * @returns how long the player takes to research the technology, in ticks, at the current rate
 */
export function researchDuration(game: Game, player: Player, technology: Technology): number {
    const def = getTechnologyDef(technology);
    if (!def) return NEVER;
    return researchTicks(def.time, researchTicksPerTime(game.config), researchRate(game, player));
}

function playerUnitsEverywhere(game: Game, player: Player): Unit[] {
    return [
        ...game.islands.flatMap((island) => fleetOf(island, player.id)?.units ?? []),
        ...game.travels.filter((t) => t.ownerId === player.id).flatMap((t) => t.units),
    ];
}

function earn(game: Game, player: Player, material: number, ether: number) {
    player.material = Math.min(game.config.MAX_RESOURCE, player.material + material);
    player.ether = Math.min(game.config.MAX_RESOURCE, player.ether + ether);
}

/**
 * What a technology does once, when it is researched: resources, and the life of the
 * units that already exist (archive/com/GamePlay.hx doShield, doVarnish, doSteroid, doPorousMarble).
 * Its lasting effects are derived wherever the value is computed.
 */
const ONCE_EFFECTS: Partial<Record<Technology, (game: Game, player: Player, units: Unit[]) => void>> = {
    [Technology.DANGREN_HERITAGE]: (game, player) => {
        earn(game, player, DANGREN_HERITAGE_MATERIAL, 0);
    },
    [Technology.SHIELDS]: (_game, _player, units) => {
        for (const unit of units) if (unit.type === ShipType.DRAKKAR) unit.life += SHIELD_DRAKKAR_LIFE;
    },
    [Technology.VARNISH]: (_game, _player, units) => {
        for (const unit of units) {
            unit.life += VARNISH_LIFE;
            unit.status = unit.status.filter((s) => s !== ShipStatus.PARASITE);
        }
    },
    [Technology.STEROID_OAT]: (_game, _player, units) => {
        for (const unit of units) if (SUMMONED.includes(unit.type)) unit.life += STEROID_OAT_LIFE;
    },
    [Technology.POROUS_MARBLE]: (_game, player, units) => {
        for (const unit of units) unit.life = Math.min(unit.life, unitStats(player, unit).maxLife);
    },
};

function completeResearch(game: Game, player: Player, technology: Technology) {
    player.research.shift();
    const hasConclaveAid = player.technologies.includes(Technology.CONCLAVE_AID);
    player.technologies.push(technology);
    ONCE_EFFECTS[technology]?.(game, player, playerUnitsEverywhere(game, player));
    if (hasConclaveAid) earn(game, player, CONCLAVE_AID_RESOURCES, CONCLAVE_AID_RESOURCES);
    addGameEvent(game, { tick: game.currentTime, kind: GameEventKind.SEARCH_DONE, playerId: player.id, technology });
    logger.debug("player %d: researched %s", player.id, technology);
}

/**
 * One tick of research for a player: the head of the queue progresses at the current rate
 */
export function updateResearch(game: Game, player: Player) {
    const head = player.research[0];
    if (!head) return;
    const next = head.progress + 1 / researchDuration(game, player, head.technology);
    // 1/d added d times can fall just short of 1
    head.progress = next >= 1 - 1e-9 ? 1 : next;
    if (head.progress >= 1) completeResearch(game, player, head.technology);
}

/**
 * Check a list of technologies the player could research
 * @throws GameRuleError naming the first that cannot be
 */
function checkResearchable(player: Player, technologies: readonly Technology[], allowKnown: boolean) {
    if (new Set(technologies).size !== technologies.length) throw new GameRuleError("A technology is listed twice");
    for (const technology of technologies) {
        const def = getTechnologyDef(technology);
        if (def?.race !== player.race) throw new GameRuleError(`Your race cannot research ${technology}`);
        if (!allowKnown && player.technologies.includes(technology)) {
            throw new GameRuleError(`You already know ${technology}`);
        }
    }
}

/**
 * Set the research queue (`SearchOrder`). A technology that stays in the queue keeps its progress.
 * @throws GameRuleError if a technology is of another race, known already or listed twice
 */
export function setResearchOrder(game: Game, playerId: number, technologies: readonly Technology[]) {
    const player = requirePlayer(game, playerId);
    checkResearchable(player, technologies, false);
    const progress = new Map(player.research.map((r) => [r.technology, r.progress]));
    player.research = technologies.map((technology) => ({ technology, progress: progress.get(technology) ?? 0 }));
}

/**
 * Swap two technologies of the research queue (`SearchSwap`)
 * @throws GameRuleError if one of the places is empty
 */
export function swapResearch(game: Game, playerId: number, a: number, b: number) {
    const player = requirePlayer(game, playerId);
    const first = player.research[a];
    const second = player.research[b];
    if (!first || !second) throw new GameRuleError("There is no research at this place in the queue");
    player.research[a] = second;
    player.research[b] = first;
}

/**
 * Switch a researched technology on or off (`EnableTec`)
 * @throws GameRuleError if it is not known or cannot be switched off (`GamePlay.canBeDisabled`)
 */
export function enableTechnology(game: Game, playerId: number, technology: Technology, enabled: boolean) {
    const player = requirePlayer(game, playerId);
    if (!player.technologies.includes(technology)) throw new GameRuleError("You have not researched this technology");
    if (!canBeDisabled(technology)) throw new GameRuleError("This technology cannot be switched off");
    player.disabledTechnologies = player.disabledTechnologies.filter((t) => t !== technology);
    if (!enabled) player.disabledTechnologies.push(technology);
}

/**
 * Replace the player's saved research orders (`SaveTecModels`)
 * @throws GameRuleError if there are too many, or one is invalid
 */
export function saveResearchModels(game: Game, playerId: number, models: readonly ResearchModel[]) {
    const player = requirePlayer(game, playerId);
    if (models.length > MAX_RESEARCH_MODELS) {
        throw new GameRuleError(`At most ${MAX_RESEARCH_MODELS.toString()} research orders can be saved`);
    }
    const saved = models.map((model) => {
        const name = model.name.trim();
        if (name.length === 0 || name.length > MAX_PLAYER_NAME) {
            throw new GameRuleError(`A research order name has 1 to ${MAX_PLAYER_NAME.toString()} characters`);
        }
        checkResearchable(player, model.technologies, true);
        return { name, technologies: [...model.technologies] };
    });
    player.researchModels = saved;
}
