import type { Request, Response } from "express";
import type { GameStatus } from "@skywar/common";
import { getLogger } from "./logger.ts";

const logger = getLogger("events");

/** Sent to the clients of a game when it changes: it says nothing a player could not see */
export interface GameUpdate {
    tick: number;
    status: GameStatus;
}

/** A comment line every so often keeps proxies from closing a quiet stream */
const KEEP_ALIVE_MS = 25_000;
/** How long a browser waits before it reconnects a lost stream */
const RETRY_MS = 5000;

/**
 * The open server-sent event streams of each game (AUDIT.md 3.9): a client opens one and
 * refetches what it shows when told that the game changed.
 */
export class GameEvents {
    private streams = new Map<number, Set<Response>>();
    private keepAlive: NodeJS.Timeout | undefined;

    /**
     * Turn the response into an event stream of the game, starting with its current state.
     * The stream stays open until the client goes away or close() is called.
     */
    subscribe(gameId: number, req: Request, res: Response, current: GameUpdate) {
        res.status(200).set({
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
            // Tells nginx not to buffer the stream
            "X-Accel-Buffering": "no",
        });
        res.flushHeaders();
        res.write(`retry: ${RETRY_MS.toString()}\n\n`);
        send(res, current);

        let streams = this.streams.get(gameId);
        if (!streams) {
            streams = new Set();
            this.streams.set(gameId, streams);
        }
        streams.add(res);
        this.startKeepAlive();
        logger.debug("game %d: %d event stream(s)", gameId, streams.size);

        req.on("close", () => {
            streams.delete(res);
            if (streams.size === 0) this.streams.delete(gameId);
            if (this.streams.size === 0) this.stopKeepAlive();
        });
    }

    /** Tell every client of the game that it changed */
    publish(gameId: number, update: GameUpdate) {
        for (const res of this.streams.get(gameId) ?? []) send(res, update);
    }

    /** @returns how many streams are open for the game */
    count(gameId: number): number {
        return this.streams.get(gameId)?.size ?? 0;
    }

    /** End every stream, e.g. when the server stops */
    close() {
        for (const streams of this.streams.values()) for (const res of streams) res.end();
        this.streams.clear();
        this.stopKeepAlive();
    }

    private startKeepAlive() {
        if (this.keepAlive) return;
        this.keepAlive = setInterval(() => {
            for (const streams of this.streams.values()) for (const res of streams) res.write(": keep-alive\n\n");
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
