/**
 * The server side of the load test (loadTest.ts starts it as a child process): a host with dev games behind the
 * real app, and what it costs measured from inside. It talks to its parent over IPC:
 * - it sends `{ kind: "ready", port, games }` once it listens;
 * - on `{ kind: "reset" }` it starts measuring again (after the warm-up);
 * - on `{ kind: "report" }` it sends `{ kind: "report", ... }` (ServerReport) and exits.
 */
import type { Socket } from "node:net";
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { createConfig, setLogSink } from "@skywar/engine";
import { createApp } from "../src/app.ts";
import { GameEvents } from "../src/game/events.ts";
import { InProcessGameHost } from "../src/game/gameHost.ts";
import { getLogger } from "../src/logger.ts";

export interface ServerReport {
    kind: "report";
    /** How long the measure lasted, in ms */
    elapsedMs: number;
    /** Event loop delay, in ms: how late a timer fires */
    delay: { mean: number; p50: number; p99: number; max: number };
    /** Share of the time the event loop was busy, 0 to 1 */
    utilization: number;
    /** Bytes written on the sockets, compressed as they went */
    bytesSent: number;
    requests: number;
    /** Answers 304 Not Modified */
    notModified: number;
    /** Ticks played, all games together */
    ticks: number;
}

export type ServerMessage = { kind: "ready"; port: number; games: number[] } | ServerReport;

const { values } = parseArgs({
    options: {
        games: { type: "string", default: "10" },
        players: { type: "string", default: "5" },
        tick: { type: "string", default: "5" },
        "same-start": { type: "boolean", default: false },
    },
});

setLogSink(getLogger);

const host = new InProcessGameHost(
    createConfig({
        TICK_DURATION: Number(values.tick),
        TIME_FACTOR: 0.01,
        PLAYERS_MAX: Number(values.players),
        START_MATERIAL: 9999,
        START_ETHER: 9999,
    }),
    { poolSize: Number(values.games) },
);
const games: number[] = [];

const events = new GameEvents();
const server = createApp(host, { events }).listen(0, "127.0.0.1");

// Bytes: the sockets still open, plus those already closed
const sockets = new Set<Socket>();
let closedBytes = 0;
server.on("connection", (socket: Socket) => {
    sockets.add(socket);
    socket.on("close", () => {
        closedBytes += socket.bytesWritten;
        sockets.delete(socket);
    });
});
const bytesSent = () => closedBytes + [...sockets].reduce((sum, s) => sum + s.bytesWritten, 0);

let requests = 0;
let notModified = 0;
server.on("request", (_req, res) => {
    requests++;
    res.on("finish", () => {
        if (res.statusCode === 304) notModified++;
    });
});

const ticksPlayed = () => games.reduce((sum, id) => sum + (host.getGame(id)?.currentTime ?? 0), 0);

/** How often the delay is sampled, in ms: the histogram counts it in each delay, which the report takes off */
const RESOLUTION_MS = 10;
const histogram = monitorEventLoopDelay({ resolution: RESOLUTION_MS });
histogram.enable();
let since = { time: performance.now(), elu: performance.eventLoopUtilization(), bytes: 0, ticks: 0 };

function reset() {
    histogram.reset();
    requests = 0;
    notModified = 0;
    since = {
        time: performance.now(),
        elu: performance.eventLoopUtilization(),
        bytes: bytesSent(),
        ticks: ticksPlayed(),
    };
}

function report(): ServerReport {
    const ms = (ns: number) => Math.max(0, ns / 1e6 - RESOLUTION_MS);
    return {
        kind: "report",
        elapsedMs: performance.now() - since.time,
        delay: {
            mean: ms(histogram.mean),
            p50: ms(histogram.percentile(50)),
            p99: ms(histogram.percentile(99)),
            max: ms(histogram.max),
        },
        utilization: performance.eventLoopUtilization(since.elu).utilization,
        bytesSent: bytesSent() - since.bytes,
        requests,
        notModified,
        ticks: ticksPlayed() - since.ticks,
    };
}

function send(message: ServerMessage) {
    process.send?.(message);
}

/** Start the games, then tell the parent where to find them */
async function startGames() {
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("the server has no port");
    host.start();
    // A dev game starts when it is created: spread them over a tick, as games that started at different times,
    // unless asked to start them all at once
    const count = Number(values.games);
    const spacing = values["same-start"] ? 0 : (Number(values.tick) * 1000) / Math.max(1, count);
    for (let i = 0; i < count; i++) {
        if (spacing > 0) await sleep(spacing);
        games.push(host.create(`load-${i.toString()}`, { devSeed: true }));
    }
    send({ kind: "ready", port: address.port, games });
}

server.on("listening", () => void startGames());

process.on("message", (message: { kind: string }) => {
    if (message.kind === "reset") reset();
    if (message.kind === "report") {
        send(report());
        host.stop();
        events.close();
        server.close();
        server.closeAllConnections();
        process.disconnect();
    }
});
