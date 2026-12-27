import { expect, test } from "@playwright/test";
import type { IslandInfo } from "@skywar/common";
import { failOnPageErrors } from "./helpers.ts";

// No fight happens in the dev game on its own: the server's answers are completed with one.
// Playwright loads @skywar/common without the "source" condition, so enums are written as strings.

const attack = {
    fightId: 99,
    attackerId: 1,
    defenderId: 0,
    attackerDamage: 30,
    defenderDamage: 4,
    towerDamage: 0,
    attackerLosses: [],
    defenderLosses: ["apicopter"],
    buildingDamage: 12,
    yardDamage: 0,
    buildingLosses: [],
    populationDamage: 0,
    populationLosses: 0,
};

/** The fight's history, as `GET /fight/:id` gives it */
function fight(island: IslandInfo) {
    const townhall = island.attributes.placedBuildings[0];
    if (!townhall) throw new Error("the home island has no building");
    return {
        type: "fights",
        id: "99",
        attributes: {
            tick: 1,
            islandId: Number(island.id),
            attackerId: 1,
            defenderId: 0,
            units: [
                { id: 1001, type: "drakkar", ownerId: 1, life: 60, maxLife: 60, isAttacker: true },
                { id: 1002, type: "drakkar", ownerId: 1, life: 60, maxLife: 60, isAttacker: true },
                { id: 1003, type: "apicopter", ownerId: 0, life: 20, maxLife: 20, isAttacker: false },
            ],
            buildings: [
                {
                    id: 501,
                    type: townhall.type,
                    x: townhall.x,
                    y: townhall.y,
                    life: townhall.life,
                    maxLife: townhall.maxLife,
                    progress: 1,
                },
            ],
            history: [
                {
                    kind: "assault",
                    assaults: [
                        { source: { kind: "unit", id: 1001 }, target: { kind: "unit", id: 1003 }, damage: 15 },
                        { source: { kind: "unit", id: 1002 }, target: { kind: "unit", id: 1003 }, damage: 15 },
                        { source: { kind: "unit", id: 1003 }, target: { kind: "unit", id: 1001 }, damage: 4 },
                    ],
                },
                { kind: "destroy", actors: [{ kind: "unit", id: 1003 }] },
                {
                    kind: "assault",
                    assaults: [
                        { source: { kind: "unit", id: 1001 }, target: { kind: "building", id: 501 }, damage: 12 },
                    ],
                },
            ],
        },
    };
}

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("replays a fight from the island's war panel", async ({ page }) => {
    let home: IslandInfo | undefined;
    await page.route("**/api/game/0/island/0", async (route) => {
        const response = await route.fetch();
        const island = ((await response.json()) as { data: IslandInfo }).data;
        home = island;
        const events = [...island.attributes.events, { tick: 1, kind: "attack", attack }];
        await route.fulfill({ response, json: { data: { ...island, attributes: { ...island.attributes, events } } } });
    });
    await page.route("**/api/game/0/fight/99", async (route) => {
        if (!home) throw new Error("the island was not loaded before its fight");
        await route.fulfill({ json: { data: fight(home) } });
    });

    await page.goto("/play/?screen=isle&island=0");
    await page.getByRole("img", { name: "Activity" }).click();
    const card = page.locator(".war-card").filter({ hasText: "Player 1 attacks!" });
    await expect(card).toContainText("Air phase");
    await expect(card).toContainText("Player 0 lost 1 Apicopter.");
    await card.getByRole("button", { name: "Report" }).click();
    await page.getByRole("button", { name: "Replay the fight" }).click();

    const replay = page.getByRole("dialog", { name: "Fight replay" });
    await expect(replay.locator("canvas")).toBeVisible();
    await expect(replay).toContainText("Step 0 / 3");
    // The first volley comes once the attackers have arrived
    await expect(replay).toContainText("Step 1 / 3", { timeout: 5000 });

    await replay.getByRole("button", { name: "Skip to the end" }).click();
    await expect(replay).toContainText("Step 3 / 3");
    await replay.getByRole("button", { name: "Close" }).click();
    await expect(replay).toBeHidden();
    await expect(page.getByRole("heading", { name: "Attack report" })).toBeVisible();
});
