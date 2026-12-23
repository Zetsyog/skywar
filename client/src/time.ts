import type { Counter, DataConstruct, GameInfo } from "@skywar/common";

/**
 * @returns milliseconds until a construction or a research ends (negative when overdue)
 */
export function constructionTimeLeft(game: GameInfo, construction: { counter: Counter }, nowMs = Date.now()): number {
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

/**
 * @returns the duration of a number of ticks, in milliseconds
 */
export function ticksToMs(game: GameInfo, ticks: number): number {
    return ticks * game.attributes.tickDuration * 1000;
}

/**
 * @returns milliseconds until the whole yard is done: what is left of the item being built, then every other
 * item one after the other, as the yard builds them (archive/client/jeu/src/inter/pan/Yard.hx totalTime)
 */
export function yardTotalTime(game: GameInfo, yard: readonly DataConstruct[], nowMs = Date.now()): number {
    return yard.reduce((total, construct, index) => {
        if (index === 0 && construct.started) return total + Math.max(0, constructionTimeLeft(game, construct, nowMs));
        const ticks = construct.started
            ? construct.counter.end - game.attributes.currentTime
            : construct.counter.end - construct.counter.start;
        return total + ticksToMs(game, Math.max(0, ticks));
    }, 0);
}

/**
 * @returns how far the current cycle has run, from 0 to 1, and the milliseconds until the next one. Cycles
 * start on the ticks that are multiples of `cycleTicks`, tick 0 being at `startTime`
 * (archive/client/jeu/src/Game.hx getCounterInfo, on the cycle counter `_maj`)
 */
export function cycleProgress(game: GameInfo, nowMs = Date.now()): { fraction: number; msLeft: number } {
    const cycleMs = ticksToMs(game, game.attributes.cycleTicks);
    if (cycleMs <= 0) return { fraction: 0, msLeft: 0 };
    const elapsed = Math.max(0, nowMs - game.attributes.startTime) % cycleMs;
    return { fraction: elapsed / cycleMs, msLeft: cycleMs - elapsed };
}
