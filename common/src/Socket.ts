import { GameInfo, IslandInfo } from "./Data";

export interface ServerToClientEvents {
    noArg: () => void;
    basicEmit: (a: number, b: string) => void;
    withAck: (d: string, callback: (e: number) => void) => void;

    islandInfoResponse: (island: IslandInfo) => void;
    islandStatus: (island: IslandInfo) => void;

    gameStatus: (game: GameInfo) => void;
}

export interface ClientToServerEvents {
    islandInfoRequest: (islandId: number) => void;

    // TODO: add all events

    // Player events
    startThere: (islandId: number) => void;

    // Game events
    gameStatus: () => void;

    // Building events
    buildBuilding: (islandId: number, x: number, y: number, type: string) => void;
    destroyBuilding: (islandId: number, x: number, y: number) => void;

    // Ship events
    buildShip: (islandId: number, type: string) => void;

    // Island events
    islandStatus: (islandId: number) => void;
}

export interface InterServerEvents {
}
