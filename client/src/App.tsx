import Overlay from "Skywar/components/Overlay"
import MapScreen from "Skywar/components/MapScreen"
import IsleScreen from "Skywar/components/IsleScreen"
import IslandInfoPanel from "Skywar/components/IslandInfoPanel"
import { IslandInfo } from "Skywar/models/IslandInfo"
import { Ship } from "Skywar/Data"


import React from "react"

export const GlobalContext = React.createContext(null);


export default function App() {
    const [currentScreen, setCurrentScreen] = React.useState("isle");
    const [resources, setResources] = React.useState({
        materials: 564,
        ether: 123,
    });
    const [race, setRace] = React.useState(0);

    let [islandInfo, setIslandInfo] = React.useState({
        name: "Ile du Comte Dif",
        population: 12,
        food: 13,
        attack: 4,
        defense: 2,

        grid: [
            []
        ],

        events: [],
        availableShips: [
            {
                type: Ship.APICOPTER,
                materialCost: 30,
                etherCost: 0,
                populationCost: 1,
                timeCost: 360,
                inQueue: 5
            },
            {
                type: Ship.DRAKKAR,
                materialCost: 30,
                etherCost: 10,
                populationCost: 1,
                timeCost: 360,
                inQueue: 0
            },
            {
                type: Ship.HARPIE,
                materialCost: 15,
                etherCost: 5,
                populationCost: 1,
                timeCost: 360,
                inQueue: 15
            }
        ],

        yard: [
            {
                type: Ship.APICOPTER,
                counter: {
                    start: Date.now(),
                    end: Date.now() + 3600000
                },
                progress: 0.36
            }
        ]
    });

    return <div id="App">
        <GlobalContext.Provider value={{ currentScreen, setCurrentScreen, resources, setResources }}>
            {currentScreen === "map" && <MapScreen />}
            {currentScreen === "isle" && <IsleScreen />}
            {currentScreen === "isle" && <IslandInfoPanel islandInfo={islandInfo} />}
            <Overlay />

        </GlobalContext.Provider>
    </div >
}
