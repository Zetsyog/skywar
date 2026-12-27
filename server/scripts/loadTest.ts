/**
 * Load test: N dev games of M players on a real server, each player a fake client that does what the browser
 * client does, and what it costs the server. Run with `npm run load-test -- --games 100 --players 5`.
 *
 * The server runs in a child process (loadServer.ts), and the fake players in others (loadClient.ts, which says
 * what they do), so the clients neither slow the server's event loop nor are held to one core.
 *
 * After a warm-up, it measures for `--duration` seconds and reports the server's event loop delay and busy time,
 * the bytes it sent, its requests, and on the clients' side how late the pushes come and how long fetches take.
 */
import { fork } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import type { ClientReport } from "./loadClient.ts";
import type { ServerMessage, ServerReport } from "./loadServer.ts";

const HELP = `Usage: npm run load-test -- [options]

  --games <n>        games on the server (default 10)
  --players <n>      players per game, each a fake client (default 5)
  --tick <s>         tick duration in seconds (default 5)
  --duration <s>     how long to measure, after the warm-up (default 60)
  --chat-every <s>   each player writes in the chat this often; 0 for never (default 0)
  --same-start       start every game at once, so they all tick together (by default the starts spread
                     over a tick, as games that started at different times)
  --clients <n>      processes the fake players are spread over (default: half the cores, at least 1)
  --json             print the report as JSON
`;

const { values } = parseArgs({
    options: {
        games: { type: "string", default: "10" },
        players: { type: "string", default: "5" },
        tick: { type: "string", default: "5" },
        duration: { type: "string", default: "60" },
        "chat-every": { type: "string", default: "0" },
        "same-start": { type: "boolean", default: false },
        clients: { type: "string", default: Math.max(1, Math.floor(availableParallelism() / 2)).toString() },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
    },
});

if (values.help) {
    process.stdout.write(HELP);
    process.exit(0);
}

const options = {
    games: Number(values.games),
    players: Number(values.players),
    tickMs: Number(values.tick) * 1000,
    durationMs: Number(values.duration) * 1000,
    chatEveryMs: Number(values["chat-every"]) * 1000,
    clients: Math.max(1, Number(values.clients)),
};
for (const [name, value] of Object.entries(options)) {
    if (!Number.isFinite(value) || value < 0) throw new Error(`--${name} must be a number ≥ 0`);
}

/** @returns the value at the percentile p (0 to 100) of the values, 0 when there are none */
function percentile(values: number[], p: number): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
}

/**
 * Start a script of the load test as a child process
 * @returns the process, and a function that waits for its next message of a kind
 */
function startChild<M extends { kind: string }>(script: string, args: string[]) {
    const child = fork(join(import.meta.dirname, script), args, {
        execArgv: ["--import", "tsx", "--conditions=source"],
        env: { ...process.env, LOG_LEVEL: "warn", LOG_DIR: mkdtempSync(join(tmpdir(), "skywar-load-")) },
    });
    const next = <K extends M["kind"]>(kind: K) =>
        new Promise<Extract<M, { kind: K }>>((resolve, reject) => {
            const onMessage = (message: M) => {
                if (message.kind !== kind) return;
                child.off("message", onMessage);
                resolve(message as Extract<M, { kind: K }>);
            };
            child.on("message", onMessage);
            child.once("exit", (code) => {
                reject(new Error(`${script} exited (${String(code)})`));
            });
        });
    return { child, next };
}

function formatBytes(bytes: number): string {
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(2)} MB`;
    if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(1)} KB`;
    return `${bytes.toFixed(0)} B`;
}

function printReport(server: ServerReport, clients: ClientReport[]) {
    const all = (key: "pushDelays" | "fetchTimes") => clients.flatMap((c) => c[key]);
    const sum = (key: "messages" | "errors") => clients.reduce((total, c) => total + c[key], 0);
    const pushDelays = all("pushDelays");
    const fetchTimes = all("fetchTimes");
    const clientBusy = Math.max(...clients.map((c) => c.utilization));
    const seconds = server.elapsedMs / 1000;
    const players = options.games * options.players;
    const ticksPerGame = server.ticks / options.games;
    const round = (n: number) => Math.round(n * 10) / 10;
    const report = {
        setup: { ...options, players, durationMs: Math.round(server.elapsedMs) },
        server: {
            eventLoopDelayMs: {
                mean: round(server.delay.mean),
                p50: round(server.delay.p50),
                p99: round(server.delay.p99),
                max: round(server.delay.max),
            },
            busyPercent: round(server.utilization * 100),
            bytesPerSecond: Math.round(server.bytesSent / seconds),
            bytesPerPlayerPerTick: Math.round(server.bytesSent / Math.max(1, ticksPerGame) / players),
            requestsPerSecond: round(server.requests / seconds),
            notModifiedPercent: round((server.notModified / Math.max(1, server.requests)) * 100),
            ticks: server.ticks,
            ticksExpected: Math.round(server.elapsedMs / options.tickMs) * options.games,
        },
        clients: {
            processes: clients.length,
            messages: sum("messages"),
            pushDelayMs: { p50: round(percentile(pushDelays, 50)), p99: round(percentile(pushDelays, 99)) },
            fetchMs: { p50: round(percentile(fetchTimes, 50)), p99: round(percentile(fetchTimes, 99)) },
            errors: sum("errors"),
            /** The busiest client process */
            busyPercent: round(clientBusy * 100),
        },
    };
    if (values.json) {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
        return;
    }
    const s = report.server;
    const c = report.clients;
    const lines = [
        `Load test: ${options.games.toString()} games × ${options.players.toString()} players, tick ${(options.tickMs / 1000).toString()} s, ${seconds.toFixed(0)} s measured${values["same-start"] ? ", every game started at once" : ""}`,
        "Server",
        `  event loop delay  mean ${s.eventLoopDelayMs.mean.toString()} ms, p50 ${s.eventLoopDelayMs.p50.toString()}, p99 ${s.eventLoopDelayMs.p99.toString()}, max ${s.eventLoopDelayMs.max.toString()}`,
        `  event loop busy   ${s.busyPercent.toString()} %`,
        `  sent              ${formatBytes(s.bytesPerSecond)}/s, ${formatBytes(s.bytesPerPlayerPerTick)} per player per tick`,
        `  requests          ${s.requestsPerSecond.toString()}/s, ${s.notModifiedPercent.toString()} % answered 304`,
        `  ticks             ${s.ticks.toString()} (${s.ticksExpected.toString()} due)`,
        "Clients",
        `  messages          ${c.messages.toString()}`,
        `  push delay        p50 ${c.pushDelayMs.p50.toString()} ms, p99 ${c.pushDelayMs.p99.toString()} ms (from when the tick was due)`,
        `  fetch time        p50 ${c.fetchMs.p50.toString()} ms, p99 ${c.fetchMs.p99.toString()} ms`,
        `  errors            ${c.errors.toString()}`,
        `  clients busy      ${c.busyPercent.toString()} % at most, over ${c.processes.toString()} process(es)${c.busyPercent > 80 ? " (the clients may be the limit, not the server)" : ""}`,
    ];
    process.stdout.write(`${lines.join("\n")}\n`);
}

const server = startChild<ServerMessage>("loadServer.ts", [
    "--games",
    options.games.toString(),
    "--players",
    options.players.toString(),
    "--tick",
    (options.tickMs / 1000).toString(),
    ...(values["same-start"] ? ["--same-start"] : []),
]);
const { port, games } = await server.next("ready");

// Deal the games out to the client processes
const clients = Array.from({ length: Math.min(options.clients, games.length) }, (_, i) =>
    startChild<ClientReport>("loadClient.ts", [
        "--port",
        port.toString(),
        "--games",
        games.filter((_, g) => g % options.clients === i).join(","),
        "--players",
        options.players.toString(),
        "--tick",
        (options.tickMs / 1000).toString(),
        "--chat-every",
        (options.chatEveryMs / 1000).toString(),
    ]),
);

// Warm up: every stream open and a tick played, then measure from scratch
await sleep(options.tickMs + 2000);
for (const { child } of [server, ...clients]) child.send({ kind: "reset" });
await sleep(options.durationMs);
// The clients first, so the server still answers while they report
const clientReports = await Promise.all(
    clients.map(({ child, next }) => {
        const report = next("clients");
        child.send({ kind: "report" });
        return report;
    }),
);
const serverReport = server.next("report");
server.child.send({ kind: "report" });
printReport(await serverReport, clientReports);
