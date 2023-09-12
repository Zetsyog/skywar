import { Stage, Container, Sprite, Text, Graphics } from '@pixi/react';
import { TextStyle } from 'pixi.js';
import { useCallback, ComponentProps } from 'react';
import React from 'react';
import { PlacedBuilding, Building, ISLAND_GRID_MAX, generateIslandGrid, Tile } from 'Skywar/Data';

type Draw = ComponentProps<typeof Graphics>['draw'];

const stageProps = {
    width: 800,
    height: 500,
    options: {
        backgroundAlpha: 0,
        antialias: true,
    },
};

function tileToPixelCoord(x: number, y: number): { x: number, y: number } {
    return {
        x: 30 * (x - y),
        y: 15 * (x + y)
    }
}

function pixelToTileCoord(x: number, y: number): { x: number, y: number } {
    return {
        x: Math.floor((x * 8 + 15 * y) / 480),
        y: Math.floor((-8 * x + 15 * y) / 480)
    }
}

function getBuildlingSprite(building: Building): string {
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


/*
let isle: isle = {
    grid: [
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ]
}
*/

let isle: isle = {
    grid: generateIslandGrid()
}

let buildings: PlacedBuilding[] = [
    {
        type: Building.TOWNHALL,
        x: 12,
        y: 13
    },


];

buildings.sort((a, b) => {
    return a.x == b.x ? a.y - b.y : a.x - b.x;
})


export default function IsleScreen() {
    const draw = useCallback<Draw>((g) => {
        g.clear();
        g.lineStyle(1, 0xff0000, 1);
        g.moveTo(30, 0);
        g.lineTo(60, 15);
        g.lineTo(30, 30);
        g.lineTo(0, 15);
        g.lineTo(30, 0);
    }, []);
    const mask = useCallback<Draw>((g) => {
        g.clear();
        g.beginFill(0xffffff, 1);
        g.moveTo(30, 0);
        g.lineTo(60, 15);
        g.lineTo(30, 30);
        g.lineTo(0, 15);
        g.lineTo(30, 0);
        g.endFill();
    }, []);
    let tiles = [];
    let debugPos = [];
    let debugLine = [];
    let masks = [];

    for (let y = 0; y < ISLAND_GRID_MAX; y++) {
        for (let x = 0; x < ISLAND_GRID_MAX; x++) {
            if (isle.grid[y][x] !== 0) {
                let pixelCoord = tileToPixelCoord(x, y);
                tiles.push(
                    <React.Fragment key={"t" + x + "x" + y} >
                        <Sprite x={pixelCoord.x} y={pixelCoord.y} image={tile} />
                    </React.Fragment>
                )
                masks.push(<React.Fragment key={"m" + x + "x" + y} >
                    <Graphics x={pixelCoord.x} y={pixelCoord.y} alpha={0} draw={mask} interactive={true} pointerdown={(e) => {
                        console.log("click on ", x, ";", y);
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
                let top = isle.grid[y - 1][x] !== 0;
                let bottom = isle.grid[y + 1][x] !== 0;
                let left = isle.grid[y][x - 1] !== 0;
                let right = isle.grid[y][x + 1] !== 0;

                let borderSprite = null;
                let borderSpriteName = null;
                let pixelCoord = tileToPixelCoord(x, y);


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
    let buildingTiles = buildings.map((building, index) =>
        <React.Fragment key={index} >
            <Sprite x={tileToPixelCoord(building.x, building.y).x} y={tileToPixelCoord(building.x, building.y).y - 100 + 30} image={getBuildlingSprite(building.type)} />
        </React.Fragment>
    );
    let min = { x: 40, y: 40, dist: 3200 };
    let max = { x: 0, y: 0, dist: 0 };
    for (let y = 0; y < ISLAND_GRID_MAX; y++) {
        for (let x = 0; x < ISLAND_GRID_MAX; x++) {
            if (isle.grid[y][x] !== Tile.EMPTY) {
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
    console.log("min", min);
    console.log("max", max);
    let center = tileToPixelCoord((min.x + max.x) / 2, (min.y + max.y) / 2);
    console.log("center", center);
    return <div className="screen" id="isle-screen">        <Stage {...stageProps}>
        <Sprite image={background} />
        <Container x={250} y={-150}>
            {tiles}
            {buildingTiles}
            {/* {debugLine} */}
            {/* {debugPos} */}
            {masks}
        </Container>
    </Stage>
    </div>
}
