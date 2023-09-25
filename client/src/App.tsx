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
        status: GameStatus.INSTALL,
        players: [],
        islands: [],
        playerResources: {
            material: 0,
            ether: 0,
        },
        mapWidth: 800,
        mapHeight: 500,
    });
    const [race, setRace] = React.useState(0);


    React.useEffect(() => {
        remote.connect();
        setResources({
            material: 0,
            ether: 0,
        });

        remote.socket.on("gameStatus", (gameStatus) => {
            setResources({ material: gameStatus.playerResources.material, ether: gameStatus.playerResources.ether });
            setGameInfo(gameStatus);
            if (currentScreen == null) {
                setCurrentScreen("map");
            }
        });

        const interval = setInterval(() => { remote.sendGameStatusRequest() }, CLIENT_UPDATE_INTERVAL * 1000);
        remote.sendGameStatusRequest();

        return () => {
            clearInterval(interval);
            remote.socket.off("gameStatus");
            remote.disconnect();
        }
    }, [currentScreen]);


    return <div id="App">
        <GlobalContext.Provider value={{ currentScreen, setCurrentScreen, resources, setResources, islandId, setIslandId }}>
            {currentScreen === "map" && <MapScreen gameInfo={gameInfo} />}
            {currentScreen === "isle" && <IsleScreen islandId={islandId} />}
            <Overlay gameInfo={gameInfo} />

        </GlobalContext.Provider>
    </div >
}
