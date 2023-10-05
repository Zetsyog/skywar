import { BuildingType, Construction, Request as DataRequest, ISLAND_GRID_MAX, ShipType } from "Common/Data"
import { StatusCodes } from "http-status-codes";
import { ResponseWithErrors, Response } from "ts-json-api";
import { Response as ExpressResponse } from "express"

export class BuildRequest implements DataRequest.BuildRequest {
    islandId: number;
    type: ShipType | BuildingType;
    x?: number;
    y?: number;

    constructor(data: any) {
        this.islandId = data.islandId;
        this.type = data.type;
        this.x = data.x;
        this.y = data.y;
    }

    validate() {
        if (isNaN(this.islandId)) throw new Error("islandId is not a number");
        if (this.x) {
            if (isNaN(this.x)) throw new Error("x is not a number");
            if (this.x < 0 || this.x >= ISLAND_GRID_MAX)
                throw new Error("Invalid x coordinate");
        }
        if (this.y) {
            if (isNaN(this.y)) throw new Error("y is not a number");
            if (this.y < 0 || this.y >= ISLAND_GRID_MAX)
                throw new Error("Invalid y coordinate");
        }
        if (!Construction.isBuilding(this.type) && !Construction.isShip(this.type))
            throw new Error("Invalid construction type");
    }
}

/**
 * Namespace for network related helper functions
 */
export namespace Network {
    /**
     * Generate a json-api error response with a single error
     * @param status 
     * @param title 
     * @param detail 
     * @param poitner 
     * @returns 
     */
    export function errorResponseWithPointer(status: string | number, title: string, detail: string, poitner: string): ResponseWithErrors {
        return {
            errors: [
                {
                    status: status.toString(),
                    title: title,
                    detail: detail,
                    source: {
                        pointer: poitner
                    }
                }
            ]
        }
    }

    export function sendErrorResponseWithPointer(res: ExpressResponse, status: StatusCodes, title: string, detail: string, poitner: string) {
        res.status(status).json(errorResponseWithPointer(status, title, detail, poitner));
    }

    export function okResponse(): Response {
        return {
            data: []
        }
    }
    export function sendEmptyOkResponse(res: ExpressResponse) {
        res.status(StatusCodes.OK).json(okResponse());
    }

    export function sendOkResponseWithData(res: ExpressResponse, data: any) {
        res.status(StatusCodes.OK).json({
            data: data
        });
    }
}