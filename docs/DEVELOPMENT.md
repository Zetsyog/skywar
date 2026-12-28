# Development guide

How to work on OpenSkyWar day to day. For how the pieces fit together, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Setup

```sh
nix develop                          # Node.js 24 and PostgreSQL; or `direnv allow` once with nix-direnv
npm install
npm run db:start                     # PostgreSQL in .postgres/, on port 5433
cp server/.env.example server/.env   # its DATABASE_URL points at that one
npm run dev                          # server :3000, website :5173, game client :5174, all with reload
```

The server needs PostgreSQL: it refuses to start without `DATABASE_URL`. Without Nix, install Node.js 24 or later
and PostgreSQL yourself, and set `DATABASE_URL` to your database.

Open everything through the website, on port 5173: it forwards `/api` to the server and `/play` to the game
client, so the session cookie it sets reaches both, as in production.

- `http://localhost:5173/`: the website; log in with the **dev login** (any name, made the first time)
- `http://localhost:5173/play/`: the game, the map first
- `http://localhost:5173/play/?screen=isle&island=0`: open an island directly
- `http://localhost:3000/game/0`: raw game state

Set `VITE_DEBUG_ISLAND=1` (for example in `client/.env.local`) to draw the tile outlines on the island view.

In dev, the server starts one game with fake players. At `/play/` you are player 0: you own the first island and have
plenty of resources. A dev account also gets a made-up past at its first login: 12 ended games against dev accounts
(Aldebaran, Calypso, …), credits and mail.

### On a real phone

`npm run dev:lan` is `npm run dev` with the website and the game client also listening on the local network
(`SKYWAR_LAN=1`; the server stays on localhost, as the website forwards to it). With the phone on the same Wi-Fi, open
`http://<this machine's address>:5173/` (`ip -4 addr` shows it), log in with the dev login, and go to `/play/`. If the
page does not load, the firewall blocks ports 5173 and 5174 (NixOS: `networking.firewall.allowedTCPPorts`).

The server refuses a login or an order that comes from another site ("This request must come from the site"). In
development it accepts the pages of the local network as the site: a private address (`192.168.x.x`, `10.x.x.x`,
`172.16–31.x.x`) or a local name (`box.local`, `box.lan`, `box`). `ALLOW_LOCAL_NETWORK=0` turns that off, and it is off in
production. Any other name needs `PUBLIC_URL` set to it.

### The database

The server migrates the database on start, restores the saved games and keeps the accounts there.
`npm run db:stop` stops it; `bash tools/postgres/db.sh reset` deletes it, with its games and accounts. A saved game
keeps its seed and config: to start a new dev game, reset the database. `npm run db:migrate` runs the migrations
alone.

### The admin page

`/admin` is for the admins: put `ADMIN_ACCOUNTS=dev:<name in lower case>` in `server/.env` to make a dev login
one, or give the role to an account with `npm run admin -- grant <id or name>` (`revoke` takes it away, `list`
lists who has it). The "Admin" link then shows in the header.

### Log in with a real provider

The dev login (`DEV_LOGIN`, on outside production) stands in for the providers. To try a real one, register an
OAuth app with it, with the redirect URI `http://localhost:5173/api/auth/callback/<provider>` (`discord`,
`github`, `google` or `oidc`), and put its id and secret in `server/.env` (`GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET`, ...; see `server/.env.example`). GitHub's is the quickest: Settings → Developer settings →
OAuth Apps. Its login button shows after a restart of the server.

## Commands

| Command                   | What it does                                                                               |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run dev`             | Start the server (watch mode), the website and the game client                             |
| `npm test`                | Unit, component and API tests with coverage (Vitest)                                       |
| `npm run test:e2e`        | Browser tests of the whole game (Playwright, Chromium)                                     |
| `npm run screenshots`     | Take the pictures of `docs/screenshots` again ([below](#screenshots))                      |
| `npm run load-test`       | Run N games of fake players against a server and report its load ([docs](#load-test))      |
| `npm run db:start`        | Start the local PostgreSQL the server needs ([docs](#the-database))                        |
| `npm run check`           | Typecheck, lint and test (what CI runs)                                                    |
| `npm run format`          | Format with Prettier                                                                       |
| `npm run original-client` | Build and open the archived Flash client in Ruffle ([docs](ORIGINAL_CLIENT.md))            |
| `npm run original-assets` | Export the original SWFs' art and fonts, and trace the client's assets ([docs](ASSETS.md)) |
| `npm run build`           | Build common, server (`server/dist`), client (`client/dist`) and website (`web/dist`)      |
| `npm start`               | Run the built server in production mode                                                    |

## Project layout

```
common/   @skywar/common: types, enums, building/ship tables and request schemas shared by client and server
engine/   @skywar/engine: game state and rules, views, world generation; no HTTP, no I/O
server/   @skywar/server: REST API, event streams, the tick loop, accounts and sessions, over the engine
client/   @skywar/client: the game, React UI and Pixi rendering; static assets in client/public
web/      @skywar/web: the website (landing, login, home, settings), in the original site's look
archive/  original Motion Twin sources (reference only)
deploy/   docker: the compose setup (server, PostgreSQL, Caddy) of the Dockerfile at the root
nix/      the Nix package, the NixOS module and its VM test (nix build, nix flake check)
tools/    originalClient: builds and runs the archived Flash client (npm run original-client)
          originalAssets: exports the original art and fonts, traces the client's assets (npm run original-assets)
          screenshots: takes the pictures of docs/screenshots (npm run screenshots)
docs/     how to play, architecture, HTTP API, development and hosting guides, conventions, audit, roadmap
```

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

| Where          | What                                                                                                                             | Tools                              |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `engine/test/` | Rules (production, placement, economy, ...), views, world, state, the dev game, the logger                                       | Vitest                             |
| `server/test/` | Tick loop, config, event streams, HTTP API, logins and sessions (a fake OAuth provider, PGlite)                                  | Vitest                             |
| `common/test/` | Data tables (invariants, sprites, parity with the archive), grid helpers, schemas                                                | Vitest                             |
| `client/test/` | Hooks, `remote.ts`, DOM panels, isometric and time helpers                                                                       | Vitest, Testing Library, happy-dom |
| `web/test/`    | The pages against a fake `/api` (`fakeApi.tsx`): login, welcome, the guard, settings                                             | Vitest, Testing Library, happy-dom |
| `e2e/`         | The whole game in Chromium: map, fleets, island screen, build orders, refusals, demolish, cancel; the dev login and the settings | Playwright                         |

```sh
npm test                      # every workspace, with coverage for engine, server and common
npx vitest                    # inside a workspace: watch mode
npm run test:e2e              # a PostgreSQL of its own on :5434, the server on :3100, the website on :5180
                              # and the client on :5181, then Playwright, through the website
npx playwright test --ui      # interactive E2E runner
```

### Screenshots

`npm run screenshots` takes the pictures of the README again, into `docs/screenshots`: run it when a screen changes, and
look at them before you commit. It is a Playwright run of its own (`playwright.screenshots.config.ts`,
`tools/screenshots`), on the servers and the ports of the end-to-end tests, which do not include it.

It builds a small town in the dev game first. The fight of the replay is staged: no fight happens there on its own, so
the script gives the client one in place of the server's answer. Without WebGL (a headless Chromium with no graphics
card), Pixi draws in 2D and leaves out the glow of the selected things.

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

| Variable         | Default (dev / production)         | Meaning                                                                              |
| ---------------- | ---------------------------------- | ------------------------------------------------------------------------------------ |
| `PORT`           | 3000                               | HTTP port                                                                            |
| `CLIENT_ORIGIN`  | unset                              | Origin allowed by CORS; unset sends no CORS headers                                  |
| `PUBLIC_URL`     | `http://localhost:5173` / required | The address of the site: OAuth redirects, cookies, `Origin` check                    |
| `DEV_LOGIN`      | 1 / refused                        | The dev login: a name logs in, no password                                           |
| `SESSION_DAYS`   | 30                                 | Days a session lasts after its last use                                              |
| `TRUST_PROXY`    | 0                                  | Read the address from `X-Forwarded-For`, behind a reverse proxy                      |
| `DEV_SEED`       | 1 / 0                              | A dev game: fake players, a Balloon, 9999 resources, no accounts                     |
| `TICK_DURATION`  | 5 / 60                             | Seconds per tick of the dev games; the game browser's speeds are fixed               |
| `TIME_FACTOR`    | 0.01 / 1                           | Multiplier on every build and growth duration                                        |
| `GAME_SEED`      | `skywardabest`                     | World generation seed of the dev game                                                |
| `PLAYERS_MAX`    | 5                                  | Players of the dev game                                                              |
| `GAME_POOL`      | 100                                | Most games hosted at once: past it, creating one is refused                          |
| `SETTLE_TIMEOUT` | 30                                 | Minutes to choose a start island before losing the seat; 0 for no limit              |
| `LOG_LEVEL`      | debug / info                       | Winston log level: error, warn, info, http, verbose, debug, silly                    |
| `LOG_DIR`        | `logs`                             | Directory of `skywar.log`, relative to the working directory                         |
| `LOG_FILE`       | 1                                  | Write `skywar.log` as well as stdout; 0 where stdout is kept (Docker, systemd)       |
| `STATIC_DIR`     | unset                              | A folder with `web/` and `client/`: the server serves them, and the API under `/api` |
| `ADMIN_ACCOUNTS` | unset                              | The admins: `provider:subject` or a verified email, comma-separated                  |
| `DATABASE_URL`   | required                           | PostgreSQL for the games and the accounts (`postgres://…`)                           |
| `SAVE_INTERVAL`  | 60                                 | A game that changed is saved at most this often, in seconds                          |

The OAuth providers each take an id and a secret: `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, the same for
`GITHUB_` and `GOOGLE_`, and `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (and `OIDC_NAME`, the button's
text) for any OpenID Connect provider. A provider is on when its whole set is given; a partial set stops the
server on start.

Client variables (Vite, in `client/.env.local`): `VITE_API_URL` (the dev game the client plays at `/play/`, default
`/api/game/0`), `VITE_DEBUG_ISLAND`. At `/play/<gid>` the client plays that game of the website, as the account
logged in.
The dev servers' ports and targets: `SKYWAR_WEB_PORT` (5173), `SKYWAR_CLIENT_PORT` (5174), `SKYWAR_API_TARGET`
(`http://localhost:3000`) and `SKYWAR_PLAY_TARGET` (`http://localhost:5174`).

## Production build

```sh
npm run build    # common/dist, server/dist, client/dist, web/dist
npm start        # NODE_ENV=production node server/dist/index.js
```

The server serves the API at `/`, and the apps only when `STATIC_DIR` names a folder holding them as `web/` and
`client/`: it then serves the website at `/`, the game at `/play/` and the API at `/api/`. Otherwise host the apps
on one origin with any static server or reverse proxy: `web/dist` at `/` (every unknown path answered with its
`index.html`), `client/dist` at `/play/`, and `/api` proxied to the server, with `/api` stripped. Set `PUBLIC_URL`
to that origin. The setups that do it (Docker, NixOS) are in [HOSTING.md](HOSTING.md).

The commands `npm run admin` and `npm run db:migrate` are built too: `node server/dist/bin/admin.js` and
`node server/dist/bin/migrate.js`, `skywar-admin` in the Docker image and `openskywar-admin` in the Nix package.

### The Docker image and the Nix package

- `docker build .` builds the [`Dockerfile`](../Dockerfile); [`deploy/docker/`](../deploy/docker) runs it with
  PostgreSQL and Caddy.
- `nix build .#openskywar` builds [`nix/package.nix`](../nix/package.nix). Its `npmDepsHash` follows
  `package-lock.json`: after a change of the lock, the build fails with a hash mismatch. Set the hash to
  `lib.fakeHash` (or run `nix run --inputs-from . nixpkgs#prefetch-npm-deps -- package-lock.json`) and put the
  hash it gives in its place.
- `nix flake check -L` runs [`nix/test.nix`](../nix/test.nix): a VM with the NixOS module
  ([`nix/module.nix`](../nix/module.nix)) that requests the website, the game, the API and the error page. It needs
  KVM.

CI builds both and runs both checks (`docker` and `nix` jobs).
