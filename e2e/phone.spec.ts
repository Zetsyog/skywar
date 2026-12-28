import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

for (const [name, viewport] of [
    ["portrait", { width: 375, height: 812 }],
    ["landscape", { width: 812, height: 375 }],
] as const) {
    test.describe(name, () => {
        test.use({ viewport, hasTouch: true, isMobile: true });

        test(`the map fills the window and the page does not scroll (${name})`, async ({ page }) => {
            await page.goto("/play/");
            const canvas = page.locator("#map-screen canvas");
            await expect(canvas).toBeVisible();
            const box = await canvas.boundingBox();
            expect(box?.width).toBeCloseTo(viewport.width, 0);
            expect(box?.height).toBeCloseTo(viewport.height, 0);
            const extra = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(extra).toBeLessThanOrEqual(0);
        });

        test(`the tab bar switches screens (${name})`, async ({ page }) => {
            await page.goto("/play/");
            await expect(page.locator("#phone-tabs")).toBeVisible();
            await page.locator("#nav-main-isle").tap();
            await expect(page.locator("#isle-screen")).toBeVisible();
            await expect(page.locator("#nav-main-isle")).toHaveClass(/active/);
        });

        test(`the island's board is a drawer that the handle opens (${name})`, async ({ page }) => {
            await page.goto("/play/?screen=isle&island=0");
            const board = page.locator("#island-info-panel");
            await expect(board).not.toHaveClass(/open/);
            await page.locator(".board-handle").tap();
            await expect(board).toHaveClass(/open/);
            await page.locator(".board-handle").tap();
            await expect(board).not.toHaveClass(/open/);
        });
    });
}

test.describe("the bottom sheet", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test("its grip takes it from half the window to all of it, to a peek", async ({ page }) => {
        await page.goto("/play/?screen=isle&island=0");
        await page.locator(".board-handle").tap();
        const board = page.locator("#island-info-panel");
        const half = (await board.boundingBox())?.height ?? 0;
        await page.locator("#island-info-panel .sheet-grip").tap();
        await expect.poll(async () => (await board.boundingBox())?.height ?? 0).toBeGreaterThan(half);
        await page.locator("#island-info-panel .sheet-grip").tap();
        await expect.poll(async () => (await board.boundingBox())?.height ?? 0).toBeLessThan(120);
    });
});
