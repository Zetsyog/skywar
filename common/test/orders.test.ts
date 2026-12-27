import { describe, expect, it } from "vitest";
import { BuildingType, Race, ShipType, Technology } from "../src/data.ts";
import { type Order, type OrderKind, OrderSchema } from "../src/orders.ts";

const options = { oneShot: true, autoColonize: false, priorities: [] };

/** A valid order of each kind */
const EXAMPLES: Record<OrderKind, Order> = {
    join: { kind: "join", name: "Tester", race: Race.RACE0 },
    settle: { kind: "settle", islandId: 1, x: 5, y: 6 },
    setResearch: { kind: "setResearch", list: [Technology.GEOLOGY] },
    swapResearch: { kind: "swapResearch", a: 0, b: 1 },
    saveResearchModels: { kind: "saveResearchModels", models: [{ name: "eco", technologies: [] }] },
    enableTechnology: { kind: "enableTechnology", technology: Technology.GEOLOGY, enabled: false },
    writeChat: { kind: "writeChat", text: "hello", channel: 3, time: 1000 },
    giveUp: { kind: "giveUp" },
    startEarly: { kind: "startEarly" },
    cancelGame: { kind: "cancelGame" },
    leaveGame: { kind: "leaveGame" },
    buildBuilding: { kind: "buildBuilding", islandId: 0, type: BuildingType.FIELD, x: 1, y: 2 },
    buildShip: { kind: "buildShip", islandId: 0, type: ShipType.APICOPTER, count: 2 },
    cancelProduction: { kind: "cancelProduction", islandId: 0, id: 4, group: true },
    swapProduction: { kind: "swapProduction", islandId: 0, id: 4, destId: 5 },
    demolish: { kind: "demolish", islandId: 0, x: 1, y: 2 },
    sendTravel: { kind: "sendTravel", islandId: 0, units: [1, 2], destId: 3, options },
    modifyTravel: { kind: "modifyTravel", travelId: 7, options },
    cancelTravel: { kind: "cancelTravel", travelId: 7 },
    dropColonists: { kind: "dropColonists", islandId: 3, units: [1] },
    destroyUnits: { kind: "destroyUnits", units: [1] },
};

describe("OrderSchema", () => {
    it.each(Object.values(EXAMPLES))("accepts a valid $kind order as it is", (order) => {
        expect(OrderSchema.parse(order)).toEqual(order);
    });

    it("refuses an unknown kind", () => {
        expect(OrderSchema.safeParse({ kind: "cheat", material: 1000 }).success).toBe(false);
    });

    it("refuses an order without its fields", () => {
        expect(OrderSchema.safeParse({ kind: "buildBuilding", islandId: 0, type: BuildingType.FIELD }).success).toBe(
            false,
        );
        expect(OrderSchema.safeParse({ kind: "cancelTravel" }).success).toBe(false);
    });

    it("checks the fields as the request does", () => {
        // a ship type is no building, and the tile must be on the grid
        expect(OrderSchema.safeParse({ ...EXAMPLES.buildBuilding, type: ShipType.APICOPTER }).success).toBe(false);
        expect(OrderSchema.safeParse({ ...EXAMPLES.buildBuilding, x: 40 }).success).toBe(false);
        expect(OrderSchema.safeParse({ ...EXAMPLES.writeChat, time: -1 }).success).toBe(false);
    });

    it("takes the build kinds' own names, not the request's building or ship", () => {
        expect(OrderSchema.safeParse({ ...EXAMPLES.buildBuilding, kind: "building" }).success).toBe(false);
    });
});
