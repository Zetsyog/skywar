import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameInfo } from "@skywar/common";
import { useGameEvents } from "../src/hooks/useGameEvents.ts";
import { gameInfo } from "./fixtures.ts";

const noop = () => undefined;

/** Just enough of EventSource: the test opens, sends and breaks the stream */
class FakeEventSource {
    static last: FakeEventSource | null = null;
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    closed = false;

    constructor(readonly url: string) {
        FakeEventSource.last = this;
    }

    close() {
        this.closed = true;
    }
}

/** A message of the stream, with the game at the tick */
function message(tick: number) {
    const game = gameInfo({ currentTime: tick });
    return { data: JSON.stringify({ tick, status: game.attributes.status, game }) };
}

function source(): FakeEventSource {
    if (!FakeEventSource.last) throw new Error("no EventSource was opened");
    return FakeEventSource.last;
}

describe("useGameEvents", () => {
    beforeEach(() => {
        FakeEventSource.last = null;
        vi.stubGlobal("EventSource", FakeEventSource);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("opens the game's event stream, counts its messages and hands on the game they push", () => {
        const games: GameInfo[] = [];
        const { result } = renderHook(() => useGameEvents(null, (game) => games.push(game)));
        expect(source().url).toMatch(/\/events$/);
        expect(result.current).toEqual({ connected: false, revision: 0 });

        act(() => {
            source().onopen?.();
            source().onmessage?.(message(1));
            source().onmessage?.(message(2));
        });
        expect(result.current).toEqual({ connected: true, revision: 2 });
        expect(games.map((g) => g.attributes.currentTime)).toEqual([1, 2]);

        act(() => {
            source().onerror?.();
        });
        expect(result.current.connected).toBe(false);
    });

    it("names the player, and opens the stream again for another player", () => {
        const { rerender } = renderHook(({ player }) => useGameEvents(player, noop), {
            initialProps: { player: null as number | null },
        });
        const first = source();
        rerender({ player: 3 });
        expect(first.closed).toBe(true);
        expect(source().url).toMatch(/\/events\?player=3$/);
    });

    it("closes the stream when unmounted", () => {
        const { unmount } = renderHook(() => useGameEvents(null, noop));
        unmount();
        expect(source().closed).toBe(true);
    });

    it("does nothing where EventSource does not exist", () => {
        vi.stubGlobal("EventSource", undefined);
        const { result } = renderHook(() => useGameEvents(null, noop));
        expect(result.current).toEqual({ connected: false, revision: 0 });
    });
});
