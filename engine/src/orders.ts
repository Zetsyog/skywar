import type { Order } from "@skywar/common";
import {
    cancelProduction,
    cancelTravel,
    demolishBuilding,
    destroyUnits,
    dropColonists,
    enableTechnology,
    enqueueBuildingOrder,
    enqueueShipOrder,
    GameRuleError,
    cancelGame,
    giveUp,
    joinGame,
    leaveGame,
    modifyTravel,
    saveResearchModels,
    setResearchOrder,
    settle,
    startEarly,
    startTravel,
    swapProduction,
    swapResearch,
    writeChat,
} from "./rules/index.ts";
import type { Game } from "./state.ts";

/** What an order gives back: the new player's id for a join, nothing for the others */
export type OrderResult = { playerId: number } | undefined;

type JoinOrder = Extract<Order, { kind: "join" }>;

/**
 * Apply an order of a player to the game: the one way a game changes, besides its ticks. The order is trusted to
 * be well formed (`OrderSchema` checks it where it comes in); whether it is allowed is the rules' business.
 * @param playerId who gives the order, or null for someone who has not joined (who may only join)
 * @throws GameRuleError when the rules refuse it, the game unchanged
 */
export function applyOrder(game: Game, playerId: number | null, order: JoinOrder): { playerId: number };
export function applyOrder(game: Game, playerId: number | null, order: Order): OrderResult;
export function applyOrder(game: Game, playerId: number | null, order: Order): OrderResult {
    if (order.kind === "join") return { playerId: joinGame(game, order.name, order.race).id };
    if (playerId === null) throw new GameRuleError("Join the game first");
    switch (order.kind) {
        case "settle":
            settle(game, playerId, order.islandId, order.x, order.y);
            break;
        case "setResearch":
            setResearchOrder(game, playerId, order.list);
            break;
        case "swapResearch":
            swapResearch(game, playerId, order.a, order.b);
            break;
        case "saveResearchModels":
            saveResearchModels(game, playerId, order.models);
            break;
        case "enableTechnology":
            enableTechnology(game, playerId, order.technology, order.enabled);
            break;
        case "writeChat":
            writeChat(game, playerId, order.text, order.channel, order.time);
            break;
        case "giveUp":
            giveUp(game, playerId);
            break;
        case "startEarly":
            startEarly(game, playerId);
            break;
        case "cancelGame":
            cancelGame(game, playerId);
            break;
        case "leaveGame":
            leaveGame(game, playerId);
            break;
        case "buildBuilding":
            enqueueBuildingOrder(game, playerId, order.islandId, order.type, order.x, order.y);
            break;
        case "buildShip":
            enqueueShipOrder(game, playerId, order.islandId, order.type, order.count);
            break;
        case "cancelProduction":
            cancelProduction(game, playerId, order.islandId, order.id, order.group);
            break;
        case "swapProduction":
            swapProduction(game, playerId, order.islandId, order.id, order.destId);
            break;
        case "demolish":
            demolishBuilding(game, playerId, order.islandId, order.x, order.y);
            break;
        case "sendTravel":
            startTravel(game, playerId, order.islandId, order.units, order.destId, order.options);
            break;
        case "modifyTravel":
            modifyTravel(game, playerId, order.travelId, order.options);
            break;
        case "cancelTravel":
            cancelTravel(game, playerId, order.travelId);
            break;
        case "dropColonists":
            dropColonists(game, playerId, order.islandId, order.units);
            break;
        case "destroyUnits":
            destroyUnits(game, playerId, order.units);
            break;
    }
    return undefined;
}
