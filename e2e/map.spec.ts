import { expect, test } from "@playwright/test";
import { failOnPageErrors, getGame, initialMapScroll, MAP_MARGIN } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("shows the world map and the player's resources", async ({ page }) => {
    await page.goto("/play/");
    await expect(page.locator("#map-screen canvas")).toBeVisible();
    // Other specs spend resources on the same game: compare with the server's current value
    await expect(async () => {
        const { material } = (await getGame(page)).attributes.playerResources;
        await expect(page.locator("#materials-indicator")).toHaveText(String(material).padStart(4, "0"), {
            timeout: 1000,
        });
    }).toPass();
});

test("opens centred on the player's island, and opens an island from there", async ({ page }) => {
    await page.goto("/play/");
    const canvas = page.locator("#map-screen canvas");
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("the map canvas has no layout box");

    const game = await getGame(page);
    const home = game.attributes.islands.find((i) => i.attributes.owner?.id === game.attributes.playerId);
    if (!home) throw new Error("the player has no island");
    const scroll = initialMapScroll(game, box);
    const x = home.attributes.x + MAP_MARGIN - scroll.x;
    const y = home.attributes.y + MAP_MARGIN - scroll.y;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(box.width);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(box.height);

    // The island's position is the top corner of its centre tile, whose middle is 2 px lower.
    // Pixi handles pointer events only once it has initialised: retry the click.
    await expect(async () => {
        await page.mouse.click(box.x + x, box.y + y + 2);
        await expect(page.locator("#isle-screen")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(page.getByRole("heading", { name: home.attributes.name })).toBeVisible();
});

test("switches screens with the navigation bar", async ({ page }) => {
    await page.goto("/play/");
    await page.getByRole("button", { name: "isle" }).click();
    await expect(page.locator("#isle-screen canvas")).toBeVisible();
    await page.getByRole("button", { name: "map" }).click();
    await expect(page.locator("#map-screen canvas")).toBeVisible();
});

test("receives the game's pushed updates through the proxy, one per tick", async ({ page }) => {
    await page.goto("/play/");
    const ticks = await page.evaluate(
        () =>
            new Promise<number[]>((resolve, reject) => {
                const source = new EventSource("/api/game/0/events");
                const seen: number[] = [];
                source.onmessage = (event: MessageEvent<string>) => {
                    seen.push((JSON.parse(event.data) as { tick: number }).tick);
                    if (seen.length === 3) {
                        source.close();
                        resolve(seen);
                    }
                };
                setTimeout(() => {
                    source.close();
                    reject(new Error(`only ${seen.length.toString()} message(s) in 10 s`));
                }, 10_000);
            }),
    );
    // The first message is the state when the stream opens; then one per tick
    expect(ticks[2]).toBeGreaterThan(ticks[0]!);
});
