import { expect, type Page, test } from "@playwright/test";
import { failOnPageErrors, getIsland, openBuildingPanel, openBuildMenu } from "./helpers.ts";

// Playwright loads @skywar/common without the "source" condition: import only types from it, not enums
const WEAVER = "weaver";
const FIELD = "field";
const WORKSHOP = "workshop";
const FACTORY = "factory";
/** Tile.DIRT */
const DIRT = 1;

// Every island's 3×3 centre, tiles 11 to 13, is land (engine/src/worldGenerator.ts)

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

async function getYard(page: Page) {
    return (await getIsland(page, 0)).attributes.yard;
}

function cancelOrder(page: Page, id: number) {
    return page.request.post("/api/game/0/yard/cancel", { data: { islandId: 0, id } });
}

/** Order a building on the first tile that takes it, and give the id of its yard item */
async function orderAnywhere(page: Page, type: string): Promise<number> {
    const { grid } = (await getIsland(page, 0)).attributes;
    for (const [x, column] of grid.entries()) {
        for (const [y, tile] of column.entries()) {
            if ((tile as number) !== DIRT) continue;
            const res = await page.request.post("/api/game/0/build", {
                data: { kind: "building", islandId: 0, type, x, y },
            });
            if (!res.ok()) continue;
            const item = (await getYard(page)).find((c) => c.x === x && c.y === y);
            if (item) return item.id;
        }
    }
    throw new Error(`no tile left for a ${type}`);
}

/**
 * Leave only a Factory in the yard, without the Workshop it requires: it does not start, and what is ordered after
 * it stays queued
 */
async function blockYard(page: Page) {
    for (const { id } of (await getYard(page)).reverse()) await cancelOrder(page, id);

    // The Workshop is only in the yard when the Factory is ordered, then it is cancelled. It takes one tick to
    // build: the Weavers before it, one tick each at least, keep it from being finished before that.
    const weavers: number[] = [];
    for (let i = 0; i < 3; i++) weavers.push(await orderAnywhere(page, WEAVER));
    const workshop = await orderAnywhere(page, WORKSHOP);
    await orderAnywhere(page, FACTORY);
    expect((await cancelOrder(page, workshop)).ok()).toBe(true);
    // One that is finished by now is no longer in the yard, and its cancel is refused
    for (const id of weavers.reverse()) await cancelOrder(page, id);
}

test("places a building from the island screen", async ({ page }) => {
    await page.goto("/play/?screen=isle&island=0");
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
    await page.goto("/play/?screen=isle&island=0");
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

    await page.goto("/play/?screen=isle&island=0");
    await openBuildingPanel(page, 12, 12);
    await page.getByRole("button", { name: "Destroy" }).click();
    await page.getByRole("button", { name: "Yes, destroy" }).click();

    await expect
        .poll(async () => {
            const island = await getIsland(page, 0);
            return island.attributes.placedBuildings.some((b) => b.x === 12 && b.y === 12);
        })
        .toBe(false);
});

test("cancels a queued construction from the yard", async ({ page }) => {
    // Behind a Factory that cannot start, the Weaver is still queued however slow the page is to open
    await blockYard(page);
    const weaver = await orderAnywhere(page, WEAVER);

    await page.goto("/play/?screen=isle&island=0");
    await page.getByRole("img", { name: "Yard" }).click();
    await page.getByRole("button", { name: "Cancel Weaver" }).click();

    await expect.poll(async () => (await getYard(page)).some((c) => c.id === weaver)).toBe(false);
    // Cancelled, not built: the Factory is still there, and nothing passes it
    expect((await getYard(page)).map((c) => c.type)).toEqual([FACTORY]);
});

test("waits in the yard for a required building, and goes on once it is there", async ({ page }) => {
    await blockYard(page);

    await page.goto("/play/?screen=isle&island=0");
    await page.getByRole("img", { name: "Yard" }).click();
    const waiting = page.locator(".construct.blocked");
    await expect(waiting.locator(".time-left")).toHaveText("Waiting");
    await waiting.locator(".icon").hover();
    await expect(page.getByRole("tooltip")).toContainText("Needs a Workshop");

    // Another Workshop, dragged before it
    await orderAnywhere(page, WORKSHOP);
    const items = page.locator(".yard .construct");
    await expect(items).toHaveCount(2);
    await items.nth(1).locator(".name").hover();
    await page.mouse.down();
    await items.first().hover({ position: { x: 100, y: 12 } });
    await items.first().hover({ position: { x: 100, y: 8 } });
    // the bar shows where it goes, and the item after it moves down
    const bar = page.locator(".yard-insert");
    await expect(bar).toBeVisible();
    await expect(items.first()).toHaveCSS("top", "10px");
    const barBox = (await bar.boundingBox())!;
    expect(barBox.width).toBeGreaterThan(barBox.height);
    expect(barBox.y + barBox.height).toBeLessThan((await items.first().boundingBox())!.y);
    await page.mouse.up();
    await expect(bar).toHaveCount(0);
    await expect.poll(async () => (await getYard(page)).length, { timeout: 15_000 }).toBe(0);
});

test("follows a quick link to an island nearby, once the setting is on", async ({ page }) => {
    await page.goto("/play/?screen=isle&island=0");
    const home = await getIsland(page, 0);
    await expect(page.getByRole("heading", { name: home.attributes.name })).toBeVisible();
    await expect(page.locator(".island-link")).toHaveCount(0);

    await page.keyboard.press("Escape");
    await page.getByRole("checkbox", { name: "Show quick links to the islands nearby" }).check();
    await page.getByRole("button", { name: "Close the settings" }).click();

    const link = page.locator(".island-link").first();
    await expect(link).toBeVisible();
    const name = (await link.getAttribute("aria-label"))?.replace(/^Go to /, "") ?? "";
    await link.hover();
    await expect(page.getByRole("tooltip")).toHaveText(name);
    await link.click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
});
