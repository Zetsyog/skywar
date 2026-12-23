import { useEffect, useState } from "react";
import { GameStatus, PlayerStatus, technologyName } from "@skywar/common";
import { asset } from "../assets.ts";
import { useGame, useHelp, type Screen } from "../gameContext.ts";
import { SCREEN_HELP } from "../help.ts";
import { ApiError, remote } from "../remote.ts";
import { SettingsPanel } from "./SettingsPanel.tsx";

function NavigationButton({ name }: { name: Screen }) {
    const { currentScreen, setCurrentScreen } = useGame();
    const help = useHelp();
    const classNames = ["nav-main-btn"];
    if (currentScreen === name) classNames.push("active");
    return (
        <button
            id={`nav-main-${name}`}
            aria-label={name}
            title={help(SCREEN_HELP[name])}
            className={classNames.join(" ")}
            onClick={() => {
                setCurrentScreen(name);
            }}
        />
    );
}

function NavigationBar() {
    return (
        <div id="navigation-bar">
            <NavigationButton name="map" />
            <NavigationButton name="isle" />
            <NavigationButton name="research" />
            <NavigationButton name="chat" />
        </div>
    );
}

function ResourceIndicator({ amount, id }: { amount: number; id: string }) {
    const digits = String(Math.max(0, Math.floor(amount)))
        .padStart(4, "0")
        .slice(-4)
        .split("");
    return (
        <div className="resource-indicator" id={id}>
            {digits.map((digit, i) => (
                <span className="resource-col" key={i}>
                    {digit}
                </span>
            ))}
        </div>
    );
}

/** Units against the unit limit, and what the player's islands earn each cycle */
function StatusIndicator() {
    const { gameInfo } = useGame();
    const { units, maxUnits, income, research } = gameInfo.attributes.playerResources;
    const current = research[0];
    return (
        <div id="status-indicator">
            <span id="units-indicator" className={units >= maxUnits ? "full" : ""} title="Units / unit limit">
                Units {units}/{maxUnits}
            </span>
            <span
                id="income-indicator"
                title={`Income per cycle: ${income.material.toString()} material, ${income.ether.toString()} ether`}
            >
                Income +{income.material} / +{income.ether}
            </span>
            <span id="research-indicator" title="Current research">
                {current
                    ? `${technologyName(current.technology)} ${Math.floor(current.progress * 100).toString()}%`
                    : "No research"}
            </span>
        </div>
    );
}

/** Leave the game, after a confirmation */
function GiveUpButton() {
    const { gameInfo, refreshGame, notify } = useGame();
    const { playerId, players, status } = gameInfo.attributes;
    const me = players.find((p) => p.id === playerId);
    if (status !== GameStatus.PLAY || me?.status !== PlayerStatus.ALIVE) return null;
    return (
        <button
            id="give-up-btn"
            onClick={() => {
                if (!window.confirm("Give up? You leave the game for good; your islands stay as they are.")) return;
                remote
                    .giveUp()
                    .catch((err: unknown) => {
                        notify(err instanceof ApiError ? err.message : "Cannot reach the server");
                    })
                    .finally(refreshGame);
            }}
        >
            Give up
        </button>
    );
}

/** The final ranking, once the game is over (`GameEnded`) */
function EndBanner() {
    const { gameInfo } = useGame();
    const { ranking, players } = gameInfo.attributes;
    if (!ranking) return null;
    return (
        <div id="end-banner" role="dialog" aria-label="The game is over">
            <h2>The game is over</h2>
            <ol>
                {ranking.map((id) => {
                    const player = players.find((p) => p.id === id);
                    return (
                        <li key={id}>
                            {player?.name ?? "?"} — {player?.frags ?? 0} frag(s), power {player?.power ?? 0}
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

/** Whether the settings panel is open: its button and Esc toggle it */
function useSettingsPanel(): [boolean, (open: boolean | ((wasOpen: boolean) => boolean)) => void] {
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !e.altKey) setOpen((wasOpen) => !wasOpen);
        };
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
        };
    }, []);
    return [open, setOpen];
}

export function Overlay() {
    const { gameInfo } = useGame();
    const resources = gameInfo.attributes.playerResources;
    const [settingsOpen, setSettingsOpen] = useSettingsPanel();
    return (
        <>
            <div id="overlay">
                <div id="topbar">
                    <img alt="" src={asset("ui/race0/border/top.png")} />
                    <StatusIndicator />
                    <GiveUpButton />
                </div>
                <button
                    id="settings-btn"
                    aria-label="Settings"
                    onClick={() => {
                        setSettingsOpen((wasOpen) => !wasOpen);
                    }}
                >
                    ⚙
                </button>
                <EndBanner />
                <div id="sidebar-left">
                    <img alt="" src={asset("ui/race0/border/left.png")} />
                </div>
                <div id="sidebar-right">
                    <img alt="" src={asset("ui/race0/border/right.png")} />
                </div>
                <div id="bottombar">
                    <img alt="" src={asset("ui/race0/border/bot.png")} />
                    <NavigationBar />
                    <ResourceIndicator amount={resources.material} id="materials-indicator" />
                    <ResourceIndicator amount={resources.ether} id="ether-indicator" />
                </div>
            </div>
            {/* Outside the overlay, so that it shows above the screens' panels */}
            {settingsOpen && (
                <SettingsPanel
                    onClose={() => {
                        setSettingsOpen(false);
                    }}
                />
            )}
        </>
    );
}
