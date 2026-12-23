import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("starts with the queue full, and reorders it by dragging", async ({ page }) => {
    await page.goto("/?screen=research");
    const queued = page.locator("#research-screen .research-slot.queued");
    await expect(queued.first()).toHaveClass(/current/);
    expect(await queued.count()).toBeGreaterThan(2);

    const moved = queued.nth(2);
    const name = (await moved.getAttribute("aria-label"))!;
    await moved.dragTo(queued.first());
    await expect(queued.first()).toHaveAttribute("aria-label", name);
    await expect(page.locator("#research-indicator")).toContainText(name);
});
