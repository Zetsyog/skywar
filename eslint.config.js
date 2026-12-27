// Lint rules that enforce docs/CONVENTIONS.md. When you change a rule here, update the document too.
import js from "@eslint/js";
import vitest from "@vitest/eslint-plugin";
import i18next from "eslint-plugin-i18next";
import { importX } from "eslint-plugin-import-x";
import reactHooks from "eslint-plugin-react-hooks";
import unicorn from "eslint-plugin-unicorn";
import globals from "globals";
import tseslint from "typescript-eslint";

const testFiles = ["**/test/**/*.{ts,tsx}", "e2e/**/*.ts"];
const configFiles = ["**/*.config.{js,ts}"];

export default tseslint.config(
    {
        ignores: [
            "archive/",
            "**/dist/",
            "**/node_modules/",
            "**/coverage/",
            "logs/",
            "test-results/",
            "playwright-report/",
        ],
    },
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
    {
        languageOptions: {
            parserOptions: {
                projectService: { allowDefaultProject: ["*.js", "tools/*/*.mjs"] },
                tsconfigRootDir: import.meta.dirname,
            },
        },
        plugins: { "import-x": importX, unicorn },
        rules: {
            // Types
            "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
            "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
            "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
            "@typescript-eslint/switch-exhaustiveness-check": "error",
            "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
            eqeqeq: "error",

            // Naming (CONVENTIONS.md, "Files and naming")
            "unicorn/filename-case": ["error", { case: "camelCase" }],
            "@typescript-eslint/naming-convention": [
                "error",
                { selector: "default", format: ["camelCase"], leadingUnderscore: "allow" },
                // UPPER_CASE for constants, PascalCase for components, schemas and enum aliases
                { selector: "variable", format: ["camelCase", "UPPER_CASE", "PascalCase"], leadingUnderscore: "allow" },
                // PascalCase for React components
                { selector: "function", format: ["camelCase", "PascalCase"] },
                { selector: "typeLike", format: ["PascalCase"] },
                { selector: "enumMember", format: ["UPPER_CASE"] },
                // Properties mirror external formats (JSON:API, HTTP headers, config keys)
                { selector: ["property", "method"], format: null },
                { selector: "import", format: null },
            ],

            // Modules (CONVENTIONS.md, "Modules")
            "no-restricted-syntax": [
                "error",
                {
                    selector: "ExportDefaultDeclaration",
                    message: "Use a named export (see docs/CONVENTIONS.md).",
                },
                {
                    selector: "ExportSpecifier[exported.name='default']",
                    message: "Use a named export (see docs/CONVENTIONS.md).",
                },
            ],
            "import-x/order": [
                "error",
                {
                    groups: ["builtin", "external", "internal", ["parent", "sibling", "index"]],
                    pathGroups: [{ pattern: "@skywar/**", group: "internal" }],
                    pathGroupsExcludedImportTypes: ["builtin"],
                    "newlines-between": "never",
                    alphabetize: { order: "asc", caseInsensitive: true },
                },
            ],
            "import-x/no-cycle": "error",
            "import-x/no-relative-packages": "error",
            "import-x/no-duplicates": "error",
        },
    },
    {
        files: ["server/**/*.ts", "engine/**/*.ts", "common/**/*.ts", "e2e/**/*.ts", "*.{js,ts}"],
        languageOptions: { globals: globals.node },
    },
    {
        files: ["server/**/*.ts", "engine/**/*.ts", "common/**/*.ts"],
        rules: { "no-console": "error" },
    },
    {
        // The engine is pure rules over plain data: no HTTP, no logging library, no I/O, nothing of the server
        // (CONVENTIONS.md, "Modules")
        files: ["engine/src/**/*.ts"],
        rules: {
            "no-restricted-imports": [
                "error",
                {
                    paths: ["express", "cors", "http-status-codes", "winston", "@skywar/server", "@skywar/client"],
                    patterns: [
                        {
                            group: ["node:*", "fs", "fs/*", "http", "https", "net", "child_process", "worker_threads"],
                            message: "The engine does no I/O: the server does it.",
                        },
                        { group: ["**/server/**", "**/client/**"], message: "The engine never imports the apps." },
                    ],
                },
            ],
        },
    },
    {
        // The games know nothing of accounts, the database or the snapshots: the platform drives them through the
        // GameHost (CONVENTIONS.md, "Modules"; PLATFORM.md, "Server: one process, two layers")
        files: ["server/src/**/*.ts"],
        rules: {
            "import-x/no-restricted-paths": [
                "error",
                {
                    zones: [
                        {
                            target: "./server/src/game",
                            from: ["./server/src/platform", "./server/src/db", "./server/src/persistence.ts"],
                            message: "server/src/game/ never imports the platform, the database or persistence.",
                        },
                    ],
                },
            ],
        },
    },
    {
        files: ["client/**/*.{ts,tsx}", "web/**/*.{ts,tsx}"],
        languageOptions: { globals: globals.browser },
        plugins: { "react-hooks": reactHooks },
        rules: {
            ...reactHooks.configs.recommended.rules,
            "no-console": ["error", { allow: ["warn", "error"] }],
        },
    },
    {
        // Every text a player reads goes through the translation layer (CONVENTIONS.md, "Client")
        files: ["client/src/**/*.tsx", "web/src/**/*.tsx"],
        plugins: { i18next },
        rules: {
            "i18next/no-literal-string": [
                "error",
                {
                    mode: "jsx-text-only",
                    // The plugin's own (digits and punctuation, constants), then what is the same in every language:
                    // the game's name, and the signs and symbols drawn as text (➤, ×, "- ", "12/40")
                    words: { exclude: ["[0-9!-/:-@[-`{-~]+", "[A-Z_-]+", "OpenSkyWar", /^[\s\p{N}\p{P}\p{S}]+$/u] },
                },
            ],
        },
    },
    {
        // Component files are named after their component
        files: ["client/src/**/*.tsx", "web/src/**/*.tsx"],
        ignores: ["client/src/index.tsx", "web/src/index.tsx", "web/src/routes.tsx"],
        rules: { "unicorn/filename-case": ["error", { case: "pascalCase", checkDirectories: false }] },
    },
    {
        // Tests are named after the module they test: IslandInfoPanel.test.tsx, usePolling.test.tsx
        files: ["client/test/**/*.tsx", "web/test/**/*.tsx"],
        rules: {
            "unicorn/filename-case": [
                "error",
                { cases: { camelCase: true, pascalCase: true }, checkDirectories: false },
            ],
        },
    },
    {
        files: testFiles,
        plugins: { vitest },
        rules: {
            ...vitest.configs.recommended.rules,
            // expect(value, message) names the failing case in loops
            "vitest/valid-expect": ["error", { maxArgs: 2 }],
            "@typescript-eslint/no-non-null-assertion": "off",
        },
    },
    {
        files: ["e2e/**/*.ts"],
        rules: { "vitest/expect-expect": "off", "vitest/no-standalone-expect": "off" },
    },
    {
        files: configFiles,
        rules: { "no-restricted-syntax": "off" },
    },
    {
        files: ["**/*.js"],
        ...tseslint.configs.disableTypeChecked,
    },
);
