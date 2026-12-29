import { expect, type Page, test } from "@playwright/test";
import type { GameInfo, IslandInfo } from "@skywar/common";
import { clickTile, createGame, initialMapScroll, joinGame, MAP_MARGIN, openBrowser, player } from "./helpers.ts";

// Playwright loads @skywar/common without the "source" condition: import only types from it, not enums
/** Tile.DIRT */
const DIRT = 1;
const ISLAND_GRID_MAX = 40;

/** The game of the page, as its player sees it */
async function gameOf(page: Page, gameId: string): Promise<GameInfo> {
    const res = await page.request.get(`/api/game/${gameId}`);
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { data: GameInfo }).data;
}

/** @returns the anchor of the first townhall that fits on the land of the island (a 2×2 covers x..x+1, y-1..y) */
function townhallTile(island: IslandInfo): { x: number; y: number } {
    const dirt = (x: number, y: number) => Number(island.attributes.grid[x]?.[y]) === DIRT;
    for (let x = 0; x < ISLAND_GRID_MAX; x++) {
        for (let y = 1; y < ISLAND_GRID_MAX; y++) {
            if (dirt(x, y) && dirt(x + 1, y) && dirt(x, y - 1) && dirt(x + 1, y - 1)) return { x, y };
        }
    }
    throw new Error(`no townhall fits on ${island.attributes.name}`);
}

/**
 * Take a free island in sight on the map: click it there, then click where the townhall stands on the island
 * screen (Map.hx initSettlerMode, Isle.hx initBuildPalaceActions)
 */
async function settle(page: Page, gameId: string) {
    await expect(page.getByRole("status", { name: "Choose a start island." })).toBeAttached();
    const canvas = page.locator("#map-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the map canvas has no layout box");
    const game = await gameOf(page, gameId);
    const scroll = initialMapScroll(game, box);
    // The island's position is the top corner of its centre tile, whose middle is 2 px lower
    const free = game.attributes.islands
        .filter((i) => i.attributes.owner === null && i.attributes.fleets.length === 0)
        .map((island) => ({
            island,
            x: box.x + island.attributes.x + MAP_MARGIN - scroll.x,
            y: box.y + island.attributes.y + MAP_MARGIN - scroll.y + 2,
        }));
    // The bars and the frame cover the edges of the canvas, and each game has a map of its own: take an island
    // where a click reaches the canvas
    const inSight = await canvas.evaluate(
        (el, points) => points.findIndex((p) => document.elementFromPoint(p.x, p.y) === el),
        free.map(({ x, y }) => ({ x, y })),
    );
    const target = free[inSight];
    if (!target) throw new Error("no free island in sight");
    const { island } = target;
    // Pixi handles pointer events only once it has initialised: retry the click, but not on an island screen that
    // was slow to open, where it would place the townhall
    const isle = page.locator("#isle-screen");
    await expect(async () => {
        if (!(await isle.isVisible())) await page.mouse.click(target.x, target.y);
        await expect(isle).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(page.locator(".settle-hint")).toHaveText("Click where your townhall will stand.");
    const tile = townhallTile(island);
    await expect(async () => {
        await clickTile(page, tile.x, tile.y);
        // The island is the player's: the board shows its tabs again
        await expect(page.locator(".settle-hint")).toHaveCount(0, { timeout: 1000 });
    }).toPass();
}

/** Open the settings, where the buttons to start, cancel or leave a game not started yet are */
async function openSettings(page: Page) {
    await page.getByRole("button", { name: "Settings" }).click();
}

// One test for the whole life of a game: the server allows 20 logins in 5 minutes, all the specs together
test("three players meet in the game browser and play, and one who gives up creates another game", async ({
    browser,
}) => {
    // Three browsers that draw the game at once: near the 30 s limit on a CI machine, which has no GPU
    test.slow();
    const nova = await player(browser, "Nova");
    const gameId = await createGame(nova, 3);
    await settle(nova, gameId);
    await expect(nova.getByRole("status", { name: "Waiting for new players: game paused." })).toBeAttached();

    const orion = await player(browser, "Orion");
    await joinGame(orion, "Nova", gameId);
    await settle(orion, gameId);

    const altair = await player(browser, "Altair");
    await joinGame(altair, "Nova", gameId);
    await settle(altair, gameId);

    // Full, and every player on an island: the game starts for all, and the waiting text goes away
    for (const page of [nova, orion, altair]) {
        await expect(page.getByRole("status")).toHaveCount(0);
    }

    await nova.goto("/mail");
    await expect(nova.getByRole("link", { name: `Orion joins game ${gameId}` })).toBeVisible();
    await expect(nova.getByRole("link", { name: `Game ${gameId} has started` })).toBeVisible();
    await nova.goto("/");
    await expect(nova.getByText(`Your game ${gameId} is running.`)).toBeVisible();
    await expect(nova.getByRole("link", { name: "Back to my game" })).toHaveAttribute("href", `/play/${gameId}`);

    // Out of the game, which goes on without them: free to create another at once
    await openSettings(orion);
    orion.once("dialog", (dialog) => void dialog.accept());
    const gaveUp = orion.waitForResponse((res) => res.url().endsWith("/giveup"));
    await orion.getByRole("button", { name: "Give up" }).click();
    expect((await gaveUp).ok()).toBe(true);
    expect(await createGame(orion, 2)).not.toBe(gameId);
    await nova.reload();
    await expect(nova.getByText(`Your game ${gameId} is running.`)).toBeVisible();
});

test("a player leaves a game before it starts, and its creator cancels it", async ({ browser }) => {
    const lyra = await player(browser, "Lyra");
    const gameId = await createGame(lyra, 3);
    const vega = await player(browser, "Vega");
    await joinGame(vega, "Lyra", gameId);
    await expect(vega.getByRole("status", { name: "Choose a start island." })).toBeAttached();

    await openSettings(vega);
    await vega.getByRole("button", { name: "Leave the game" }).click();
    await expect(vega.getByRole("button", { name: "Create the game" })).toBeVisible();

    await lyra.goto("/");
    lyra.once("dialog", (dialog) => void dialog.accept());
    await lyra.getByRole("button", { name: "Cancel this game" }).click();
    await expect(lyra.getByRole("button", { name: "Create the game" })).toBeVisible();

    await openBrowser(vega);
    await expect(vega.getByRole("row", { name: /Lyra/ })).toHaveCount(0);
});

test("someone not in a game is sent away from it", async ({ browser }) => {
    const mira = await player(browser, "Mira");
    const gameId = await createGame(mira, 2);
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/play/${gameId}`);
    await expect(page).toHaveURL(new RegExp(`/login\\?return=%2Fplay%2F${gameId}$`));
});
