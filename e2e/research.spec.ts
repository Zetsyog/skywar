import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

/** In the first half of a slot of the first row: a drop there goes before it */
const BEFORE = { x: 12, y: 38 };

test("starts with the queue full, and reorders it by dragging", async ({ page }) => {
    await page.goto("/play/?screen=research");
    const queued = page.locator("#research-screen .research-slot.queued");
    await expect(queued.first()).toHaveClass(/current/);
    expect(await queued.count()).toBeGreaterThan(2);

    const moved = queued.nth(2);
    const name = (await moved.getAttribute("aria-label"))!;
    await moved.hover();
    await page.mouse.down();
    await queued.first().hover({ position: BEFORE });
    await queued.first().hover({ position: { x: BEFORE.x + 4, y: BEFORE.y } });
    // the bar shows where it goes, and the slot after it moves away
    const bar = page.locator(".research-insert");
    await expect(bar).toBeVisible();
    await expect(queued.first()).toHaveCSS("left", "6px");
    const barBox = (await bar.boundingBox())!;
    expect(barBox.x + barBox.width).toBeLessThan((await queued.first().boundingBox())!.x);
    await page.mouse.up();
    await expect(bar).toHaveCount(0);
    await expect(queued.first()).toHaveAttribute("aria-label", name);
    await page.mouse.move(0, 0);
    await queued.first().hover();
    await expect(page.getByRole("tooltip")).toContainText(name);
});

test("saves the order as a preset, and loads it after the queue changed", async ({ page }) => {
    await page.goto("/play/?screen=research");
    const queued = page.locator("#research-screen .research-slot.queued");
    await expect(queued.first()).toHaveClass(/current/);
    const saved = await queued.evaluateAll((slots) => slots.map((s) => s.getAttribute("aria-label")));

    await page.getByRole("button", { name: "Save preset" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Opening");
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await queued.nth(2).dragTo(queued.first(), { targetPosition: BEFORE });
    await expect(queued.first()).toHaveAttribute("aria-label", saved[2]!);

    await page.getByRole("button", { name: "Load preset" }).click();
    await page.getByRole("button", { name: "Opening", exact: true }).click();
    await expect(queued.first()).toHaveAttribute("aria-label", saved[0]!);
});
