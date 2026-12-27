import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GameEventKind, PlayerStatus, Technology, type ChatMessage } from "@skywar/common";
import { lastReadChatId } from "../src/chat.ts";
import { ChatScreen } from "../src/components/ChatScreen.tsx";
import { remote } from "../src/remote.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { gameInfo, PLAYER } from "./fixtures.ts";
import { renderWithGame } from "./renderWithGame.tsx";

const BOB = { ...PLAYER, id: 1, name: "Bob" };
const CYD = { ...PLAYER, id: 2, name: "Cyd", status: PlayerStatus.DEAD };
const game = gameInfo({ players: [PLAYER, BOB, CYD] });

const message = (id: number, from: number, channel: number, text: string): ChatMessage => ({
    id,
    from,
    channel,
    text,
    time: new Date(2026, 0, 1, 9, 5).getTime(),
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
});

function renderChat(messages: ChatMessage[] = [], settings = DEFAULT_SETTINGS) {
    const getChat = vi.spyOn(remote, "getChat").mockResolvedValueOnce(messages).mockResolvedValue([]);
    const writeChat = vi.spyOn(remote, "writeChat").mockResolvedValue();
    renderWithGame(<ChatScreen />, { gameInfo: game, settings });
    return { getChat, writeChat };
}

describe("ChatScreen", () => {
    it("shows each message with its time, who reads it and its sender", async () => {
        renderChat([message(0, 1, 0b011, "hello"), message(1, 0, 0b111, "hi all")]);
        const lines = await screen.findAllByRole("listitem");
        expect(lines.map((li) => li.textContent)).toEqual(["[09:05] | Bob> hello", "[09:05] || Tester> hi all"]);
        expect(screen.getAllByLabelText(/^To /).map((el) => el.getAttribute("aria-label"))).toEqual([
            "To Tester",
            "To Bob, Cyd",
        ]);
    });

    it("leaves out the time, the readers and the name when their settings are off", async () => {
        renderChat([message(0, 1, 0b011, "hello")], {
            ...DEFAULT_SETTINGS,
            chatTime: false,
            chatChannel: false,
            chatName: false,
        });
        expect((await screen.findByRole("listitem")).textContent).toBe("hello");
    });

    it("marks the messages as read", async () => {
        renderChat([message(3, 1, 0b011, "hello")]);
        await vi.waitFor(() => {
            expect(lastReadChatId("0")).toBe(3);
        });
    });

    it("writes to everyone at first, then to the players chosen", async () => {
        const { writeChat } = renderChat();
        const input = screen.getByRole("textbox", { name: "Message" });
        await userEvent.type(input, "  hey  {Enter}");
        expect(writeChat).toHaveBeenLastCalledWith({ text: "hey", channel: 0xff });
        expect(input).toHaveValue("");

        await userEvent.click(screen.getByRole("button", { name: "Write to Bob" }));
        expect(screen.getByRole("button", { name: "Write to Bob" })).toHaveAttribute("aria-pressed", "false");
        await userEvent.type(input, "secret{Enter}");
        expect(writeChat).toHaveBeenLastCalledWith({ text: "secret", channel: 0xff & ~0b010 });
    });

    it("with ctrl, writes to one player only", async () => {
        const { writeChat } = renderChat();
        const user = userEvent.setup();
        await user.keyboard("{Control>}");
        await user.click(screen.getByRole("button", { name: "Write to Cyd" }));
        await user.keyboard("{/Control}");
        await user.type(screen.getByRole("textbox", { name: "Message" }), "psst{Enter}");
        expect(writeChat).toHaveBeenLastCalledWith({ text: "psst", channel: 0b101 | (0xff & ~0b111) });
    });

    it("does not send an empty message", async () => {
        const { writeChat } = renderChat();
        await userEvent.type(screen.getByRole("textbox", { name: "Message" }), "   {Enter}");
        expect(writeChat).not.toHaveBeenCalled();
    });

    it("cannot leave out the player who writes, and greys out the players out of the game", () => {
        renderChat();
        expect(screen.getByRole("button", { name: "Write to Tester" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Write to Cyd" }).closest(".chat-player")).toHaveClass("gone");
    });
});

describe("ChatScreen: the game's events", () => {
    it("logs the war's events among the messages, by time, and leaves out research", async () => {
        const start = new Date(2026, 0, 1, 9, 0).getTime();
        const events = gameInfo({
            players: [PLAYER, BOB, CYD],
            startTime: start,
            tickDuration: 60,
            events: [
                { tick: 2, kind: GameEventKind.FRAG, playerId: 1, victimId: 2 },
                { tick: 3, kind: GameEventKind.SEARCH_DONE, playerId: 0, technology: Technology.PARACHUTE },
                { tick: 7, kind: GameEventKind.ISLE_WON, playerId: 0, islandId: 0 },
                { tick: 8, kind: GameEventKind.GIVE_UP, playerId: 1 },
            ],
        });
        vi.spyOn(remote, "getChat")
            .mockResolvedValueOnce([message(0, 1, 0b111, "hello")])
            .mockResolvedValue([]);
        renderWithGame(<ChatScreen />, { gameInfo: events });
        await screen.findByText("hello");
        expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
            "[09:02] Bob killed Cyd",
            "[09:05] || Bob> hello",
            "[09:07] Tester took Ile du Test",
            "[09:08] Bob gave up",
        ]);
    });
});

describe("ChatScreen: reports", () => {
    it("reports another player's message with a reason, but not one's own", async () => {
        vi.spyOn(remote, "canReportChat").mockReturnValue(true);
        const reportChat = vi.spyOn(remote, "reportChat").mockResolvedValue();
        const prompt = vi.fn(() => " Insults ");
        vi.stubGlobal("prompt", prompt);
        vi.spyOn(remote, "getChat")
            .mockResolvedValueOnce([message(0, 1, 0b111, "you are bad"), message(1, 0, 0b111, "rude")])
            .mockResolvedValue([]);
        const { ctx } = renderWithGame(<ChatScreen />, { gameInfo: game });
        await screen.findByText("rude");
        const buttons = screen.getAllByRole("button", { name: "Report this message to the admins" });
        expect(buttons).toHaveLength(1);
        await userEvent.click(buttons[0]!);
        expect(prompt).toHaveBeenCalledWith("Why do you report this message of Bob?");
        expect(reportChat).toHaveBeenCalledWith(0, "Insults");
        await vi.waitFor(() => {
            expect(ctx.notify).toHaveBeenCalledWith("The message is reported to the admins.");
        });
    });

    it("offers no report in the dev game, whose players are no accounts", async () => {
        renderChat([message(0, 1, 0b111, "hello")]);
        await screen.findByText("hello");
        expect(screen.queryByRole("button", { name: "Report this message to the admins" })).not.toBeInTheDocument();
    });
});
