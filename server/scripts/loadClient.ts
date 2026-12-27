/**
 * The fake players of the load test (loadTest.ts starts one or more of these as child processes, so the clients
 * are not limited to one core). Each fake player does what the browser client does:
 * - follows the game's event stream, which pushes its view of the game;
 * - at each message, fetches its island (the island screen) with `If-None-Match`, and the new chat messages when
 *   there are some (the chat screen);
 * - fetches the game every 30 s, as the client does in case the stream misses a change;
 * - with `--chat-every`, writes in the chat that often: an order, which pushes to every player of the game.
 *
 * It talks to its parent over IPC: on `{ kind: "reset" }` it starts counting again (after the warm-up); on
 * `{ kind: "report" }` it sends a ClientReport, stops its players and exits.
 */
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import type { GameInfo, GameStreamMessage } from "@skywar/common";

/** The client's game poll while its stream is open (PUSHED_POLL_INTERVAL_MS in client/src/gameContext.ts) */
const GAME_POLL_MS = 30_000;

export interface ClientReport {
    kind: "clients";
    messages: number;
    requests: number;
    notModified: number;
    errors: number;
    /** From when a tick was due to when its message came, in ms */
    pushDelays: number[];
    /** How long each fetch took, in ms */
    fetchTimes: number[];
    /** Share of the time this process was busy, 0 to 1 */
    utilization: number;
}

const { values } = parseArgs({
    options: {
        port: { type: "string" },
        /** The ids of the games whose players this process plays, comma-separated */
        games: { type: "string", default: "" },
        players: { type: "string", default: "5" },
        tick: { type: "string", default: "5" },
        "chat-every": { type: "string", default: "0" },
    },
});

const options = {
    tickMs: Number(values.tick) * 1000,
    chatEveryMs: Number(values["chat-every"]) * 1000,
};

/** What the fake clients saw */
type ClientStats = Omit<ClientReport, "kind" | "utilization">;

function noStats(): ClientStats {
    return { messages: 0, requests: 0, notModified: 0, errors: 0, pushDelays: [], fetchTimes: [] };
}

let stats = noStats();

/** One player of one game, doing what the browser client does */
class FakePlayer {
    private game: GameInfo | null = null;
    private lastTick = -1;
    private chatSeen = -1;
    private islandTag: string | null = null;
    private busy = false;
    private again = false;

    constructor(
        private readonly base: string,
        private readonly playerId: number,
        private readonly signal: AbortSignal,
    ) {}

    /** Follow the stream until the signal aborts; a stream that fails counts as an error */
    async run() {
        // Spread the players' polls and messages over their interval, as clients that opened at different times
        const timers = [every(GAME_POLL_MS, () => void this.get(""))];
        if (options.chatEveryMs > 0) timers.push(every(options.chatEveryMs, () => void this.writeChat()));
        try {
            await this.follow();
        } catch {
            if (!this.signal.aborted) stats.errors++;
        } finally {
            for (const stop of timers) stop();
        }
    }

    private async follow() {
        const res = await fetch(`${this.base}/events?player=${this.playerId.toString()}`, { signal: this.signal });
        if (!res.ok || !res.body) throw new Error(`event stream: ${res.status.toString()}`);
        let buffer = "";
        for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
            buffer += chunk;
            for (let end = buffer.indexOf("\n\n"); end >= 0; end = buffer.indexOf("\n\n")) {
                const data = buffer
                    .slice(0, end)
                    .split("\n")
                    .find((line) => line.startsWith("data: "));
                buffer = buffer.slice(end + 2);
                if (data) this.receive(JSON.parse(data.slice("data: ".length)) as GameStreamMessage);
            }
        }
    }

    private receive(message: GameStreamMessage) {
        stats.messages++;
        const { startTime, currentTime } = message.game.attributes;
        // Tick n-1 played at startTime + (n-1) ticks and made the game's time n
        if (this.lastTick >= 0 && currentTime > this.lastTick) {
            stats.pushDelays.push(Date.now() - (startTime + (currentTime - 1) * options.tickMs));
        }
        this.lastTick = currentTime;
        this.game = message.game;
        void this.refresh();
    }

    /** Fetch the island and the new chat messages; once more after if a message came meanwhile */
    private async refresh() {
        if (this.busy) {
            this.again = true;
            return;
        }
        this.busy = true;
        try {
            do {
                this.again = false;
                const game = this.game;
                if (!game) return;
                const island = game.attributes.islands.find((i) => i.attributes.owner?.id === this.playerId);
                if (island) await this.fetchIsland(island.id);
                const lastChatId = game.attributes.lastChatId;
                if (lastChatId !== null && lastChatId > this.chatSeen) {
                    await this.get(`/chat${this.chatSeen >= 0 ? `?since=${this.chatSeen.toString()}` : ""}`);
                    this.chatSeen = lastChatId;
                }
            } while (this.messageCame() && !this.stopped());
        } finally {
            this.busy = false;
        }
    }

    private async fetchIsland(id: string) {
        const res = await this.get(
            `/island/${id}`,
            // Set by hand, If-None-Match makes fetch ask for a full answer (Cache-Control: no-cache): as a browser,
            // ask for a check only
            this.islandTag ? { "if-none-match": this.islandTag, "cache-control": "max-age=0" } : {},
        );
        if (res?.status === 200) this.islandTag = res.headers.get("etag");
    }

    private async writeChat() {
        await this.get("/chat", {}, { method: "POST", body: JSON.stringify({ text: "load test", channel: 255 }) });
    }

    /** @returns the response, its body read; undefined when it failed */
    private async get(path: string, headers: Record<string, string> = {}, init: RequestInit = {}) {
        if (this.signal.aborted) return undefined;
        const started = performance.now();
        try {
            const res = await fetch(this.base + path, {
                ...init,
                signal: this.signal,
                headers: {
                    "x-player-id": this.playerId.toString(),
                    "content-type": "application/json",
                    ...headers,
                },
            });
            await res.arrayBuffer();
            stats.requests++;
            stats.fetchTimes.push(performance.now() - started);
            if (res.status === 304) stats.notModified++;
            else if (!res.ok) stats.errors++;
            return res;
        } catch {
            if (!this.stopped()) stats.errors++;
            return undefined;
        }
    }

    // Read through methods: they change while a fetch is awaited, which narrowing does not know
    private messageCame(): boolean {
        return this.again;
    }

    private stopped(): boolean {
        return this.signal.aborted;
    }
}

/**
 * Run fn every intervalMs, the first time after a random part of it
 * @returns the function that stops it
 */
function every(intervalMs: number, fn: () => void): () => void {
    let interval: NodeJS.Timeout | undefined;
    const first = setTimeout(() => {
        fn();
        interval = setInterval(fn, intervalMs);
    }, Math.random() * intervalMs);
    return () => {
        clearTimeout(first);
        clearInterval(interval);
    };
}

const controller = new AbortController();
const players: Promise<void>[] = [];
for (const gameId of values.games.split(",").filter((id) => id !== "")) {
    const base = `http://127.0.0.1:${String(values.port)}/game/${gameId}`;
    for (let playerId = 0; playerId < Number(values.players); playerId++) {
        players.push(new FakePlayer(base, playerId, controller.signal).run());
    }
}

let elu = performance.eventLoopUtilization();
process.on("message", (message: { kind: string }) => {
    if (message.kind === "reset") {
        stats = noStats();
        elu = performance.eventLoopUtilization();
    }
    if (message.kind === "report") {
        const report: ClientReport = {
            kind: "clients",
            ...stats,
            utilization: performance.eventLoopUtilization(elu).utilization,
        };
        process.send?.(report);
        controller.abort();
        void Promise.allSettled(players).then(() => {
            process.disconnect();
        });
    }
});
