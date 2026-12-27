import { useEffect, useRef, useState } from "react";
import type { GameInfo } from "@skywar/common";
import { remote } from "../remote.ts";

export interface GameEvents {
    /** The event stream is open: polling can slow down */
    connected: boolean;
    /** Grows each time the server says the game changed: refetch what depends on it */
    revision: number;
}

/**
 * Follow the game's server-sent events (AUDIT.md 3.9): they carry the player's view of the game, and tell the
 * screens to refresh their other views as soon as the game changes rather than at the next poll
 * @param playerId whose view the stream carries; the stream opens again when it changes (after a join)
 * @param onGame given the player's view of the game at each message
 */
export function useGameEvents(playerId: number | null, onGame: (game: GameInfo) => void): GameEvents {
    const [connected, setConnected] = useState(false);
    const [revision, setRevision] = useState(0);
    const onGameRef = useRef(onGame);
    useEffect(() => {
        onGameRef.current = onGame;
    });
    useEffect(
        () =>
            remote.watchGame(playerId, {
                onOpen: () => {
                    setConnected(true);
                },
                onUpdate: (message) => {
                    onGameRef.current(message.game);
                    setRevision((r) => r + 1);
                },
                onError: () => {
                    setConnected(false);
                },
            }),
        [playerId],
    );
    return { connected, revision };
}
