export namespace Utils {
    export function tileToPixelCoord(x: number, y: number): { x: number, y: number } {
        return {
            x: 30 * (x - y),
            y: 15 * (x + y)
        }
    }

    export function pixelToTileCoord(x: number, y: number): { x: number, y: number } {
        return {
            x: Math.floor((x * 8 + 15 * y) / 480),
            y: Math.floor((-8 * x + 15 * y) / 480)
        }
    }

}