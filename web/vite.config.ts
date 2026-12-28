import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The server's API, and the game client's dev server: the site is their one origin, as in production */
const apiTarget = process.env.SKYWAR_API_TARGET ?? "http://localhost:3000";
const playTarget = process.env.SKYWAR_PLAY_TARGET ?? "http://localhost:5174";

export default defineConfig({
    plugins: [react()],
    resolve: { conditions: ["source"] },
    server: {
        port: Number(process.env.SKYWAR_WEB_PORT ?? 5173),
        strictPort: true,
        // SKYWAR_LAN=1 (npm run dev:lan): listen on the local network too, to open the site from a phone
        host: process.env.SKYWAR_LAN ? true : undefined,
        proxy: {
            // The session cookie is the site's: the API and the game must come from the same origin
            "/api": {
                target: apiTarget,
                rewrite: (path) => path.replace(/^\/api/, ""),
            },
            // Only /play and /play/…: a page such as /players is the site's
            "^/play(/|$)": { target: playTarget },
        },
    },
});
