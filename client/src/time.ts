import type { Counter, DataConstruct, GameInfo } from "@skywar/common";
import { t } from "./i18n.ts";

/**
 * @returns when the server runs the tick that brings `currentTime` to `tick`, as a timestamp: `currentTime` is
 * the number of ticks already run, and the n-th one runs at `startTime + (n - 1) * tickDuration`. A counter
 * ending at tick `end` is done one tick before `startTime + end * tickDuration`.
 */
export function tickToMs(game: GameInfo, tick: number): number {
    return game.attributes.startTime + ticksToMs(game, tick - 1);
}

/**
 * @returns milliseconds until a construction or a research ends (negative when overdue)
 */
export function constructionTimeLeft(game: GameInfo, construction: { counter: Counter }, nowMs = Date.now()): number {
    return tickToMs(game, construction.counter.end) - nowMs;
}

/**
 * @returns milliseconds until the island gains (or loses) an inhabitant. Unlike a yard counter, its `end` is the
 * tick whose run finds the time elapsed, with `currentTime` not yet moved on: the run is at `startTime + end * tickDuration`.
 */
export function growthTimeLeft(game: GameInfo, growth: Counter, nowMs = Date.now()): number {
    return game.attributes.startTime + ticksToMs(game, growth.end) - nowMs;
}

/**
 * @returns how far a construction is, from 0 to 1, at this moment: between two ticks it moves on from the
 * progress the server sent, as the original's yard bar does every frame (archive/client/jeu/src/inter/pan/Yard.hx
 * update, `Game.getCounterInfo`). Waiting or paused, it stays where it is.
 */
export function constructionProgress(game: GameInfo, construct: DataConstruct, nowMs = Date.now()): number {
    if (!construct.started || construct.paused) return construct.progress;
    const { start, end } = construct.counter;
    if (end <= start) return construct.progress;
    // from the seconds left, as the time shown: it moves every second, not by the tick
    const left = constructionTimeLeft(game, construct, nowMs);
    return Math.min(1, Math.max(0, 1 - left / ticksToMs(game, end - start)));
}

/**
 * @returns the duration as "1h 2m 3s"; negative durations show as zero
 */
export function formatDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const seconds = total % 60;
    return t("time.long", { h: hours, m: minutes, s: seconds });
}

/**
 * @returns the duration as the map and the fleet panel show it: "33s", "04m 05s", "1h 02m 03s", leaving out
 * the leading units that are zero (archive/client/jeu/src/Cs.hx getTime)
 */
export function formatShortDuration(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total / 60) % 60;
    const pad = (n: number) => n.toString().padStart(2, "0");
    const parts = [t("time.seconds", { n: pad(total % 60) })];
    if (minutes > 0 || hours > 0) parts.unshift(t("time.minutes", { n: pad(minutes) }));
    if (hours > 0) parts.unshift(t("time.hours", { n: hours }));
    return parts.join(" ");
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
