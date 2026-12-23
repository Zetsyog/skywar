import { expect, type Page } from "@playwright/test";
import type { GameInfo, IslandInfo } from "@skywar/common";

/** Island view geometry, from client/src/components/IsleScreen.tsx and iso.ts */
const ORIGIN = { x: 250, y: -150 };
const TILE_W = 60;
const TILE_H = 30;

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
