import { Fleet, GameInfo, ISLAND_GRID_MAX, IslandInfo, getGridCenterTile, getMinMaxGrid } from "Common/Data";

import { Stage, Container, Sprite, Text, Graphics } from '@pixi/react';
import * as PIXI from "pixi.js";
import React from 'react';
import Viewport from "./PixiViewport";
import { Utils } from "./Utils";
import { GlobalContext } from 'Client/App';
import FleetInfoPanel from "./FleetInfoPanel";


type Draw = React.ComponentProps<typeof Graphics>['draw'];

const MARGIN = 60;
const SHIP_NCOLS = 6;
const SHIP_ICON_LEN = 22;


const stageProps = {
    width: 800,
    height: 500,
};

const TILE_SIZE = 4;

const textStyle = new PIXI.TextStyle({
    fill: 0xffffff,
    fontSize: 10,
});

const backgroundUrl = window.location.origin + "/assets/background/map.png";

function Island({ island, onClick, onFleetSelected }: { island: IslandInfo, onClick?: (island: IslandInfo) => void, onFleetSelected: (island: IslandInfo) => void }) {
    let [hovered, setHovered] = React.useState(false);

    let bgColor = hovered ? 0xaaaaaa : 0x000000;
    let tileCenter = getGridCenterTile(island.attributes.grid);
    let { min, max } = getMinMaxGrid(island.attributes.grid);

    let x = island.attributes.x + MARGIN;
    let y = island.attributes.y + MARGIN;
    const draw = React.useCallback<Draw>((g) => {
        g.clear();
        let matrix = new PIXI.Matrix();
        matrix.translate(-tileCenter.x, -tileCenter.y);
        matrix.rotate(Math.PI / 4);
        matrix.scale(TILE_SIZE * 1.5, (TILE_SIZE / 2) * 1.5);
        g.setMatrix(matrix);

        for (let x = 0; x < ISLAND_GRID_MAX; x++) {
            for (let y = 0; y < ISLAND_GRID_MAX; y++) {
                if (island.attributes.grid[x][y] == 0) continue;
                g.beginFill(bgColor);
                g.drawRect(x, y, 1, 1);
                g.endFill();
            }
        }
        g.beginFill(0xff0000)
        g.drawRect(tileCenter.x, tileCenter.y, 1, 1);
        g.endFill();
    }, [hovered]);
    let ships = null;
    let shipHeight = 0;
    let shipWidth = 0;
    if (island.attributes.fleet) {
        ships = island.attributes.fleet.ships.map((ship, idx) => {
            let colY = Math.floor(idx / SHIP_NCOLS);
            let y = colY * SHIP_ICON_LEN;
            let x = (idx - colY * SHIP_NCOLS) * SHIP_ICON_LEN;
            return <Sprite key={idx} image={window.location.origin + "/assets/ship/icon/ic_" + ship.type + ".png"} x={x} y={y} />
        });
        shipHeight = Math.floor(island.attributes.fleet.ships.length / SHIP_NCOLS) * SHIP_ICON_LEN;
        shipWidth = island.attributes.fleet.ships.length < SHIP_ICON_LEN ? ((island.attributes.fleet.ships.length - 1) % SHIP_NCOLS) * SHIP_ICON_LEN : (SHIP_NCOLS) * SHIP_ICON_LEN;
    }
    return <Container x={x} y={y}>
        <Graphics
            draw={draw}
            eventMode="static"
            pointerover={(e) => {
                setHovered(true);
            }}
            pointerout={(e) => {
                setHovered(false);
            }}
            pointerdown={(e) => {
                if (onClick) onClick(island);
            }}
        />
        {ships && <Container x={-shipWidth / 2} y={-shipHeight - SHIP_ICON_LEN} eventMode="static" onpointerdown={(e) => {
            onFleetSelected(island);
        }}>
            {ships}
        </Container>
        }
        <Text text={island.attributes.name} x={0} y={((max.y + 1) * TILE_SIZE) / 2} style={textStyle} anchor={0.5} />
        {island.attributes.owner && <Text text={island.attributes.owner.name} x={0} y={((max.y + 1) * TILE_SIZE) / 2 + 14} style={textStyle} anchor={0.5} />}
    </Container>
}

function WorldBackground({ width = 800, height = 500 }: { width?: number, height?: number }) {
    let maxRays = 40;
    let maxCircle = 10;
    let dist = Math.sqrt(width * width + height * height) / 2;
    let ray = 100;
    let angle = (Math.PI * 2) / maxRays;
    let centerX = width / 2;
    let centerY = height / 2;

    const draw = React.useCallback<Draw>((g) => {
        g.clear();
        g.lineStyle(1, 0xCC8601, 1);
        for (let i = 0; i < maxRays; i++) {
            let a = angle * i;
            let startX = 50 * Math.cos(a);
            let startY = 50 * Math.sin(a);
            let endX = dist * Math.cos(a);
            let endY = dist * Math.sin(a);
            g.moveTo(centerX + startX, centerY + startY);
            g.lineTo(endX + centerX, endY + centerY);

        }

        for (let i = 0; i < maxCircle; i++) {
            let radius = dist * Math.pow(i / maxCircle, 2);
            g.setMatrix
            g.drawCircle(centerX, centerY, radius);
        }
    }, []);

    return <>
        <Sprite image={backgroundUrl} width={width} height={height}></Sprite>
        <Graphics draw={draw} alpha={0.1} />
    </>


}

function WorldRenderer({ gameInfo, onFleetSelected, onIslandSelected }: { gameInfo: GameInfo, onFleetSelected: (island: IslandInfo) => void, onIslandSelected: (island: IslandInfo) => void }) {
    let islands = gameInfo.attributes.islands;
    let islandComponents = islands.map((island, i) => {
        return <Island island={island} key={i} onClick={onIslandSelected}
            onFleetSelected={onFleetSelected} />
    });
    console.log(gameInfo);
    return <Stage {...stageProps}>
        <Viewport width={800} height={500} worldWidth={gameInfo.attributes.mapWidth + 2 * MARGIN} worldHeight={gameInfo.attributes.mapHeight + 2 * MARGIN}>
            <WorldBackground width={gameInfo.attributes.mapWidth + 2 * MARGIN} height={gameInfo.attributes.mapHeight + 2 * MARGIN} />
            {islandComponents}
        </Viewport>
        {/* Background*/}

    </Stage>

}

export default function MapScreen({ gameInfo }: { gameInfo: GameInfo }) {
    const ctx = React.useContext(GlobalContext);

    let [selectedFleet, setSelectedFleet] = React.useState<Fleet | null>(null);
    return <div className="screen" id="map-screen">
        <WorldRenderer gameInfo={gameInfo}
            onIslandSelected={(island) => {
                if (selectedFleet == null) {
                    ctx.setIslandId(Number(island.id));
                    ctx.setCurrentScreen("isle");
                }
            }}
            onFleetSelected={(island) => {
                if (selectedFleet == null)
                    setSelectedFleet(island.attributes.fleet);
                else
                    setSelectedFleet(null);
            }} />
        {selectedFleet && <FleetInfoPanel fleet={selectedFleet}></FleetInfoPanel>}
    </div>
}