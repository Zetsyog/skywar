import { type Browser, expect, type Page, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

/** A page of its own browser, logged in with the dev login */
async function player(browser: Browser, name: string): Promise<Page> {
    const page = await (await browser.newContext()).newPage();
    failOnPageErrors(page);
    await page.goto("/");
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText(`Welcome back, ${name}!`)).toBeVisible();
    return page;
}

/** From the home page to the game browser, with the race of the picker */
async function openBrowser(page: Page) {
    await page.getByRole("link", { name: "Find a game" }).click();
    await expect(page).toHaveURL(/\/games\?race=race0$/);
}

/** Create a game from the game browser, and land in it @returns its id */
async function createGame(page: Page, players: number): Promise<string> {
    await openBrowser(page);
    await page.getByLabel("Players").selectOption(players.toString());
    await page.getByRole("radio", { name: "Small" }).check();
    await page.getByRole("button", { name: "Create the game" }).click();
    await expect(page).toHaveURL(/\/play\/\d+$/);
    return new URL(page.url()).pathname.split("/")[2] ?? "";
}

/** Join the game the creator's name is in, from the game browser, and land in it */
async function joinGame(page: Page, creator: string, gameId: string) {
    await openBrowser(page);
    await page
        .getByRole("row", { name: new RegExp(creator) })
        .getByRole("button", { name: "Join" })
        .click();
    await expect(page).toHaveURL(new RegExp(`/play/${gameId}$`));
}

/** Take the first free island of the lobby, the townhall on the first tile that fits */
async function settle(page: Page) {
    const lobby = page.locator("#lobby-screen");
    await lobby.locator(".free-islands button").first().click();
    await lobby
        .getByRole("button", { name: /^Townhall on/ })
        .first()
        .click();
}

test("two players meet in the game browser, take their islands and play", async ({ browser }) => {
    const nova = await player(browser, "Nova");
    const gameId = await createGame(nova, 2);
    await expect(nova.getByText("Players: 1/2")).toBeVisible();
    await settle(nova);
    await expect(nova.getByText(/Waiting for the other players/)).toBeVisible();

    const orion = await player(browser, "Orion");
    await joinGame(orion, "Nova", gameId);
    await settle(orion);

    // Full, and every player on an island: the game starts for both
    await expect(orion.locator("#map-screen")).toBeVisible();
    await expect(nova.locator("#map-screen")).toBeVisible();

    await nova.goto("/mail");
    await expect(nova.getByRole("link", { name: `Orion joins game ${gameId}` })).toBeVisible();
    await expect(nova.getByRole("link", { name: `Game ${gameId} has started` })).toBeVisible();
    await nova.goto("/");
    await expect(nova.getByText(`Your game ${gameId} is running.`)).toBeVisible();
    await expect(nova.getByRole("link", { name: "Back to my game" })).toHaveAttribute("href", `/play/${gameId}`);
});

test("a player leaves a game before it starts, and its creator cancels it", async ({ browser }) => {
    const lyra = await player(browser, "Lyra");
    const gameId = await createGame(lyra, 3);
    const vega = await player(browser, "Vega");
    await joinGame(vega, "Lyra", gameId);
    await expect(vega.getByText("Players: 2/3")).toBeVisible();

    await vega.getByRole("button", { name: "Leave the game" }).click();
    await expect(vega.getByRole("link", { name: "Find a game" })).toBeVisible();

    await lyra.goto("/");
    lyra.once("dialog", (dialog) => void dialog.accept());
    await lyra.getByRole("button", { name: "Cancel this game" }).click();
    await expect(lyra.getByRole("link", { name: "Find a game" })).toBeVisible();

    await openBrowser(vega);
    await expect(vega.getByRole("row", { name: /Lyra/ })).toHaveCount(0);
});

test("someone not in a game is sent away from it", async ({ browser }) => {
    const mira = await player(browser, "Mira");
    const gameId = await createGame(mira, 2);
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/play/${gameId}`);
    await expect(page).toHaveURL(new RegExp(`/login\\?return=%2Fplay%2F${gameId}$`));
});
