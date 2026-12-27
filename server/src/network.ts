import type { Response as ExpressResponse } from "express";
import { StatusCodes } from "http-status-codes";
import type { ResponseWithErrors } from "ts-json-api";
import type { ZodType } from "zod";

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
 * @returns a JSON:API error document with a single error
 */
export function errorDocument(status: StatusCodes, title: string, detail: string, pointer: string): ResponseWithErrors {
    return {
        errors: [{ status: status.toString(), title, detail, source: { pointer } }],
    };
}

export function sendError(res: ExpressResponse, status: StatusCodes, title: string, detail: string, pointer: string) {
    res.status(status).json(errorDocument(status, title, detail, pointer));
}

/** Reply 200 with an empty JSON:API document */
export function sendEmptyOk(res: ExpressResponse) {
    res.status(StatusCodes.OK).json({ data: [] });
}

/** Reply 200 with a JSON:API document whose primary data is `data` */
export function sendOk(res: ExpressResponse, data: unknown) {
    res.status(StatusCodes.OK).json({ data });
}

/**
 * Validate a request body against its schema.
 * @throws HttpError 400 listing every problem
 */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
        const detail = parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ");
        throw new HttpError(StatusCodes.BAD_REQUEST, "Invalid request body", detail);
    }
    return parsed.data;
}

/** Reply 200 with a JSON:API document whose primary data is `data`, and its meta (a page of a list) */
export function sendPage(res: ExpressResponse, data: unknown, meta: unknown) {
    res.status(StatusCodes.OK).json({ data, meta });
}

/**
 * @returns the id in a path, a positive integer
 * @throws HttpError 404 naming what has no such id: an id that is no number names nothing either
 */
export function pathId(raw: string | undefined, what: string): number {
    const id = Number(raw);
    if (!Number.isSafeInteger(id) || id < 0) {
        throw new HttpError(StatusCodes.NOT_FOUND, `${what} not found`, `No ${what.toLowerCase()} has this id`);
    }
    return id;
}
