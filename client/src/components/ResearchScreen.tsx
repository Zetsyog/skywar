import { useState } from "react";
import {
    canBeDisabled,
    getTechnologyDef,
    MAX_PLAYER_NAME,
    MAX_RESEARCH_MODELS,
    researchTicks,
    TECHNOLOGIES,
    TECHNOLOGY_TEXTS,
    technologyName,
    type Race,
    type ResearchModelInfo,
    type Technology,
} from "@skywar/common";
import { useGame } from "../gameContext.ts";
import { ApiError, remote } from "../remote.ts";
import { constructionTimeLeft, formatDuration, ticksToMs } from "../time.ts";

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

function TechnologyLabel({ technology }: { technology: Technology }) {
    const text = TECHNOLOGY_TEXTS[technology];
    return (
        <span className="technology-label" title={text.story}>
            <strong>{text.name}</strong> <span className="technology-description">{text.description}</span>
        </span>
    );
}

/** The research queue: the first one progresses; reorder by dragging or with the arrows */
function ResearchQueue() {
    const { gameInfo } = useGame();
    const order = useOrder();
    const researchTime = useResearchTime();
    const [dragged, setDragged] = useState<number | null>(null);
    const { research } = gameInfo.attributes.playerResources;
    const list = research.map((r) => r.technology);

    const moveTo = (from: number, to: number) => {
        if (from === to) return;
        const reordered = [...list];
        const [moved] = reordered.splice(from, 1);
        if (moved === undefined) return;
        reordered.splice(to, 0, moved);
        order(() => remote.setResearchOrder(reordered));
    };

    if (research.length === 0) return <p className="empty">Nothing is being researched.</p>;
    return (
        <ol className="research-queue">
            {research.map((item, index) => (
                <li
                    key={item.technology}
                    draggable
                    className={dragged === index ? "dragged" : ""}
                    onDragStart={() => {
                        setDragged(index);
                    }}
                    onDragEnd={() => {
                        setDragged(null);
                    }}
                    onDragOver={(event) => {
                        event.preventDefault();
                    }}
                    onDrop={(event) => {
                        event.preventDefault();
                        if (dragged !== null) moveTo(dragged, index);
                        setDragged(null);
                    }}
                >
                    <TechnologyLabel technology={item.technology} />
                    <span className="research-time">
                        {index === 0
                            ? `${Math.floor(item.progress * 100).toString()}%, ${formatDuration(constructionTimeLeft(gameInfo, item))} left`
                            : formatDuration(researchTime(item.technology))}
                    </span>
                    <button
                        aria-label={`Move ${technologyName(item.technology)} up`}
                        disabled={index === 0}
                        onClick={() => {
                            order(() => remote.swapResearch(index - 1, index));
                        }}
                    >
                        ▲
                    </button>
                    <button
                        aria-label={`Move ${technologyName(item.technology)} down`}
                        disabled={index === research.length - 1}
                        onClick={() => {
                            order(() => remote.swapResearch(index, index + 1));
                        }}
                    >
                        ▼
                    </button>
                    <button
                        aria-label={`Remove ${technologyName(item.technology)}`}
                        onClick={() => {
                            order(() => remote.setResearchOrder(list.filter((t) => t !== item.technology)));
                        }}
                    >
                        ✕
                    </button>
                </li>
            ))}
        </ol>
    );
}

/** The technologies of the player's race that are neither known nor queued */
function AvailableTechnologies({ race }: { race: Race }) {
    const { gameInfo } = useGame();
    const order = useOrder();
    const researchTime = useResearchTime();
    const { technologies, research } = gameInfo.attributes.playerResources;
    const list = research.map((r) => r.technology);
    const available = TECHNOLOGIES.filter(
        (def) => def.race === race && !technologies.includes(def.type) && !list.includes(def.type),
    ).sort((a, b) => a.time - b.time);
    if (available.length === 0) return <p className="empty">There is nothing left to research.</p>;
    return (
        <ul className="available-technologies">
            {available.map((def) => (
                <li key={def.type}>
                    <TechnologyLabel technology={def.type} />
                    <span className="research-time">{formatDuration(researchTime(def.type))}</span>
                    <button
                        aria-label={`Research ${technologyName(def.type)}`}
                        onClick={() => {
                            order(() => remote.setResearchOrder([...list, def.type]));
                        }}
                    >
                        Research
                    </button>
                </li>
            ))}
        </ul>
    );
}

/** Researched technologies; those that can be switched off have a switch */
function KnownTechnologies() {
    const { gameInfo } = useGame();
    const order = useOrder();
    const { technologies, disabledTechnologies } = gameInfo.attributes.playerResources;
    if (technologies.length === 0) return <p className="empty">You have not researched anything yet.</p>;
    return (
        <ul className="known-technologies">
            {technologies.map((technology) => (
                <li key={technology}>
                    <TechnologyLabel technology={technology} />
                    {canBeDisabled(technology) && (
                        <label>
                            <input
                                type="checkbox"
                                checked={!disabledTechnologies.includes(technology)}
                                onChange={(event) => {
                                    const enabled = event.target.checked;
                                    order(() => remote.enableTechnology(technology, enabled));
                                }}
                            />{" "}
                            Active
                        </label>
                    )}
                </li>
            ))}
        </ul>
    );
}

/** Save the queue under a name, and load or delete saved orders */
function SavedOrders() {
    const { gameInfo } = useGame();
    const order = useOrder();
    const [name, setName] = useState("");
    const { research, researchModels, technologies } = gameInfo.attributes.playerResources;
    const save = (models: ResearchModelInfo[]) => {
        order(() => remote.saveResearchModels(models));
    };
    return (
        <div className="saved-orders">
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    const model = { name: name.trim(), technologies: research.map((r) => r.technology) };
                    save([...researchModels.filter((m) => m.name !== model.name), model]);
                    setName("");
                }}
            >
                <input
                    aria-label="Name of the saved order"
                    placeholder="Name"
                    value={name}
                    maxLength={MAX_PLAYER_NAME}
                    required
                    onChange={(event) => {
                        setName(event.target.value);
                    }}
                />
                <button type="submit" disabled={researchModels.length >= MAX_RESEARCH_MODELS}>
                    Save the queue
                </button>
            </form>
            <ul>
                {researchModels.map((model) => (
                    <li key={model.name}>
                        {model.name} ({model.technologies.length})
                        <button
                            onClick={() => {
                                const list = model.technologies.filter((t) => !technologies.includes(t));
                                order(() => remote.setResearchOrder(list));
                            }}
                        >
                            Load
                        </button>
                        <button
                            aria-label={`Delete ${model.name}`}
                            onClick={() => {
                                save(researchModels.filter((m) => m !== model));
                            }}
                        >
                            ✕
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function ResearchScreen() {
    const { gameInfo } = useGame();
    const { playerId, players, playerResources } = gameInfo.attributes;
    const race = players.find((p) => p.id === playerId)?.race;
    const speed = 1 / playerResources.researchRate;
    return (
        <div id="research-screen">
            <h2>Research</h2>
            <p>Research speed ×{speed.toFixed(2)}</p>
            <section>
                <h3>Queue</h3>
                <ResearchQueue />
            </section>
            <section>
                <h3>Saved orders</h3>
                <SavedOrders />
            </section>
            <section>
                <h3>Available</h3>
                {race && <AvailableTechnologies race={race} />}
            </section>
            <section>
                <h3>Known</h3>
                <KnownTechnologies />
            </section>
        </div>
    );
}
