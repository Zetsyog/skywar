/**
 * Continuous attacks ("aller retour"): a fleet that stays on an island it did not take
 * fights again every cycle while someone else holds it. The server loop is not in the
 * archive: this is inferred from `FleetStatus._oneshot` (docs/ROADMAP.md, Phase 3).
 */
import { PlayerStatus } from "@skywar/common";
import { getPlayer } from "../../game.ts";
import { isOccupied } from "../../island.ts";
import type { Game } from "../../state.ts";
import { resolveFight } from "./resolver.ts";

/**
 * One cycle of sieges: each besieging fleet, in turn, attacks the island it stands on
 */
export function updateSieges(game: Game) {
    for (const island of game.islands) {
        for (const fleet of [...island.fleets]) {
            const orders = fleet.siege;
            if (!orders || !island.fleets.includes(fleet)) continue;
            if (!isOccupied(island, fleet.ownerId) || getPlayer(game, fleet.ownerId)?.status !== PlayerStatus.ALIVE) {
                delete fleet.siege;
                continue;
            }
            resolveFight(game, fleet.ownerId, island, [], { ...orders, attributes: [] });
            if (!isOccupied(island, fleet.ownerId)) delete fleet.siege;
        }
    }
}
