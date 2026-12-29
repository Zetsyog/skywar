/**
 * The Archimortar shoots every cycle at the nearest enemy island in range
 * (archive/com/Race0.hx Archimortar.computeTick).
 */
import { GameEventKind, getBuildingDef, IslandNewsKind, mapDistance, type AttackSummary } from "@skywar/common";
import { addGameEvent, ownerOf, withRng } from "../../game.ts";
import { addNews } from "../../island.ts";
import { getLogger } from "../../log.ts";
import { randInt } from "../../random.ts";
import type { Game, Island, Player } from "../../state.ts";
import { addRuin } from "../buildings.ts";
import { killPlayer } from "../death.ts";
import { buildingArmor } from "./fighter.ts";
import { isNeutralized, isTownhall, razeIsland } from "./raze.ts";

const logger = getLogger("archimortar");

/** archive/com/Race0.hx Archimortar.TURN_DAMAGES, ATTACK_RANGE */
export const ARCHIMORTAR_DAMAGE = 30;
export const ARCHIMORTAR_RANGE = 300;

/**
 * @returns the nearest island of another player with a finished building, within range
 */
function nearestTarget(game: Game, owner: Player, from: Island): Island | null {
    let nearest: Island | null = null;
    let nearestDistance = Infinity;
    for (const island of game.islands) {
        if (island.ownerId === null || island.ownerId === owner.id) continue;
        if (!island.placedBuildings.some((b) => b.progress >= 1)) continue;
        const distance = mapDistance(from, island);
        if (distance <= ARCHIMORTAR_RANGE && distance < nearestDistance) {
            nearest = island;
            nearestDistance = distance;
        }
    }
    return nearest;
}

/**
 * One shot of an Archimortar standing on `island`: a random finished building of the
 * nearest enemy island takes `30 − armor`. Losing the townhall razes the island and kills its owner.
 */
export function fireArchimortar(game: Game, owner: Player, island: Island) {
    const target = nearestTarget(game, owner, island);
    if (!target) return;
    const victim = ownerOf(game, target);
    const buildings = target.placedBuildings.filter((b) => b.progress >= 1);
    const building = withRng(game, (rng) => buildings[randInt(rng, 0, buildings.length - 1)]);
    const def = building && getBuildingDef(building.type);
    if (!building || !def || !victim) return;

    const damage = Math.max(0, ARCHIMORTAR_DAMAGE - buildingArmor(def, victim));
    const attack: AttackSummary = {
        fightId: null,
        attackerId: owner.id,
        defenderId: victim.id,
        attackerDamage: 0,
        defenderDamage: 0,
        towerDamage: 0,
        attackerLosses: [],
        defenderLosses: [],
        buildingDamage: damage,
        yardDamage: 0,
        buildingLosses: [],
        populationDamage: 0,
        populationLosses: 0,
    };
    building.life -= damage;
    if (building.life <= 0) {
        attack.buildingLosses.push(building.type);
        target.placedBuildings = target.placedBuildings.filter((b) => b !== building);
        addRuin(target, building);
        if (isTownhall(building.type)) {
            addGameEvent(game, {
                tick: game.currentTime,
                kind: GameEventKind.FRAG,
                playerId: owner.id,
                victimId: victim.id,
            });
            owner.frags++;
            razeIsland(game, target, owner.id);
            killPlayer(game, victim);
        } else if (isNeutralized(target)) {
            addGameEvent(game, {
                tick: game.currentTime,
                kind: GameEventKind.ISLE_RAZED,
                playerId: owner.id,
                victimId: victim.id,
            });
            razeIsland(game, target, owner.id);
        }
    }
    addNews(target, { tick: game.currentTime, kind: IslandNewsKind.ARCHIMORTAR, attack });
    logger.debug("island %d: archimortar hits %s on island %d for %d", island.id, building.type, target.id, damage);
}
