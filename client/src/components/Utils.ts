import { DataConstruct, GameInfo } from "Common/Data"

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

    export function constructionTimeLeft(game: GameInfo, construction: DataConstruct): number {
        return (construction.counter.end * game.attributes.tickDuration) + game.attributes.startTime - Date.now();
    }

    export function toHHMMSS(ms: number): string {
        let seconds = Math.floor(ms / 1000);
        let minutes = Math.floor(seconds / 60);
        let hours = Math.floor(minutes / 60);
        seconds = seconds % 60;
        minutes = minutes % 60;
        return `${hours}h ${minutes}m ${seconds}s`;
    }

}