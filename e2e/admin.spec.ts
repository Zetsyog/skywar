import { type Browser, expect, type Page, test } from "@playwright/test";
import { createGame, joinGame, player as newPlayer } from "./helpers.ts";

/** The pages each test opens: closed after it, so their game clients do not slow down the specs that follow */
const opened: Page[] = [];

test.afterEach(async () => {
    await Promise.all(opened.splice(0).map((page) => page.context().close()));
});

/** A page of its own browser, logged in with the dev login, closed after the test */
async function player(browser: Browser, name: string): Promise<Page> {
    const page = await newPlayer(browser, name);
    opened.push(page);
    return page;
}

/** The admin's page at a tab, the admin being Root (ADMIN_ACCOUNTS in playwright.config.ts) */
async function openAdmin(page: Page, tab: string) {
    await page.goto(`/admin?tab=${tab}`);
    await expect(page.getByRole("heading", { name: "Administration" })).toBeVisible();
}

test("an admin bans a player in a game: out of it, and refused at login", async ({ browser }) => {
    const root = await player(browser, "Root");
    await expect(root.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");

    const bane = await player(browser, "Bane");
    const gameId = await createGame(bane, 3);

    await openAdmin(root, "accounts");
    await root.getByRole("textbox", { name: "Name starts with, id or email" }).fill("Bane");
    await root.getByRole("button", { name: "Search" }).click();
    await root.getByRole("link", { name: "Bane" }).click();
    await expect(root.getByText(`In game ${gameId}`).first()).toBeVisible();
    await root.getByRole("textbox", { name: "Reason, shown to the player" }).fill("Insults");
    root.once("dialog", (dialog) => void dialog.accept());
    await root.getByRole("button", { name: "Ban", exact: true }).click();
    await expect(root.getByText(/Banned since .*: Insults/)).toBeVisible();

    // Logged out (the game client sends that browser to the login page on its own), and the dev login says why it
    // refuses, in another browser
    expect((await bane.request.get("/api/me")).status()).toBe(401);
    const again = await (await browser.newContext()).newPage();
    opened.push(again);
    await again.goto("/");
    await again.getByRole("textbox", { name: "Name" }).fill("Bane");
    await again.getByRole("button", { name: "Log in" }).click();
    await expect(again.getByText(/Insults/)).toBeVisible();

    // The game Bane created and nobody else joined is cancelled
    await openAdmin(root, "games");
    await expect(root.getByRole("row", { name: new RegExp(`^${gameId} `) })).toContainText("Ended");
});

test("a player reports a chat message, and an admin dismisses the report", async ({ browser }) => {
    const talia = await player(browser, "Talia");
    const gameId = await createGame(talia, 3);
    const kiro = await player(browser, "Kiro");
    await joinGame(kiro, "Talia", gameId);
    const write = await talia.request.post(`/api/game/${gameId}/chat`, {
        data: { text: "You are bad", channel: 0xff },
    });
    expect(write.ok()).toBe(true);

    await kiro.getByRole("button", { name: "chat" }).click();
    const line = kiro.getByRole("list", { name: "Messages" }).getByRole("listitem").filter({ hasText: "You are bad" });
    await line.hover();
    kiro.once("dialog", (dialog) => void dialog.accept("Insults"));
    await line.getByRole("button", { name: "Report this message to the admins" }).click();
    await expect(kiro.getByText("The message is reported to the admins.")).toBeVisible();

    const root = await player(browser, "Root");
    await openAdmin(root, "reports");
    await expect(root.getByText("Reason: Insults")).toBeVisible();
    await expect(root.getByText("Reported by Kiro", { exact: false })).toBeVisible();
    await root.getByRole("button", { name: "Dismiss" }).click();
    await expect(root.getByText("No report.")).toBeVisible();
});
