import { Fleet, GameInfo, ISLAND_GRID_MAX, IslandInfo, getGridCenterTile, getMinMaxGrid } from "Common/Data";

import { Stage, Container, Sprite, Text, Graphics } from '@pixi/react';
import * as PIXI from "pixi.js";
import React from 'react';
import Viewport from "./PixiViewport";
import { Utils } from "./Utils";
import { GlobalContext } from 'Client/App';
import FleetInfoPanel from "./FleetInfoPanel";
import { GlowFilter } from "@pixi/filter-glow";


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

enum MapState {
    IDLE,
    FLEET_INFO,
    FLEET_INFO_TARGET_SELECTED,
}

function Island({ island, onClick, onHover, onFleetSelected, isFleetGlowing }: { island: IslandInfo, onClick?: (island: IslandInfo) => void, onHover: (island: IslandInfo, hovered: boolean) => void, onFleetSelected: (island: IslandInfo) => void, isFleetGlowing: boolean }) {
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
            let filters = []
            if (isFleetGlowing) filters.push(new GlowFilter({ distance: 15, outerStrength: 2, color: 0xCC8601 }));
            return <Sprite key={idx} image={window.location.origin + "/assets/ship/icon/ic_" + ship.type + ".png"} x={x} y={y} filters={filters} />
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
                onHover(island, true);

            }}
            pointerout={(e) => {
                setHovered(false);
                onHover(island, false);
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



function WorldRenderer({ gameInfo, onFleetSelected, onIslandSelected, onIslandHovered, selectedFleetIslandId, targetIslands }:
    {
        gameInfo: GameInfo,
        onIslandHovered: (island: IslandInfo, hovered: boolean) => void,
        onFleetSelected: (island: IslandInfo) => void,
        onIslandSelected: (island: IslandInfo) => void,
        selectedFleetIslandId: number | null,
        targetIslands: number[] | null
    }
) {
    let islands = gameInfo.attributes.islands;
    let targetPoints: [number, number][] = [];
    let originPoint: [number, number] | null = null;
    let islandComponents = islands.map((island, i) => {
        if (targetIslands.includes(Number(island.id))) {
            targetPoints.push([island.attributes.x + MARGIN, island.attributes.y + MARGIN]);
        }
        if (selectedFleetIslandId == Number(island.id)) {
            originPoint = [island.attributes.x + MARGIN, island.attributes.y + MARGIN];
        }
        return <Island island={island} key={i} onClick={onIslandSelected}
            onFleetSelected={onFleetSelected}
            isFleetGlowing={selectedFleetIslandId == Number(island.id)}
            onHover={onIslandHovered} />
    });

    console.log(targetPoints, originPoint);

    const drawLine = React.useCallback<Draw>((g) => {
        g.clear();
        g.lineStyle(1, 0xCC8601, 1);
        if (originPoint) {
            console.log("drawing line");
            for (let targetPoint of targetPoints) {
                g.moveTo(originPoint[0], originPoint[1]);
                g.lineTo(targetPoint[0], targetPoint[1]);
            }
        }
    }, [targetIslands]);
    return <Stage {...stageProps}>
        <Viewport width={800} height={500} worldWidth={gameInfo.attributes.mapWidth + 2 * MARGIN} worldHeight={gameInfo.attributes.mapHeight + 2 * MARGIN}>
            <WorldBackground width={gameInfo.attributes.mapWidth + 2 * MARGIN} height={gameInfo.attributes.mapHeight + 2 * MARGIN} />
            {islandComponents}
            {originPoint && <Graphics draw={drawLine} />}
        </Viewport>
        {/* Background*/}

    </Stage>

}

export default function MapScreen({ gameInfo }: { gameInfo: GameInfo }) {
    const ctx = React.useContext(GlobalContext);

    let [selectedFleet, setSelectedFleet] = React.useState<[number, Fleet] | null>([0, gameInfo.attributes.islands[0].attributes.fleet]);
    let [targetIsland, setTargetIsland] = React.useState<number | null>(null);
    let [state, setState] = React.useState<MapState>(MapState.FLEET_INFO);


    return <div className="screen" id="map-screen">
        <WorldRenderer gameInfo={gameInfo}
            onIslandSelected={(island) => {
                if (state == MapState.IDLE) {
                    ctx.setIslandId(Number(island.id));
                    ctx.setCurrentScreen("isle");
                }
                else if (state == MapState.FLEET_INFO) {
                    setTargetIsland(Number(island.id));
                    setState(MapState.FLEET_INFO_TARGET_SELECTED);
                } else if (state == MapState.FLEET_INFO_TARGET_SELECTED) {
                    if (targetIsland == Number(island.id)) {
                        setTargetIsland(null);
                        setState(MapState.FLEET_INFO);
                    } else {
                        setTargetIsland(Number(island.id));
                    }
                }
            }}
            onFleetSelected={(island) => {
                if (state == MapState.IDLE) {
                    setSelectedFleet([Number(island.id), island.attributes.fleet]);
                    setState(MapState.FLEET_INFO);
                }
                else if (state == MapState.FLEET_INFO || state == MapState.FLEET_INFO_TARGET_SELECTED) {
                    setSelectedFleet(null);
                    setTargetIsland(null);
                    setState(MapState.IDLE);
                }
            }}
            onIslandHovered={(island, hovered) => {
                if (state == MapState.FLEET_INFO) {
                    if (hovered) {
                        setTargetIsland(Number(island.id));
                    }
                    else {
                        setTargetIsland(null);
                    }
                }
            }}
            targetIslands={[targetIsland]}
            selectedFleetIslandId={selectedFleet != null ? selectedFleet[0] : null} />
        {selectedFleet && <FleetInfoPanel fleet={selectedFleet[1]}></FleetInfoPanel>}
    </div>
}