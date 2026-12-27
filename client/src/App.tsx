import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameInfo } from "@skywar/common";
import { ChatScreen } from "./components/ChatScreen.tsx";
import { HintLayer } from "./components/HintLayer.tsx";
import { IsleScreen } from "./components/IsleScreen.tsx";
import { JoinBox } from "./components/JoinBox.tsx";
import { MapScreen } from "./components/MapScreen.tsx";
import { Overlay } from "./components/Overlay.tsx";
import { ResearchScreen } from "./components/ResearchScreen.tsx";
import {
    GameContext,
    newer,
    PUSHED_POLL_INTERVAL_MS,
    tickInterval,
    type GameContextType,
    type Screen,
} from "./gameContext.ts";
import { useGameEvents } from "./hooks/useGameEvents.ts";
import { usePolling } from "./hooks/usePolling.ts";
import { firstOwnIslandId } from "./links.ts";
import { gamePhase } from "./phase.ts";
import { GAME_ID, goToSite, loginPath, remote, storedPlayerId } from "./remote.ts";
import { loadSettings, saveSettings, withSetting, type SettingKey, type Settings } from "./settings.ts";

const SCREENS: readonly Screen[] = ["map", "isle", "research", "chat"];

/**
 * Initial screen from the URL, e.g. ?screen=isle&island=3 (handy while developing).
 * Without an island, the island screen shows the player's first island.
 */
function initialView(): { screen: Screen; islandId: number | null } {
    const params = new URLSearchParams(window.location.search);
    const screen = SCREENS.find((s) => s === params.get("screen")) ?? "map";
    const raw = params.get("island");
    const islandId = raw === null ? NaN : Number(raw);
    return { screen, islandId: Number.isInteger(islandId) && islandId >= 0 ? islandId : null };
}

export function App() {
    const { t } = useTranslation("client");
    const [currentScreen, setCurrentScreen] = useState<Screen>(() => initialView().screen);
    const [islandId, setIslandId] = useState<number | null>(() => initialView().islandId);
    const [gameInfo, setGameInfo] = useState<GameInfo | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [settings, setSettings] = useState<Settings>(loadSettings);

    // The stream pushes the game: no need to fetch it after each tick
    const pushed = useCallback((game: GameInfo) => {
        setGameInfo(game);
        setLoadError(null);
    }, []);
    // The player is read at each render, so that the stream opens again for them once they join
    const { connected, revision } = useGameEvents(storedPlayerId(), pushed);
    let pollIntervalMs = gameInfo ? tickInterval(gameInfo) : 2000;
    if (connected) pollIntervalMs = PUSHED_POLL_INTERVAL_MS;

    // Fetched at start, after the player's orders, and now and then in case the stream misses a change
    const refreshGame = usePolling(async (signal) => {
        try {
            const fetched = await remote.getGameInfo(signal);
            setGameInfo((current) => newer(fetched, current));
            setLoadError(null);
        } catch (err) {
            if (!signal.aborted) setLoadError(err instanceof Error ? err.message : String(err));
        }
    }, pollIntervalMs);

    // A production build has no dev game: `/play/` alone is the website's way to a game
    useEffect(() => {
        if (GAME_ID === null && import.meta.env.PROD && !import.meta.env.VITE_API_URL) goToSite("/");
    }, []);

    // A game of the website is only its players': anyone else goes to the login, or back to the home page
    const outsider = GAME_ID !== null && gameInfo?.attributes.playerId === null;
    useEffect(() => {
        if (!outsider) return;
        void remote.loggedIn().then(
            (loggedIn) => {
                goToSite(loggedIn ? "/" : loginPath());
            },
            () => undefined,
        );
    }, [outsider]);

    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => {
            setNotice(null);
        }, 4000);
        return () => {
            clearTimeout(timer);
        };
    }, [notice]);

    const notify = useCallback((message: string) => {
        setNotice(message);
    }, []);

    const changeSetting = useCallback((key: SettingKey, value: boolean) => {
        setSettings((current) => {
            const changed = withSetting(current, key, value);
            saveSettings(changed);
            return changed;
        });
    }, []);

    const ctx = useMemo<GameContextType | null>(
        () =>
            gameInfo && {
                currentScreen,
                setCurrentScreen,
                islandId: islandId ?? firstOwnIslandId(gameInfo) ?? 0,
                setIslandId,
                gameInfo,
                refreshGame,
                notify,
                settings,
                changeSetting,
                revision,
                pollIntervalMs,
            },
        [currentScreen, islandId, gameInfo, refreshGame, notify, settings, changeSetting, revision, pollIntervalMs],
    );

    if (!ctx) {
        return (
            <div className="race0" id="App">
                <div id="loading">{loadError ? t("app.unreachable", { error: loadError }) : t("app.loading")}</div>
            </div>
        );
    }

    // Someone who is not in the game: the dev game lets them join over its map, a game of the website sends them
    // away (see `outsider` above)
    if (ctx.gameInfo.attributes.playerId === null) {
        return (
            <div className="race0" id="App">
                <GameContext value={ctx}>
                    <HintLayer>
                        {gamePhase(ctx.gameInfo) === "join" && GAME_ID === null ? (
                            <>
                                <MapScreen />
                                <JoinBox />
                            </>
                        ) : (
                            <div id="loading">{t(GAME_ID === null ? "status.started" : "app.loading")}</div>
                        )}
                        {notice && <div id="notice">{notice}</div>}
                    </HintLayer>
                </GameContext>
            </div>
        );
    }

    return (
        <div className="race0" id="App">
            <GameContext value={ctx}>
                <HintLayer>
                    {currentScreen === "map" && <MapScreen />}
                    {currentScreen === "isle" && <IsleScreen key={ctx.islandId} islandId={ctx.islandId} />}
                    {currentScreen === "research" && <ResearchScreen />}
                    {currentScreen === "chat" && <ChatScreen />}
                    <Overlay />
                    {notice && <div id="notice">{notice}</div>}
                </HintLayer>
            </GameContext>
        </div>
    );
}
