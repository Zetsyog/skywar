import { describe, expect, it } from "vitest";
import { Race } from "@skywar/common";
import { addPlayer, takeRecords } from "../src/game.ts";
import { channelBit, writeChat } from "../src/rules/index.ts";
import { chatView, gameView } from "../src/views.ts";
import { setupGame } from "./helpers.ts";

function setup() {
    const { game, player } = setupGame();
    const bob = addPlayer(game, "Bob", Race.RACE0);
    const cyd = addPlayer(game, "Cyd", Race.RACE0);
    return { game, ada: player, bob, cyd };
}

const EVERYONE = 0xff;

describe("writeChat", () => {
    it("keeps the message, trimmed, with its sender and time", () => {
        const { game, ada } = setup();
        const message = writeChat(game, ada.id, "  hello  ", EVERYONE, 1234);
        expect(message).toEqual({ id: 0, from: ada.id, channel: 0b111, text: "hello", time: 1234 });
        expect(game.outbox.chat).toEqual([message]);
    });

    it("keeps only the game's players in the channel, and always the sender", () => {
        const { game, bob } = setup();
        expect(writeChat(game, bob.id, "psst", 1 << 20, 0).channel).toBe(channelBit(bob.id));
    });

    it("numbers the messages in order, and keeps every one", () => {
        const { game, ada } = setup();
        for (let i = 0; i < 300; i++) writeChat(game, ada.id, `message ${i.toString()}`, EVERYONE, i);
        expect(game.outbox.chat).toHaveLength(300);
        expect(game.outbox.chat.at(-1)?.id).toBe(299);
    });

    it("refuses an empty message", () => {
        const { game, ada } = setup();
        expect(() => writeChat(game, ada.id, "   ", EVERYONE, 0)).toThrow("The message is empty");
    });
});

describe("chatView", () => {
    it("shows each player the messages sent to them, and their own", () => {
        const { game, ada, bob, cyd } = setup();
        writeChat(game, ada.id, "to all", EVERYONE, 0);
        writeChat(game, ada.id, "to Bob", channelBit(bob.id), 0);
        writeChat(game, cyd.id, "to nobody", 0, 0);
        const texts = (playerId: number) => chatView(game.outbox.chat, game.players[playerId]!).map((m) => m.text);
        expect(texts(ada.id)).toEqual(["to all", "to Bob"]);
        expect(texts(bob.id)).toEqual(["to all", "to Bob"]);
        expect(texts(cyd.id)).toEqual(["to all", "to nobody"]);
    });

    it("gives only the messages after the one given", () => {
        const { game, ada } = setup();
        writeChat(game, ada.id, "first", EVERYONE, 0);
        writeChat(game, ada.id, "second", EVERYONE, 0);
        expect(chatView(game.outbox.chat, ada, 0).map((m) => m.text)).toEqual(["second"]);
    });

    it("gives the game view the latest message each player can read", () => {
        const { game, ada, bob, cyd } = setup();
        expect(gameView(game, ada).attributes.lastChatId).toBeNull();
        writeChat(game, ada.id, "to all", EVERYONE, 0);
        writeChat(game, ada.id, "to Bob", channelBit(bob.id), 0);
        const { chat } = game.outbox;
        expect(gameView(game, bob, chat).attributes.lastChatId).toBe(1);
        expect(gameView(game, cyd, chat).attributes.lastChatId).toBe(0);
        expect(gameView(game, undefined, chat).attributes.lastChatId).toBeNull();
    });
});

describe("takeRecords", () => {
    it("gives the records made since the last call, and empties the outbox", () => {
        const { game, ada } = setup();
        const message = writeChat(game, ada.id, "kept", EVERYONE, 0);
        expect(takeRecords(game)).toEqual({ chat: [message], fights: [] });
        expect(game.outbox).toEqual({ chat: [], fights: [] });
        expect(takeRecords(game)).toEqual({ chat: [], fights: [] });
    });
});
