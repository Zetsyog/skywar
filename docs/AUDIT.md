# OpenSkyWar audit (December 2026)

State of the project after about two years without changes, and what the modernization pass changed.
Every item is marked **fixed** (done in this pass) or **open** (still to do; see the roadmap at the end).

## Summary

The core idea is sound: a shared `common` package for the types, a REST server that owns the game state, and a
React + Pixi client. The 2023 code had three kinds of problems:

1. **Gameplay bugs** in the production queue and in time handling. Some let players get ships for free. Others
   crashed the server.
2. **No multiplayer foundations**: no player identity, and every island's details are visible to everyone.
3. **Tooling rot**: no lockfile for the client, path-alias hacks that broke the production build, a stack two major
   versions behind, no tests, no lint, and no reproducible dev environment.

Items 1 and 3 are fixed. Item 2 is partly fixed: island details are now hidden from other players, but there is
still no login.

## 1. Gameplay and correctness bugs

| #   | Problem                                                                                                                                                                                                                                                  | Status                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1.1 | **Free production.** `startNextProduction` set `production.start` _before_ validating. When validation failed (for example, resources spent in the meantime), `updateProductionQueue` still advanced the item and delivered it without payment.          | **fixed**                                                    |
| 1.2 | **Queued tiles were not reserved.** Two buildings could be queued on the same tile. A unique building (townhall) could be queued several times.                                                                                                          | **fixed**                                                    |
| 1.3 | **Coordinate 0 was rejected** by falsy checks (`if (this.x)`, `!buildRequest.x`) on both the server and the client.                                                                                                                                      | **fixed**                                                    |
| 1.4 | **Crash in the tick loop.** The size-2 footprint read `grid[x+1][y-1]` without bounds checks, and `computeModificators` dereferenced an undefined logic. Both could throw inside `setInterval`, which kills the Node process.                            | **fixed**                                                    |
| 1.5 | **Mixed time units.** Population growth compared `Date.now()` (ms) with a duration in ticks, so with `TIME_FACTOR=0.01` the population grew every tick. The client added `end * tickDuration` (seconds) to `startTime` (ms).                             | **fixed**                                                    |
| 1.6 | `new Fleet(island.id)`: the island id was stored as the fleet's `owner_id`.                                                                                                                                                                              | **fixed**                                                    |
| 1.7 | When island names ran out, the refill loop (`name += …` inside `for…of`) did nothing, so names were duplicated.                                                                                                                                          | **fixed**                                                    |
| 1.8 | Data gaps: Fort and Barracks had no cost, so they were free. Both now use the values from `archive/com/Race0.hx`.                                                                                                                                        | **fixed**                                                    |
| 1.9 | Game data was hard-coded in builder chains (`BuildingLogic.ts`, `ShipLogic.ts`), not data tables, so the client could not show stats without duplicating them. The client also had its own list of 2×2 buildings, which wrongly included the Laboratory. | **fixed**: tables in `common/src/rules/`, used by both sides |

The production queue now follows the original game: an order is charged when it **starts**. A head-of-queue order
that cannot start yet (not enough resources) waits until it can and is never skipped or delivered for free.
Placement rules (void, overlap, uniqueness) are checked when the order is queued; queued tiles are reserved, so
these checks cannot become false later.

## 2. Security and multiplayer

| #   | Problem                                                                        | Status                                                                                       |
| --- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 2.1 | No identity: `getPlayerIdFromReq` always returned 0.                           | open (an `X-Player-Id` header is a dev placeholder)                                          |
| 2.2 | `/island/:id` returned the yard, fleet and population of any island to anyone. | **fixed**: only the owner gets full details                                                  |
| 2.3 | `getPublicIslandInfo` leaked fleets and buildings.                             | **fixed**, with a fog of war from the islands' view range (ROADMAP, fog of war)              |
| 2.4 | CORS was set to `*`.                                                           | **fixed**: off by default, `CLIENT_ORIGIN` to allow an origin; in dev the Vite proxy is used |
| 2.5 | Requests were validated by hand.                                               | **fixed**: a zod schema in `common`, shared with the client                                  |

## 3. Server architecture

| #    | Problem                                                                                                                                                                  | Status                                                                                    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| 3.1  | The same game/player/id validation was copied into every route.                                                                                                          | **fixed**: `router.param("gid")` plus a central JSON:API error handler                    |
| 3.2  | `getBuilding()` / `getShip()` were typed as never undefined, so the `if (!logic)` checks were dead code for the compiler.                                                | **fixed**: they return `T \| undefined`                                                   |
| 3.3  | `nextUnitId` lived on the shared `GameLogic`, and building ids were `placedBuildings.length`.                                                                            | **fixed**: per-game counters on `Game`                                                    |
| 3.4  | Games were indexed by array position, and the game id was hard-coded to `"0"`.                                                                                           | **fixed**: `Map<id, Game>`                                                                |
| 3.5  | Winston calls like `logger.warn("x", a, "y", b)` silently dropped their arguments. With ESM, the "configure winston before imports" trick in `index.ts` no longer works. | **fixed**: a `logger.ts` module and printf-style calls                                    |
| 3.6  | The tick loop was a bare `setInterval`: it drifted, and one exception stopped everything.                                                                                | **fixed**: wall-clock scheduling with catch-up, errors isolated per game                  |
| 3.7  | The dev bootstrap (5 fake players, 30 apicopters, 9999 resources) always ran.                                                                                            | **fixed**: `DEV_SEED` (on by default outside production)                                  |
| 3.8  | No persistence: a restart wipes every game.                                                                                                                              | open, but the state is now plain JSON (see 3.10), so saving it is straightforward         |
| 3.9  | The client polls every tick; there is no push.                                                                                                                           | **fixed**: server-sent events (`GET /game/:gid/events`), polling every 30 s as a fallback |
| 3.10 | State not serializable: `Island` and `Player` pointed at each other, live PRNGs, `instanceof` queue items, cached values.                                                | **fixed**: plain-data state (`state.ts`), rules per system (`rules/`), `views.ts`         |

## 4. Client

| #   | Problem                                                                                                                                                        | Status                                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 4.1 | `IsleScreen` polled with `setTimeout` chains that were never cleared and multiplied after every build.                                                         | **fixed**: a `usePolling` hook with abort and cleanup                                |
| 4.2 | Game info (resources, tick) was refetched only when the screen changed, so the resource counters went stale.                                                   | **fixed**: polled every tick                                                         |
| 4.3 | `placedBuildings.sort()` mutated props.                                                                                                                        | **fixed**                                                                            |
| 4.4 | Each land tile created 4 Pixi nodes (sprite, hit mask, plus debug nodes that were built but never shown), and the whole 40×40 grid was scanned on every hover. | **fixed**: a memoized terrain layer, one hit area and a corrected `pixelToTileCoord` |
| 4.5 | The server URL was hard-coded, and errors were swallowed (`null` returned, typed as a response).                                                               | **fixed**: `VITE_API_URL`, `ApiError`, refused orders shown to the player            |
| 4.6 | The client was not in strict TypeScript.                                                                                                                       | **fixed**: strict plus `noUncheckedIndexedAccess`                                    |
| 4.7 | The map started in "fleet selected" mode on island 0's fleet, which crashes when that fleet is null.                                                           | **fixed**: starts idle                                                               |

## 5. Tooling and repo hygiene

| #   | Problem                                                                                                                         | Status                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 5.1 | No dev environment (Node not even installed).                                                                                   | **fixed**: `flake.nix` devshell (Node 24) and `.envrc`                                                       |
| 5.2 | No client lockfile; junk dependencies (`npm`, `install`, `@types/pixi.js`, generators); runtime deps listed as devDependencies. | **fixed**: npm workspaces, one root lockfile                                                                 |
| 5.3 | `common/` had no `package.json` and borrowed its dependencies from its consumers.                                               | **fixed**: `@skywar/common` workspace package                                                                |
| 5.4 | Server path aliases needed `tsconfig-paths` at runtime, so the `npm run build` output did not run.                              | **fixed**: workspace imports; `dist/` runs with plain `node`                                                 |
| 5.5 | Stack from 2023: webpack 5, React 18, Pixi 7, Express 4, ts-node.                                                               | **fixed**: Vite 8, React 19, Pixi 8, @pixi/react 9, Express 5, tsx                                           |
| 5.6 | No tests, lint, formatting or CI.                                                                                               | **fixed**: Vitest and Playwright, ESLint 10 (strict, type-checked), Prettier, GitHub Actions, coverage floor |
| 5.7 | `archive/` (27 MB of `.fla`/`.swf`) is tracked even though `.gitignore` lists it.                                               | open: move it to Git LFS or a separate repo                                                                  |

TypeScript is pinned to 6.0 because `typescript-eslint` does not support TypeScript 7 yet.

## Roadmap

Gameplay features (fleets, combat, technologies, fog of war, Race1, ...) are listed in detail in
[ROADMAP.md](ROADMAP.md), with the todo list. Authentication and persistence are its next item, "Website and
accounts". Infrastructure, in rough priority order:

1. **Authentication**: sessions, then replace the `X-Player-Id` placeholder ([PLATFORM.md](PLATFORM.md#authentication)).
2. **Persistence**: write the `Game` state (already plain JSON) to PostgreSQL every few ticks and on shutdown, and
   load it on start ([PLATFORM.md](PLATFORM.md#persistence)).
3. `archive/` to Git LFS.

Push updates over SSE are done (item 3.9).
