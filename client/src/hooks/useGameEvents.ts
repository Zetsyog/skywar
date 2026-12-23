import { useEffect, useState } from "react";
import { remote } from "../remote.ts";

export interface GameEvents {
    /** The event stream is open: polling can slow down */
    connected: boolean;
    /** Grows each time the server says the game changed: refetch what depends on it */
    revision: number;
}

/**
 * Follow the game's server-sent events (AUDIT.md 3.9), so that what the screens show is
 * refreshed as soon as the game changes rather than at the next poll
 */
export function useGameEvents(): GameEvents {
    const [connected, setConnected] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(
        () =>
            remote.watchGame({
                onOpen: () => {
                    setConnected(true);
                },
                onUpdate: () => {
                    setRevision((r) => r + 1);
                },
                onError: () => {
                    setConnected(false);
                },
            }),
        [],
    );
    return { connected, revision };
}
