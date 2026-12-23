import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGameEvents } from "../src/hooks/useGameEvents.ts";

/** Just enough of EventSource: the test opens, sends and breaks the stream */
class FakeEventSource {
    static last: FakeEventSource | null = null;
    onopen: (() => void) | null = null;
    onmessage: (() => void) | null = null;
    onerror: (() => void) | null = null;
    closed = false;

    constructor(readonly url: string) {
        FakeEventSource.last = this;
    }

    close() {
        this.closed = true;
    }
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

    it("opens the game's event stream and counts its messages", () => {
        const { result } = renderHook(() => useGameEvents());
        expect(source().url).toMatch(/\/events$/);
        expect(result.current).toEqual({ connected: false, revision: 0 });

        act(() => {
            source().onopen?.();
            source().onmessage?.();
            source().onmessage?.();
        });
        expect(result.current).toEqual({ connected: true, revision: 2 });

        act(() => {
            source().onerror?.();
        });
        expect(result.current.connected).toBe(false);
    });

    it("closes the stream when unmounted", () => {
        const { unmount } = renderHook(() => useGameEvents());
        unmount();
        expect(source().closed).toBe(true);
    });

    it("does nothing where EventSource does not exist", () => {
        vi.stubGlobal("EventSource", undefined);
        const { result } = renderHook(() => useGameEvents());
        expect(result.current).toEqual({ connected: false, revision: 0 });
    });
});
