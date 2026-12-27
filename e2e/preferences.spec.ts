import { type Browser, expect, type Page, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

/** A browser of its own, with nothing in its storage, logged in with the dev login, on the research screen */
async function researchScreen(browser: Browser, name: string): Promise<Page> {
    const page = await (await browser.newContext()).newPage();
    failOnPageErrors(page);
    await page.goto("/");
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(`Welcome back, ${name}!`)).toBeVisible();
    const loaded = page.waitForResponse((r) => r.url().endsWith("/api/me/preferences") && r.ok());
    await page.goto("/play/?screen=research");
    await loaded;
    await expect(page.locator("#research-screen .research-slot.queued").first()).toBeVisible();
    return page;
}

test("the settings and research presets follow the account to another browser", async ({ browser }) => {
    const desk = await researchScreen(browser, "Orion");
    await desk.getByRole("button", { name: "Save preset" }).click();
    await desk.getByRole("textbox", { name: "Name" }).fill("Everywhere");
    const saved = desk.waitForResponse((r) => r.url().includes("/research-profiles/") && r.ok());
    await desk.getByRole("button", { name: "Save", exact: true }).click();
    await saved;
    await desk.keyboard.press("Escape");
    const life = desk.getByRole("checkbox", { name: "Show the life of the units on the map" });
    await expect(life).not.toBeChecked();
    const stored = desk.waitForResponse((r) => r.url().endsWith("/preferences/settings") && r.ok());
    await life.check();
    await stored;

    const phone = await researchScreen(browser, "Orion");
    await phone.getByRole("button", { name: "Load preset" }).click();
    await expect(phone.getByRole("button", { name: "Everywhere", exact: true })).toBeVisible();
    await phone.getByRole("button", { name: "Close", exact: true }).click();
    await phone.keyboard.press("Escape");
    await expect(phone.getByRole("checkbox", { name: "Show the life of the units on the map" })).toBeChecked();
});
