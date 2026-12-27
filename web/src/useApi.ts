import { useEffect, useState } from "react";

/** What a page asked the server, as it comes */
export type Loaded<T> = { state: "loading" } | { state: "done"; data: T } | { state: "failed"; error: unknown };

/**
 * @returns what `load` answers, asked again whenever `key` changes; an answer to an older key is never shown
 * @param key names what load asks (the path and its query): load is not compared, the key is
 */
export function useApi<T>(key: string, load: () => Promise<T>): Loaded<T> {
    const [result, setResult] = useState<{ key: string; loaded: Loaded<T> } | null>(null);
    useEffect(() => {
        let current = true;
        load().then(
            (data) => {
                if (current) setResult({ key, loaded: { state: "done", data } });
            },
            (error: unknown) => {
                if (current) setResult({ key, loaded: { state: "failed", error } });
            },
        );
        return () => {
            current = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the key names what load asks: a new key, a new load
    }, [key]);
    return result?.key === key ? result.loaded : { state: "loading" };
}
