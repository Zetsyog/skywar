import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["test/**/*.test.ts"],
        environment: "node",
        coverage: {
            provider: "v8",
            include: ["src/**"],
            reporter: ["text-summary", "lcov"],
            // A floor that must not go down: raise it when coverage rises (docs/CONVENTIONS.md, Tests)
            thresholds: { lines: 95, branches: 95, functions: 95, statements: 95 },
        },
    },
});
