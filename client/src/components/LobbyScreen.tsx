import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "@skywar/common";
import {
    BuildingType,
    buildingFootprint,
    buildingSize,
    GameStatus,
    getMinMaxGrid,
    CREATOR_ID,
    MAX_PLAYER_NAME,
    Race,
    Tile,
    tileAt,
    type IslandInfo,
} from "@skywar/common";
import { useGame } from "../gameContext.ts";
import { GAME_ID, goToSite, remote } from "../remote.ts";

/** Enter a name and join the game */
function JoinForm() {
    const { refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    const [name, setName] = useState("");
    return (
        <form
            className="join-form"
            onSubmit={(event) => {
                event.preventDefault();
                remote
                    .join({ name, race: Race.RACE0 })
                    .catch((err: unknown) => {
                        notify(err instanceof ApiError ? err.message : t("error.unreachable"));
                    })
                    .finally(refreshGame);
            }}
        >
            <label>
                {t("lobby.yourName")}{" "}
                <input
                    value={name}
                    maxLength={MAX_PLAYER_NAME}
                    required
                    onChange={(event) => {
                        setName(event.target.value);
                    }}
                />
            </label>
            {/* TODO(race1): choose the Dangren */}
            <p className="race">{t("lobby.race")}</p>
            <button type="submit">{t("lobby.join")}</button>
        </form>
    );
}

/** @returns whether a townhall anchored on the tile stands on land only */
function fitsTownhall(island: IslandInfo, x: number, y: number): boolean {
    return buildingFootprint(x, y, buildingSize(BuildingType.TOWNHALL)).every(
        (t) => tileAt(island.attributes.grid, t.x, t.y) === Tile.DIRT,
    );
}

/** The land of an island as a grid of tiles: a click puts the townhall there */
function TownhallPicker({ island, onPick }: { island: IslandInfo; onPick: (x: number, y: number) => void }) {
    const { t } = useTranslation("client");
    const { min, max } = getMinMaxGrid(island.attributes.grid);
    const rows = [];
    for (let y = min.y; y <= max.y; y++) {
        const cells = [];
        for (let x = min.x; x <= max.x; x++) {
            const tile = tileAt(island.attributes.grid, x, y);
            const fits = fitsTownhall(island, x, y);
            cells.push(
                <td key={x} className={`tile tile-${Tile[tile].toLowerCase()}`}>
                    {fits && (
                        <button
                            aria-label={t("lobby.townhallOn", { x, y })}
                            onClick={() => {
                                onPick(x, y);
                            }}
                        />
                    )}
                </td>,
            );
        }
        rows.push(<tr key={y}>{cells}</tr>);
    }
    return (
        <table className="townhall-picker">
            <tbody>{rows}</tbody>
        </table>
    );
}

/** Pick a free island, then the tile of its townhall */
function SettleForm() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    const [islandId, setIslandId] = useState<number | null>(null);
    const free = gameInfo.attributes.islands.filter((i) => i.attributes.owner === null);
    const island = free.find((i) => Number(i.id) === islandId);
    return (
        <div className="settle-form">
            <h2>{t("lobby.chooseIsland")}</h2>
            <ul className="free-islands">
                {free.map((i) => (
                    <li key={i.id}>
                        <button
                            className={i === island ? "active" : ""}
                            aria-pressed={i === island}
                            onClick={() => {
                                setIslandId(Number(i.id));
                            }}
                        >
                            {i.attributes.name}
                        </button>
                    </li>
                ))}
            </ul>
            {island && (
                <>
                    <p>{t("lobby.clickTownhall")}</p>
                    <TownhallPicker
                        island={island}
                        onPick={(x, y) => {
                            remote
                                .settle({ islandId: Number(island.id), x, y })
                                .catch((err: unknown) => {
                                    notify(err instanceof ApiError ? err.message : t("error.unreachable"));
                                })
                                .finally(refreshGame);
                        }}
                    />
                </>
            )}
        </div>
    );
}

/**
 * In a game of the website, before it starts: its creator may start it with the players it has, or cancel it; the
 * others may leave it. Either way, out of the game, the player goes back to the website.
 */
function BeforeStart() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    const { playerId, players, islands } = gameInfo.attributes;
    const refused = (err: unknown) => {
        notify(err instanceof ApiError ? err.message : t("error.unreachable"));
    };
    if (playerId !== CREATOR_ID) {
        return (
            <p className="before-start">
                <button
                    onClick={() => {
                        remote.leaveGame().then(() => {
                            goToSite("/");
                        }, refused);
                    }}
                >
                    {t("lobby.leave")}
                </button>
            </p>
        );
    }
    const ready = players.length >= 2 && players.every((p) => islands.some((i) => i.attributes.owner?.id === p.id));
    return (
        <p className="before-start">
            <button
                disabled={!ready}
                title={t("lobby.startHint")}
                onClick={() => {
                    remote.startEarly().catch(refused).finally(refreshGame);
                }}
            >
                {t("lobby.startNow")}
            </button>{" "}
            <button
                onClick={() => {
                    if (!window.confirm(t("lobby.cancelConfirm"))) return;
                    remote.cancelGame().then(() => {
                        goToSite("/");
                    }, refused);
                }}
            >
                {t("lobby.cancel")}
            </button>
        </p>
    );
}

/**
 * Before the game: join (the dev game; the website's are joined from its game browser), take a start island and
 * wait for the other players (`StartThere`, `Lang.WAITING_PLAYERS`)
 */
export function LobbyScreen() {
    const { gameInfo } = useGame();
    const { t } = useTranslation("client");
    const { playerId, players, playersMax, status, islands } = gameInfo.attributes;
    const settled = playerId !== null && islands.some((i) => i.attributes.owner?.id === playerId);
    let content;
    if (status !== GameStatus.WAIT) {
        content = <p>{t("lobby.started")}</p>;
    } else if (playerId === null) {
        content = GAME_ID === null ? <JoinForm /> : null;
    } else if (!settled) {
        content = <SettleForm />;
    } else {
        content = <p>{t("lobby.waiting")}</p>;
    }
    return (
        <div className="screen" id="lobby-screen">
            <a className="website-link" href="/">
                {t("common.website")}
            </a>
            <h1>OpenSkyWar</h1>
            <p className="players-count">{t("lobby.players", { count: players.length, max: playersMax })}</p>
            <ul className="players">
                {players.map((p) => (
                    <li key={p.id}>{p.name}</li>
                ))}
            </ul>
            {content}
            {GAME_ID !== null && playerId !== null && status === GameStatus.WAIT && <BeforeStart />}
        </div>
    );
}
