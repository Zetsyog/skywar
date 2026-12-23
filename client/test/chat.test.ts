import { afterEach, describe, expect, it } from "vitest";
import {
    EVERYONE,
    hasUnreadChat,
    inChannel,
    lastReadChatId,
    loadChannel,
    markChatRead,
    saveChannel,
    toggleChannel,
} from "../src/chat.ts";

describe("toggleChannel", () => {
    const others = [1, 2, 3];
    const members = (channel: number) => [0, 1, 2, 3].filter((id) => inChannel(channel, id));

    it("adds or removes a player, and always keeps the writer", () => {
        expect(members(toggleChannel(0b1111, 2, others, 0, false))).toEqual([0, 1, 3]);
        expect(members(toggleChannel(0b0001, 2, others, 0, false))).toEqual([0, 2]);
        expect(members(toggleChannel(0b0000, 2, others, 0, false))).toEqual([0, 2]);
    });

    it("with ctrl, keeps only the player when others are in, and adds everyone when none is", () => {
        const solo = toggleChannel(0b1111, 2, others, 0, true);
        expect(members(solo)).toEqual([0, 2]);
        expect(members(toggleChannel(solo, 2, others, 0, true))).toEqual([0, 1, 2, 3]);
    });
});

describe("chat storage", () => {
    afterEach(() => {
        window.localStorage.clear();
    });

    it("writes to everyone at first, then to the channel last saved, per game", () => {
        expect(loadChannel("0")).toBe(EVERYONE);
        saveChannel("0", 0b101);
        expect(loadChannel("0")).toBe(0b101);
        expect(loadChannel("1")).toBe(EVERYONE);
    });

    it("knows the last message read, which only moves forward", () => {
        expect(lastReadChatId("0")).toBe(-1);
        expect(hasUnreadChat("0", null)).toBe(false);
        expect(hasUnreadChat("0", 0)).toBe(true);
        markChatRead("0", 4);
        markChatRead("0", 2);
        expect(lastReadChatId("0")).toBe(4);
        expect(hasUnreadChat("0", 4)).toBe(false);
        expect(hasUnreadChat("0", 5)).toBe(true);
    });

    it("ignores unreadable data", () => {
        window.localStorage.setItem("skywar:chat:0", "{oops");
        expect(loadChannel("0")).toBe(EVERYONE);
    });
});
