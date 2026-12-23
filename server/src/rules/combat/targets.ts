/**
 * What attackers hit once no ship defends the island: buildings or inhabitants, drawn
 * by the fleet's priorities (archive/web/src/fight/BuildingRandom.hx, Target.hx).
 */
import type { PRNG } from "seedrandom";
import { BuildingCategory, getBuildingDef, type PlacedBuilding } from "@skywar/common";
import { randInt } from "../../random.ts";
import type { Fighter } from "./fighter.ts";

export type Target =
    { kind: "unit"; fighter: Fighter } | { kind: "building"; building: PlacedBuilding } | { kind: "population" };

/** The inhabitants: a single object, so that it can be found again in the table */
export const POPULATION: Target = { kind: "population" };

interface TargetGroup {
    /** Percent chance to be chosen before the next group; 0 for the group of everything left */
    percent: number;
    targets: Target[];
}

/** The groups of targets, highest percent first */
export interface TargetTable {
    groups: TargetGroup[];
}

function addGroup(table: TargetTable, percent: number, targets: Target[]) {
    if (targets.length === 0) return;
    table.groups.push({ percent, targets });
    // a stable sort: groups of equal percent keep their order
    table.groups.sort((a, b) => b.percent - a.percent);
}

/**
 * The table of targets: each priority (a building category, or the inhabitants) gets the
 * percent at its rank, and whatever is left goes in a last group of percent 0.
 * @param percents highest first
 */
export function createTargetTable(
    buildings: readonly PlacedBuilding[],
    priorities: readonly BuildingCategory[],
    percents: readonly number[],
    population: number,
): TargetTable {
    const table: TargetTable = { groups: [] };
    let rest = [...buildings];
    let hasPopulation = false;
    for (const [rank, priority] of priorities.entries()) {
        const percent = percents[rank];
        if (percent === undefined) break;
        if (priority === BuildingCategory.POPULATION) {
            if (population > 0) addGroup(table, percent, [POPULATION]);
            hasPopulation = true;
            continue;
        }
        const chosen = rest.filter((b) => getBuildingDef(b.type)?.category === priority);
        rest = rest.filter((b) => !chosen.includes(b));
        addGroup(
            table,
            percent,
            chosen.map((building): Target => ({ kind: "building", building })),
        );
    }
    const last = rest.map((building): Target => ({ kind: "building", building }));
    if (!hasPopulation && population > 0) last.push(POPULATION);
    addGroup(table, 0, last);
    return table;
}

function sameTarget(a: Target, b: Target): boolean {
    if (a.kind === "building" && b.kind === "building") return a.building === b.building;
    return a === b;
}

/**
 * Take a destroyed target out of the table
 */
export function removeTarget(table: TargetTable, target: Target) {
    for (const group of table.groups) {
        const index = group.targets.findIndex((t) => sameTarget(t, target));
        if (index < 0) continue;
        group.targets.splice(index, 1);
        if (group.targets.length === 0) table.groups = table.groups.filter((g) => g !== group);
        return;
    }
}

function pick<T>(rng: PRNG, list: readonly T[]): T | undefined {
    return list.length === 0 ? undefined : list[randInt(rng, 0, list.length - 1)];
}

/**
 * @returns a target: each group in turn is chosen with its percent chance, the group of
 * percent 0 always; then a random one of its targets. Null when nothing is left.
 */
export function randomTarget(table: TargetTable, rng: PRNG): Target | null {
    for (const group of table.groups) {
        if (group.percent === 0 || table.groups.length === 1 || group.percent > randInt(rng, 0, 99)) {
            return pick(rng, group.targets) ?? null;
        }
    }
    return pick(rng, pick(rng, table.groups)?.targets ?? []) ?? null;
}

/**
 * Halve every priority (`BuildingRandom.alterPriorities`): the Sprayer's effect
 */
export function halvePriorities(table: TargetTable) {
    for (const group of table.groups) group.percent = Math.round(group.percent / 2);
}
