import type { RequestHandler } from "express";
import { StatusCodes } from "http-status-codes";
import { HttpError } from "../../network.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Refuse a request that changes something when a browser sends it from another site (CSRF). The browser says
 * where it comes from in `Origin`, and in `Sec-Fetch-Site` when it sends no Origin. A request with neither does
 * not come from a browser page (the fake players, the tools) and carries no cookie of a player's: it passes.
 * @param allowed the origins of the site and the game (`https://example.org`)
 */
export function originCheck(allowed: readonly string[]): RequestHandler {
    const origins = new Set(allowed);
    return (req, _res, next) => {
        if (SAFE_METHODS.has(req.method)) {
            next();
            return;
        }
        const origin = req.header("origin");
        const refused =
            origin !== undefined ? !origins.has(origin) : req.header("sec-fetch-site")?.toLowerCase() === "cross-site";
        if (refused) {
            throw new HttpError(StatusCodes.FORBIDDEN, "Forbidden origin", "This request must come from the site");
        }
        next();
    };
}
