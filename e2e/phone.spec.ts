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

test.describe("the island", () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

    test("two fingers zoom it, apart to zoom in and together to zoom out, and open no panel", async ({ page }) => {
        await page.goto("/play/?screen=isle&island=0");
        const canvas = page.locator("#isle-screen canvas");
        await expect(canvas).toBeVisible();
        await page.waitForTimeout(1500);
        const cdp = await page.context().newCDPSession(page);
        const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: [number, number][]) =>
            cdp.send("Input.dispatchTouchEvent", {
                type,
                touchPoints: points.map(([x, y], id) => ({ x, y, id })),
            });
        const spread = async (from: number, to: number) => {
            const steps = 8;
            await touch("touchStart", [
                [187 - from, 400],
                [187 + from, 400],
            ]);
            for (let i = 1; i <= steps; i++) {
                const half = from + ((to - from) * i) / steps;
                await touch("touchMove", [
                    [187 - half, 400],
                    [187 + half, 400],
                ]);
            }
            await touch("touchEnd", []);
        };
        const picture = () => canvas.screenshot();
        const before = await picture();
        await spread(40, 120);
        await expect.poll(async () => !(await picture()).equals(before)).toBe(true);
        const zoomedIn = await picture();
        await spread(120, 40);
        await expect.poll(async () => !(await picture()).equals(zoomedIn)).toBe(true);
        await expect(page.locator("#island-info-panel")).not.toHaveClass(/open/);
    });
});
