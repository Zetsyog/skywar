import { useState, type CSSProperties, type DragEvent, type HTMLAttributes, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@skywar/common";
import {
    canBeDisabled,
    getTechnologyDef,
    researchTicks,
    technologyText,
    technologyName,
    type Race,
    type ResearchInfo,
    type Technology,
} from "@skywar/common";
import { asset } from "../assets.ts";
import { useStageSize } from "../frameFit.ts";
import { useGame } from "../gameContext.ts";
import { useHint } from "../hint.ts";
import { useClock } from "../hooks/useClock.ts";
import { remote } from "../remote.ts";
import {
    isProfileName,
    MAX_PROFILE_NAME,
    MAX_PROFILES,
    profilesOf,
    queueFromProfile,
    type ResearchProfile,
} from "../researchProfiles.ts";
import { constructionTimeLeft, formatDuration, ticksToMs } from "../time.ts";

/** Columns of the grid (archive Tec.hx CMAX); slot size and spacing in pixels, smaller than Tec.hx EC and MA so 5 rows fit */
export const COLUMNS = 8;
/** Tec.hx EC and MA: 76 px slots, 8 px apart */
const SLOT = 76;
const GAP = 8;
/**
 * How far the line goes past the end of a row, from the slot centre (Tec.hx `ral`): EC / 2 + 10, and 10 more as
 * the grid's centre, MX, is past 90
 */
const TURN = SLOT / 2 + 20;

/**
 * @returns the cell of the slot at a place: rows alternate left to right and right to left (Tec.hx getPos)
 */
export function slotCell(index: number, columns = COLUMNS): { row: number; column: number } {
    const row = Math.floor(index / columns);
    const offset = index % columns;
    return { row, column: row % 2 === 0 ? offset : columns - 1 - offset };
}

/** Where a dragged technology goes: before the slot, or after it, in the order of research */
interface Insertion {
    slot: number;
    after: boolean;
}

/**
 * @returns where a technology dropped at a point of the grid goes, in the grid's own pixels: the half of the slot
 * nearer the start of the order is before it. It is never before the queue, which starts after the `known` slots.
 */
export function insertionAt(x: number, y: number, known: number, count: number, columns = COLUMNS): Insertion {
    const pitch = SLOT + GAP;
    const cell = (position: number, cells: number) =>
        Math.min(cells - 1, Math.max(0, Math.floor((position + GAP / 2) / pitch)));
    const row = cell(y, Math.ceil(count / columns));
    const column = cell(x, columns);
    const forward = row % 2 === 0;
    const slot = row * columns + (forward ? column : columns - 1 - column);
    if (slot < known) return { slot: known, after: false };
    if (slot >= count) return { slot: count - 1, after: true };
    const middle = column * pitch + SLOT / 2;
    return { slot, after: forward ? x > middle : x < middle };
}

/** How far the slots of a row move away from the insertion bar, on each side of it */
const PART = 6;
const BAR_WIDTH = 4;

/** @returns how far a slot moves sideways to make room for the insertion bar: only those of its row do */
function partOffset(slot: number, insertion: Insertion | null, columns: number): number {
    if (insertion === null) return 0;
    const { row } = slotCell(slot, columns);
    if (row !== slotCell(insertion.slot, columns).row) return 0;
    const later = insertion.after ? slot > insertion.slot : slot >= insertion.slot;
    return later === (row % 2 === 0) ? PART : -PART;
}

/** The bar in the gap where the dragged technology goes */
function InsertionBar({ insertion, columns }: { insertion: Insertion; columns: number }) {
    const { row, column } = slotCell(insertion.slot, columns);
    const rightSide = insertion.after === (row % 2 === 0);
    const x = column * (SLOT + GAP) + (rightSide ? SLOT + GAP / 2 : -GAP / 2);
    return (
        <div
            className="research-insert"
            aria-hidden="true"
            style={{ left: x - BAR_WIDTH / 2, top: row * (SLOT + GAP), width: BAR_WIDTH }}
        />
    );
}

/** On a phone, the columns that fit the window (with 8 px on each side), down to 3 */
export function phoneColumns(width: number): number {
    return Math.min(COLUMNS, Math.max(3, Math.floor((width - 16 + GAP) / (SLOT + GAP))));
}

/** @returns a function that sends an order, reports a refusal and refreshes the game */
function useOrder() {
    const { refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    return (send: () => Promise<void>) => {
        send()
            .catch((err: unknown) => {
                notify(err instanceof ApiError ? err.message : t("error.unreachable"));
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

/** Width of a technology's hint, in pixels (Tec.hx setSlotHelp) */
const HINT_WIDTH = 250;

/** The hint of a slot: name, effect, research time if queued, story (archive/client/jeu/src/inter/mod/Tec.hx setSlotHelp) */
function TechnologyHint({ technology, timeMs }: { technology: Technology; timeMs?: number }) {
    const text = technologyText(technology);
    return (
        <>
            <strong className="hint-technology">{text.name}</strong>
            <span className="hint-desc">
                <b>{text.description}</b>
            </span>
            {timeMs !== undefined && (
                <span className="hint-desc">
                    <i>{formatDuration(timeMs)}</i>
                </span>
            )}
            <span className="hint-desc">{text.story}</span>
        </>
    );
}

/**
 * A slot of the grid, as a button when it does something, with the technology's hint
 */
function Slot({
    technology,
    timeMs,
    onClick,
    children,
    ...props
}: HTMLAttributes<HTMLElement> & { technology: Technology; timeMs?: number; children: ReactNode }) {
    const hint = useHint(<TechnologyHint technology={technology} timeMs={timeMs} />, { widthPx: HINT_WIDTH });
    if (onClick) {
        return (
            <button {...props} {...hint} onClick={onClick}>
                {children}
            </button>
        );
    }
    return (
        <div role="img" {...props} {...hint}>
            {children}
        </div>
    );
}

/** A preset button, with its hint (Tec.hx initInter: SAVE_TECHNO, LOAD_TECHNO, TOO_MANY_SAVE_TECHNO) */
function PresetButton({ load, disabled, onClick }: { load: boolean; disabled: boolean; onClick: () => void }) {
    const { t } = useTranslation("client");
    const label = load ? t("research.loadPreset") : t("research.savePreset");
    let text = load ? t("research.loadHint") : t("research.saveHint");
    if (disabled && !load) text = t("research.tooManyPresets");
    const hint = useHint(text);
    return (
        <button
            aria-label={label}
            aria-disabled={disabled}
            className={disabled ? "off" : undefined}
            {...hint}
            onClick={disabled ? undefined : onClick}
        >
            <PresetIcon load={load} />
        </button>
    );
}

/** A panel over the research screen, as the message box, with a cross to close it (Tec.hx mcTecNewModel, mcTecBuildPanel) */
function PresetPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
    const { t } = useTranslation("client");
    return (
        <div className="msg-box-layer">
            <div className="msg-box preset-panel" role="dialog" aria-label={title}>
                <h2>{title}</h2>
                <button className="preset-close" aria-label={t("common.close")} onClick={onClose}>
                    ×
                </button>
                {children}
            </div>
        </div>
    );
}

/** Name the current order and save it (Tec.hx loadNewModelPanel, saveModel) */
function SavePanel({ onSave, onClose }: { onSave: (name: string) => void; onClose: () => void }) {
    const [name, setName] = useState("");
    const { t } = useTranslation("client");
    return (
        <PresetPanel title={t("research.saveTitle")} onClose={onClose}>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    if (isProfileName(name)) onSave(name);
                }}
            >
                <input
                    aria-label={t("research.name")}
                    autoFocus
                    maxLength={MAX_PROFILE_NAME}
                    value={name}
                    onChange={(e) => {
                        setName(e.target.value);
                    }}
                />
                <button type="submit" disabled={!isProfileName(name)}>
                    {t("research.save")}
                </button>
            </form>
        </PresetPanel>
    );
}

/** The saved orders of the race: a click loads one, its cross deletes it (Tec.hx loadBuildPanel) */
function LoadPanel({
    profiles,
    onLoad,
    onDelete,
    onClose,
}: {
    profiles: readonly ResearchProfile[];
    onLoad: (profile: ResearchProfile) => void;
    onDelete: (profile: ResearchProfile) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation("client");
    return (
        <PresetPanel title={t("research.loadTitle")} onClose={onClose}>
            <ul className="preset-list">
                {profiles.map((profile) => (
                    <li key={profile.name}>
                        <button
                            className="preset-name"
                            onClick={() => {
                                onLoad(profile);
                            }}
                        >
                            {profile.name}
                        </button>
                        <button
                            className="preset-delete"
                            aria-label={t("research.delete", { name: profile.name })}
                            onClick={() => {
                                onDelete(profile);
                            }}
                        >
                            ×
                        </button>
                    </li>
                ))}
            </ul>
        </PresetPanel>
    );
}

/** The save and load buttons, and their panels; the profiles are kept in the account (or the browser), per race */
function ResearchPresets({
    race,
    known,
    queue,
    onLoad,
}: {
    race: Race;
    known: readonly Technology[];
    queue: readonly Technology[];
    onLoad: (queue: Technology[]) => void;
}) {
    const { researchProfiles, saveResearchProfile, deleteResearchProfile } = useGame();
    const profiles = profilesOf(researchProfiles, race);
    const [panel, setPanel] = useState<"save" | "load" | null>(null);
    const close = () => {
        setPanel(null);
    };
    return (
        <>
            <div className="research-presets">
                <PresetButton
                    load={false}
                    disabled={profiles.length >= MAX_PROFILES}
                    onClick={() => {
                        setPanel("save");
                    }}
                />
                <PresetButton
                    load
                    disabled={profiles.length === 0}
                    onClick={() => {
                        setPanel("load");
                    }}
                />
            </div>
            {panel === "save" && (
                <SavePanel
                    onClose={close}
                    onSave={(name) => {
                        saveResearchProfile(race, name, [...known, ...queue]);
                        close();
                    }}
                />
            )}
            {panel === "load" && (
                <LoadPanel
                    profiles={profiles}
                    onClose={close}
                    onLoad={(profile) => {
                        close();
                        onLoad(queueFromProfile(profile, queue));
                    }}
                    onDelete={(profile) => {
                        deleteResearchProfile(race, profile.name);
                        if (profiles.length <= 1) close();
                    }}
                />
            )}
        </>
    );
}

function icon(technology: Technology): string {
    return asset(`technology/${technology}.jpg`);
}

/** The line joining the slots in order, behind them, with its turns past the ends of the rows */
function SlotLine({ count, columns }: { count: number; columns: number }) {
    if (count < 2) return null;
    const points: string[] = [];
    for (let index = 0; index < count; index++) {
        const { row, column } = slotCell(index, columns);
        const x = column * (SLOT + GAP) + SLOT / 2;
        const y = row * (SLOT + GAP) + SLOT / 2;
        const point = (px: number) => points.push(`${px.toString()},${y.toString()}`);
        // turn past the ends of the rows: before the first slot of a row, after the last one
        const outside = column === 0 ? x - TURN : x + TURN;
        const offset = index % columns;
        if (index > 0 && offset === 0) point(outside);
        point(x);
        if (index < count - 1 && offset === columns - 1) point(outside);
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

/**
 * On a phone, the hint and the drag of the slots are replaced by a card under the grid: the technology tapped, what it
 * does, and the buttons for what the pointer does in the frame (move it in the queue, switch it on or off)
 */
function ResearchCard({
    technology,
    timeMs,
    queueIndex,
    queueLength,
    switchLabel,
    onSwitch,
    onMove,
    onClose,
}: {
    technology: Technology;
    timeMs?: number;
    /** Its place in the queue, when it is queued */
    queueIndex: number;
    queueLength: number;
    /** What the switch does, when the technology can be switched */
    switchLabel?: string;
    onSwitch: () => void;
    onMove: (step: number) => void;
    onClose: () => void;
}) {
    const { t } = useTranslation("client");
    const queued = queueIndex >= 0;
    return (
        <section className="research-card" aria-label={technologyText(technology).name}>
            <button className="research-card-close" aria-label={t("research.close")} onClick={onClose}>
                ×
            </button>
            <TechnologyHint technology={technology} timeMs={timeMs} />
            <div className="research-card-actions">
                {queued && (
                    <>
                        <button
                            disabled={queueIndex === 0}
                            onClick={() => {
                                onMove(-1);
                            }}
                        >
                            {t("research.earlier")}
                        </button>
                        <button
                            disabled={queueIndex === queueLength - 1}
                            onClick={() => {
                                onMove(1);
                            }}
                        >
                            {t("research.later")}
                        </button>
                    </>
                )}
                {switchLabel && <button onClick={onSwitch}>{switchLabel}</button>}
            </div>
        </section>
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
    const { t } = useTranslation("client");
    const order = useOrder();
    const researchTime = useResearchTime();
    // The technology and not its place, which changes when a research finishes during the drag
    const [dragged, setDragged] = useState<Technology | null>(null);
    const [target, setTarget] = useState<Insertion | null>(null);
    // On a phone: the technology whose card is open
    const [picked, setPicked] = useState<Technology | null>(null);
    const stage = useStageSize();
    const columns = stage.phone ? phoneColumns(stage.width) : COLUMNS;
    const { technologies, disabledTechnologies, research } = gameInfo.attributes.playerResources;
    const { playerId, players } = gameInfo.attributes;
    const race = players.find((p) => p.id === playerId)?.race;
    const queue = research.map((r) => r.technology);
    const known = technologies.length;
    /** The place in the queue of the technology dragged; -1 without one, or once it is researched */
    const from = dragged === null ? -1 : queue.indexOf(dragged);

    /** Move the queued technology at `index` to the place `to` of the queue */
    const moveTo = (index: number, to: number) => {
        if (index === to) return;
        const reordered = [...queue];
        const [moved] = reordered.splice(index, 1);
        if (moved === undefined) return;
        reordered.splice(to, 0, moved);
        order(() => remote.setResearchOrder(reordered));
    };

    /**
     * Where the technology dragged goes if dropped now. It is read from the cells and not from the slots, which move
     * away from the bar.
     */
    const dropPlace = (event: DragEvent<HTMLElement>) => {
        const grid = event.currentTarget;
        const rect = grid.getBoundingClientRect();
        // the frame is scaled to the window
        const scale = rect.width / grid.offsetWidth || 1;
        const insertion = insertionAt(
            (event.clientX - rect.left) / scale,
            (event.clientY - rect.top) / scale,
            known,
            known + queue.length,
            columns,
        );
        const gap = insertion.slot - known + (insertion.after ? 1 : 0);
        return { insertion, to: gap > from ? gap - 1 : gap };
    };

    /** For dragenter too: Chrome refuses a drop that comes between it and the next dragover, as a slot moves away */
    const dragOver = (event: DragEvent<HTMLElement>) => {
        if (from < 0) return;
        event.preventDefault();
        const { insertion, to } = dropPlace(event);
        // no bar where the drop changes nothing
        const next = to === from ? null : insertion;
        setTarget((current) => (current?.slot === next?.slot && current?.after === next?.after ? current : next));
    };

    const dropProps = {
        onDragEnter: dragOver,
        onDragOver: dragOver,
        onDragLeave: (event: DragEvent<HTMLElement>) => {
            if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
            setTarget(null);
        },
        onDrop: (event: DragEvent<HTMLElement>) => {
            event.preventDefault();
            if (from >= 0) moveTo(from, dropPlace(event).to);
            setDragged(null);
            setTarget(null);
        },
    };

    const bar = from >= 0 ? target : null;
    const place = (slot: number): CSSProperties => {
        const { row, column } = slotCell(slot, columns);
        return { gridRow: row + 1, gridColumn: column + 1, left: partOffset(slot, bar, columns) };
    };

    /** The card of the technology tapped, on a phone */
    function pickedCard() {
        if (picked === null) return null;
        const queueIndex = queue.indexOf(picked);
        const disabled = disabledTechnologies.includes(picked);
        const name = technologyName(picked);
        const item = research[queueIndex];
        return (
            <ResearchCard
                technology={picked}
                timeMs={
                    item ? (queueIndex === 0 ? constructionTimeLeft(gameInfo, item) : researchTime(picked)) : undefined
                }
                queueIndex={queueIndex}
                queueLength={queue.length}
                switchLabel={
                    canBeDisabled(picked) && queueIndex < 0
                        ? t(disabled ? "research.switchOn" : "research.switchOff", { name })
                        : undefined
                }
                onSwitch={() => {
                    order(() => remote.enableTechnology(picked, disabled));
                }}
                onMove={(step) => {
                    moveTo(queueIndex, queueIndex + step);
                }}
                onClose={() => {
                    setPicked(null);
                }}
            />
        );
    }

    const className = (...names: (string | false)[]) => names.filter(Boolean).join(" ");

    return (
        <div id="research-screen" className={`screen ${race}`}>
            <div
                className="research-grid"
                style={
                    {
                        "--slot": `${SLOT.toString()}px`,
                        "--gap": `${GAP.toString()}px`,
                        "--columns": columns,
                    } as CSSProperties
                }
                {...dropProps}
            >
                <SlotLine count={known + research.length} columns={columns} />
                {bar && <InsertionBar insertion={bar} columns={columns} />}
                {technologies.map((technology, slot) => {
                    const name = technologyName(technology);
                    const disabled = disabledTechnologies.includes(technology);
                    const switchable = canBeDisabled(technology);
                    return (
                        <Slot
                            key={technology}
                            technology={technology}
                            className={className("research-slot", "known", picked === technology && "picked")}
                            style={place(slot)}
                            aria-label={
                                switchable ? t(disabled ? "research.switchOn" : "research.switchOff", { name }) : name
                            }
                            onClick={
                                stage.phone
                                    ? () => {
                                          setPicked(technology);
                                      }
                                    : switchable
                                      ? () => {
                                            order(() => remote.enableTechnology(technology, disabled));
                                        }
                                      : undefined
                            }
                        >
                            <img src={icon(technology)} alt="" />
                            {disabled && (
                                <img className="research-disabled" src={asset("technology/disabled.png")} alt="" />
                            )}
                        </Slot>
                    );
                })}
                {research.map((item, index) => {
                    const slot = known + index;
                    const first = index === 0;
                    const timeMs = first ? constructionTimeLeft(gameInfo, item) : researchTime(item.technology);
                    return (
                        <Slot
                            key={item.technology}
                            technology={item.technology}
                            timeMs={timeMs}
                            aria-label={technologyName(item.technology)}
                            onClick={
                                stage.phone
                                    ? () => {
                                          setPicked(item.technology);
                                      }
                                    : undefined
                            }
                            draggable={!stage.phone}
                            className={className(
                                "research-slot",
                                "queued",
                                first && "current",
                                dragged === item.technology && "dragged",
                                picked === item.technology && "picked",
                            )}
                            style={place(slot)}
                            onDragStart={() => {
                                setDragged(item.technology);
                            }}
                            onDragEnd={() => {
                                setDragged(null);
                                setTarget(null);
                            }}
                        >
                            <img src={icon(item.technology)} alt="" />
                            {first && <CurrentResearch item={item} />}
                        </Slot>
                    );
                })}
            </div>
            {stage.phone && pickedCard()}
            {race && (
                <ResearchPresets
                    race={race}
                    known={technologies}
                    queue={queue}
                    onLoad={(reordered) => {
                        order(() => remote.setResearchOrder(reordered));
                    }}
                />
            )}
        </div>
    );
}
