import { expect, test } from "@playwright/test";
import { failOnPageErrors, getIsland, openBuildingPanel, openBuildMenu } from "./helpers.ts";

// Playwright loads @skywar/common without the "source" condition: import only types from it, not enums
const WEAVER = "weaver";
const FIELD = "field";

// Every island's 3×3 centre, tiles 11 to 13, is land (server/src/worldGenerator.ts)

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("places a building from the island screen", async ({ page }) => {
    await page.goto("/?screen=isle&island=0");
    await openBuildMenu(page, 12, 12);
    await page.getByRole("img", { name: WEAVER }).click();

    await expect
        .poll(async () => {
            const island = await getIsland(page, 0);
            return [...island.attributes.placedBuildings, ...island.attributes.yard]
                .filter((b) => b.x === 12 && b.y === 12)
                .map((b) => b.type);
        })
        .toContain(WEAVER);
});

test("shows why an order is refused", async ({ page }) => {
    // Take the tile first, through the API
    const res = await page.request.post("/api/game/0/build", {
        data: { kind: "building", islandId: 0, type: WEAVER, x: 13, y: 13 },
    });
    expect(res.ok()).toBe(true);

    // A Field (2×2) anchored at (12, 13) also covers (13, 13) and (12, 12)
    await page.goto("/?screen=isle&island=0");
    await openBuildMenu(page, 12, 13);
    await page.getByRole("img", { name: FIELD }).click();
    await expect(page.locator("#notice")).toHaveText(/already/);
});

test("demolishes a finished building from its details", async ({ page }) => {
    // The Weaver placed by the first test
    await expect
        .poll(async () => {
            const island = await getIsland(page, 0);
            return island.attributes.placedBuildings.some((b) => b.x === 12 && b.y === 12 && b.progress >= 1);
        })
        .toBe(true);

    await page.goto("/?screen=isle&island=0");
    await openBuildingPanel(page, 12, 12);
    await page.getByRole("button", { name: "Demolish" }).click();
    await page.getByRole("button", { name: "Yes, demolish" }).click();

    await expect
        .poll(async () => {
            const island = await getIsland(page, 0);
            return island.attributes.placedBuildings.some((b) => b.x === 12 && b.y === 12);
        })
        .toBe(false);
});

test("cancels a queued construction from the yard", async ({ page }) => {
    // Several Weavers, so the last one is still queued when the page is ready
    for (const [x, y] of [
        [11, 11],
        [11, 12],
        [11, 13],
        [12, 11],
    ]) {
        const res = await page.request.post("/api/game/0/build", {
            data: { kind: "building", islandId: 0, type: WEAVER, x, y },
        });
        expect(res.ok()).toBe(true);
    }

    await page.goto("/?screen=isle&island=0");
    await page.getByRole("button", { name: "Cancel Weaver" }).last().click();

    await expect
        .poll(async () => {
            const island = await getIsland(page, 0);
            return [...island.attributes.yard, ...island.attributes.placedBuildings].some(
                (b) => b.x === 12 && b.y === 11,
            );
        })
        .toBe(false);
});
