/**
 * What one building brings, with where each amount comes from. The server adds these up for the island's food,
 * attack, defence, view and income, and the client shows them in the building's hint, so the two cannot disagree
 * (docs/ROADMAP.md, Dynamic descriptions).
 */
import { BuildingType, Technology } from "../data.ts";
import { getBuildingDef } from "./buildings.ts";

/** Food added by a Windmill for each Field on its island (archive/com/Race0.hx WindMill.BONUS) */
export const WINDMILL_FIELD_FOOD = 2;
/** Food per Field with FERTILIZER and TRACTOR (archive/com/GamePlay.hx TEC_FERTILIZER_BONUS, TEC_TRACTOR_BONUS) */
export const FERTILIZER_FIELD_FOOD = 2;
export const TRACTOR_FIELD_FOOD = 4;
/** Extra income of a Quarry with GEOLOGY and a Pump with ETHERODUC (archive/com/Race0.hx getExtraTickResources) */
export const GEOLOGY_MATERIAL = 1;
export const ETHERODUC_ETHER = 1;

/** A building, finished when its progress is 1 */
export interface PlacedType {
    type: BuildingType;
    progress: number;
}

/** What the amounts depend on */
export interface EffectContext {
    /** The buildings of the island; only the finished ones count */
    island: readonly PlacedType[];
    /** The buildings of every island of the player, this one included, for what counts once per player */
    player: readonly PlacedType[];
    technologies: readonly Technology[];
}

export type EffectStat = "food" | "attack" | "defense" | "view" | "material" | "ether" | "research" | "units";

/** How several buildings of a type add up */
export type Stacking =
    /** Each building adds its amount */
    | "perBuilding"
    /** One per island: the building is unique there */
    | "perIsland"
    /** Counted once per player, however many they have */
    | "perPlayer"
    /** Only the largest amount of the island counts */
    | "largest";

/** Where part of an amount comes from */
export type EffectSource =
    | { kind: "base" }
    | { kind: "technology"; technology: Technology }
    /** `count` finished buildings of the type, on the island */
    | { kind: "buildings"; building: BuildingType; count: number };

export interface EffectPart {
    source: EffectSource;
    amount: number;
    /** False when its building is not built or its technology not known: it would add `amount` */
    active: boolean;
    /** Also part of another building's effect, where the island's total counts it (the Windmill's food per Field) */
    shared?: true;
}

export interface BuildingEffect {
    stat: EffectStat;
    /** The sum of the active parts */
    total: number;
    parts: EffectPart[];
    stacking: Stacking;
}

function finished(buildings: readonly PlacedType[], type: BuildingType): number {
    return buildings.filter((b) => b.type === type && b.progress >= 1).length;
}

function effect(stat: EffectStat, stacking: Stacking, parts: EffectPart[]): BuildingEffect | null {
    if (!parts.some((p) => p.amount !== 0)) return null;
    const total = parts.reduce((sum, p) => sum + (p.active ? p.amount : 0), 0);
    return { stat, total, parts: parts.filter((p) => p.amount !== 0), stacking };
}

function base(amount: number): EffectPart {
    return { source: { kind: "base" }, amount, active: true };
}

function technology(ctx: EffectContext, tech: Technology, amount: number): EffectPart {
    return { source: { kind: "technology", technology: tech }, amount, active: ctx.technologies.includes(tech) };
}

/**
 * @returns what one building of the type brings in the context, stat by stat; stats it does not change are left out
 */
export function buildingEffects(type: BuildingType, ctx: EffectContext): BuildingEffect[] {
    const def = getBuildingDef(type);
    if (!def) return [];
    const { islandModifier: island, tickResources: income, playerModifier: player } = def;
    const fields = finished(ctx.island, BuildingType.FIELD);

    const food: EffectPart[] = [base(island.food)];
    if (type === BuildingType.FIELD) {
        // archive/com/Race0.hx Field.built
        food.push(
            {
                source: { kind: "buildings", building: BuildingType.WINDMILL, count: 1 },
                amount: WINDMILL_FIELD_FOOD,
                active: finished(ctx.island, BuildingType.WINDMILL) > 0,
            },
            technology(ctx, Technology.FERTILIZER, FERTILIZER_FIELD_FOOD),
            technology(ctx, Technology.TRACTOR, TRACTOR_FIELD_FOOD),
        );
    }
    if (type === BuildingType.WINDMILL) {
        // archive/com/Race0.hx WindMill.built: food per Field, derived here
        food.push({
            source: { kind: "buildings", building: BuildingType.FIELD, count: fields },
            amount: fields * WINDMILL_FIELD_FOOD,
            active: true,
            shared: true,
        });
    }

    const material: EffectPart[] = [base(income.material)];
    if (type === BuildingType.QUARRY) material.push(technology(ctx, Technology.GEOLOGY, GEOLOGY_MATERIAL));
    const ether: EffectPart[] = [base(income.ether)];
    if (type === BuildingType.PUMP) ether.push(technology(ctx, Technology.ETHERODUC, ETHERODUC_ETHER));

    const stacking: Stacking = def.isUniquePerIsland ? "perIsland" : "perBuilding";
    return [
        effect("food", stacking, food),
        effect("attack", stacking, [base(island.attack)]),
        effect("defense", stacking, [base(island.defense)]),
        // archive/com/BuildingLogic.hx built: the largest view wins
        effect("view", "largest", [base(island.view)]),
        effect("material", stacking, material),
        effect("ether", stacking, ether),
        effect("research", "perPlayer", [base(player.uniqueResearchBonus ?? 0)]),
        effect("research", stacking, [base(player.researchBonus ?? 0)]),
        effect("units", stacking, [base(player.maxUnits ?? 0)]),
    ].filter((e): e is BuildingEffect => e !== null);
}

/**
 * @returns a stat of the island added up over its finished buildings: a sum, or for `view` the largest. A shared
 * part is counted once, on the other building. Not for `research`, which counts once per player.
 */
export function islandStat(stat: EffectStat, ctx: EffectContext): number {
    let total = 0;
    for (const building of ctx.island) {
        if (building.progress < 1) continue;
        for (const e of buildingEffects(building.type, ctx)) {
            if (e.stat !== stat) continue;
            const amount = e.parts.reduce((sum, p) => sum + (p.active && !p.shared ? p.amount : 0), 0);
            total = e.stacking === "largest" ? Math.max(total, amount) : total + amount;
        }
    }
    return total;
}
