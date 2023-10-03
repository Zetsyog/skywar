import { io, Socket } from "socket.io-client"
import { ClientToServerEvents, ServerToClientEvents } from "Common/Socket";

class RemoteServer {

    url: string;
    socket: Socket<ServerToClientEvents, ClientToServerEvents>;

    constructor(url: string) {
        this.url = url;
        this.socket = io(url, {
            autoConnect: false
        });
    }

    connect(): void {
        this.socket.connect();
    }

    disconnect(): void {
        this.socket.disconnect();
    }

    sendIslandInfoRequest(id: number): void {
        this.socket.emit("islandStatus", id);
    }

    sendStartThere(id: number): void {
    }

    sendBuildBuilding(id: number, x: number, y: number, type: string): void {
        this.socket.emit("buildBuilding", id, x, y, type);
    }

    sendBuildShip(id: number, type: string): void {
        this.socket.emit("buildShip", id, type);
    }

    sendGameStatusRequest() {
        this.socket.emit("gameStatus");
    }
}

const REMOTE_SERVER_URL = "http://127.0.0.1:3000";


export const remote = new RemoteServer(REMOTE_SERVER_URL);