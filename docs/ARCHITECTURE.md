# Architecture

OpenSkyWar is a TypeScript monorepo with five npm workspaces:

```
common/  @skywar/common   types, enums, grid helpers, request schemas and the translations
engine/  @skywar/engine   game state, rules and views: pure, no HTTP, no I/O
server/  @skywar/server   REST API, event streams, the tick loop, accounts and sessions; runs the engine
client/  @skywar/client   the game: React UI and Pixi rendering, served at /play/
web/     @skywar/web      the website: landing, login, home, settings (React + React Router), served at /
```

The website and the game client are separate apps, on one origin: the session cookie the site sets reaches the
API from both ([PLATFORM.md](PLATFORM.md#urls-and-serving)).

The server is the only source of truth. The client holds no game logic: it fetches state over HTTP, draws it, and
sends orders. Every order is validated again on the server. The server pushes the player's view of the game on an event
stream (`GET /game/:gid/events`) after each tick and each accepted order; the client refetches its other views
(the island, the chat) then. It still polls the game, every 30 s while the stream is open and every tick when it
is not.

```
┌──────────── client (browser) ────────────┐        ┌──────────────── server (Node) ────────────────┐
│ App ── usePolling ──► remote.ts ─────────┼─HTTP──►│ app.ts ─► gameRouter ─► GameHost ─► engine    │
│  │    useGameEvents ◄────────────────────┼──SSE───┤ events.ts (GameEvents) ◄── ticks, orders      │
│  │                                       │  /api  │                │                    │         │
│  ├─ MapScreen  (Pixi, pixi-viewport)     │        │                ▼                    ▼         │
│  ├─ IsleScreen (Pixi)                    │        │        Map<id, Game> ── Island, Player        │
│  └─ Overlay / panels (DOM)               │        │                ▲                              │
└──────────────────────────────────────────┘        │   tick loop ───┘ (GameHost.start)             │
                                                    └───────────────────────────────────────────────┘
```

## common

Imported by both sides as `@skywar/common`.

- `data.ts`: enums (`BuildingType`, `ShipType`, `Race`, `GameStatus`, ...), the JSON:API resource shapes
  (`GameInfo`, `IslandInfo`, `TravelInfo`), `UnitInfo`, `FleetInfo`, `TravelOptions`, and the grid helpers (`inGrid`,
  `tileAt`, `buildingFootprint`, `getMinMaxGrid`).
- `rules/`: the stats of every building and ship, as data tables (`BUILDINGS`, `SHIPS`, `getBuildingDef`,
  `getShipDef`, `buildingSize`), and the fleet rules both sides need: ship stats with technologies
  (`effectiveShipStats`), fleet range and speed (`fleetRange`, `fleetSpeed`) and travel time (`travelDuration`), and
  what each building brings to its island, with where it comes from (`buildingEffects`, `islandStat`). The server
  applies them; the client reads them to show costs, sizes, range, travel times and building effects.
- `requests.ts`: zod schemas for request bodies. The server validates with them; the client uses the inferred types.
- `accounts.ts`: the account resources (`AccountInfo`, `IdentityInfo`, `SessionInfo`, ...), `DisplayNameSchema`
  and `safeReturnPath`; `apiError.ts`: `ApiError` and `readApiDocument`, how both apps read an answer.
- `i18n/`: i18next, set up at import, with the English texts in `en/` in three namespaces: `game` (the names and
  descriptions of the constructions, technologies, statuses), `client` and `web`. Their keys are typed, so `tsc`
  refuses a missing one. `lang.ts` reads the `game` namespace (`buildingText`, `shipName`, `technologyName`, ...).

The package exports a custom `source` condition that points at the TypeScript files. Dev tools (tsx, Vite, Vitest,
`tsc --noEmit`) use it, so changes in `common` show up without a build step. The server's production build ignores
the condition and uses `common/dist`, which `npm run build` creates first.

## server

| File                 | Role                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `index.ts`           | Bootstrap: configure rules, connect and migrate the database (with `DATABASE_URL`), restore the saved games, create the dev game with `DEV_SEED`, listen, start the tick loop, save on shutdown.                                           |
| `config.ts`          | Environment variables, each with a default, but `DATABASE_URL` (required).                                                                                                                                                                 |
| `logger.ts`          | Winston setup; `getLogger(module)`. The engine's lines go there too (`setLogSink`).                                                                                                                                                        |
| `app.ts`             | Express app: compression, JSON body parsing, optional CORS, the `Origin` check, routes, 404, and the error handler.                                                                                                                        |
| `game/gameHost.ts`   | `GameHost`: where the games live (create, orders, views, revisions, subscriptions, snapshots, tick loop); `InProcessGameHost` keeps them in memory, with each game's views cached until it changes.                                        |
| `game/gameRouter.ts` | The `/game` routes: request → `Order` or view request → host → response. No game, no rule. Views go out with an `ETag` of the revision, or as a `304` (`sendView`).                                                                        |
| `game/history.ts`    | `GameHistory`: the chat and fight records, kept apart from the game state; `InMemoryHistory` keeps the last 200 fights of each game; `PersistentHistory` also writes them to the database as they come.                                    |
| `persistence.ts`     | `GamePersister`: saves each game that changed as a snapshot, at most every `SAVE_INTERVAL` (at once when its status changes), and all on stop; restores the saved games on start; lets an ended game go 10 minutes after its end is saved. |
| `db/`                | `db.ts`: the `Db` interface over `pg` (PGlite in the tests); `migrations.ts`: the schema and `migrate`; `gameStore.ts`: the games, chat and fights tables; `accountStore.ts` and `sessionStore.ts`: the accounts.                          |
| `game/events.ts`     | `GameEvents`: the open event streams; each follows its game with `GameHost.subscribe` and pushes its player's game view.                                                                                                                   |
| `network.ts`         | `HttpError`, `parseBody` and JSON:API response helpers (`sendOk`, `sendError`).                                                                                                                                                            |
| `platform/auth/`     | The `/auth` routes (`authRouter.ts`): OAuth logins (`providers.ts`, on `arctic`), signups, the dev login, logout; the session cookie and middleware (`sessions.ts`); the `Origin` check (`origin.ts`).                                     |
| `platform/accounts/` | The `/me` routes (`meRouter.ts`): the account, its identities and sessions.                                                                                                                                                                |
| `platform/games/`    | The game browser: the `/games` routes (`gamesRouter.ts`), the settings turned into a game's config (`settings.ts`), and `Seats`, the player of each account in each game, which the `/game` routes ask.                                    |
| `platform/results/`  | `GameLives`: what a game's life brings to its accounts, as the host tells it (`onLifeEvent`): the results at its end, the mail, the players out of a cancelled game.                                                                       |

## engine

Imported by the server as `@skywar/engine`, from its `index.ts` only. It is the game itself: the state, the rules
and what each player sees, as plain functions over plain data. It has no Express, no logging library and no I/O,
and an ESLint rule keeps it so (see [CONVENTIONS.md](CONVENTIONS.md#3-modules)). Its build, as the server's, uses
`common/dist`.

| File                                | Role                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `state.ts`                          | The game state types (`Game`, `Island`, `Player`, `Production`) and `GameConfig`.               |
| `game.ts`, `island.ts`, `player.ts` | Small helpers over the state: lookups, id counters, `withRng`, island queries, payments.        |
| `rules/`                            | The rules, one module per system (see below); `tick()` in `index.ts`.                           |
| `views.ts`                          | What each player may see: turns the state into the `GameInfo` / `IslandInfo` documents.         |
| `worldGenerator.ts`                 | Island layout and island shapes, ported from the original game. Deterministic for a given seed. |
| `devGame.ts`                        | `seedDevGame`: the fake players of a dev game, joined and settled through the rules.            |
| `random.ts`                         | `randInt` and `randSeed` over a seeded generator.                                               |
| `orders.ts`                         | `applyOrder`: every change a player makes to a game, as an `Order`, sent to its rule.           |
| `log.ts`                            | `getLogger(module)` with no dependency; the host sends the lines somewhere with `setLogSink`.   |

### State and rules

The game state (`engine/src/state.ts`) is **plain data**: interfaces, no classes, no cycles. Objects refer to each
other by id (`island.ownerId`), the build queue is a union tagged by `kind`, and each game carries its own
`GameConfig`. A game can be saved with `JSON.stringify` and restored with `JSON.parse`; `engine/test/state.test.ts`
checks that a restored game keeps evolving exactly like the original. To keep it that way:

- Do not store values that can be computed. Island food, attack, defense and view (`islandModifiers`), income
  (`islandIncome`), a player's units and unit limit (`playerUnits`, `maxUnits`) and what an island can order
  (`constructionOrders`) are derived when needed, and so are unit stats (`unitStats`): a unit stores only its id,
  type, life and statuses. Player power is stored, because it never goes down.
- Do not keep a live random generator. Use `withRng(game, rng => ...)`, which restores the generator from
  `game.rngState` and saves it back.
- Building and ship stats come from the tables in `@skywar/common`, never from the state.

The rules (`engine/src/rules/`) are functions that take the game and change it. They hold no state of their own.
Each system has its own module; new systems go in new modules and get called from `tick()`.

| Module          | Rules                                                                                               |
| --------------- | --------------------------------------------------------------------------------------------------- |
| `placement.ts`  | Where a building may stand: land, geysers, overlap, uniqueness.                                     |
| `production.ts` | The yard: orders, start, progress, pause, cancel, reorder, lacks for the build menus.               |
| `economy.ts`    | Cycles, island modifiers and income (summed from `buildingEffects`), population growth, starvation. |
| `effects.ts`    | Hooks per building type: per-cycle effects (Workshop, Archimortar, Fire station, ...).              |
| `units.ts`      | Unit stats, and the unit limit: units owned, travelling and being built, against the limit.         |
| `buildings.ts`  | Demolition and ruins.                                                                               |
| `travel.ts`     | Fleets in flight: send, range and speed, call back, change orders, arrival.                         |
| `fleet.ts`      | Orders to stationed units: land colonists (and auto-colonise), scrap.                               |
| `combat/`       | Fights (`resolver.ts`), target tables, razing, unit statuses, the Archimortar, fight logs.          |
| `lifecycle.ts`  | Join, settle, give up, player death, end of game and ranking.                                       |
| `research.ts`   | Research rate, queue, once-only technology effects, switches and saved orders.                      |
| `chat.ts`       | Chat messages: the channel bitmask of the readers; who reads what is decided in `views.ts`.         |
| `vision.ts`     | What each player sees, and their memory of the islands they saw ([VISION.md](VISION.md)).           |

### Fleets and travels

An island holds one fleet per player with units there (`Island.fleets`); a fleet in flight is a `Travel` in
`game.travels`, and its units are in no island fleet meanwhile. A travel's current leg runs from `startId` to
`destId` between `startTick` and `endTick`; `originId` is where it goes back.

- `startTravel` checks the units, the range (the shortest of the fleet, WINCH aside) and works out the leg's length:
  `distance / speed × TIME_UNITS_PER_CYCLE × TIME_FACTOR × TRAVEL_TIME_RATIO` ticks, at least 1, with the speed of
  the slowest unit (×1.3 towards the player's own island with a Watch tower).
- `cancelTravel` turns the fleet around where it is: the new leg is set so that the drawn position does not jump.
- On arrival, a fleet joins the fleet on its owner's island or stays on a free one, where auto-colonise lands its
  first colonist. An island someone else owns or holds is a fight (`resolveFight`). Then the fleet goes
  back to its origin if the island is still held, even if the origin is not the player's, otherwise it stays. Back on
  an origin the player owns, a continuous attack leaves again (same `Travel`) while its target is occupied; calling it
  back makes it one way.

### Time

Game time is counted in **ticks**. `Game.currentTime` is the current tick, and `TICK_DURATION` is its length in
seconds. All durations in the rules (build times, population growth) are in ticks. They are scaled by `TIME_FACTOR`,
which is 0.01 in dev so everything runs 100 times faster.

Each game ticks from its own start, so games started at different times do not all tick (and make their clients
fetch) at the same moment. When a game starts playing, the host sets its `startTime` and runs tick 0; tick `n` is
then due at `startTime + n * TICK_DURATION`. `GameHost.start()` gives each running game its own timer, set against
the wall clock: if the process is late, the game runs its missed ticks to catch up. A restored game goes on from
now instead: the ticks it missed while it was not hosted are not played. A tick runs inside a `try/catch`, so a
bug in one game logs an error, waits one tick, and does not stop the server. The engine reads no clock: the host
owns the time.

The client turns ticks into real time with `startTime + tick * tickDuration * 1000` (see
`client/src/time.ts`).

### One tick

`tick(game)` (in `rules/index.ts`) first lands every fleet whose travel leg ends this tick, fighting where the
island is held (`updateTravels`). On the first tick of a cycle, unit statuses act (`updateUnitStatuses`).
Then, for every island with a living owner:

1. advances the production queue (`updateProductionQueue`);
2. on the first tick of a cycle, adds the island's resource income to its owner (`produceIncome`), then runs the
   per-cycle building effects (`runCycleEffects`);
3. grows the population when its grow time has passed, or removes one person when its starve time has passed, with
   a `STARVATION` island news item (`updatePopulation`).

Then every living player researches (`updateResearch`), players left with no island and no unit die (one whose
townhall falls dies in the fight itself, `killPlayer`), the game ends
when at most one player is alive (`updatePlayerStatuses`), every player remembers the islands they see
(`updateMemories`), and `currentTime` is incremented.

A time unit lasts `TIME_FACTOR` ticks: build and growth times from the tables are multiplied by it. A cycle is
`TIME_UNITS_PER_CYCLE` (10) time units, so `max(1, round(10 × TIME_FACTOR))` ticks (`cycleTicks`). With the dev
`TIME_FACTOR` of 0.01, a cycle is one tick.

### Orders

Every request that changes a game is an `Order` (`common/src/orders.ts`): a value tagged by `kind`, one variant per
request, whose fields are the request's. A route parses its body with the request schema, builds the order and
passes it to `applyOrder(game, playerId, order)` (`engine/src/orders.ts`), which calls the one rule for it. Ticks
and orders are the only things that change a game, so bots, the order log and a game host in a worker will all
send orders. An order carries everything it needs (a chat message its time), so it replays the same.

### Bounded state

The game state stays the same size however long a game lasts, so snapshots, copies and views do not grow with it.
Each island keeps its last `MAX_ISLAND_NEWS` (50) news (`addNews` in `engine/src/island.ts`). The records that
only grow, chat messages and fight histories, are not in the state: a rule puts them in `game.outbox`, and the host
moves them to the game's `GameHistory` (`takeRecords`) after each order and tick. The chat and fight views read
the history, and `gameView` takes the chat for `lastChatId`. With persistence, the history goes to append-only
tables.

### Persistence

With `DATABASE_URL`, the server keeps its games in PostgreSQL. On start it runs the migrations it has not had
(`db/migrations.ts`), restores every game not over from its last snapshot (`games.state`, the plain-JSON `Game`)
with its chat and fights, and goes on from there: the ticks missed while it was down are not played. While it runs,
`GamePersister` writes each game that changed, at most every `SAVE_INTERVAL` seconds, each at its own times, and
every game on shutdown; a crash loses what happened since a game's last save. The chat and fights are written as
they come. A snapshot carries the engine's `STATE_VERSION`, and a server restores only its own. A restored game
keeps the config it was created with (its tick duration among them). The server does not start without
`DATABASE_URL`; the game tests run without one, on an `InProcessGameHost` alone.

### Production queue

Each island has a queue (`island.yard`) of `BuildingProduction` and `ShipProduction` items.

- **When an order is queued** (`enqueueBuildingOrder`, `enqueueShipOrder`), what waiting cannot fix is checked: placement
  (land under every tile, no overlap with built _or queued_ buildings, uniqueness), technologies, required buildings
  (one under construction or queued on the island counts) and the size of the yard (`MAX_YARD`, 100 items per
  island). A refusal throws a `GameRuleError`, which the API returns as a 400 with the reason. Nothing is paid.
- **When the order reaches the head of the queue**, the start conditions are checked (`startLacks`): required buildings
  finished, technologies, resources, more people than a building's population cost, room under the unit limit for a
  ship. If nothing is missing, the cost is paid and `started` is set. Otherwise the item waits and is retried every
  tick, and the items behind it wait too. It is never skipped: the player may reorder or cancel.
- **Every tick**, the head item gains `1 / productionDuration` of `progress`. The duration is computed again each
  time from the island's build time (Architect, Factories) and the population build bonus, so it follows the
  population. Nothing progresses while the island has nobody, or while the head lacks a required building or
  technology (`isPaused`). When an item is done, the next one starts at once, and the island gets a news item.
- **Ships** also need room under the unit limit: a ship counts from the moment it starts.
- **Cancel** (`cancelProduction`) refunds a started item and removes its building from the island. **Reorder**
  (`swapProduction`) keeps the progress of started items, but at most 3 may be started at once.
- A building is placed on the island as soon as it starts, and its `progress` and life follow the production. A
  finished ship takes its population cost and joins the island's fleet. Without enough people, it waits at the head
  of the queue.
- The view sends each item a counter (`start`, `end` in ticks), worked out from the current duration: `start` is
  -1 while the item is queued. It also sends `started`, `paused`, `progress` and, for the
  head, what it `waits` for.

### Visibility

Clients never receive the state itself, only views built in `views.ts`. `fullIslandView` is only sent to the
island's owner. Everyone else gets `publicIslandView`: position, shape, name and owner, plus the buildings, ruins
and fleets when the island is in sight (within the view range of one of the viewer's islands) or the viewer has units
there. Other players' travels are sent while they are in sight, without their orders. The rules are in
[ROADMAP.md](ROADMAP.md#fog-of-war-done).

### Players

There is no authentication yet. `resolvePlayer` in `gameRouter.ts` reads the `X-Player-Id` header (or the `player`
query parameter, for the event stream) and defaults to player 0. With `DEV_SEED`, the server creates five players, gives player 0 the first island, 10 Apicopters and a
Balloon to colonise with (15 units, below a townhall's unit limit of 20, so more ships can be built once it stands),
and sets the starting resources to 9999.

Accounts, sessions, matchmaking and the website that will replace this header are designed in
[PLATFORM.md](PLATFORM.md).

## client

| File                            | Role                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `index.tsx`                     | Entry point; imports `pixi.ts`, then renders `App`.                                                             |
| `pixi.ts`                       | Registers the Pixi classes usable as JSX (`<pixiSprite>`, `<viewport>`, ...).                                   |
| `App.tsx`                       | Takes the pushed game info, polls it slowly as a fallback, provides `GameContext`; screens.                     |
| `gameContext.ts`                | Context type and the `useGame()` hook.                                                                          |
| `remote.ts`                     | API calls. Errors become `ApiError` with the server's message.                                                  |
| `hooks/usePolling.ts`           | Runs a task now, then again after each completion; aborts on unmount.                                           |
| `hooks/useGameEvents.ts`        | Follows the player's event stream: hands on the pushed game, `connected`, and a `revision` that grows per push. |
| `settings.ts`                   | The display settings (`Param.hx`), kept in `localStorage`; `help.ts` the help texts.                            |
| `components/SettingsPanel.tsx`  | The settings dialog, opened by its button or Esc.                                                               |
| `assets.ts`                     | `asset(path)` URL helper and the `useTexture(url)` hook.                                                        |
| `components/MapScreen.tsx`      | World map: islands, fleets, travels; picking a destination with range and time.                                 |
| `components/IsleScreen.tsx`     | Isometric island view (geysers, ruins), tile and building selection, orders.                                    |
| `components/*Panel.tsx`         | DOM side panels: island info (yard, build menus, news), building details, fleet.                                |
| `lacks.ts`                      | Texts for why a construction cannot be ordered, and the geyser check of a tile.                                 |
| `components/iso.ts`             | Isometric conversions (`tileToPixelCoord`, `pixelToTileCoord`).                                                 |
| `phase.ts`                      | The player's phase (install, wait, play, end) from the status, and the start island and townhall checks.        |
| `components/StatusTicker.tsx`   | The text that scrolls at the top: choose an island, waiting for players, game over (`mcScrollText`).            |
| `components/JoinBox.tsx`        | The dev game's name form, over the map.                                                                         |
| `components/ResearchScreen.tsx` | Research queue, available and known technologies, ESCORT switch, saved orders.                                  |
| `components/WarPanel.tsx`       | The island news as cards (`War.hx`): attacks by phase, colonisations, defeats.                                  |
| `components/FightReport.tsx`    | The summary and text log of a fight, opened from an attack card.                                                |
| `components/FightReplay.tsx`    | The animated replay (Pixi), loaded on demand; `fight/replay.ts` is its pure model.                              |
| `fleets.ts`, `links.ts`         | The player's fleets in map order, and the quick links to the islands nearby.                                    |
| `colors.ts`, `report.ts`        | Player colours (`Cs.COLORS`), and names and counts used by the reports.                                         |
| `time.ts`                       | Time left (`constructionTimeLeft`, `yardTotalTime`), `ticksToMs`, `formatDuration`.                             |
| `env.d.ts`                      | Types of the `VITE_*` environment variables.                                                                    |
| `i18n.ts`                       | Hands the i18next instance to react-i18next; `t` for the modules outside React.                                 |

Rendering uses `@pixi/react`: Pixi objects are JSX elements prefixed with `pixi` (`<pixiSprite>`,
`<pixiGraphics draw={...}>`). An element only works if its class is registered in `pixi.ts`. Pixi 8 needs textures
to be loaded before use, so sprites get their texture from `useTexture(asset("..."))`.

Static files live in `client/public`: images in `public/assets`, the stylesheet in `public/style/main.css`.

In dev, Vite serves the client at `/play/` on port 5174, and the website's Vite server (port 5173) forwards
`/play` to it and `/api/*` to the server on port 3000, so the game is opened at `http://localhost:5173/play/` and
no CORS setup is needed.

## web

| File                        | Role                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| `index.tsx`, `routes.tsx`   | Entry point, and the pages by path (`createBrowserRouter`).                               |
| `api.ts`                    | The `/api` calls; errors become `ApiError`. `loginUrl` and `linkUrl` start an OAuth flow. |
| `account.ts`                | `useAccount()` (who is logged in) and `useLogout()`; `AccountProvider` asks `GET /me`.    |
| `components/RequireAccount` | Sends someone logged out to `/login?return=…`.                                            |
| `components/Layout.tsx`     | The header, menu and footer of the pages of a player logged in; `Box` a panel.            |
| `pages/`                    | `/` (landing or home), `/login`, `/welcome`, `/settings`, and the 404.                    |
| `site.css`                  | The look, drawn with the original site's images in `public/assets`.                       |

In dev, Vite serves it on port 5173 and is the one origin: it forwards `/api` to the server and `/play` to the
client (`web/vite.config.ts`).

### Isometric grid

An island is a 40×40 grid (`ISLAND_GRID_MAX`). Tile `(x, y)` is drawn as a 60×30 diamond whose box starts at
`(30·(x−y), 15·(x+y))`. A size-2 building is anchored at `(x, y)` and also covers `(x+1, y)`, `(x, y−1)` and
`(x+1, y−1)`; `buildingFootprint` in `common` is the single definition of that shape.
