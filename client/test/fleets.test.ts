import { describe, expect, it } from "vitest";
import { ShipType, type TravelInfo } from "@skywar/common";
import { cycleFleet, playerFleets, travelPosition } from "../src/fleets.ts";
import { gameInfo, islandInfo, PLAYER, unitInfo } from "./fixtures.ts";

const fleet = (ownerId: number) => [{ ownerId, units: [unitInfo(ownerId * 10 + 1, ShipType.APICOPTER)] }];

function travel(id: number, ownerId: number, startId: number, destId: number): TravelInfo {
    return {
        id,
        ownerId,
        units: [unitInfo(100 + id, ShipType.APICOPTER)],
        originId: startId,
        startId,
        destId,
        move: { start: 0, end: 10 },
        isReturning: false,
        options: { oneShot: true, autoColonize: false, priorities: [] },
        attributes: [],
    };
}

const game = gameInfo({
    startTime: 0,
    tickDuration: 1,
    islands: [
        islandInfo({ x: 300, y: 0, fleets: fleet(PLAYER.id) }, "0"),
        islandInfo({ x: 100, y: 0, fleets: fleet(PLAYER.id) }, "1"),
        islandInfo({ x: 0, y: 0, fleets: fleet(7) }, "2"),
        islandInfo({ x: 500, y: 0 }, "3"),
    ],
    travels: [travel(1, PLAYER.id, 0, 3), travel(2, 7, 0, 3)],
});

describe("fleets", () => {
    it("places a travel between the islands of its leg", () => {
        expect(travelPosition(game, travel(1, 0, 0, 3), 5000)).toEqual({ x: 400, y: 0 });
    });

    it("lists the player's fleets from left to right, in flight too", () => {
        expect(playerFleets(game, 5000)).toEqual([
            { kind: "island", islandId: 1, ownerId: PLAYER.id },
            { kind: "island", islandId: 0, ownerId: PLAYER.id },
            { kind: "travel", travelId: 1 },
        ]);
    });

    it("cycles through the fleets and wraps around", () => {
        const fleets = playerFleets(game, 5000);
        expect(cycleFleet(fleets, { kind: "island", islandId: 0, ownerId: PLAYER.id }, 1)).toEqual({
            kind: "travel",
            travelId: 1,
        });
        expect(cycleFleet(fleets, { kind: "travel", travelId: 1 }, 1)).toEqual({
            kind: "island",
            islandId: 1,
            ownerId: PLAYER.id,
        });
        expect(cycleFleet(fleets, { kind: "island", islandId: 1, ownerId: PLAYER.id }, -1)).toEqual({
            kind: "travel",
            travelId: 1,
        });
        expect(cycleFleet(fleets, null, 1)).toEqual({ kind: "island", islandId: 1, ownerId: PLAYER.id });
        expect(cycleFleet([], null, 1)).toBeNull();
    });
});
