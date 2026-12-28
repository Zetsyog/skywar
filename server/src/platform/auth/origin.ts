import type { RequestHandler } from "express";
import { StatusCodes } from "http-status-codes";
import { HttpError } from "../../network.ts";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Refuse a request that changes something when a browser sends it from another site (CSRF). The browser says
 * where it comes from in `Origin`, and in `Sec-Fetch-Site` when it sends no Origin. A request with neither does
 * not come from a browser page (the fake players, the tools) and carries no cookie of a player's: it passes.
 * @param allowed the origins of the site and the game (`https://example.org`)
 * @param allowLocalNetwork also let the pages of this machine's local network through (a private address, a name
 * ending in `.local`, `.lan`, `.home.arpa` or without a dot): a phone on the Wi-Fi opening the dev server
 */
export function originCheck(allowed: readonly string[], allowLocalNetwork = false): RequestHandler {
    const origins = new Set(allowed);
    return (req, _res, next) => {
        if (SAFE_METHODS.has(req.method)) {
            next();
            return;
        }
        const origin = req.header("origin");
        const refused =
            origin !== undefined
                ? !origins.has(origin) && !(allowLocalNetwork && isLocalNetworkOrigin(origin))
                : req.header("sec-fetch-site")?.toLowerCase() === "cross-site";
        if (refused) {
            throw new HttpError(StatusCodes.FORBIDDEN, "Forbidden origin", "This request must come from the site");
        }
        next();
    };
}

const PRIVATE_IPV4 = /^(?:10|127|192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}$/;

/** @returns whether the origin is a page of the local network: http(s) on a private address or a local name */
export function isLocalNetworkOrigin(origin: string): boolean {
    let url: URL;
    try {
        url = new URL(origin);
    } catch {
        return false;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const host = url.hostname;
    if (url.origin !== origin) return false;
    return (
        host === "localhost" ||
        host === "[::1]" ||
        PRIVATE_IPV4.test(host) ||
        !host.includes(".") ||
        /\.(?:local|lan|home\.arpa)$/.test(host)
    );
}
