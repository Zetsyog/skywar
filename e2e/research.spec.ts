import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("queues a technology and shows it as the current research", async ({ page }) => {
    await page.goto("/?screen=research");
    const screen = page.locator("#research-screen");
    await expect(screen.getByRole("heading", { name: "Research" })).toBeVisible();

    await screen.getByRole("button", { name: "Research Escort" }).click();
    await expect(screen.locator(".research-queue")).toContainText("Escort");
    await expect(page.locator("#research-indicator")).toContainText("Escort");

    await screen.getByRole("button", { name: "Remove Escort" }).click();
    await expect(screen.getByText("Nothing is being researched.")).toBeVisible();
});
