import { Stage, Container, Sprite, Text, Graphics } from '@pixi/react';
import { TextStyle } from 'pixi.js';

import React from 'react';
import { useCallback, ComponentProps } from 'react';

import { PlacedBuilding, BuildingType, ISLAND_GRID_MAX, Tile, ShipType, IslandInfo, Construction, ConstructionOrder, DataConstruct } from 'Common/Data';

import IslandInfoPanel from './IslandInfoPanel';
import { remote } from 'Client/Remote';
import { CLIENT_UPDATE_INTERVAL, GlobalContext } from 'Client/App';
import { Utils } from './Utils';

type Draw = ComponentProps<typeof Graphics>['draw'];

const stageProps = {
    width: 800,
    height: 500,
};

function getBuildlingSprite(building: string): string {
    return window.location.origin + "/assets/island/buildings/" + building + ".png";
}



let tile = window.location.origin + "/assets/island/buildings/dirt_0.png"
let background = window.location.origin + "/assets/background/island.jpg"

type isle = {
    grid: number[][];
}

let textStyle = new TextStyle({
    align: 'center',
    fontFamily: '"Source Sans Pro", Helvetica, sans-serif',
    fontSize: 8,
    fontWeight: '400',
    fill: ['#ffffff'],
})

function Rectangle({ x, y, width, height, color, alpha }: { alpha: number, x: number, y: number, width: number, height: number, color: number }) {
    const draw = useCallback<Draw>(
        (g) => {
            g.clear();
            g.beginFill(color);
            g.drawRect(x, y, width, height);
            g.endFill();
        },
        [x, y, width, height, color],
    );

    return <Graphics alpha={alpha} draw={draw} />;
}

function Building({ x, y, type, progress = 1 }: { x: number, y: number, type: BuildingType, progress: number }) {
    let spriteName = "";
    if (progress != 1) {
        if (progress == 0) {
            spriteName = "planned_";
        } else {
            spriteName = "progress_";
        }
        if (Construction.isBig(type)) {
            spriteName += "2x2";
        } else {
            spriteName += "1x1";
        }
    } else {
        spriteName = type;
    }
    let offsetX = 60 / 2;
    if (Construction.isBig(type)) {
        offsetX *= 2;
    }
    offsetX += -25 / 2
    return <>
        <Sprite x={x} y={y - 100 + 30} image={getBuildlingSprite(spriteName)} />
        {progress != 0 /* && progress != 1*/ && <Rectangle alpha={0.8} x={x + offsetX} y={y} width={25} height={5} color={0x555555} />}
        {progress != 0 /* && progress != 1*/ && <Rectangle alpha={1} x={x + offsetX} y={y} width={25 * progress} height={5} color={0x00ff00} />}
    </>
}

function IslandRenderer(
    { grid, placedBuildings, onTileClick, yard = [] }: {
        grid: number[][],
        placedBuildings: PlacedBuilding[],
        onTileClick: (x: number, y: number) => void,
        yard: DataConstruct[]
    }
) {
    let tiles = [];
    let debugPos = [];
    let debugLine = [];
    let masks = [];
    let [selectedTile, setSelectedTile] = React.useState(null);
    let [hoveredTile, setHoveredTile] = React.useState(null);

    const draw = useCallback<Draw>((g) => {
        g.clear();
        g.lineStyle(1, 0xff0000, 1);
        g.moveTo(30, 0);
        g.lineTo(60, 15);
        g.lineTo(30, 30);
        g.lineTo(0, 15);
        g.lineTo(30, 0);
    }, []);

    const whiteTile = useCallback<Draw>((g) => {
        g.clear();
        g.beginFill(0xffffff, 1);
        g.moveTo(30, 0);
        g.lineTo(60, 15);
        g.lineTo(30, 30);
        g.lineTo(0, 15);
        g.lineTo(30, 0);
        g.endFill();
    }, []);


    for (let x = 0; x < grid.length; x++) {
        for (let y = 0; y < grid[x].length; y++) {
            if (grid[x][y] !== 0) {
                let pixelCoord = Utils.tileToPixelCoord(x, y);
                tiles.push(
                    <React.Fragment key={"t" + x + "x" + y} >
                        <Sprite x={pixelCoord.x} y={pixelCoord.y} image={tile} />
                    </React.Fragment>
                )

                masks.push(<React.Fragment key={"m" + x + "x" + y} >
                    <Graphics
                        x={pixelCoord.x}
                        y={pixelCoord.y}
                        alpha={0}
                        draw={whiteTile}
                        eventMode={"static"}
                        pointerdown={
                            (e) => {
                                setSelectedTile({ x: x, y: y });
                                onTileClick(x, y);
                            }
                        }
                        pointerover={
                            (e) => {
                                setHoveredTile({ x: pixelCoord.x, y: pixelCoord.y });
                            }
                        }
                        pointerout={
                            (e) => {
                                setHoveredTile(null);
                            }
                        } />
                </React.Fragment>
                );
                debugLine.push(
                    <React.Fragment key={"debug" + x + "x" + y} >
                        <Graphics x={pixelCoord.x} y={pixelCoord.y} draw={draw} />
                    </React.Fragment>
                );
                debugPos.push(
                    <React.Fragment key={"pos" + x + "x" + y} >
                        <Text text={"" + x + "," + y} style={textStyle} x={pixelCoord.x + 20} y={pixelCoord.y + 5} />
                    </React.Fragment>
                )
            } else {
                if (x === 0 || y === 0 || x === ISLAND_GRID_MAX - 1 || y === ISLAND_GRID_MAX - 1) continue;
                let top = grid[x][y - 1] !== 0;
                let bottom = grid[x][y + 1] !== 0;
                let left = grid[x - 1][y] !== 0;
                let right = grid[x + 1][y] !== 0;

                let borderSprite = null;
                let borderSpriteName = null;
                let pixelCoord = Utils.tileToPixelCoord(x, y);


                // Simple bottom border
                if (top && !bottom && !left && !right) {
                    pixelCoord.x += 20;
                    pixelCoord.y += 2;
                    borderSpriteName = "1005.png";
                }


                // Simple right border
                if (!top && !bottom && left && !right) {
                    borderSpriteName = "994.png";
                }

                // Simple top border
                if (!top && bottom && !left && !right) {
                    pixelCoord.y += 11;
                    borderSpriteName = "1021.png";
                }

                // Simple left border
                if (!top && !bottom && !left && right) {
                    pixelCoord.x += 22;
                    pixelCoord.y += 18
                    borderSpriteName = "1010.png";
                }

                // Bottom right border
                if (top && !bottom && left && !right) {
                    borderSpriteName = "1008.png";
                }

                // Bottom right border
                if (top && bottom && left && !right) {
                    borderSpriteName = "1027.png";
                }

                // enclave
                if (top && bottom && left && right) {
                    borderSpriteName = "1035.png";
                }

                // Top and bottom
                if (top && bottom && !left && !right) {
                    borderSpriteName = "1025.png";
                }

                if (!top && bottom && !left && right) {
                    pixelCoord.y += 11;
                    borderSpriteName = "1029.png";
                }

                if (!top && bottom && left && !right) {
                    borderSpriteName = "1023.png";
                }

                if (top && !bottom && !left && right) {
                    pixelCoord.x += 21;
                    borderSpriteName = "1017.png";
                }

                if (top && bottom && !left && right) {
                    borderSpriteName = "1033.png";
                }

                if (top && !bottom && left && right) {
                    borderSpriteName = "1019.png";
                }

                if (!top && bottom && left && right) {
                    borderSpriteName = "1031.png";
                }

                if (!top && !bottom && left && right) {
                    borderSpriteName = "1015.png";
                }

                if (borderSpriteName != null) {
                    tiles.push(<React.Fragment key={"b" + x + "x" + y} >
                        <Sprite x={pixelCoord.x} y={pixelCoord.y} image={window.location.origin + "/assets/island/" + borderSpriteName} />
                    </React.Fragment>);
                }

            }
        }
    }
    let buildings = placedBuildings.sort((a, b) => {
        return a.y == b.y ? a.x - b.x : a.y - b.y;
    })
    let buildingTiles = buildings.map(
        (building, index) => {
            let pixelCoord = Utils.tileToPixelCoord(building.x, building.y);
            return <Building x={pixelCoord.x} y={pixelCoord.y} type={building.type} progress={building.progress} key={"building" + index} />
        }
    );
    yard.forEach((construct, idx) => {
        if (!construct.x || !construct.y) {
            return;
        }
        let pixelCoord = Utils.tileToPixelCoord(construct.x, construct.y);
        buildingTiles.push(
            <Building x={pixelCoord.x} y={pixelCoord.y} type={construct.type as BuildingType} progress={0} key={"yard" + idx} />
        )

    });
    buildingTiles.sort((a, b) => {
        return a.props.y == b.props.y ? a.props.x - b.props.x : a.props.y - b.props.y;
    });



    let min = { x: 40, y: 40, dist: 3200 };
    let max = { x: 0, y: 0, dist: 0 };
    for (let x = 0; x < grid.length; x++) {
        for (let y = 0; y < grid[x].length; y++) {
            if (grid[x][y] !== Tile.EMPTY) {
                let dist = Math.pow(x, 2) + Math.pow(y, 2);
                if (dist < min.dist) {
                    min = { x: x, y: y, dist: dist };
                }
                if (dist > max.dist) {
                    max = { x: x, y: y, dist: dist };
                }
            }
        }
    }
    let center = Utils.tileToPixelCoord((min.x + max.x) / 2, (min.y + max.y) / 2);
    return <Stage {...stageProps}>
        <Sprite image={background} />
        <Container x={250} y={-150}>
            {tiles}
            {buildingTiles}
            {/* {debugLine} */}
            {/* {debugPos} */}
            {masks}
            {hoveredTile != null ? <Graphics
                x={hoveredTile.x}
                y={hoveredTile.y}
                alpha={0.2}
                draw={whiteTile}></Graphics> : null}
        </Container>
    </Stage>
}

export default function IsleScreen({ islandId }: { islandId: number }) {
    let [islandInfo, setIslandInfo] = React.useState<IslandInfo>({
        type: "islands",
        id: islandId.toString(),
        attributes: {
            name: "Loading",
            x: 0,
            y: 0,
            population: 0,
            food: 0,
            attack: 0,
            defense: 0,
            grid: [],
            availableConstructions: [],
            placedBuildings: [],
            fleet: null,
            owner: null,
            events: [],
            yard: []
        }
    });
    let [showBuldingSelector, setShowBuldingSelector] = React.useState<boolean>(false);
    let lastSelectedTile = React.useRef({ x: 0, y: 0 });
    let buildingYard = islandInfo.attributes.yard.filter((construct) => {
        return construct.counter.start == -1 && Construction.isBuilding(construct.type);
    });
    const ctx = React.useContext(GlobalContext);

    function updateInfo() {
        remote.getIslandInfo(islandId).then((res) => {
            if (res) {
                setIslandInfo(res.data);
                if (res.data.attributes.yard.length != 0) {
                    let diff = (res.data.attributes.yard[0].counter.end - ctx.gameInfo.attributes.currentTime);
                    console.log("diff ", diff, " ticks");
                    diff *= ctx.gameInfo.attributes.tickDuration * 1000
                    diff = Math.max(500, diff);
                    console.log("setting timeout", diff);
                    setTimeout(updateInfo, diff);

                }
            }
        });

    }

    React.useEffect(() => {
        updateInfo();
        // remote.sendIslandInfoRequest(islandId);


        return () => {

        }
    }, [islandId]);
    console.log("rendering", islandInfo);
    return <div className="screen" id="isle-screen">
        <IslandRenderer grid={islandInfo.attributes.grid} placedBuildings={islandInfo.attributes.placedBuildings} yard={buildingYard}
            onTileClick={
                (x, y) => {
                    console.log("selected", x, y);
                    lastSelectedTile.current = { x: x, y: y };
                    setShowBuldingSelector(true);
                }
            } />
        <IslandInfoPanel
            islandInfo={islandInfo}
            showBuildingSelector={showBuldingSelector}
            onBuildingSelected={(type) => {
                setShowBuldingSelector(false);

                if (!type) {
                    return;
                }
                console.log("ordered", type, "on", lastSelectedTile.current.x, lastSelectedTile.current.y, "(", islandId, ")");
                remote.sendBuildBuilding(
                    islandId,
                    lastSelectedTile.current.x,
                    lastSelectedTile.current.y,
                    type).then((res) => {
                        // TODO: check if the building was placed
                        updateInfo();
                    });
            }}
            onShipSelected={(type) => {
                console.log("ordered", type, "on", islandId);
                remote.sendBuildShip(
                    islandId,
                    type)
                    .then((res) => {
                        // TODO: check if the building was placed
                        updateInfo();
                    });

            }} />
    </div>
}
