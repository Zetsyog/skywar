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

### Keep the games over restarts

Without a database, a restart of the server starts its game again. To keep the games, run a local PostgreSQL (from
the Nix devshell) and point the server at it:

```sh
npm run db:start                                                           # in .postgres/, on port 5433
echo "DATABASE_URL=postgres://skywar@localhost:5433/skywar" >> server/.env
npm run dev                                                                # migrates, restores the saved games
```

`npm run db:stop` stops it; `bash tools/postgres/db.sh reset` deletes it with its games. A saved game keeps its seed
and config: to start a new dev game, reset the database. `npm run db:migrate` runs the migrations alone.

## Before you push

```sh
npm run check          # typecheck + lint + unit tests with coverage, the same as CI
npm run format         # Prettier
npm run test:e2e       # browser tests, in the Nix devshell (also run by CI)
```

CI (`.github/workflows/ci.yml`) also runs `npm run format:check` and `npm run build`, and on pull requests checks
that commit messages follow Conventional Commits.

## Code conventions

The rules for naming, modules, types, game state, errors, logging, comments, tests and commits are in
[CONVENTIONS.md](CONVENTIONS.md). Most of them are enforced by `npm run lint`.

## Common tasks

### Add or change a building

1. If the type is new, add it to `BuildingType` in `common/src/data.ts`.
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
    module under `engine/src/rules/`.

3. Add the sprites: `client/public/assets/island/buildings/<type>.png` (island view, build menu and yard) and
   `client/public/assets/fight/building/<type>.png` (fight replay, copied from `mcIconesBatiments` by
   `npm run original-assets -- fight`).

Ships follow the same steps with `ShipType`, the table in `common/src/rules/ships.ts`, and the images
in `client/public/assets/ship/square/` and `ship/icon/ic_<type>.png`.

Currently defined: the 21 Race0 buildings except Archimortar, and the 10 Race0 ships. No Race1 content yet.

### Add an API endpoint

1. If it takes a body, add a zod schema to `common/src/requests.ts` and export its type.
2. If it changes the game, add its variant to `OrderSchema` in `common/src/orders.ts` (the request schema
   `.extend`ed with a `kind`), and its case in `applyOrder` (`engine/src/orders.ts`).
3. Put the rule itself in a module under `engine/src/rules/`, not in the route.
4. Add the route in `createGameRouter()` (`server/src/game/gameRouter.ts`). Routes under `/:gid` already have
   `res.locals.gameId` and `res.locals.playerId` set; read them with `locals(res)`. A route that changes the game only
   builds the order:
   `sendOrder(res, () => ({ kind: "...", ...parseBody(Schema, req.body) }))`. A route that reads a view answers
   with `sendView(req, res, () => host.view(...), "What")`, which tags it and answers `304` when the client has it.
5. Add the client call in `client/src/remote.ts`.
6. Add tests in `engine/test/orders.test.ts` and `server/test/api.test.ts`, and document the endpoint in
   [API.md](API.md).

### Add a Pixi element type

Register its class in `client/src/pixi.ts` with `extend({ ... })`. For a class that is not part of Pixi, also
declare its props in the `PixiElements` interface there, as is done for `Viewport`.

## Tests

| Where          | What                                                                                             | Tools                              |
| -------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `engine/test/` | Rules (production, placement, economy, ...), views, world, state, the dev game, the logger       | Vitest                             |
| `server/test/` | Tick loop, config, event streams, HTTP API                                                       | Vitest                             |
| `common/test/` | Data tables (invariants, sprites, parity with the archive), grid helpers, schemas                | Vitest                             |
| `client/test/` | Hooks, `remote.ts`, DOM panels, isometric and time helpers                                       | Vitest, Testing Library, happy-dom |
| `e2e/`         | The whole game in Chromium: map, fleets, island screen, build orders, refusals, demolish, cancel | Playwright                         |

```sh
npm test                      # every workspace, with coverage for engine, server and common
npx vitest                    # inside a workspace: watch mode
npm run test:e2e              # starts a server on :3100 and a client on :5174, then runs Playwright
npx playwright test --ui      # interactive E2E runner
```

### Load test

`npm run load-test` (`server/scripts/loadTest.ts`) starts a server with N dev games in a child process, and M fake
players per game in other processes, which do what the browser client does: follow the event stream, fetch their
island at each message (with `If-None-Match`) and the chat when it has news, poll the game every 30 s, and with
`--chat-every` write in the chat. After a warm-up of one tick it measures, then reports the server's event loop
delay and busy time, the bytes it sent (compressed, as on the wire), its requests and 304s, and on the clients'
side how late the pushes came and how long fetches took.

```sh
npm run load-test -- --games 200 --players 5 --tick 5 --duration 60
npm run load-test -- --games 200 --same-start    # every game ticks at the same moment, to see what staggering saves
npm run load-test -- --help
```

The server and every client share the machine: when the clients report more than 80 % busy, they are the limit,
not the server; add processes with `--clients`. A short tick (5 s) loads the server as a 60 s tick would twelve
times as many players.

Helpers:

- `engine/test/helpers.ts`: `setupGame()` builds a game where player 0 owns island 0 and that island is entirely
  land, so placement tests don't depend on the generated shape. `placeFinished()` adds a completed building without
  going through the queue. `server/test/helpers.ts` has `placeFinished()` and `createTestConfig()` for the API
  tests.
- `client/test/fixtures.ts`: `gameInfo()` and `islandInfo()` build the JSON:API documents a component receives;
  `client/test/renderWithGame.tsx` renders inside a `GameContext` with mock callbacks.
- `e2e/helpers.ts`: `openBuildMenu(page, x, y)` clicks a tile of the island canvas; `getGame` and `getIsland` read
  the state through the API, because a canvas cannot be read as DOM.

Some tests are worth knowing about:

- `engine/test/world.test.ts` pins the world generated from the default seed with a hash. It changes only when world
  generation changes on purpose; update the snapshot (`npx vitest -u`) in that case only.
- `common/test/tables.test.ts` compares the building and ship tables with the original values in
  `common/test/fixtures/archiveRace0.ts`. They must match exactly. When a modern rule differs on purpose, say why
  in the test.
- The API tests start the Express app on a random port and call it with `fetch`.

**Coverage.** `npm test` fails if coverage of `engine/src`, `server/src` or `common/src` goes below the thresholds in
their `vitest.config.ts`. The HTML report is in `<workspace>/coverage/`.

**E2E browsers.** The Nix devshell provides Chromium (`PLAYWRIGHT_BROWSERS_PATH`). The `@playwright/test` version in
`package.json` must match nixpkgs' `playwright-driver`; check it with
`nix eval --raw --inputs-from . nixpkgs#playwright-driver.version` after updating `flake.lock`. Without Nix, run
`npx playwright install chromium` once.

## Configuration

Server variables (put them in `server/.env`; see `server/.env.example`):

| Variable        | Default (dev / production) | Meaning                                                          |
| --------------- | -------------------------- | ---------------------------------------------------------------- |
| `PORT`          | 3000                       | HTTP port                                                        |
| `CLIENT_ORIGIN` | unset                      | Origin allowed by CORS; unset sends no CORS headers              |
| `DEV_SEED`      | 1 / 0                      | Fake players, starting fleet with a Balloon, 9999 resources      |
| `TICK_DURATION` | 5 / 60                     | Seconds per tick                                                 |
| `TIME_FACTOR`   | 0.01 / 1                   | Multiplier on every build and growth duration                    |
| `GAME_SEED`     | `skywardabest`             | World generation seed                                            |
| `LOG_LEVEL`     | debug / info               | Winston log level                                                |
| `LOG_DIR`       | `logs`                     | Directory of `skywar.log`, relative to the working directory     |
| `DATABASE_URL`  | unset                      | PostgreSQL for the games (`postgres://…`); unset, in memory only |
| `SAVE_INTERVAL` | 60                         | A game that changed is saved at most this often, in seconds      |

Client variables (Vite, in `client/.env.local`): `VITE_API_URL` (default `/api/game/0`), `VITE_DEBUG_ISLAND`.

## Production build

```sh
npm run build    # common/dist, server/dist, client/dist
npm start        # NODE_ENV=production node server/dist/index.js
```

The server does not serve the client. Host `client/dist` with any static server, and either proxy `/api` to the
game server or build the client with `VITE_API_URL` pointing at it and set `CLIENT_ORIGIN` on the server.
