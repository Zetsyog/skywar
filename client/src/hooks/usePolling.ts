import { useCallback, useEffect, useRef } from "react";

/**
 * Run `task` now, then again `intervalMs` after each run completes.
 * The pending run is aborted and the timer cleared on unmount or when
 * `intervalMs`/`deps` change, so polls never pile up.
 *
 * @returns a function that triggers an immediate extra run
 */
export function usePolling(
    task: (signal: AbortSignal) => Promise<void>,
    intervalMs: number,
    deps: readonly unknown[] = [],
): () => void {
    const taskRef = useRef(task);
    const kickRef = useRef<() => void>(() => undefined);

    useEffect(() => {
        taskRef.current = task;
    });

    useEffect(() => {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout> | undefined;

        const run = async () => {
            clearTimeout(timer);
            try {
                await taskRef.current(controller.signal);
            } catch (err) {
                if (!controller.signal.aborted) console.error(err);
            }
            if (!controller.signal.aborted) {
                // A kick may have started another run while this one was in flight: replace its timer
                // rather than add a second one, so there is never more than one polling loop
                clearTimeout(timer);
                timer = setTimeout(() => void run(), intervalMs);
            }
        };

        kickRef.current = () => void run();
        void run();

        return () => {
            controller.abort();
            clearTimeout(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists the dependencies of `task` in `deps`
    }, [intervalMs, ...deps]);

    return useCallback(() => {
        kickRef.current();
    }, []);
}
