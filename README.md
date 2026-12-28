# OpenSkyWar

Open source re-implementation of the game SkyWar by Motion Twin.
All credits go to Motion Twin and the SkyWar game.
Only the assets were taken as is; all of the code is original. The original sources in `archive/` are kept for reference.

Everything is written in TypeScript: a React 19 + PixiJS 8 game client (built with Vite), a React website with
OAuth login, an Express 5 REST server over PostgreSQL, and the game engine the server runs (`@skywar/engine`: the
state, rules and views, with no HTTP and no I/O).

## Getting started

The dev environment is a Nix flake (Node.js 24 and PostgreSQL):

```sh
nix develop                          # or `direnv allow` once, with nix-direnv
npm install
npm run db:start                     # a local PostgreSQL on :5433
cp server/.env.example server/.env   # points the server at it
npm run dev                          # the site on http://localhost:5173, the game at /play/
```

Without Nix, any Node.js ≥ 24 works, with a PostgreSQL of your own in `DATABASE_URL`.

Log in on the site with the dev login: any name makes an account. In dev, the server starts one game with fake
players. You are player 0, you own the first island, and you have plenty of resources. A dev account also gets a
made-up past at its first login: 12 ended games against dev accounts (Aldebaran, Calypso, …), credits and mail.
The website's Vite server forwards `/api` to the server and `/play` to the game client's.

Tip: `http://localhost:5173/play/?screen=isle&island=0` opens an island directly.

### Commands

| Command                   | What it does                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm run dev`             | Start the server (watch mode), the website and the game client                                           |
| `npm test`                | Unit, component and API tests with coverage (Vitest)                                                     |
| `npm run test:e2e`        | Browser tests of the whole game (Playwright, Chromium)                                                   |
| `npm run load-test`       | Run N games of fake players against a server and report its load ([docs](docs/DEVELOPMENT.md#load-test)) |
| `npm run db:start`        | Start the local PostgreSQL the server needs ([docs](docs/DEVELOPMENT.md#the-database))                   |
| `npm run check`           | Typecheck, lint and test (what CI runs)                                                                  |
| `npm run format`          | Format with Prettier                                                                                     |
| `npm run original-client` | Build and open the archived Flash client in Ruffle ([docs](docs/ORIGINAL_CLIENT.md))                     |
| `npm run original-assets` | Export the original SWFs' art and fonts, and trace the client's assets ([docs](docs/ASSETS.md))          |
| `npm run build`           | Build common, server (`server/dist`), client (`client/dist`) and website (`web/dist`)                    |
| `npm start`               | Run the built server in production mode                                                                  |

### Configuration

The server reads its variables from `server/.env` (see `server/.env.example`): `DATABASE_URL` (required), `PORT`,
`PUBLIC_URL`, `CLIENT_ORIGIN`, `DEV_SEED`, `DEV_LOGIN`, `TICK_DURATION`, `TIME_FACTOR`, `GAME_SEED`, `STATIC_DIR`,
`LOG_LEVEL`, `LOG_FILE`, `LOG_DIR`, and the OAuth providers' ids and secrets ([docs](docs/DEVELOPMENT.md#configuration)).

The client reads `VITE_API_URL` (default `/api/game/0`) and `VITE_DEBUG_ISLAND=1` (draws the tile grid).

## Hosting

To run an instance of your own, with Docker (`docker compose` in `deploy/docker`) or NixOS (the flake's module), see
[docs/HOSTING.md](docs/HOSTING.md).

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how client, server and common fit together; ticks; the production queue
- [HTTP API](docs/API.md): endpoints, payloads, errors
- [Development guide](docs/DEVELOPMENT.md): setup, adding buildings/ships/endpoints, tests, configuration
- [Hosting](docs/HOSTING.md): run an instance with Docker or NixOS, the login providers, the first admin, backups and updates
- [Code conventions](docs/CONVENTIONS.md): the rules every change follows, and how they are enforced
- [Audit](docs/AUDIT.md): code review and infrastructure roadmap
- [Roadmap](docs/ROADMAP.md): the todo list, and the gameplay features compared with the original sources
- [Platform](docs/PLATFORM.md): the website, accounts, game modes, matchmaking and rewards, built and planned
- [Original client](docs/ORIGINAL_CLIENT.md): build and play the archived Flash client offline, for reference
- [Assets](docs/ASSETS.md): where each picture and font of the client and the website comes from, the original text styles and the layout rules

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
docs/     architecture, HTTP API, development and hosting guides, conventions, audit, roadmap
```

## Todo

The todo list, with what is done, what comes next and the nice-to-have features, is in
[docs/ROADMAP.md](docs/ROADMAP.md#todo). Infrastructure is tracked in [docs/AUDIT.md](docs/AUDIT.md#roadmap).

## License

The code of OpenSkyWar, © 2023-2026 Zetsyog, is free software: you can redistribute it and modify it under the
terms of the [GNU Affero General Public License](LICENSE), version 3 or (at your option) any later version. It comes
with no warranty.

The AGPL also covers the network: if you run a modified version as a public instance, you must offer its players
the source of your version ([docs/HOSTING.md](docs/HOSTING.md#modified-versions)).

The original game's files are **not** under the AGPL: `archive/`, the pictures and fonts in `client/public/assets`
and `web/public/assets`, and the texts translated from the original belong to Motion Twin. OpenSkyWar does not
license them. [LICENSE-ASSETS.md](LICENSE-ASSETS.md) lists them.
