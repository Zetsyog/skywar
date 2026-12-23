import { useState, type CSSProperties, type DragEvent } from "react";
import {
    canBeDisabled,
    getTechnologyDef,
    researchTicks,
    TECHNOLOGY_TEXTS,
    technologyName,
    type ResearchInfo,
    type Technology,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { useGame } from "../gameContext.ts";
import { useClock } from "../hooks/useClock.ts";
import { ApiError, remote } from "../remote.ts";
import { constructionTimeLeft, formatDuration, ticksToMs } from "../time.ts";

/** Columns of the grid (archive Tec.hx CMAX); slot size and spacing in pixels, smaller than Tec.hx EC and MA so 5 rows fit */
export const COLUMNS = 8;
const SLOT = 64;
const GAP = 6;
/** How far the line goes past the end of a row, from the slot centre (Tec.hx `ral`) */
const TURN = SLOT / 2 + 10;

/**
 * @returns the cell of the slot at a place: rows alternate left to right and right to left (Tec.hx getPos)
 */
export function slotCell(index: number): { row: number; column: number } {
    const row = Math.floor(index / COLUMNS);
    const offset = index % COLUMNS;
    return { row, column: row % 2 === 0 ? offset : COLUMNS - 1 - offset };
}

/** @returns a function that sends an order, reports a refusal and refreshes the game */
function useOrder() {
    const { refreshGame, notify } = useGame();
    return (send: () => Promise<void>) => {
        send()
            .catch((err: unknown) => {
                notify(err instanceof ApiError ? err.message : "Cannot reach the server");
            })
            .finally(refreshGame);
    };
}

/** @returns how long the player would take to research a technology now, in milliseconds */
function useResearchTime() {
    const { gameInfo } = useGame();
    const { researchTicksPerTime, playerResources } = gameInfo.attributes;
    return (technology: Technology) =>
        ticksToMs(
            gameInfo,
            researchTicks(getTechnologyDef(technology)?.time ?? 0, researchTicksPerTime, playerResources.researchRate),
        );
}

/** @returns the tooltip of a slot: name, effect, research time if queued, story */
function hint(technology: Technology, timeMs?: number): string {
    const text = TECHNOLOGY_TEXTS[technology];
    const lines = [text.name, text.description];
    if (timeMs !== undefined) lines.push(formatDuration(timeMs));
    lines.push(text.story);
    return lines.join("\n");
}

function icon(technology: Technology): string {
    return asset(`technology/${technology}.jpg`);
}

/** The line joining the slots in order, behind them, with its turns past the ends of the rows */
function SlotLine({ count }: { count: number }) {
    if (count < 2) return null;
    const points: string[] = [];
    for (let index = 0; index < count; index++) {
        const { row, column } = slotCell(index);
        const x = column * (SLOT + GAP) + SLOT / 2;
        const y = row * (SLOT + GAP) + SLOT / 2;
        const point = (px: number) => points.push(`${px.toString()},${y.toString()}`);
        // turn past the ends of the rows: before the first slot of a row, after the last one
        const outside = column === 0 ? x - TURN : x + TURN;
        const offset = index % COLUMNS;
        if (index > 0 && offset === 0) point(outside);
        point(x);
        if (index < count - 1 && offset === COLUMNS - 1) point(outside);
    }
    return (
        <svg className="research-line" aria-hidden="true">
            <polyline points={points.join(" ")} />
        </svg>
    );
}

/** The head of the queue: its colours come back as it progresses, with the time left under it */
function CurrentResearch({ item }: { item: ResearchInfo }) {
    const { gameInfo } = useGame();
    const now = useClock();
    const left = constructionTimeLeft(gameInfo, item, now);
    const total = ticksToMs(gameInfo, item.counter.end - item.counter.start);
    const progress = total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : item.progress;
    return (
        <>
            <img
                className="research-progress"
                src={icon(item.technology)}
                alt=""
                style={{ "--progress": `${(progress * 360).toString()}deg` } as CSSProperties}
            />
            <span className="research-time">{formatDuration(left)}</span>
        </>
    );
}

/** A floppy disk with an arrow, for the preset buttons */
function PresetIcon({ load }: { load: boolean }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 3h13l3 3v6M3 3v18h9M7 3v5h8V3" />
            <path d={load ? "M22 18h-8m3-3-3 3 3 3" : "M14 18h8m-3-3 3 3-3 3"} />
        </svg>
    );
}

/**
 * The research screen: icons only. Researched technologies come first, then the queue, which is researched
 * in order; drag a queued technology to another place to reorder the queue.
 */
export function ResearchScreen() {
    const { gameInfo } = useGame();
    const order = useOrder();
    const researchTime = useResearchTime();
    const [dragged, setDragged] = useState<number | null>(null);
    const [target, setTarget] = useState<number | null>(null);
    const { technologies, disabledTechnologies, research } = gameInfo.attributes.playerResources;
    const { playerId, players } = gameInfo.attributes;
    const race = players.find((p) => p.id === playerId)?.race;
    const queue = research.map((r) => r.technology);
    const known = technologies.length;

    /** Move the queued technology at `from` to the place of the slot at `slot`: a known one means first */
    const moveTo = (from: number, slot: number) => {
        const to = Math.max(0, slot - known);
        if (from === to) return;
        const reordered = [...queue];
        const [moved] = reordered.splice(from, 1);
        if (moved === undefined) return;
        reordered.splice(to, 0, moved);
        order(() => remote.setResearchOrder(reordered));
    };

    const dropProps = (slot: number) => ({
        onDragOver: (event: DragEvent) => {
            if (dragged === null) return;
            event.preventDefault();
            setTarget(slot);
        },
        onDragLeave: () => {
            setTarget((current) => (current === slot ? null : current));
        },
        onDrop: (event: DragEvent) => {
            event.preventDefault();
            if (dragged !== null) moveTo(dragged, slot);
            setDragged(null);
            setTarget(null);
        },
    });

    const place = (slot: number): CSSProperties => {
        const { row, column } = slotCell(slot);
        return { gridRow: row + 1, gridColumn: column + 1 };
    };

    const className = (...names: (string | false)[]) => names.filter(Boolean).join(" ");

    return (
        <div id="research-screen" className={race}>
            <div
                className="research-grid"
                style={{ "--slot": `${SLOT.toString()}px`, "--gap": `${GAP.toString()}px` } as CSSProperties}
            >
                <SlotLine count={known + research.length} />
                {technologies.map((technology, slot) => {
                    const name = technologyName(technology);
                    const disabled = disabledTechnologies.includes(technology);
                    const props = {
                        className: className("research-slot", "known", target === slot && "target"),
                        style: place(slot),
                        title: hint(technology),
                        ...dropProps(slot),
                    };
                    const content = (
                        <>
                            <img src={icon(technology)} alt="" />
                            {disabled && (
                                <img className="research-disabled" src={asset("technology/disabled.png")} alt="" />
                            )}
                        </>
                    );
                    if (!canBeDisabled(technology)) {
                        return (
                            <div key={technology} role="img" aria-label={name} {...props}>
                                {content}
                            </div>
                        );
                    }
                    return (
                        <button
                            key={technology}
                            aria-label={`${disabled ? "Switch on" : "Switch off"} ${name}`}
                            onClick={() => {
                                order(() => remote.enableTechnology(technology, disabled));
                            }}
                            {...props}
                        >
                            {content}
                        </button>
                    );
                })}
                {research.map((item, index) => {
                    const slot = known + index;
                    const first = index === 0;
                    const timeMs = first ? constructionTimeLeft(gameInfo, item) : researchTime(item.technology);
                    return (
                        <div
                            key={item.technology}
                            role="img"
                            aria-label={technologyName(item.technology)}
                            draggable
                            className={className(
                                "research-slot",
                                "queued",
                                first && "current",
                                dragged === index && "dragged",
                                target === slot && "target",
                            )}
                            style={place(slot)}
                            title={hint(item.technology, timeMs)}
                            onDragStart={() => {
                                setDragged(index);
                            }}
                            onDragEnd={() => {
                                setDragged(null);
                                setTarget(null);
                            }}
                            {...dropProps(slot)}
                        >
                            <img src={icon(item.technology)} alt="" />
                            {first && <CurrentResearch item={item} />}
                        </div>
                    );
                })}
                {/* TODO: save the queue as a preset, and load one (the server keeps them: remote.saveResearchModels) */}
                <div className="research-presets">
                    <button aria-label="Save preset" title="Save preset (to do)" disabled>
                        <PresetIcon load={false} />
                    </button>
                    <button aria-label="Load preset" title="Load preset (to do)" disabled>
                        <PresetIcon load />
                    </button>
                </div>
            </div>
        </div>
    );
}
