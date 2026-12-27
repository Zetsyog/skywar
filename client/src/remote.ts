import {
    readApiDocument,
    type BuildRequest,
    type ChatMessage,
    type ChatWriteRequest,
    type DemolishRequest,
    type DestroyUnitsRequest,
    type DropRequest,
    type FightInfo,
    type GameStreamMessage,
    type JoinRequest,
    type SettleRequest,
    type Technology,
    type GameInfo,
    type IslandInfo,
    type TravelOptions,
    type TravelRequest,
    type YardCancelRequest,
    type YardSwapRequest,
} from "@skywar/common";

/**
 * @returns the game a page of the client plays, from its path: `/play/<gid>`; null for `/play/` alone, the dev game
 */
export function gameIdFromPath(pathname: string): number | null {
    const match = /^\/play\/(\d+)\/?$/.exec(pathname);
    return match ? Number(match[1]) : null;
}

/** The game this page plays, joined from the website; null for the dev game */
export const GAME_ID = gameIdFromPath(window.location.pathname);

const API_BASE = GAME_ID === null ? (import.meta.env.VITE_API_URL ?? "/api/game/0") : `/api/game/${GAME_ID.toString()}`;

/** Where the player id got when joining the dev game is kept */
const PLAYER_KEY = `skywar:player:${API_BASE}`;

/**
 * @returns the id of the player this browser joined the dev game as, if any. In a game of the website, the player
 * is the account logged in: the server knows it from the session.
 */
export function storedPlayerId(): number | null {
    if (GAME_ID !== null) return null;
    const raw = window.localStorage.getItem(PLAYER_KEY);
    const id = raw === null ? NaN : Number(raw);
    return Number.isInteger(id) && id >= 0 ? id : null;
}

/** Leave the game for a page of the website */
export function goToSite(path: string) {
    window.location.assign(path);
}

/** @returns the website's login, coming back to this game */
export function loginPath(): string {
    return `/login?return=${encodeURIComponent(window.location.pathname)}`;
}

/**
 * A game of the website refused the request for who makes it: logged out (401), to the login; not in the game
 * (403), to the home page
 */
function leaveIfRefused(status: number) {
    if (GAME_ID === null) return;
    if (status === 401) goToSite(loginPath());
    else if (status === 403) goToSite("/");
}

/** Forget the player, e.g. once their game is over */
export function forgetPlayer() {
    window.localStorage.removeItem(PLAYER_KEY);
}

async function request<T>(path: string, init: RequestInit = {}, base = API_BASE): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");
    // The dev game names its player; a game of the website takes the session's (the cookie goes with the request)
    const playerId = storedPlayerId();
    if (playerId !== null) headers.set("X-Player-Id", playerId.toString());
    const response = await fetch(base + path, { ...init, headers, credentials: "same-origin" });
    const body: unknown = await response.json().catch(() => null);
    leaveIfRefused(response.status);
    return readApiDocument(response, body) as T;
}

/** The game browser's routes for this game, on the website's API */
function browserRequest(action: "start" | "cancel" | "leave"): Promise<unknown> {
    if (GAME_ID === null) return Promise.reject(new Error("the dev game is not the game browser's"));
    return request<unknown>(`/${action}`, { method: "POST", body: "{}" }, `/api/games/${GAME_ID.toString()}`);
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
     * @param playerId whose view the stream carries in the dev game (EventSource cannot send the X-Player-Id
     * header); null for someone who has not joined it, and in a game of the website, where the cookie says who it is
     * @returns a function that stops listening
     */
    watchGame(playerId: number | null, watcher: GameWatcher): () => void {
        if (typeof EventSource === "undefined") return () => undefined;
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
     * Join the dev game; the new player id is kept for the next requests. Rejects with an ApiError if refused. A
     * game of the website is joined from its game browser.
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

    /** @returns whether someone is logged in to the website */
    async loggedIn(): Promise<boolean> {
        const response = await fetch("/api/me", { credentials: "same-origin" });
        return response.ok;
    },

    /** The creator starts the game with the players it has. Rejects with an ApiError if refused. */
    async startEarly(): Promise<void> {
        await browserRequest("start");
    },

    /** The creator cancels the game before it starts. Rejects with an ApiError if refused. */
    async cancelGame(): Promise<void> {
        await browserRequest("cancel");
    },

    /** Leave the game before it starts. Rejects with an ApiError if refused. */
    async leaveGame(): Promise<void> {
        await browserRequest("leave");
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

    /** @returns whether this game's chat messages can be reported: its players are accounts (not the dev game) */
    canReportChat(): boolean {
        return GAME_ID !== null;
    },

    /**
     * Report another player's chat message to the admins, with why. Rejects with an ApiError if refused (409: it
     * is reported already).
     */
    async reportChat(messageId: number, reason: string): Promise<void> {
        await request<unknown>(`/chat/${messageId.toString()}/report`, {
            method: "POST",
            body: JSON.stringify({ reason }),
        });
    },
};
