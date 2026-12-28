import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

/** Island view geometry, from client/src/components/IsleScreen.tsx and iso.ts */
const ORIGIN = { x: 249, y: -176 };
const TILE_W = 60;
const TILE_H = 30;
const STAGE_WIDTH = 800;

// An iPad held upright: the 990×650 frame is scaled down to the width
test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("the frame fits the screen of a tablet and the page does not scroll", async ({ page }) => {
    await page.goto("/play/");
    await expect(page.locator("#map-screen canvas")).toBeVisible();
    const frame = await page.locator("#app-container").boundingBox();
    if (!frame) throw new Error("the frame has no layout box");
    expect(frame.x).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width).toBeLessThanOrEqual(820.5);
    const extra = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra).toBeLessThanOrEqual(0);
});

test("a tap on a tile opens the build menu, and it stays open", async ({ page }) => {
    await page.goto("/play/?screen=isle&island=0");
    const canvas = page.locator("#isle-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the island canvas has no layout box");
    // The canvas is drawn smaller than its 800 px, by the scale of the frame
    const scale = box.width / STAGE_WIDTH;
    const x = 12;
    const y = 12;
    const px = ORIGIN.x + (TILE_W / 2) * (x - y) + TILE_W / 2;
    const py = ORIGIN.y + (TILE_H / 2) * (x + y) + TILE_H / 2;

    // Pixi handles pointer events only once its application has finished initialising: tap again until it does
    await expect(async () => {
        await page.touchscreen.tap(box.x + px * scale, box.y + py * scale);
        await expect(page.locator(".buildingyard")).toBeVisible({ timeout: 1000 });
    }).toPass();
    // The mouse events the browser sends after a tap must not close it (the click lands on the overlay behind)
    await page.waitForTimeout(500);
    await expect(page.locator(".buildingyard")).toBeVisible();
});
