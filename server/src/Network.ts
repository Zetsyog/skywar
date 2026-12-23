import { StatusCodes } from "http-status-codes";
import type { ResponseWithErrors } from "ts-json-api";
import type { Response as ExpressResponse } from "express";

/**
 * Error carrying an HTTP status. Thrown from route handlers and turned into
 * a JSON:API error document by the error middleware.
 */
export class HttpError extends Error {
    readonly status: StatusCodes;
    readonly title: string;

    constructor(status: StatusCodes, title: string, detail: string) {
        super(detail);
        this.status = status;
        this.title = title;
    }
}

/**
 * Error raised by the game rules (not enough resources, tile taken, ...).
 * Reported to the client as a 400 with the message as detail.
 */
export class GameRuleError extends Error {}

/**
 * Namespace for network related helper functions
 */
export namespace Network {
    /**
     * Generate a json-api error response with a single error
     */
    export function errorResponseWithPointer(
        status: string | number,
        title: string,
        detail: string,
        pointer: string,
    ): ResponseWithErrors {
        return {
            errors: [
                {
                    status: status.toString(),
                    title: title,
                    detail: detail,
                    source: {
                        pointer: pointer,
                    },
                },
            ],
        };
    }

    export function sendErrorResponseWithPointer(
        res: ExpressResponse,
        status: StatusCodes,
        title: string,
        detail: string,
        pointer: string,
    ) {
        res.status(status).json(errorResponseWithPointer(status, title, detail, pointer));
    }

    export function sendEmptyOkResponse(res: ExpressResponse) {
        res.status(StatusCodes.OK).json({ data: [] });
    }

    export function sendOkResponseWithData(res: ExpressResponse, data: unknown) {
        res.status(StatusCodes.OK).json({ data: data });
    }
}
