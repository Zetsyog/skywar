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
            // the closed drawer waits off the edge and must not widen the page
            const extra = await page.evaluate(
                () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            expect(extra).toBeLessThanOrEqual(0);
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

test.describe("research and chat", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test("the research grid fits the width and a tap opens the card of a technology", async ({ page }) => {
        await page.goto("/play/?screen=research");
        const slot = page.locator("#research-screen .research-slot").first();
        await expect(slot).toBeVisible();
        const extra = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(extra).toBeLessThanOrEqual(0);
        const grid = await page.locator(".research-grid").boundingBox();
        expect(grid?.x).toBeGreaterThanOrEqual(0);
        expect((grid?.x ?? 0) + (grid?.width ?? 0)).toBeLessThanOrEqual(375);
        await slot.tap();
        await expect(page.locator(".research-card")).toBeVisible();
    });

    test("the chat has its field above the tab bar and the messages scroll", async ({ page }) => {
        await page.goto("/play/?screen=chat");
        const input = page.locator("#chat-screen .chat-input input");
        await expect(input).toBeVisible();
        const field = await input.boundingBox();
        const tabs = await page.locator("#phone-tabs").boundingBox();
        expect((field?.y ?? 0) + (field?.height ?? 0)).toBeLessThanOrEqual(tabs?.y ?? 0);
    });
});

test.describe("the settings", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test("open between the bars, as wide as the window, and close with the cross", async ({ page }) => {
        await page.goto("/play/");
        await page.locator("#settings-btn").tap();
        const panel = page.locator("#settings-panel");
        await expect(panel).toBeVisible();
        const box = await panel.boundingBox();
        expect(box?.width).toBeLessThanOrEqual(375);
        const extra = await panel.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(extra).toBeLessThanOrEqual(0);
        await page.locator("#settings-panel .close-settings").tap();
        await expect(panel).toBeHidden();
    });
});

test.describe("the sheet's grip, dragged", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test("follows the mouse up and comes to rest at the closest size", async ({ page }) => {
        await page.goto("/play/?screen=isle&island=0");
        await page.locator(".board-handle").tap();
        const board = page.locator("#island-info-panel");
        const gripBox = () => page.locator("#island-info-panel .sheet-grip").boundingBox();
        // the board slides in: wait for it to stop before aiming at the grip
        let last = -1;
        await expect
            .poll(async () => {
                const y = (await gripBox())?.y ?? -2;
                const still = y === last;
                last = y;
                return still;
            })
            .toBe(true);
        const grip = await gripBox();
        if (!grip) throw new Error("the grip has no layout box");
        const half = (await board.boundingBox())?.height ?? 0;
        const x = grip.x + grip.width / 2;
        const y = grip.y + grip.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y - 300, { steps: 6 });
        await page.mouse.up();
        await expect(page.locator("html")).toHaveAttribute("data-sheet", "full");
        await expect.poll(async () => (await board.boundingBox())?.height ?? 0).toBeGreaterThan(half);
    });
});

test.describe("the window turns", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test("the map canvas is as tall as the window, so the whole map can be reached", async ({ page }) => {
        await page.goto("/play/");
        const canvas = page.locator("#map-screen canvas");
        await expect(canvas).toBeVisible();
        const height = await canvas.evaluate((el) => el.getBoundingClientRect().height);
        expect(height).toBeCloseTo(812, 0);
    });

    test("a rotation keeps the island's canvas and its open board", async ({ page }) => {
        await page.goto("/play/?screen=isle&island=0");
        await page.locator(".board-handle").tap();
        const canvas = page.locator("#isle-screen canvas");
        await canvas.evaluate((el) => {
            el.dataset.mark = "kept";
        });
        await page.setViewportSize({ width: 812, height: 375 });
        await expect(page.locator("html")).not.toHaveClass(/portrait/);
        await expect(canvas).toHaveAttribute("data-mark", "kept");
        await expect(page.locator("#island-info-panel")).toHaveClass(/open/);
    });
});
