import { expect, test } from "@playwright/test";
import { failOnPageErrors, getIsland, openBuildMenu } from "./helpers.ts";

// Playwright loads @skywar/common without the "source" condition: import only types from it, not enums
const WEAVER = "weaver";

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

    await page.goto("/?screen=isle&island=0");
    await openBuildMenu(page, 13, 13);
    await page.getByRole("img", { name: WEAVER }).click();
    await expect(page.locator("#notice")).toHaveText(/already/);
});
