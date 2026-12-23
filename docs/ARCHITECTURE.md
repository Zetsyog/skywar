# Architecture

OpenSkyWar is a TypeScript monorepo with three npm workspaces:

```
common/  @skywar/common   types, enums, grid helpers and request schemas
server/  @skywar/server   game state and rules, REST API
client/  @skywar/client   React UI and Pixi rendering
```

The server is the only source of truth. The client holds no game logic: it fetches state over HTTP, draws it, and
sends orders. Every order is validated again on the server.

```
┌──────────── client (browser) ────────────┐        ┌──────────────── server (Node) ────────────────┐
│ App ── usePolling ──► Remote.ts ─────────┼─HTTP──►│ app.ts ─► GameManager.router ─► GameLogic     │
│  │                                       │  /api  │                │                    │         │
│  ├─ MapScreen  (Pixi, pixi-viewport)     │        │                ▼                    ▼         │
│  ├─ IsleScreen (Pixi)                    │        │        Map<id, Game> ── Island, Player        │
│  └─ Overlay / panels (DOM)               │        │                ▲                              │
└──────────────────────────────────────────┘        │   tick loop ───┘ (GameManager.start)          │
                                                    └───────────────────────────────────────────────┘
```

## common

Imported by both sides as `@skywar/common`.

- `Data.ts`: enums (`BuildingType`, `ShipType`, `Race`, `GameStatus`, ...), the JSON:API resource shapes
  (`GameInfo`, `IslandInfo`), `Unit`, `Fleet`, and the grid helpers (`inGrid`, `tileAt`, `buildingFootprint`,
  `getMinMaxGrid`).
- `Requests.ts`: zod schemas for request bodies. The server validates with them; the client uses the inferred types.
- `Lang.ts`: island names.

The package exports a custom `source` condition that points at the TypeScript files. Dev tools (tsx, Vite, Vitest,
`tsc --noEmit`) use it, so changes in `common` show up without a build step. The server's production build ignores
the condition and uses `common/dist`, which `npm run build` creates first.

## server

| File                                | Role                                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `index.ts`                          | Bootstrap: configure rules, start one game, listen, start the tick loop, handle shutdown signals. |
| `config.ts`                         | Environment variables, each with a default.                                                       |
| `logger.ts`                         | Winston setup; `getLogger(module)`.                                                               |
| `app.ts`                            | Express app: JSON body parsing, optional CORS, routes, 404, and the error handler.                |
| `GameManager.ts`                    | Holds the running games, defines the `/game` routes, runs the tick loop.                          |
| `GameLogic.ts`                      | The rules: placement checks, production queue, resources, population. Holds no per-game state.    |
| `BuildingLogic.ts`, `ShipLogic.ts`  | Stats of every building and ship, registered into `GameLogic` at startup.                         |
| `Game.ts`, `Island.ts`, `Player.ts` | Game state. `Island` also builds the JSON views sent to clients.                                  |
| `Production.ts`                     | Items of an island's build queue (the "yard").                                                    |
| `WorldGenerator.ts`                 | Island layout and island shapes, ported from the original game. Deterministic for a given seed.   |
| `Network.ts`                        | `HttpError`, `GameRuleError` and JSON:API response helpers.                                       |

### State and rules

`GameLogic` is created once and shared by every game. It holds the configuration (`GameConfig`) and the registered
building and ship stats. Everything that changes during a game lives on `Game`, `Island` or `Player`, including the
id counters. Keep it that way: rules in `GameLogic`, state on the game objects.

### Time

Game time is counted in **ticks**. `Game.currentTime` is the current tick, and `TICK_DURATION` is its length in
seconds. All durations in the rules (build times, population growth) are in ticks. They are scaled by `TIME_FACTOR`,
which is 0.01 in dev so everything runs 100 times faster.

`GameManager.start()` schedules ticks against the wall clock: if the process is late, it runs the missed ticks to
catch up. Each game updates inside its own `try/catch`, so a bug in one game logs an error and does not stop the
server.

The client turns ticks into real time with `startTime + tick * tickDuration * 1000` (see
`client/src/components/Utils.ts`).

### One tick

For every island with a living owner, `GameLogic.update(game)`:

1. advances the production queue (`updateProductionQueue`);
2. if the island is marked `dirty`, recomputes the constructions it can build and its modifiers (food, attack,
   defense, view);
3. adds the island's resource income to its owner and grows the population when its grow time has passed.

It then increments `currentTime`.

### Production queue

Each island has a queue (`island.yard`) of `BuildingProduction` and `ShipProduction` items.

- **When an order is queued** (`enqueue*ConstructionOrder`), all rules are checked: placement (land under every
  tile, no overlap with built _or queued_ buildings, uniqueness), required buildings, resources and population. A
  refusal throws a `GameRuleError`, which the API returns as a 400 with the reason.
- **When the order reaches the head of the queue**, the start conditions (required buildings, resources, population)
  are checked again, because resources may have been spent in the meantime. If they pass, the cost is paid and
  `start` is set to the current tick. If they fail, the item waits and is retried next tick. It is never skipped.
- A building is placed on the island as soon as it starts, with `progress` going from 0.01 to 1. A ship is added to
  the island's fleet when it completes.

### Visibility

`Island.getIslandInfo()` is the full view and is only sent to the island's owner. Everyone else gets
`getPublicIslandInfo()`: position, shape, name and owner. A real fog of war based on `island.view` is still to do.

### Players

There is no authentication yet. `resolvePlayer` in `GameManager.ts` reads the `X-Player-Id` header and defaults to
player 0. With `DEV_SEED`, the server creates five players, gives player 0 the first island and 30 apicopters, and
sets the starting resources to 9999.

## client

| File                        | Role                                                                                 |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `index.tsx`                 | Entry point; imports `pixi.ts`, then renders `App`.                                  |
| `pixi.ts`                   | Registers the Pixi classes usable as JSX (`<pixiSprite>`, `<viewport>`, ...).        |
| `App.tsx`                   | Polls the game info every tick and provides `GameContext`; switches between screens. |
| `GameContext.ts`            | Context type and the `useGame()` hook.                                               |
| `Remote.ts`                 | API calls. Errors become `ApiError` with the server's message.                       |
| `hooks/usePolling.ts`       | Runs a task now, then again after each completion; aborts on unmount.                |
| `assets.ts`                 | `asset(path)` URL helper and the `useTexture(url)` hook.                             |
| `components/MapScreen.tsx`  | World map: islands, fleets, fleet target selection.                                  |
| `components/IsleScreen.tsx` | Isometric island view, tile selection, build orders.                                 |
| `components/*Panel.tsx`     | DOM side panels (island info, build menus, fleet).                                   |
| `components/Utils.ts`       | Isometric conversions (`tileToPixelCoord`, `pixelToTileCoord`) and time helpers.     |

Rendering uses `@pixi/react`: Pixi objects are JSX elements prefixed with `pixi` (`<pixiSprite>`,
`<pixiGraphics draw={...}>`). An element only works if its class is registered in `pixi.ts`. Pixi 8 needs textures
to be loaded before use, so sprites get their texture from `useTexture(asset("..."))`.

Static files live in `client/public`: images in `public/assets`, the stylesheet in `public/style/main.css`.

In dev, Vite serves the client on port 5173 and forwards `/api/*` to the server on port 3000 (see
`client/vite.config.ts`), so no CORS setup is needed.

### Isometric grid

An island is a 40×40 grid (`ISLAND_GRID_MAX`). Tile `(x, y)` is drawn as a 60×30 diamond whose box starts at
`(30·(x−y), 15·(x+y))`. A size-2 building is anchored at `(x, y)` and also covers `(x+1, y)`, `(x, y−1)` and
`(x+1, y−1)`; `buildingFootprint` in `common` is the single definition of that shape.
