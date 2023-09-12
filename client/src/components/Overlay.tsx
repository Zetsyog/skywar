import { GlobalContext } from '../App';
import React from 'react';

function TopBar() {
    return <div id="topbar">
        <img src="assets/ui/race0/border/top.png" />
    </div>
}

function SideBarLeft() {
    return <div id="sidebar-left">
        <img src="assets/ui/race0/border/left.png" />
    </div>
}

function SideBarRight() {
    return <div id="sidebar-right">
        <img src="assets/ui/race0/border/right.png" />
    </div>
}

function NavigationButton({ name, onClick }: { name: string, onClick?: () => void }) {
    const { currentScreen, setCurrentScreen } = React.useContext(GlobalContext);

    let active = currentScreen === name;
    let classNames = ["nav-main-btn"];
    if (active) {
        classNames.push("active");
    }

    let id = "nav-main-" + name;
    return <button id={id} className={classNames.join(" ")} onClick={onClick} ></button >
}

function NavigationBar() {
    const { currentScreen, setCurrentScreen } = React.useContext(GlobalContext);

    return <div id="navigation-bar">
        <NavigationButton name="map" onClick={() => {
            setCurrentScreen("map");
        }} />
        <NavigationButton name="isle" onClick={() => {
            setCurrentScreen("isle");
        }} />
        <NavigationButton name="research" onClick={() => {
            setCurrentScreen("research");
        }} />
        <NavigationButton name="chat" onClick={() => {
            setCurrentScreen("chat");
        }} />
    </div>
}

function Slider() {
    return <div id="slider"></div>
}

function ResourceIndicator({ amount, id }: { amount: number, id: string }) {
    let materialsStr = "000" + String(amount);
    materialsStr = materialsStr.substring(materialsStr.length - 4, materialsStr.length);
    let split = materialsStr.split("");

    let cols = [];

    for (let i = 0; i < 4; i++) {
        let num = split[i];
        cols.push(
            <span className="resource-col" key={i}>
                {num}
            </span>
        );
    }

    return <div className="resource-indicator" id={id}>
        {cols}
    </div>
}

function EtherIndicator() {

    return <div id="ether-indicator"></div>
}

function BottomBar() {
    const { resources } = React.useContext(GlobalContext);

    return <div id="bottombar">
        <img src="assets/ui/race0/border/bot.png" />
        <NavigationBar />
        <ResourceIndicator amount={resources.materials} id="materials-indicator" />
        <ResourceIndicator amount={resources.ether} id="ether-indicator" />
    </div>
}



export default function Overlay() {
    return <div id="overlay">
        <TopBar />
        <SideBarLeft />
        <SideBarRight />
        <BottomBar />
    </div>
}