import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const apiTarget = process.env.SKYWAR_API_TARGET ?? "http://localhost:3000";

export default defineConfig({
    plugins: [react()],
    resolve: { conditions: ["source"] },
    build: {
        // pixi.js alone is ~700 kB minified
        chunkSizeWarningLimit: 1200,
    },
    server: {
        port: 5173,
        proxy: {
            // The client calls /api/...; forwarding removes the need for CORS in dev
            "/api": {
                target: apiTarget,
                rewrite: (path) => path.replace(/^\/api/, ""),
            },
        },
    },
});
