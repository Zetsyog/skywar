import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react()],
    resolve: { conditions: ["source"] },
    ssr: { resolve: { conditions: ["source"] } },
    test: {
        include: ["test/**/*.test.{ts,tsx}"],
        environment: "happy-dom",
        setupFiles: ["test/setup.ts"],
    },
});
