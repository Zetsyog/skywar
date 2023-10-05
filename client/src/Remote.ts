import { BuildingType, GameInfo, IslandInfo, Request, ShipType } from "Common/Data";
import { Response } from "ts-json-api";

type IslandItemResponse = Response<IslandInfo>;
type GameItemResponse = Response<GameInfo>;
class RemoteServer {

    url: string;

    constructor(url: string) {
        this.url = url;
    }

    async getIslandInfo(id: number): Promise<IslandItemResponse> {
        return fetch(this.url + "/island/" + id, {
            method: "GET",
            headers: {
                "Content-Type": "application/json"
            }
        })
            .then((response) => response.json())
            .then((data) => {
                return data;
            })
            .catch((error) => {
                console.error("Error:", error);
                return null;
            });
    }

    async getGameInfo(): Promise<GameItemResponse> {
        return fetch(this.url, {
            method: "GET",
            headers: {
                "Content-Type": "application/json"
            }
        })
            .then((response) => response.json())
            .then((data) => {
                let res = data as GameItemResponse;
                return res;
            })
            .catch((error) => {
                console.error("Error:", error);
                return null;
            });
    }

    sendStartThere(id: number): void {
    }

    /**
     * Send a request to build a building at the given coordinate
     * @param id Island id
     * @param x 
     * @param y 
     * @param type 
     * @returns 
     */
    async sendBuildBuilding(id: number, x: number, y: number, type: BuildingType): Promise<void> {
        let req: Request.BuildRequest = {
            islandId: id,
            type: type,
            x: x,
            y: y
        }
        return fetch(this.url + "/build", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                islandId: id,
                x: x,
                y: y,
                type: type
            })
        }).then((response) => {
            // TODO: handle errors
        }).catch((error) => {
            console.error("Error:", error);
        });
    }

    /**
     * Send a request to build a ship
     * @param id Island id
     * @param type 
     * @returns 
     */
    async sendBuildShip(id: number, type: ShipType): Promise<void> {
        let req: Request.BuildRequest = {
            islandId: id,
            type: type
        }
        return fetch(this.url + "/build", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                islandId: id,
                type: type
            })
        }).then((response) => {
            // TODO: handle errors
        }).catch((error) => {
            console.error("Error:", error);
        });
    }

}

const REMOTE_SERVER_URL = "http://127.0.0.1:3000/game/0";


export const remote = new RemoteServer(REMOTE_SERVER_URL);