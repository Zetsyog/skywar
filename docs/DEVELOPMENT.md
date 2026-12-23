# Development guide

How to work on OpenSkyWar day to day. For how the pieces fit together, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Setup

```sh
nix develop      # Node.js 24; or `direnv allow` once with nix-direnv
npm install
npm run dev      # server :3000 (restarts on change) + client :5173 (hot reload)
```

Without Nix, install Node.js 24 or later yourself.

Useful URLs while developing:

- `http://localhost:5173/`: the map
- `http://localhost:5173/?screen=isle&island=0`: open an island directly
- `http://localhost:3000/game/0`: raw game state

Set `VITE_DEBUG_ISLAND=1` (for example in `client/.env.local`) to draw the tile outlines on the island view.

## Before you push

```sh
npm run check          # typecheck + lint + tests, the same as CI
npm run format         # Prettier
```

CI (`.github/workflows/ci.yml`) also runs `npm run format:check` and `npm run build`.

## Code conventions

- **ESM everywhere.** Relative imports keep their `.ts`/`.tsx` extension (`import { Game } from "./Game.ts"`); the
  build rewrites them. Import shared code from `@skywar/common`, never by relative path.
- **Type-only imports** use `import type` or inline `type` (`verbatimModuleSyntax` is on).
- **Strict indexing.** `noUncheckedIndexedAccess` is on: `array[i]` may be `undefined`. For island grids, use
  `tileAt(grid, x, y)` from `common`, which treats out-of-grid coordinates as void.
- **Logging** on the server goes through `getLogger("Module")` with printf-style placeholders:
  `logger.debug("island %d: started %s", island.id, type)`. Arguments without a placeholder are dropped.
- **Errors.** In route handlers, throw `HttpError` for HTTP problems and `GameRuleError` when a game rule refuses an
  order. The error handler in `app.ts` turns both into JSON:API responses; anything else becomes a 500.
- **Durations are in ticks.** Multiply by `TIME_FACTOR` where the original game used a base time.

## Common tasks

### Add or change a building

1. If the type is new, add it to `BuildingType` in `common/src/Data.ts`.
2. Add its stats to the table in `common/src/rules/buildings.ts`. Fields you leave out take the defaults of
   `building()`. The position in the list is the position in the build menu.

    ```ts
    building({
        race: RACE0,
        type: B.ARCHIMORTAR,
        category: C.SPECIAL,
        size: 2,
        life: 200,
        baseBuildTime: 500,
        cost: { material: 900, ether: 400, population: 0 },
        buildingRequirements: [B.FACTORY],
    }),
    ```

    Take the values from the original definitions in `archive/com/Race0.hx` (the example above is the Archimortar
    from there). Special abilities, such as the Archimortar shooting at nearby islands, need code of their own in a
    module under `server/src/rules/`.

3. Add the sprites: `client/public/assets/building/<type>.png` (build menu icon) and
   `client/public/assets/island/buildings/<type>.png` (island view).

Ships follow the same steps with `ShipType`, the table in `common/src/rules/ships.ts`, and the images
in `client/public/assets/ship/square/` and `ship/icon/ic_<type>.png`.

Currently defined: the 21 Race0 buildings except Archimortar, and the 10 Race0 ships. No Race1 content yet.

### Add an API endpoint

1. If it takes a body, add a zod schema to `common/src/Requests.ts` and export its type.
2. Add the route in `GameManager.initRouter()`. Routes under `/:gid` already have `res.locals.game` and
   `res.locals.player` set; read them with `locals(res)`.
3. Put the rule itself in a module under `server/src/rules/`, not in the route.
4. Add the client call in `client/src/Remote.ts`.
5. Add a test in `server/test/api.test.ts` and document the endpoint in [API.md](API.md).

### Add a Pixi element type

Register its class in `client/src/pixi.ts` with `extend({ ... })`. For a class that is not part of Pixi, also
declare its props in the `PixiElements` interface there, as is done for `Viewport`.

## Tests

| Where                     | What                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------- |
| `server/test/`            | Rules (production queue, placement, population), state round trip, world generation, HTTP API |
| `client/src/**/*.test.ts` | Pure client helpers (isometric math, time)                                                    |
| `common/test/`            | Request schemas                                                                               |

Run them with `npm test`, or `npx vitest` inside a workspace for watch mode.

`server/test/helpers.ts` provides `setupGame()`, which builds a game where player 0 owns island 0 and that island
is entirely land, so placement tests don't depend on the generated shape. `placeFinished()` adds a completed building
without going through the queue.

The API tests start the Express app on a random port and call it with `fetch`.

## Configuration

Server variables (put them in `server/.env`; see `server/.env.example`):

| Variable        | Default (dev / production) | Meaning                                                      |
| --------------- | -------------------------- | ------------------------------------------------------------ |
| `PORT`          | 3000                       | HTTP port                                                    |
| `CLIENT_ORIGIN` | unset                      | Origin allowed by CORS; unset sends no CORS headers          |
| `DEV_SEED`      | 1 / 0                      | Fake players, starting fleet, 9999 resources                 |
| `TICK_DURATION` | 5 / 60                     | Seconds per tick                                             |
| `TIME_FACTOR`   | 0.01 / 1                   | Multiplier on every build and growth duration                |
| `GAME_SEED`     | `skywardabest`             | World generation seed                                        |
| `LOG_LEVEL`     | debug / info               | Winston log level                                            |
| `LOG_DIR`       | `logs`                     | Directory of `skywar.log`, relative to the working directory |

Client variables (Vite, in `client/.env.local`): `VITE_API_URL` (default `/api/game/0`), `VITE_DEBUG_ISLAND`.

## Production build

```sh
npm run build    # common/dist, server/dist, client/dist
npm start        # NODE_ENV=production node server/dist/index.js
```

The server does not serve the client. Host `client/dist` with any static server, and either proxy `/api` to the
game server or build the client with `VITE_API_URL` pointing at it and set `CLIENT_ORIGIN` on the server.
