import { expect, test } from "@playwright/test";
import { failOnPageErrors } from "./helpers.ts";

test.beforeEach(({ page }) => {
    failOnPageErrors(page);
});

test("writes in the chat, and reads only the messages sent to the player", async ({ page }) => {
    // Player 1 writes to everyone, then to player 2 only (bit 1 << 2)
    const write = (text: string, channel: number) =>
        page.request.post("/api/game/0/chat", { data: { text, channel }, headers: { "x-player-id": "1" } });
    expect((await write("Hello everyone", 0xff)).ok()).toBe(true);
    expect((await write("Psst, player 2", 0b100)).ok()).toBe(true);

    await page.goto("/play/?screen=map");
    await expect(page.locator("#nav-main-chat")).toHaveClass(/unread/);
    await page.getByRole("button", { name: "chat" }).click();

    const log = page.getByRole("list", { name: "Messages" });
    await expect(log).toContainText("Hello everyone");
    await expect(log).not.toContainText("Psst");

    await page.getByRole("textbox", { name: "Message" }).fill("Hi from player 0");
    await page.keyboard.press("Enter");
    await expect(log.getByRole("listitem").last()).toContainText("Hi from player 0");

    const seen = await page.request.get("/api/game/0/chat", { headers: { "x-player-id": "1" } });
    const messages = ((await seen.json()) as { data: { text: string }[] }).data.map((m) => m.text);
    expect(messages).toContain("Hi from player 0");
});
