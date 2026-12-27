# Code conventions

These rules apply to all code in `common/`, `engine/`, `server/`, `client/` and `e2e/`. `archive/` is the original game
and is never edited.

Most rules are enforced by `npm run lint` (configured in [`eslint.config.js`](../eslint.config.js)); the ones
marked _(review)_ are checked in code review. When a rule and the code disagree, fix the code or change the rule
here and in the lint config in the same change: never leave them apart.

For how the code is organised, see [ARCHITECTURE.md](ARCHITECTURE.md); for day-to-day commands,
[DEVELOPMENT.md](DEVELOPMENT.md).

## 1. Tooling

- TypeScript in strict mode, ES modules, Node.js 24. The compiler options in
  [`tsconfig.base.json`](../tsconfig.base.json) (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, ...)
  are not relaxed per workspace.
- Prettier decides formatting (120 columns, 4 spaces). Do not discuss style that Prettier decides, and do not
  hand-format against it.
- ESLint runs `typescript-eslint`'s `strict-type-checked` and `stylistic-type-checked` sets plus the rules below.
  Lint has no warnings, only errors.
- **Disabling a rule** is allowed for one line, with the reason after `--`:

    ```ts
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- typed as always set, but undefined during init
    ```

    File-wide disables are only for wrong third-party typings (see `server/src/logger.ts`).

## 2. Files and naming

| What                                 | Style                        | Example                              |
| ------------------------------------ | ---------------------------- | ------------------------------------ |
| Files and directories                | camelCase                    | `gameRouter.ts`, `worldGenerator.ts` |
| React component files                | PascalCase, as the component | `IslandInfoPanel.tsx`                |
| Types, interfaces, enums, classes    | PascalCase                   | `BuildingDef`, `GameRuleError`       |
| Enum members, module-level constants | UPPER_SNAKE                  | `BuildingType.WATCH_TOWER`, `TILE_W` |
| Functions, variables, parameters     | camelCase                    | `islandIncome`, `growTime`           |
| React components                     | PascalCase                   | `function Overlay()`                 |
| Unused parameters                    | leading `_`                  | `(_req, res) => ...`                 |

- One exported component per `.tsx` file, named after the file. Small helper components used only in that file stay
  private to it.
- A name says what the thing is in the game's terms (`island`, `yard`, `fleet`), not in generic ones (`data`,
  `item`, `obj`). Booleans read as a question: `isUnique`, `hasBuilding`, `canAfford`.
- **Units in names.** Durations in the rules are in ticks and carry no suffix. Anything else says its unit:
  `intervalMs`, `nowMs`, `tickDuration` (documented as seconds where it is declared). _(review)_
- Properties are exempt from the naming rule, because they mirror external formats (JSON:API documents, HTTP
  headers, `GameConfig` keys taken from the original).

## 3. Modules

- **Named exports only.** No `export default`. A named export keeps one name across the codebase, so search and
  renames work. Config files (`*.config.ts`, `eslint.config.js`) are exempt because their tools require a default
  export.
- **No `namespace`.** A module is already a namespace: export plain functions (`sendOk`, `isBuildingType`).
- **Relative imports keep their extension:** `import { createGame } from "./game.ts"`. The build rewrites it.
- **The engine stays pure**: `engine/src/` imports only `@skywar/common`, `seedrandom` and itself. No Express, no
  winston, no Node I/O module, nothing of `server/` or `client/` (`no-restricted-imports`). The server imports the
  engine from `@skywar/engine` only, never by a path into `engine/src/`.
- **The server's games know nothing of the platform**: `server/src/game/` (the `GameHost`, its routes, events and
  history) never imports `server/src/platform/`, `server/src/db/` or `server/src/persistence.ts`
  (`import-x/no-restricted-paths`). The platform and persistence drive the games through the `GameHost`.
- **Shared code is imported from `@skywar/common`**, never by a relative path into another workspace
  (`import-x/no-relative-packages`).
- **Type-only imports** use inline `type`: `import { tileAt, type Tile } from "@skywar/common"`.
- **Import order** is enforced and auto-fixed: Node built-ins, packages, `@skywar/*`, then relative paths, each
  sorted alphabetically, with no blank lines between them.
- **No import cycles** (`import-x/no-cycle`).
- **Barrel files** (`export * from`) only at a package entry point (`common/src/index.ts`) and at the entry of a
  rule system (`engine/src/rules/index.ts`, `common/src/rules/index.ts`).

## 4. Types

- No `any`, explicit or inferred. Values from outside (request bodies, `JSON.parse`, `fetch`) are `unknown` until
  validated, with a zod schema from `common/src/requests.ts` on the server.
- No `as` casts, except at an I/O boundary where the shape is known by contract (a JSON:API response in
  `client/src/remote.ts`). _(review)_
- **No non-null assertions (`!`) in `src/`.** Check the value and handle the missing case; if it cannot happen,
  throw an `Error` that says so. Tests may use `!`.
- `noUncheckedIndexedAccess` is on: `array[i]` may be `undefined`. Read island grids with `tileAt(grid, x, y)`,
  which treats out-of-grid coordinates as void.
- Object shapes are `interface`s (`consistent-type-definitions`). Use `type` for unions, aliases and mapped types.
- Variants are unions tagged by `kind` (`Production = BuildingProduction | ShipProduction`), and a `switch` over
  them handles every case (`switch-exhaustiveness-check`).
- Use `===` and `!==` only (`eqeqeq`), and `??` / `?.` rather than `||` / `&&` chains for null checks.

## 5. Game state and rules (engine)

These rules keep a game saveable with `JSON.stringify` and replayable from its seed.
`engine/test/state.test.ts` checks this.

- **The state is plain data**: the interfaces in `engine/src/state.ts`. No classes, no functions, no cycles. Objects
  refer to each other by id (`island.ownerId`), not by reference.
- **Bump `STATE_VERSION`** (`engine/src/state.ts`) with any change to the shape of the state, so a server never
  restores a saved game it cannot read. The same goes for the schema: a released migration is never edited; add the
  next one to `server/src/db/migrations.ts`.
- **Do not store what can be derived.** Food, attack, defense, income and available constructions are computed when
  needed (`islandModifiers`, `availableConstructions`).
- **Randomness only through `withRng(game, rng => ...)`**, never `Math.random()`. The generator state lives in
  `game.rngState`.
- **Stats come from the tables** in `@skywar/common` (`getBuildingDef`, `getShipDef`), never from the state.
- **Rules are functions** that take the game (or part of it) and change it. They live in
  `engine/src/rules/<system>.ts`, hold no state of their own, and are called from `tick()` or `applyOrder`. A route
  validates and translates the request into an `Order`, and `applyOrder` (`engine/src/orders.ts`) calls one rule;
  the rule itself is never written in the route.
- **A refused order throws `GameRuleError`** with a message the player can read.
- **Visibility is decided only in `engine/src/views.ts`.** Nothing else turns state into what a client receives.
- **Ported rules cite their source** in the archive, as file and symbol: `// archive/com/Race0.hx getIsleBuildTime`.
  When the modern rule differs on purpose, say why. _(review)_

## 6. Classes

Use functions and plain data. Classes are allowed only for:

- `Error` subclasses (`GameRuleError`, `HttpError`, `ApiError`);
- long-lived services that own resources, such as `InProcessGameHost` (the games and a timer).

Anything else, such as a builder holding a random generator, is a set of functions with an explicit context
argument (see `worldGenerator.ts`). _(review)_

## 7. Errors

- Throw `Error` instances, never strings or plain objects.
- On the server, throw `HttpError` for protocol problems (bad id, unknown game) and `GameRuleError` for refused
  orders. The handler in `app.ts` turns both into JSON:API error documents; anything else becomes a logged 500.
- Never swallow an error: an empty `catch` is not allowed. A `catch` either handles the error, logs it, or adds
  context and rethrows.
- In the client, all HTTP goes through `remote.ts`, which turns error documents into `ApiError`. Components show
  `err.message` to the player with `notify()`.
- One game failing a tick must not stop the others: `InProcessGameHost.update()` catches and logs per game. Keep this
  boundary; do not add more catch-alls inside the rules.

## 8. Logging

- Server and engine code log through `getLogger("module")`, named after the file. No `console` on the server, in the
  engine or in `common` (`no-console`). The engine's `getLogger` (`engine/src/log.ts`) goes to winston once the
  server calls `setLogSink`; until then it is silent. The client may use `console.warn` and `console.error`.
- Messages use printf placeholders, not string building: `logger.debug("island %d: started %s", island.id, type)`.
  Arguments without a placeholder are dropped.
- Levels:
    - `debug` for per-tick detail;
    - `info` for lifecycle (game started, server listening);
    - `warn` for a refused internal call that should not happen;
    - `error` for a failure caught at a boundary.

## 9. Client and website

These hold for the game client (`client/`) and the website (`web/`) alike.

- Function components with typed props.
- The rules of hooks are enforced (`react-hooks`). Disabling `exhaustive-deps` needs the reason in the comment, as
  in `hooks/usePolling.ts`.
- **No game rules in the client.** It reads stats from `@skywar/common` to display them, and the server decides.
  Refused orders come back as errors.
- **The client behaves as the original.** A client-only change of behaviour gets a setting in the "Changes from
  the original" section of `client/src/settings.ts`, whose default is the original's behaviour unless the change
  is a fix. A change that cannot have one gets a line in
  [ORIGINAL_CLIENT.md](ORIGINAL_CLIENT.md#changes-from-the-original) saying why. _(review)_
- **Every text a player reads goes through the translation layer** (i18next, `common/src/i18n/`): no text in
  the code, only keys. The texts are in `common/src/i18n/en/` (`client` for the game client, `web` for the
  website, `game` for the names and descriptions of the rules' types). Components take `t` from
  `useTranslation("client")`; modules outside React import it from `client/src/i18n.ts`; the game's texts come
  from the functions of `common/src/lang.ts`; the website's pages take `t` from `useTranslation("web")` (`constructionName`, `technologyText`, …). A count goes in `count`,
  with `_one` and `_other` keys, never "unit(s)". `i18next/no-literal-string` catches text left in JSX; the
  attributes (`aria-label`, `title`, `placeholder`) are checked in review. _(review)_
- Pixi classes used as JSX elements are registered in `client/src/pixi.ts`.
- Browser-only state (screen, selection) stays in React state. Game data comes from polling `remote`.
- Environment variables are declared in `client/src/env.d.ts`.
- **The website never imports the client, nor the client the website**: they meet through URLs and the session
  cookie, and what both need goes in `@skywar/common` (`ApiError`, the account types). The site loads no Pixi.
- A page of the website is a component in `web/src/pages/`, routed in `web/src/routes.tsx`; a page that needs a
  login sits under `RequireAccount` there. API calls go through `web/src/api.ts`.

## 10. Comments and documentation

- English only. Comments copied from the archive are translated.
- A comment says _why_, or what the code cannot say itself (units, invariants, the rule being ported). Do not
  restate the code.
- Exported functions get a TSDoc comment unless their name and types already say everything. Use `@returns` for
  what a check returns (`null` when allowed, otherwise the reason).
- Every `TODO` has a tag:
    - `TODO(<feature>)` for a [ROADMAP.md](ROADMAP.md) feature, e.g. `race1`;
    - `TODO(audit-N.N)` for an [AUDIT.md](AUDIT.md) item;
    - `TODO(cleanup)` for a local improvement.

    For example: `// TODO(race1): the Dangren tables`.

- No commented-out code. Git keeps the history.
- A change that adds an endpoint, a variable or a system updates [API.md](API.md),
  [DEVELOPMENT.md](DEVELOPMENT.md) or [ARCHITECTURE.md](ARCHITECTURE.md) in the same change.

## 11. Tests

### What needs a test

- **Every new rule or endpoint comes with tests** in the same change, covering both what it allows and what it
  refuses.
- **Every bug fix comes with a regression test** that fails without the fix. Name it after the behaviour, not the
  ticket.
- A new building or ship is covered by the table tests in `common/test/tables.test.ts` (sprites, requirements,
  values). Add its values to the archive fixture when it is ported from the archive.

### Where tests go

| Level               | Where                         | Runs with          |
| ------------------- | ----------------------------- | ------------------ |
| Rules, views, state | `engine/test/**/*.test.ts`    | `npm test`         |
| API, tick loop      | `server/test/**/*.test.ts`    | `npm test`         |
| Tables, schemas     | `common/test/**/*.test.ts`    | `npm test`         |
| Components, hooks   | `client/test/**/*.test.ts(x)` | `npm test`         |
| Website pages       | `web/test/**/*.test.ts(x)`    | `npm test`         |
| Whole game          | `e2e/**/*.spec.ts`            | `npm run test:e2e` |

Tests live in `test/`, never next to the code, so `src/` only holds what ships.

### How to write them

- **Deterministic.**
    - Use a fixed seed.
    - Use no wall clock: use `vi.useFakeTimers()` for timers and pass `now` explicitly where a function takes one.
    - Make no network calls outside the server under test.
- **Build state with the helpers**, not by hand:
    - `setupGame()` and `placeFinished()` in `engine/test/helpers.ts` (`placeFinished()` also in
      `server/test/helpers.ts`);
    - `gameInfo()` and `islandInfo()` in `client/test/fixtures.ts`.
- **One behaviour per `it`**, named as a sentence about the game: `"charges a building once, when it starts"`.
- **Test through the public functions** of a module (the ones `rules/index.ts` exports), not private helpers.
- **Components are tested as the player sees them**, with Testing Library queries by role and text. Do not test
  their internals. Pixi canvases are covered by the E2E tests.
- **Prefer exact expectations** (`toBe(750)`) to loose ones (`toBeGreaterThan(0)`), unless the exact value is not
  part of the behaviour.

### Coverage

`npm test` measures coverage of `engine/src`, `server/src` and `common/src`, and fails below the thresholds in
their `vitest.config.ts`. Raise the thresholds when coverage goes up. Never lower them
to get a change through.

## 12. Git

- **Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)**, checked in CI by
  commitlint:

    ```
    fix(production): wait for population before delivering a ship

    A finished ship was delivered even when the island had no inhabitant left,
    because population was only checked when the order started.
    ```

    - Types: `feat`, `fix`, `refactor`, `test`, `docs`, `build`, `ci`, `perf`, `chore`.
    - The scope is a workspace (`engine`, `server`, `client`, `common`) or a system (`production`, `economy`, `world`,
      `lint`), and is optional.
    - The subject is imperative, lower case, without a final period, 72 characters at most.
    - The body explains why. Mark a breaking change with `!` after the type and a `BREAKING CHANGE:` footer.

- **One topic per commit.** A refactor and a behaviour change go in separate commits, so the refactor can be
  checked by the unchanged tests.
- **Every commit passes `npm run check`.**
- **Branches** start from `main` and are named `<type>/<topic>`, for example `feat/fleet-travel`.
- Before pushing, run `npm run check` and `npm run format`.
