import { expect, test } from "@playwright/test";
import { failOnPageErrors, getGame } from "./helpers.ts";

/** Margin added around the world by client/src/components/MapScreen.tsx */
const MARGIN = 60;

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("shows the world map and the player's resources", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#map-screen canvas")).toBeVisible();
    // Other specs spend resources on the same game: compare with the server's current value
    await expect(async () => {
        const { material } = (await getGame(page)).attributes.playerResources;
        await expect(page.locator("#materials-indicator")).toHaveText(String(material).padStart(4, "0"), {
            timeout: 1000,
        });
    }).toPass();
});

test("opens an island from the map", async ({ page }) => {
    await page.goto("/");
    const canvas = page.locator("#map-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the map canvas has no layout box");

    // Pick an island whose centre is inside the visible part of the map
    const game = await getGame(page);
    const island = game.attributes.islands.find(
        (i) => i.attributes.x + MARGIN < box.width - 20 && i.attributes.y + MARGIN < box.height - 20,
    );
    if (!island) throw new Error("no island in the visible part of the map");

    await page.mouse.click(box.x + island.attributes.x + MARGIN, box.y + island.attributes.y + MARGIN);
    await expect(page.locator("#isle-screen")).toBeVisible();
    await expect(page.getByRole("heading", { name: island.attributes.name })).toBeVisible();
});

test("switches screens with the navigation bar", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "isle" }).click();
    await expect(page.locator("#isle-screen canvas")).toBeVisible();
    await page.getByRole("button", { name: "map" }).click();
    await expect(page.locator("#map-screen canvas")).toBeVisible();
});
