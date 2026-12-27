import { type Browser, expect, type Page } from "@playwright/test";
import type { GameInfo, IslandInfo } from "@skywar/common";

/** Island view geometry, from client/src/components/IsleScreen.tsx and iso.ts */
const ORIGIN = { x: 249, y: -176 };
const TILE_W = 60;
const TILE_H = 30;

/** Margin added around the world by client/src/components/MapScreen.tsx */
export const MAP_MARGIN = 60;

/**
 * @returns the map's scroll when it opens: a world point p is drawn at p - scroll. The map opens
 * centred on the player's first island, or on the world before they have one, clamped to the world as pixi-viewport's clamp plugin does
 * (centred when the world is smaller than the screen).
 */
export function initialMapScroll(game: GameInfo, box: { width: number; height: number }): { x: number; y: number } {
    const home = game.attributes.islands.find((i) => i.attributes.owner?.id === game.attributes.playerId);
    const center = home
        ? { x: home.attributes.x, y: home.attributes.y }
        : { x: game.attributes.mapWidth / 2, y: game.attributes.mapHeight / 2 };
    const corner = (middle: number, screen: number, size: number) =>
        size < screen ? (size - screen) / 2 : Math.min(Math.max(middle - screen / 2, 0), size - screen);
    return {
        x: corner(center.x + MAP_MARGIN, box.width, game.attributes.mapWidth + 2 * MAP_MARGIN),
        y: corner(center.y + MAP_MARGIN, box.height, game.attributes.mapHeight + 2 * MAP_MARGIN),
    };
}

/** Fail the test on any uncaught error in the page */
export function failOnPageErrors(page: Page) {
    page.on("pageerror", (error) => {
        throw error;
    });
}

export async function getGame(page: Page): Promise<GameInfo> {
    const res = await page.request.get("/api/game/0");
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { data: GameInfo }).data;
}

export async function getIsland(page: Page, id: number): Promise<IslandInfo> {
    const res = await page.request.get(`/api/game/0/island/${id}`);
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { data: IslandInfo }).data;
}

/**
 * Click tile (x, y) on the island screen and wait for the build menu. Retried, because Pixi
 * only handles pointer events once its application has finished initialising.
 */
export async function openBuildMenu(page: Page, x: number, y: number) {
    await expect(async () => {
        await clickTile(page, x, y);
        await expect(page.locator(".buildingyard")).toBeVisible({ timeout: 1000 });
    }).toPass();
}

/**
 * Click the building on tile (x, y) and wait for its details, retried as openBuildMenu
 */
export async function openBuildingPanel(page: Page, x: number, y: number) {
    await expect(async () => {
        await clickTile(page, x, y);
        await expect(page.locator(".building-panel")).toBeVisible({ timeout: 1000 });
    }).toPass();
}

/** Click the centre of tile (x, y) on the island screen's canvas */
export async function clickTile(page: Page, x: number, y: number) {
    const canvas = page.locator("#isle-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the island canvas has no layout box");
    const px = ORIGIN.x + (TILE_W / 2) * (x - y) + TILE_W / 2;
    const py = ORIGIN.y + (TILE_H / 2) * (x + y) + TILE_H / 2;
    await page.mouse.click(box.x + px, box.y + py);
}

/** A page of its own browser, logged in with the dev login */
export async function player(browser: Browser, name: string): Promise<Page> {
    const page = await (await browser.newContext()).newPage();
    failOnPageErrors(page);
    await page.goto("/");
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(`Welcome back, ${name}!`)).toBeVisible();
    return page;
}

/** The game browser of the home page, with the open games as they are now */
export async function openBrowser(page: Page) {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Create the game" })).toBeVisible();
}

/** Create a game from the game browser, and land in it @returns its id */
export async function createGame(page: Page, players: number): Promise<string> {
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
export async function joinGame(page: Page, creator: string, gameId: string) {
    await openBrowser(page);
    await page
        .getByRole("row", { name: new RegExp(creator) })
        .getByRole("button", { name: "Join" })
        .click();
    await expect(page).toHaveURL(new RegExp(`/play/${gameId}$`));
}
