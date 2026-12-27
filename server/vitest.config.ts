import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: { conditions: ["source"] },
    ssr: { resolve: { conditions: ["source"] } },
    test: {
        include: ["test/**/*.test.ts"],
        environment: "node",
        coverage: {
            provider: "v8",
            include: ["src/**"],
            // Process bootstrap and the commands: covered by the end-to-end tests and adminCommand.test.ts
            exclude: ["src/index.ts", "src/bin/**"],
            reporter: ["text-summary", "lcov"],
            // A floor that must not go down: raise it when coverage rises (docs/CONVENTIONS.md, Tests)
            thresholds: { lines: 95, branches: 80, functions: 95, statements: 90 },
        },
    },
});
