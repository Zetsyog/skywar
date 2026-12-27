import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("starts with the queue full, and reorders it by dragging", async ({ page }) => {
    await page.goto("/play/?screen=research");
    const queued = page.locator("#research-screen .research-slot.queued");
    await expect(queued.first()).toHaveClass(/current/);
    expect(await queued.count()).toBeGreaterThan(2);

    const moved = queued.nth(2);
    const name = (await moved.getAttribute("aria-label"))!;
    await moved.dragTo(queued.first());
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

    await queued.nth(2).dragTo(queued.first());
    await expect(queued.first()).toHaveAttribute("aria-label", saved[2]!);

    await page.getByRole("button", { name: "Load preset" }).click();
    await page.getByRole("button", { name: "Opening", exact: true }).click();
    await expect(queued.first()).toHaveAttribute("aria-label", saved[0]!);
});
