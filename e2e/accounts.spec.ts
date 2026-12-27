import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test("a player logs in, sees the account in the settings, renames it and logs out", async ({ page }) => {
    failOnPageErrors(page);

    await page.goto("/");
    await page.getByRole("link", { name: "Log in to play" }).click();

    // The dev login (on outside production) creates the account the first time
    await page.getByLabel("Name").fill("Eve");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Welcome back, Eve!")).toBeVisible();

    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
    const identities = page.locator("section", { has: page.getByRole("heading", { name: "Linked accounts" }) });
    await expect(identities.getByRole("listitem")).toHaveCount(1);
    await expect(identities.getByText("Dev login")).toBeVisible();
    await expect(identities.getByRole("button", { name: "Unlink" })).toBeDisabled();
    await expect(page.getByText("This browser")).toBeVisible();

    const name = page.getByLabel("Display name");
    await name.fill("Evelyn");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Your name is now Evelyn.")).toBeVisible();
    await expect(page.locator(".site-player")).toHaveText("Evelyn");

    // The name holds after a reload: it is the server's
    await page.reload();
    await expect(page.getByLabel("Display name")).toHaveValue("Evelyn");

    await page.getByRole("navigation").getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("link", { name: "Log in to play" })).toBeVisible();

    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login\?return=%2Fsettings$/);
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
});
