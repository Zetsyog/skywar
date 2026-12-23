import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePolling } from "../src/hooks/usePolling.ts";

const INTERVAL = 1000;

/** A task whose runs only finish when the test resolves them */
function controlledTask() {
    const pending: (() => void)[] = [];
    const signals: AbortSignal[] = [];
    const task = vi.fn(
        (signal: AbortSignal) =>
            new Promise<void>((resolve) => {
                signals.push(signal);
                pending.push(resolve);
            }),
    );
    const finishAll = async () => {
        await act(async () => {
            for (const resolve of pending.splice(0)) resolve();
            await Promise.resolve();
        });
    };
    return { task, signals, finishAll };
}

describe("usePolling", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it("runs the task when mounted", () => {
        const task = vi.fn(() => Promise.resolve());
        renderHook(() => usePolling(task, INTERVAL));
        expect(task).toHaveBeenCalledTimes(1);
    });

    it("runs again one interval after each run finishes", async () => {
        const task = vi.fn(() => Promise.resolve());
        renderHook(() => usePolling(task, INTERVAL));
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL * 3));
        expect(task).toHaveBeenCalledTimes(4);
    });

    it("waits for a slow run to finish before scheduling the next one", async () => {
        const { task, finishAll } = controlledTask();
        renderHook(() => usePolling(task, INTERVAL));
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL * 5));
        expect(task).toHaveBeenCalledTimes(1);

        await finishAll();
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL));
        expect(task).toHaveBeenCalledTimes(2);
    });

    it("keeps polling after a run fails", async () => {
        const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
        const task = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
        renderHook(() => usePolling(task, INTERVAL));
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL));
        expect(task).toHaveBeenCalledTimes(2);
        expect(error).toHaveBeenCalledOnce();
        error.mockRestore();
    });

    it("aborts the running task and stops polling when unmounted", async () => {
        const { task, signals, finishAll } = controlledTask();
        const { unmount } = renderHook(() => usePolling(task, INTERVAL));
        unmount();
        expect(signals[0]!.aborted).toBe(true);

        await finishAll();
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL * 5));
        expect(task).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("runs at once when kicked", async () => {
        const task = vi.fn(() => Promise.resolve());
        const { result } = renderHook(() => usePolling(task, INTERVAL));
        await act(() => vi.advanceTimersByTimeAsync(10));
        act(() => {
            result.current();
        });
        expect(task).toHaveBeenCalledTimes(2);
    });

    it("keeps a single polling loop when kicked during a run", async () => {
        const { task, finishAll } = controlledTask();
        const { result } = renderHook(() => usePolling(task, INTERVAL));
        act(() => {
            result.current(); // a second run starts while the first is in flight
        });
        await finishAll();
        expect(task).toHaveBeenCalledTimes(2);

        // From now on there must be one run per interval, not two
        expect(vi.getTimerCount()).toBe(1);
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL));
        expect(task).toHaveBeenCalledTimes(3);
    });

    it("restarts when the interval changes", async () => {
        const task = vi.fn(() => Promise.resolve());
        const { rerender } = renderHook(({ ms }) => usePolling(task, ms), { initialProps: { ms: INTERVAL } });
        await act(() => vi.advanceTimersByTimeAsync(10));
        rerender({ ms: INTERVAL * 10 });
        expect(task).toHaveBeenCalledTimes(2);
        await act(() => vi.advanceTimersByTimeAsync(INTERVAL * 5));
        expect(task).toHaveBeenCalledTimes(2);
    });
});
