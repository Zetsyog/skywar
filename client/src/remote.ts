import type {
    BuildRequest,
    ChatMessage,
    ChatWriteRequest,
    DemolishRequest,
    DestroyUnitsRequest,
    DropRequest,
    FightInfo,
    GameStreamMessage,
    JoinRequest,
    ResearchModelInfo,
    SettleRequest,
    Technology,
    GameInfo,
    IslandInfo,
    TravelOptions,
    TravelRequest,
    YardCancelRequest,
    YardSwapRequest,
} from "@skywar/common";

const API_BASE = import.meta.env.VITE_API_URL ?? "/api/game/0";

/**
 * Error returned by the server as a JSON:API error document
 */
export class ApiError extends Error {
    readonly status: number;
    readonly title: string;

    constructor(status: number, title: string, detail: string) {
        super(detail);
        this.status = status;
        this.title = title;
    }
}

interface ErrorDocument {
    errors?: { status?: string; title?: string; detail?: string }[];
}

/** Where the player id got when joining is kept, per game */
const PLAYER_KEY = `skywar:player:${API_BASE}`;

/**
 * @returns the id of the player this browser joined the game as, if any
 */
export function storedPlayerId(): number | null {
    const raw = window.localStorage.getItem(PLAYER_KEY);
    const id = raw === null ? NaN : Number(raw);
    return Number.isInteger(id) && id >= 0 ? id : null;
}

/** Forget the player, e.g. once their game is over */
export function forgetPlayer() {
    window.localStorage.removeItem(PLAYER_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");
    // TODO(audit-2.1): a real session instead of a player id the browser picks
    const playerId = storedPlayerId();
    if (playerId !== null) headers.set("X-Player-Id", playerId.toString());
    const response = await fetch(API_BASE + path, { ...init, headers });
    const body: unknown = await response.json().catch(() => null);
    const errors = (body as ErrorDocument | null)?.errors;
    if (!response.ok || errors?.length) {
        const first = errors?.[0];
        throw new ApiError(
            response.status,
            first?.title ?? response.statusText,
            first?.detail ?? `Request failed with status ${response.status}`,
        );
    }
    return (body as { data: T }).data;
}

/** What the game's event stream reports */
export interface GameWatcher {
    /** The stream is open (again) */
    onOpen: () => void;
    /** The game changed: the message carries the player's view of it */
    onUpdate: (message: GameStreamMessage) => void;
    /** The stream is lost; the browser tries again on its own */
    onError: () => void;
}

export const remote = {
    /**
     * Listen to the game's server-sent events.
     * @param playerId whose view the stream carries (EventSource cannot send the X-Player-Id header); null for
     * someone who has not joined
     * @returns a function that stops listening
     */
    watchGame(playerId: number | null, watcher: GameWatcher): () => void {
        if (typeof EventSource === "undefined") return () => undefined;
        // TODO(audit-2.1): a real session instead of a player id the browser picks
        const query = playerId === null ? "" : `?player=${playerId.toString()}`;
        const source = new EventSource(`${API_BASE}/events${query}`);
        source.onopen = watcher.onOpen;
        source.onmessage = (event: MessageEvent<string>) => {
            watcher.onUpdate(JSON.parse(event.data) as GameStreamMessage);
        };
        source.onerror = watcher.onError;
        return () => {
            source.close();
        };
    },

    getGameInfo(signal?: AbortSignal): Promise<GameInfo> {
        return request<GameInfo>("", { signal: signal ?? null });
    },

    getIslandInfo(id: number, signal?: AbortSignal): Promise<IslandInfo> {
        return request<IslandInfo>(`/island/${id}`, { signal: signal ?? null });
    },

    /**
     * The history of a fight the player took part in
     */
    getFight(id: number, signal?: AbortSignal): Promise<FightInfo> {
        return request<FightInfo>(`/fight/${id.toString()}`, { signal: signal ?? null });
    },

    /**
     * Join the game; the new player id is kept for the next requests. Rejects with an ApiError if refused.
     */
    async join(order: JoinRequest): Promise<number> {
        const player = await request<{ attributes: { playerId: number } }>("/join", {
            method: "POST",
            body: JSON.stringify(order),
        });
        window.localStorage.setItem(PLAYER_KEY, player.attributes.playerId.toString());
        return player.attributes.playerId;
    },

    /**
     * Take a start island, with the townhall on a tile. Rejects with an ApiError if refused.
     */
    async settle(order: SettleRequest): Promise<void> {
        await request<unknown>("/settle", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Leave the game. Rejects with an ApiError if refused.
     */
    async giveUp(): Promise<void> {
        await request<unknown>("/giveup", { method: "POST" });
    },

    /**
     * Queue a building or a ship. Rejects with an ApiError if the order is refused.
     */
    async sendBuild(order: BuildRequest): Promise<void> {
        await request<unknown>("/build", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Cancel a yard item, or with `group` its stack of queued ships. Rejects with an ApiError if refused.
     */
    async cancelProduction(order: YardCancelRequest): Promise<void> {
        await request<unknown>("/yard/cancel", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Move a yard item to another place. Rejects with an ApiError if refused.
     */
    async swapProduction(order: YardSwapRequest): Promise<void> {
        await request<unknown>("/yard/swap", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Demolish the building on a tile. Rejects with an ApiError if refused.
     */
    async demolish(order: DemolishRequest): Promise<void> {
        await request<unknown>("/destroy", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Send units to another island. Rejects with an ApiError if refused.
     */
    async startTravel(order: TravelRequest): Promise<void> {
        await request<unknown>("/travel", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Change what a fleet in flight does when it arrives. Rejects with an ApiError if refused.
     */
    async modifyTravel(travelId: number, options: TravelOptions): Promise<void> {
        await request<unknown>(`/travel/${travelId.toString()}`, { method: "PATCH", body: JSON.stringify(options) });
    },

    /**
     * Call a fleet back. Rejects with an ApiError if refused.
     */
    async cancelTravel(travelId: number): Promise<void> {
        await request<unknown>(`/travel/${travelId.toString()}`, { method: "DELETE" });
    },

    /**
     * Land colonists on the free island where they stand. Rejects with an ApiError if refused.
     */
    async dropColonists(order: DropRequest): Promise<void> {
        await request<unknown>("/drop", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * Replace the research queue, first researched first. Rejects with an ApiError if refused.
     */
    async setResearchOrder(list: Technology[]): Promise<void> {
        await request<unknown>("/research", { method: "PUT", body: JSON.stringify({ list }) });
    },

    /**
     * Swap two places of the research queue. Rejects with an ApiError if refused.
     */
    async swapResearch(a: number, b: number): Promise<void> {
        await request<unknown>("/research/swap", { method: "POST", body: JSON.stringify({ a, b }) });
    },

    /**
     * Switch a researched technology on or off. Rejects with an ApiError if refused.
     */
    async enableTechnology(technology: Technology, enabled: boolean): Promise<void> {
        await request<unknown>("/technology", { method: "POST", body: JSON.stringify({ technology, enabled }) });
    },

    /**
     * Replace the saved research orders. Rejects with an ApiError if refused.
     */
    async saveResearchModels(models: ResearchModelInfo[]): Promise<void> {
        await request<unknown>("/research/models", { method: "PUT", body: JSON.stringify({ models }) });
    },

    /**
     * Scrap units. Rejects with an ApiError if refused.
     */
    async destroyUnits(order: DestroyUnitsRequest): Promise<void> {
        await request<unknown>("/units/destroy", { method: "POST", body: JSON.stringify(order) });
    },

    /**
     * @returns the chat messages the player can read, oldest first: only those after `since` when given
     */
    getChat(since?: number, signal?: AbortSignal): Promise<ChatMessage[]> {
        const query = since === undefined ? "" : `?since=${since.toString()}`;
        return request<ChatMessage[]>(`/chat${query}`, { signal: signal ?? null });
    },

    /**
     * Write in the chat, to the players of the channel. Rejects with an ApiError if refused.
     */
    async writeChat(order: ChatWriteRequest): Promise<void> {
        await request<unknown>("/chat", { method: "POST", body: JSON.stringify(order) });
    },
};
