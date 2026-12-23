import { useEffect, useState } from "react";
import { GameStatus, PlayerStatus, technologyName } from "@skywar/common";
import { asset } from "../assets.ts";
import { hasUnreadChat } from "../chat.ts";
import { useGame, type Screen } from "../gameContext.ts";
import { BAR_HELP, SCREEN_HELP } from "../help.ts";
import { useHint } from "../hint.ts";
import { useClock } from "../hooks/useClock.ts";
import { ApiError, remote } from "../remote.ts";
import { cycleProgress, formatDuration } from "../time.ts";
import { HintTitle } from "./HintTitle.tsx";
import { SettingsPanel } from "./SettingsPanel.tsx";

function NavigationButton({ name }: { name: Screen }) {
    const { currentScreen, setCurrentScreen, gameInfo } = useGame();
    const help = SCREEN_HELP[name];
    const hint = useHint(<HintTitle title={help.title}>{help.text}</HintTitle>);
    const classNames = ["nav-main-btn"];
    if (currentScreen === name) classNames.push("active");
    // A message the player has not seen yet (Inter.hx checkChatWarning)
    else if (name === "chat" && hasUnreadChat(gameInfo.id, gameInfo.attributes.lastChatId)) classNames.push("unread");
    return (
        <button
            id={`nav-main-${name}`}
            aria-label={name}
            {...hint}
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

/** A resource counter of the bottom bar; its hint gives what the player's islands earn each cycle (Inter.hx) */
function ResourceIndicator({ amount, income, name, id }: { amount: number; income: number; name: string; id: string }) {
    const hint = useHint(
        <HintTitle title={name}>
            {income > 0 ? "+" : ""}
            {income}/cycle
        </HintTitle>,
        { force: true },
    );
    const digits = String(Math.max(0, Math.floor(amount)))
        .padStart(4, "0")
        .slice(-4)
        .split("");
    return (
        <div className="resource-indicator" id={id} {...hint}>
            {digits.map((digit, i) => (
                <span className="resource-col" key={i}>
                    {digit}
                </span>
            ))}
        </div>
    );
}

/** How often the cycle slider moves, in milliseconds */
const SLIDER_STEP_MS = 250;
/** Where the slider runs on the rail of the bottom bar, in its pixels (Inter.hx updateBar: by + m, ly - 2m) */
const SLIDER_START = 190;
const SLIDER_LENGTH = 263;

/**
 * The knob on the rail of the bottom bar, which crosses it once per cycle; its hint gives the time left
 * (archive/client/jeu/src/Inter.hx mcSlider, updateBar, getSliderHint)
 */
function CycleSlider() {
    const { gameInfo } = useGame();
    const now = useClock(SLIDER_STEP_MS);
    const { fraction } = cycleProgress(gameInfo, now);
    const hint = useHint(
        () => <HintTitle title={BAR_HELP.cycle}>{formatDuration(cycleProgress(gameInfo).msLeft)}</HintTitle>,
        { force: true },
    );
    return (
        <img
            id="cycle-slider"
            alt=""
            src={asset("ui/race0/slider.png")}
            style={{ left: SLIDER_START + fraction * SLIDER_LENGTH }}
            role="progressbar"
            aria-label="Cycle"
            aria-valuenow={Math.round(fraction * 100)}
            {...hint}
        />
    );
}

/** Units against the unit limit, and what the player's islands earn each cycle */
function StatusIndicator() {
    const { gameInfo } = useGame();
    const { units, maxUnits, income, research } = gameInfo.attributes.playerResources;
    const current = research[0];
    const unitsHint = useHint(BAR_HELP.units);
    return (
        <div id="status-indicator">
            <span id="units-indicator" className={units >= maxUnits ? "full" : ""} {...unitsHint}>
                Units {units}/{maxUnits}
            </span>
            <span id="income-indicator">
                Income +{income.material} / +{income.ether}
            </span>
            <span id="research-indicator">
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
                    <CycleSlider />
                    <ResourceIndicator
                        amount={resources.material}
                        income={resources.income.material}
                        name={BAR_HELP.material}
                        id="materials-indicator"
                    />
                    <ResourceIndicator
                        amount={resources.ether}
                        income={resources.income.ether}
                        name={BAR_HELP.ether}
                        id="ether-indicator"
                    />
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
