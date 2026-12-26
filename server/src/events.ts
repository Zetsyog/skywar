import type { Request, Response } from "express";
import type { GameHost, GameUpdate } from "./gameHost.ts";
import { getLogger } from "./logger.ts";

const logger = getLogger("events");

/** A comment line every so often keeps proxies from closing a quiet stream */
const KEEP_ALIVE_MS = 25_000;
/** How long a browser waits before it reconnects a lost stream */
const RETRY_MS = 5000;

/**
 * The open server-sent event streams of each game (AUDIT.md 3.9): a client opens one and
 * refetches what it shows when told that the game changed. Each stream follows its game on the host.
 */
export class GameEvents {
    /** The open streams of each game, with the function that stops following the game */
    private streams = new Map<number, Map<Response, () => void>>();
    private keepAlive: NodeJS.Timeout | undefined;

    /**
     * Turn the response into an event stream of the game, starting with its current state.
     * The stream stays open until the client goes away or close() is called.
     */
    subscribe(host: GameHost, gameId: number, req: Request, res: Response) {
        res.status(200).set({
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
            // Tells nginx not to buffer the stream
            "X-Accel-Buffering": "no",
        });
        res.flushHeaders();
        res.write(`retry: ${RETRY_MS.toString()}\n\n`);

        let streams = this.streams.get(gameId);
        if (!streams) {
            streams = new Map();
            this.streams.set(gameId, streams);
        }
        // The host sends the current state at once, then every change
        streams.set(
            res,
            host.subscribe(gameId, (update) => {
                send(res, update);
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
                for (const res of streams.keys()) res.write(": keep-alive\n\n");
        }, KEEP_ALIVE_MS);
        this.keepAlive.unref();
    }

    private stopKeepAlive() {
        clearInterval(this.keepAlive);
        this.keepAlive = undefined;
    }
}

function send(res: Response, update: GameUpdate) {
    res.write(`data: ${JSON.stringify(update)}\n\n`);
}
