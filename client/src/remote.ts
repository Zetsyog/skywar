import type {
    BuildRequest,
    DemolishRequest,
    GameInfo,
    IslandInfo,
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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");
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

export const remote = {
    getGameInfo(signal?: AbortSignal): Promise<GameInfo> {
        return request<GameInfo>("", { signal: signal ?? null });
    },

    getIslandInfo(id: number, signal?: AbortSignal): Promise<IslandInfo> {
        return request<IslandInfo>(`/island/${id}`, { signal: signal ?? null });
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
};
