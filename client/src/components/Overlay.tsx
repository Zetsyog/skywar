import { asset } from "../assets.ts";
import { useGame, type Screen } from "../gameContext.ts";

function NavigationButton({ name }: { name: Screen }) {
    const { currentScreen, setCurrentScreen } = useGame();
    const classNames = ["nav-main-btn"];
    if (currentScreen === name) classNames.push("active");
    return (
        <button
            id={`nav-main-${name}`}
            aria-label={name}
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

export function Overlay() {
    const { gameInfo } = useGame();
    const resources = gameInfo.attributes.playerResources;
    return (
        <div id="overlay">
            <div id="topbar">
                <img alt="" src={asset("ui/race0/border/top.png")} />
            </div>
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
    );
}
