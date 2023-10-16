import Overlay from "Client/components/Overlay"
import MapScreen from "Client/components/MapScreen"
import IsleScreen from "Client/components/IsleScreen"
import { GameInfo, GameStatus } from "Common/Data"
import { remote } from "Client/Remote"
import React from "react"
import * as PIXI from "pixi.js"

export interface GlobalContextType {
    currentScreen: string;
    setCurrentScreen: (screen: string) => void;
    resources: {
        material: number;
        ether: number;
    };
    setResources: (resources: {
        material: number;
        ether: number;
    }) => void;
    islandId: number;
    setIslandId: (islandId: number) => void;
    gameInfo: GameInfo;
}


export const GlobalContext = React.createContext<GlobalContextType>(null);

export const CLIENT_UPDATE_INTERVAL = 2;


export default function App() {
    const [currentScreen, setCurrentScreen] = React.useState(null);
    const [resources, setResources] = React.useState({
        material: 0,
        ether: 0,
    });
    const [islandId, setIslandId] = React.useState(0);
    const [gameInfo, setGameInfo] = React.useState<GameInfo>({
        type: "games",
        id: "0",
        attributes: {
            status: GameStatus.INSTALL,
            players: [],
            islands: [],
            playerResources: {
                material: 0,
                ether: 0,
            },
            mapWidth: 800,
            mapHeight: 500,
            tickDuration: 60,
            currentTime: 0,
            startTime: 0,
        }
    });
    const [race, setRace] = React.useState(0);


    React.useEffect(() => {
        setResources({
            material: 0,
            ether: 0,
        });

        remote.getGameInfo().then((gameInfo) => {
            console.log(gameInfo);
            if (gameInfo.data) {
                setGameInfo(gameInfo.data);
                if (currentScreen == null)
                    setCurrentScreen("map");
            }
        }).catch((err) => {
            console.error(err);
        });
    }, [currentScreen]);


    return <div className="race0" id="App">
        <GlobalContext.Provider value={{ currentScreen, setCurrentScreen, resources, setResources, islandId, setIslandId, gameInfo }}>
            {currentScreen === "map" && <MapScreen gameInfo={gameInfo} />}
            {currentScreen === "isle" && <IsleScreen islandId={islandId} />}
            <Overlay gameInfo={gameInfo} />

        </GlobalContext.Provider>
    </div >
}
