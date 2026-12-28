import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiTarget = process.env.SKYWAR_API_TARGET ?? "http://localhost:3000";
const port = Number(process.env.SKYWAR_CLIENT_PORT ?? 5174);

export default defineConfig({
    plugins: [react()],
    // The game is served at /play/, behind the website (web/), which proxies it in dev
    base: "/play/",
    resolve: { conditions: ["source"] },
    build: {
        // pixi.js alone is ~700 kB minified
        chunkSizeWarningLimit: 1200,
    },
    server: {
        port,
        strictPort: true,
        // SKYWAR_LAN=1 (npm run dev:lan): listen on the local network too, to open the site from a phone
        host: process.env.SKYWAR_LAN ? true : undefined,
        // The page comes through the website's server; its hot reload talks to this one directly
        ws: { clientPort: port },
        proxy: {
            // Opened on its own port, the client calls /api/... here; forwarding removes the need for CORS
            "/api": {
                target: apiTarget,
                rewrite: (path) => path.replace(/^\/api/, ""),
            },
        },
    },
});
