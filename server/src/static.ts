import path from "node:path";
import express, { type Response, type Router } from "express";
import { StatusCodes } from "http-status-codes";

/** What Vite names a built chunk: `index-<hash>.js`; only those may be kept by the browser without asking */
const HASHED = /-[\w-]{8,}\.(?:js|css)$/;

function cacheHeaders(res: Response, file: string) {
    res.setHeader("Cache-Control", HASHED.test(file) ? "public, max-age=31536000, immutable" : "no-cache");
}

/**
 * One app built by Vite: its files, and its `index.html` for any other page, since the app routes in the browser.
 * A path whose last part has a dot is a missing file, not a page: it gets a 404.
 */
function app(dir: string): Router {
    const router = express.Router();
    router.use(express.static(dir, { index: false, setHeaders: cacheHeaders }));
    router.get("/{*page}", (req, res) => {
        if (path.posix.basename(req.path).includes(".")) {
            res.status(StatusCodes.NOT_FOUND).type("text").send("Not found");
            return;
        }
        res.setHeader("Cache-Control", "no-cache");
        res.sendFile(path.join(dir, "index.html"));
    });
    return router;
}

/**
 * The website and the game client from one folder, as the proxy serves them otherwise (PLATFORM.md, "URLs and
 * serving"): `client/` at /play/, `web/` everywhere else. The API is mounted at /api before them.
 */
export function serveApps(dir: string): Router {
    const router = express.Router();
    router.use("/play", app(path.join(dir, "client")));
    router.use(app(path.join(dir, "web")));
    return router;
}
