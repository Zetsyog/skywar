import { type Browser, expect, type Page, test } from "@playwright/test";
import { ISLAND_GRID_MAX, Tile, type GameInfo, type IslandInfo } from "@skywar/common";
import { clickTile, failOnPageErrors, initialMapScroll, MAP_MARGIN } from "./helpers.ts";

/** A page of its own browser, logged in with the dev login */
async function player(browser: Browser, name: string): Promise<Page> {
    const page = await (await browser.newContext()).newPage();
    failOnPageErrors(page);
    await page.goto("/");
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(`Welcome back, ${name}!`)).toBeVisible();
    return page;
}

/** The game browser of the home page, with the open games as they are now */
async function openBrowser(page: Page) {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Create the game" })).toBeVisible();
}

/** Create a game from the game browser, and land in it @returns its id */
async function createGame(page: Page, players: number): Promise<string> {
    await openBrowser(page);
    await page.getByRole("combobox", { name: "Players" }).selectOption(players.toString());
    await page.getByRole("radio", { name: "Small" }).check();
    // Normal ticks every minute, as the original: too slow for a test
    await page.getByRole("radio", { name: "Ultra fast" }).check();
    await page.getByRole("button", { name: "Create the game" }).click();
    await expect(page).toHaveURL(/\/play\/\d+$/);
    return new URL(page.url()).pathname.split("/")[2] ?? "";
}

/** Join the game the creator's name is in, from the game browser, and land in it */
async function joinGame(page: Page, creator: string, gameId: string) {
    await openBrowser(page);
    await page
        .getByRole("row", { name: new RegExp(creator) })
        .getByRole("button", { name: "Join" })
        .click();
    await expect(page).toHaveURL(new RegExp(`/play/${gameId}$`));
}

/** The game of the page, as its player sees it */
async function gameOf(page: Page, gameId: string): Promise<GameInfo> {
    const res = await page.request.get(`/api/game/${gameId}`);
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { data: GameInfo }).data;
}

/** @returns the anchor of the first townhall that fits on the land of the island (a 2×2 covers x..x+1, y-1..y) */
function townhallTile(island: IslandInfo): { x: number; y: number } {
    const dirt = (x: number, y: number) => island.attributes.grid[x]?.[y] === Tile.DIRT;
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
    const onScreen = (i: IslandInfo) => {
        const x = i.attributes.x + MAP_MARGIN - scroll.x;
        const y = i.attributes.y + MAP_MARGIN - scroll.y;
        return x > 20 && x < box.width - 20 && y > 20 && y < box.height - 20;
    };
    const island = game.attributes.islands.find(
        (i) => i.attributes.owner === null && i.attributes.fleets.length === 0 && onScreen(i),
    );
    if (!island) throw new Error("no free island in sight");
    // The island's position is the top corner of its centre tile, whose middle is 2 px lower. Pixi handles
    // pointer events only once it has initialised: retry the click.
    await expect(async () => {
        await page.mouse.click(
            box.x + island.attributes.x + MAP_MARGIN - scroll.x,
            box.y + island.attributes.y + MAP_MARGIN - scroll.y + 2,
        );
        await expect(page.locator("#isle-screen")).toBeVisible({ timeout: 1000 });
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

test("two players meet in the game browser, take their islands and play", async ({ browser }) => {
    const nova = await player(browser, "Nova");
    const gameId = await createGame(nova, 2);
    await settle(nova, gameId);
    await expect(nova.getByRole("status", { name: "Waiting for new players: game paused." })).toBeAttached();

    const orion = await player(browser, "Orion");
    await joinGame(orion, "Nova", gameId);
    await settle(orion, gameId);

    // Full, and every player on an island: the game starts for both, and the waiting text goes away
    for (const page of [nova, orion]) {
        await expect(page.getByRole("status")).toHaveCount(0);
    }

    await nova.goto("/mail");
    await expect(nova.getByRole("link", { name: `Orion joins game ${gameId}` })).toBeVisible();
    await expect(nova.getByRole("link", { name: `Game ${gameId} has started` })).toBeVisible();
    await nova.goto("/");
    await expect(nova.getByText(`Your game ${gameId} is running.`)).toBeVisible();
    await expect(nova.getByRole("link", { name: "Back to my game" })).toHaveAttribute("href", `/play/${gameId}`);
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
