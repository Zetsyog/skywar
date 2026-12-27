import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, MAX_PLAYER_NAME, Race } from "@skywar/common";
import { useGame } from "../gameContext.ts";
import { remote } from "../remote.ts";

/**
 * Enter a name and join the game, in a box over the map: only the dev game is joined here, the website's are
 * joined from its game browser
 */
export function JoinBox() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { t } = useTranslation("client");
    const [name, setName] = useState("");
    const { players, playersMax } = gameInfo.attributes;
    return (
        <div className="msg-box-layer">
            <form
                className="msg-box join-box"
                aria-labelledby="join-box-title"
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
                <h2 id="join-box-title">
                    {t("status.joinTitle")} ({players.length}/{playersMax})
                </h2>
                <p>
                    <label>
                        {t("status.yourName")}{" "}
                        <input
                            value={name}
                            maxLength={MAX_PLAYER_NAME}
                            required
                            onChange={(event) => {
                                setName(event.target.value);
                            }}
                        />
                    </label>
                </p>
                {/* TODO(race1): choose the Dangren */}
                <p className="race">{t("status.race")}</p>
                <div className="msg-box-buttons">
                    <button type="submit" style={{ left: 69 }}>
                        {t("status.join")}
                    </button>
                </div>
            </form>
        </div>
    );
}
