import { expect, test } from "@playwright/test";
import type { GameInfo, IslandInfo } from "@skywar/common";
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

/**
 * @returns where an island is on the map canvas: the map opens centred on the player's first
 * island, clamped to the world as pixi-viewport's clamp plugin does (underflow centred)
 */
function onCanvas(game: GameInfo, island: IslandInfo, box: { width: number; height: number }) {
    const world = { width: game.attributes.mapWidth + 2 * MARGIN, height: game.attributes.mapHeight + 2 * MARGIN };
    const home = game.attributes.islands.find((i) => i.attributes.owner?.id === game.attributes.playerId);
    if (!home) throw new Error("the player has no island");
    const corner = (center: number, screen: number, size: number) =>
        size < screen ? (size - screen) / 2 : Math.min(Math.max(center - screen / 2, 0), size - screen);
    const cx = corner(home.attributes.x + MARGIN, box.width, world.width);
    const cy = corner(home.attributes.y + MARGIN, box.height, world.height);
    return { x: island.attributes.x + MARGIN - cx, y: island.attributes.y + MARGIN - cy };
}

test("opens centred on the player's island, and opens an island from there", async ({ page }) => {
    await page.goto("/");
    const canvas = page.locator("#map-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the map canvas has no layout box");

    const game = await getGame(page);
    const home = game.attributes.islands.find((i) => i.attributes.owner?.id === game.attributes.playerId);
    if (!home) throw new Error("the player has no island");
    const { x, y } = onCanvas(game, home, box);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(box.width);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(box.height);

    // The island's position is the top corner of its centre tile, whose middle is 2 px lower.
    // Pixi handles pointer events only once it has initialised: retry the click.
    await expect(async () => {
        await page.mouse.click(box.x + x, box.y + y + 2);
        await expect(page.locator("#isle-screen")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(page.getByRole("heading", { name: home.attributes.name })).toBeVisible();
});

test("switches screens with the navigation bar", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "isle" }).click();
    await expect(page.locator("#isle-screen canvas")).toBeVisible();
    await page.getByRole("button", { name: "map" }).click();
    await expect(page.locator("#map-screen canvas")).toBeVisible();
});
