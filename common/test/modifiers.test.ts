import { describe, expect, it } from "vitest";
import {
    BuildingType,
    buildingEffects,
    islandStat,
    Technology,
    type EffectContext,
    type PlacedType,
} from "../src/index.ts";

const built = (...types: BuildingType[]): PlacedType[] => types.map((type) => ({ type, progress: 1 }));

function context(island: PlacedType[], technologies: Technology[] = [], player = island): EffectContext {
    return { island, player, technologies };
}

describe("buildingEffects", () => {
    it("breaks a Field's food down into its base, the Windmill and the technologies", () => {
        const ctx = context(built(BuildingType.WINDMILL), [Technology.FERTILIZER]);
        const [food] = buildingEffects(BuildingType.FIELD, ctx);
        expect(food).toEqual({
            stat: "food",
            total: 6,
            stacking: "perBuilding",
            parts: [
                { source: { kind: "base" }, amount: 2, active: true },
                { source: { kind: "buildings", building: BuildingType.WINDMILL, count: 1 }, amount: 2, active: true },
                { source: { kind: "technology", technology: Technology.FERTILIZER }, amount: 2, active: true },
                // not known yet: shown, but not counted
                { source: { kind: "technology", technology: Technology.TRACTOR }, amount: 4, active: false },
            ],
        });
    });

    it("gives the Windmill the food of the island's finished Fields, once per island", () => {
        const island = [...built(BuildingType.FIELD, BuildingType.FIELD), { type: BuildingType.FIELD, progress: 0.5 }];
        const [food] = buildingEffects(BuildingType.WINDMILL, context(island));
        expect(food).toMatchObject({ stat: "food", total: 4, stacking: "perIsland" });
    });

    it("adds the technologies to a Quarry's income", () => {
        const [material] = buildingEffects(BuildingType.QUARRY, context([], [Technology.GEOLOGY]));
        expect(material).toMatchObject({ stat: "material", total: 5 });
    });

    it("adds Etheroduc to a Pump's income", () => {
        const [ether] = buildingEffects(BuildingType.PUMP, context([], [Technology.ETHERODUC]));
        expect(ether).toMatchObject({ stat: "ether", total: 2 });
    });

    it("gives nothing for an unknown building type", () => {
        expect(buildingEffects("unknown" as unknown as BuildingType, context([]))).toEqual([]);
    });

    it("counts the School's research bonus once per player, and the Watch tower's view as the largest", () => {
        expect(buildingEffects(BuildingType.SCHOOL, context([]))).toEqual([
            expect.objectContaining({ stat: "research", total: 0.25, stacking: "perPlayer" }),
        ]);
        expect(buildingEffects(BuildingType.WATCH_TOWER, context([]))).toContainEqual(
            expect.objectContaining({ stat: "view", total: 300, stacking: "largest" }),
        );
    });

    it("leaves out the stats a building does not change", () => {
        expect(buildingEffects(BuildingType.WORKSHOP, context([]))).toEqual([]);
    });
});

describe("islandStat", () => {
    it("adds up the island's finished buildings, counting the Windmill's food per Field once", () => {
        const ctx = context(built(BuildingType.FIELD, BuildingType.FIELD, BuildingType.WINDMILL), [Technology.TRACTOR]);
        // 2 Fields × (2 base + 2 Windmill + 4 TRACTOR)
        expect(islandStat("food", ctx)).toBe(16);
    });

    it("leaves out the buildings not finished yet", () => {
        const ctx = context([...built(BuildingType.FIELD), { type: BuildingType.FIELD, progress: 0.5 }]);
        expect(islandStat("food", ctx)).toBe(2);
    });

    it("takes the largest view, not the sum", () => {
        expect(islandStat("view", context(built(BuildingType.WATCH_TOWER, BuildingType.WATCH_TOWER)))).toBe(300);
    });
});
