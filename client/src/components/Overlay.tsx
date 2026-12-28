import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asset } from "../assets.ts";
import { hasUnreadChat } from "../chat.ts";
import { useStageSize } from "../frameFit.ts";
import { useGame, type Screen } from "../gameContext.ts";
import { barHelp, screenHelp } from "../help.ts";
import { useHint } from "../hint.ts";
import { useClock } from "../hooks/useClock.ts";
import { gamePhase } from "../phase.ts";
import { GAME_ID, goToSite } from "../remote.ts";
import { cycleProgress, formatDuration } from "../time.ts";
import { HintTitle } from "./HintTitle.tsx";
import { MessageBox } from "./MessageBox.tsx";
import { SettingsPanel } from "./SettingsPanel.tsx";
import { StatusTicker } from "./StatusTicker.tsx";

function NavigationButton({ name }: { name: Screen }) {
    const { currentScreen, setCurrentScreen, gameInfo } = useGame();
    const help = screenHelp(name);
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
    const { t } = useTranslation("client");
    const hint = useHint(
        <HintTitle title={name}>
            {t("overlay.income", { income: income > 0 ? `+${income.toString()}` : income })}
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
    const { t } = useTranslation("client");
    const { gameInfo } = useGame();
    const now = useClock(SLIDER_STEP_MS);
    // The game is paused until it starts: the knob stays at the start of the rail
    const playing = gamePhase(gameInfo) === "play";
    const { fraction } = playing ? cycleProgress(gameInfo, now) : { fraction: 0 };
    const hint = useHint(
        () => <HintTitle title={barHelp("cycle")}>{formatDuration(cycleProgress(gameInfo).msLeft)}</HintTitle>,
        { force: true },
    );
    return (
        <img
            id="cycle-slider"
            alt=""
            src={asset("ui/race0/slider.png")}
            style={{ left: SLIDER_START + fraction * SLIDER_LENGTH }}
            role="progressbar"
            aria-label={t("overlay.cycle")}
            aria-valuenow={Math.round(fraction * 100)}
            {...hint}
        />
    );
}

/** Units against the unit limit, in the capsule at the top left (Inter.hx mcUnits) */
function UnitsIndicator() {
    const { gameInfo } = useGame();
    const { units, maxUnits } = gameInfo.attributes.playerResources;
    const hint = useHint(barHelp("units"));
    return (
        <span id="units-indicator" className={units >= maxUnits ? "full" : ""} {...hint}>
            {units}/{maxUnits}
        </span>
    );
}

/** The heart next to the units: it opens the settings */
function SettingsButton({ onClick }: { onClick: () => void }) {
    const { t } = useTranslation("client");
    const hint = useHint(barHelp("settings"));
    return <button id="settings-btn" aria-label={t("settings.title")} {...hint} onClick={onClick} />;
}

/**
 * Once the game is over: who won, and the way to the results page on the website; the player may also stay,
 * and the scrolling text keeps saying the game is over (`GameEnded`, Inter.hx launchMode MODE_END)
 */
function EndPopup() {
    const { t } = useTranslation("client");
    const { gameInfo } = useGame();
    const [dismissed, setDismissed] = useState(false);
    if (gamePhase(gameInfo) !== "end" || dismissed) return null;
    const { ranking, players, currentTime } = gameInfo.attributes;
    // A game cancelled before it started has no winner
    const winner = currentTime > 0 ? players.find((p) => p.id === ranking?.[0]) : undefined;
    const question = t("overlay.leaveForResults");
    return (
        <MessageBox
            request={{
                title: t("overlay.gameOver"),
                text: winner ? `${t("overlay.winner", { name: winner.name })} ${question}` : question,
                yesLabel: t("overlay.results"),
                noLabel: t("overlay.stay"),
                onYes: () => {
                    goToSite(GAME_ID === null ? "/" : `/results/${GAME_ID.toString()}`);
                },
            }}
            onClose={() => {
                setDismissed(true);
            }}
        />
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

const TAB_ICONS: Record<Screen, ReactNode> = {
    // a compass rose
    map: <path d="M12 3l3 9-3 9-3-9zM3 12h18" />,
    // an island: a hill on the waves
    isle: <path d="M3 17c3 2 6-2 9 0s6-2 9 0M6 14c1-5 5-8 6-8s5 3 6 8z" />,
    // a flask
    research: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" />,
    // a speech bubble
    chat: <path d="M4 5h16v11H10l-5 4v-4H4z" />,
};

const TAB_LABELS = {
    map: "overlay.tabMap",
    isle: "overlay.tabIsle",
    research: "overlay.tabResearch",
    chat: "overlay.tabChat",
} as const;

/** The bottom bar of a phone: the four screens, each a button with its icon (the frame's buttons are pictures) */
function PhoneTabs() {
    const { t } = useTranslation("client");
    const { currentScreen, setCurrentScreen, gameInfo } = useGame();
    return (
        <nav id="phone-tabs">
            {SCREENS.map((name) => {
                const classNames = ["phone-tab"];
                if (currentScreen === name) classNames.push("active");
                else if (name === "chat" && hasUnreadChat(gameInfo.id, gameInfo.attributes.lastChatId)) {
                    classNames.push("unread");
                }
                return (
                    <button
                        key={name}
                        id={`nav-main-${name}`}
                        className={classNames.join(" ")}
                        aria-current={currentScreen === name}
                        onClick={() => {
                            setCurrentScreen(name);
                        }}
                    >
                        <svg viewBox="0 0 24 24" aria-hidden>
                            {TAB_ICONS[name]}
                        </svg>
                        {t(TAB_LABELS[name])}
                    </button>
                );
            })}
        </nav>
    );
}

const SCREENS: readonly Screen[] = ["map", "isle", "research", "chat"];

/** What a phone shows over the screen: the counters along the top, the screens along the bottom */
function PhoneOverlay() {
    const { gameInfo } = useGame();
    const resources = gameInfo.attributes.playerResources;
    const [settingsOpen, setSettingsOpen] = useSettingsPanel();
    return (
        <>
            <div id="overlay" className="phone-overlay">
                <div id="phone-top">
                    <UnitsIndicator />
                    <ResourceIndicator
                        amount={resources.material}
                        income={resources.income.material}
                        name={barHelp("material")}
                        id="materials-indicator"
                    />
                    <ResourceIndicator
                        amount={resources.ether}
                        income={resources.income.ether}
                        name={barHelp("ether")}
                        id="ether-indicator"
                    />
                    <SettingsButton
                        onClick={() => {
                            setSettingsOpen((wasOpen) => !wasOpen);
                        }}
                    />
                </div>
                <PhoneTabs />
            </div>
            <StatusTicker />
            <EndPopup />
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

export function Overlay() {
    const { phone } = useStageSize();
    return phone ? <PhoneOverlay /> : <FrameOverlay />;
}

function FrameOverlay() {
    const { gameInfo } = useGame();
    const resources = gameInfo.attributes.playerResources;
    const [settingsOpen, setSettingsOpen] = useSettingsPanel();
    return (
        <>
            <div id="overlay">
                {/* First graphic overlay */}
                <div id="topbar">
                    <img alt="" src={asset("ui/race0/border/top.png")} />
                </div>

                <div id="sidebar-left">
                    <img alt="" src={asset("ui/race0/border/left.png")} />
                </div>
                <div id="sidebar-right">
                    <img alt="" src={asset("ui/race0/border/right.png")} />
                </div>
                {/* Useful overlay */}
                <div id="bottombar">
                    <img alt="" src={asset("ui/race0/border/bot.png")} />
                    <NavigationBar />
                    <CycleSlider />
                    <ResourceIndicator
                        amount={resources.material}
                        income={resources.income.material}
                        name={barHelp("material")}
                        id="materials-indicator"
                    />
                    <ResourceIndicator
                        amount={resources.ether}
                        income={resources.income.ether}
                        name={barHelp("ether")}
                        id="ether-indicator"
                    />
                </div>
                <UnitsIndicator />
                <SettingsButton
                    onClick={() => {
                        setSettingsOpen((wasOpen) => !wasOpen);
                    }}
                />
            </div>
            <StatusTicker />
            <EndPopup />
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
