import type { Request, Response } from "express";
import type { GameStreamMessage } from "@skywar/common";
import { getLogger } from "../logger.ts";
import type { GameHost } from "./gameHost.ts";

const logger = getLogger("events");

/** A comment line every so often keeps proxies from closing a quiet stream */
const KEEP_ALIVE_MS = 25_000;
/** How long a browser waits before it reconnects a lost stream */
const RETRY_MS = 5000;

/**
 * The open server-sent event streams of each game (AUDIT.md 3.9). Each stream follows its game on the host and
 * pushes its player's view of the game whenever it changes, so the client need not fetch it; the client refetches
 * the other views it shows (an island, the chat). The stream is compressed, and flushed after each message.
 */
export class GameEvents {
    /** The open streams of each game, with the function that stops following the game */
    private streams = new Map<number, Map<Response, () => void>>();
    private keepAlive: NodeJS.Timeout | undefined;

    /**
     * Turn the response into an event stream of the game, starting with its current state.
     * The stream stays open until the client goes away or close() is called.
     * @param playerId whose view the stream carries; null for someone who has not joined
     */
    subscribe(host: GameHost, gameId: number, playerId: number | null, req: Request, res: Response) {
        res.status(200).set({
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
            // Tells nginx not to buffer the stream
            "X-Accel-Buffering": "no",
        });
        res.flushHeaders();
        write(res, `retry: ${RETRY_MS.toString()}\n\n`);

        let streams = this.streams.get(gameId);
        if (!streams) {
            streams = new Map();
            this.streams.set(gameId, streams);
        }
        // The host sends the current state at once, then every change
        streams.set(
            res,
            host.subscribe(gameId, (update) => {
                const message: GameStreamMessage = { ...update, game: host.view(gameId, playerId, { kind: "game" }) };
                write(res, `data: ${JSON.stringify(message)}\n\n`);
            }),
        );
        this.startKeepAlive();
        logger.debug("game %d: %d event stream(s)", gameId, streams.size);

        req.on("close", () => {
            streams.get(res)?.();
            streams.delete(res);
            if (streams.size === 0) this.streams.delete(gameId);
            if (this.streams.size === 0) this.stopKeepAlive();
        });
    }

    /** @returns how many streams are open for the game */
    count(gameId: number): number {
        return this.streams.get(gameId)?.size ?? 0;
    }

    /** End every stream, e.g. when the server stops */
    close() {
        for (const streams of this.streams.values()) {
            for (const [res, unsubscribe] of streams) {
                unsubscribe();
                res.end();
            }
        }
        this.streams.clear();
        this.stopKeepAlive();
    }

    private startKeepAlive() {
        if (this.keepAlive) return;
        this.keepAlive = setInterval(() => {
            for (const streams of this.streams.values())
                for (const res of streams.keys()) write(res, ": keep-alive\n\n");
        }, KEEP_ALIVE_MS);
        this.keepAlive.unref();
    }

    private stopKeepAlive() {
        clearInterval(this.keepAlive);
        this.keepAlive = undefined;
    }
}

/** Write to the stream and send it at once, instead of when the compression has enough of it */
function write(res: Response, text: string) {
    res.write(text);
    res.flush();
}
