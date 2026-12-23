import type { DataConstruct, GameInfo } from "@skywar/common";

/**
 * @returns milliseconds until the construction ends (negative when overdue)
 */
export function constructionTimeLeft(game: GameInfo, construction: DataConstruct, nowMs = Date.now()): number {
    const endMs = game.attributes.startTime + construction.counter.end * game.attributes.tickDuration * 1000;
    return endMs - nowMs;
}

/**
 * @returns the duration as "1h 2m 3s"; negative durations show as zero
 */
export function formatDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const seconds = total % 60;
    return `${hours}h ${minutes}m ${seconds}s`;
}
