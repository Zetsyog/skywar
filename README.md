# OpenSkyWar

Open source re-implementation of the game SkyWar by Motion Twin.
All credits go to Motion Twin and the SkyWar game.
Only the assets were taken as is; all of the code is original. The original sources in `archive/` are kept for reference.

Everything is written in TypeScript: a React 19 + PixiJS 8 client (built with Vite) and an Express 5 REST server.

## Getting started

The dev environment is a Nix flake (Node.js 24):

```sh
nix develop        # or `direnv allow` once, with nix-direnv
npm install
npm run dev        # server on :3000, client on http://localhost:5173
```

Without Nix, any Node.js ≥ 24 works.

In dev, the server starts one game with fake players. You are player 0, you own the first island, and you have
plenty of resources. The client reaches the server through the Vite proxy (`/api`).

Tip: `http://localhost:5173/?screen=isle&island=0` opens an island directly.

### Commands

| Command                   | What it does                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `npm run dev`             | Start the server (watch mode) and the client                                         |
| `npm test`                | Unit, component and API tests with coverage (Vitest)                                 |
| `npm run test:e2e`        | Browser tests of the whole game (Playwright, Chromium)                               |
| `npm run check`           | Typecheck, lint and test (what CI runs)                                              |
| `npm run format`          | Format with Prettier                                                                 |
| `npm run original-client` | Build and open the archived Flash client in Ruffle ([docs](docs/ORIGINAL_CLIENT.md)) |
| `npm run build`           | Build common, server (`server/dist`) and client (`client/dist`)                      |
| `npm start`               | Run the built server in production mode                                              |

### Configuration

The server reads optional variables from `server/.env` (see `server/.env.example`): `PORT`, `CLIENT_ORIGIN`,
`DEV_SEED`, `TICK_DURATION`, `TIME_FACTOR`, `GAME_SEED`, `LOG_LEVEL`, `LOG_DIR`.

The client reads `VITE_API_URL` (default `/api/game/0`) and `VITE_DEBUG_ISLAND=1` (draws the tile grid).

## Documentation

- [Architecture](docs/ARCHITECTURE.md): how client, server and common fit together; ticks; the production queue
- [HTTP API](docs/API.md): endpoints, payloads, errors
- [Development guide](docs/DEVELOPMENT.md): setup, adding buildings/ships/endpoints, tests, configuration
- [Code conventions](docs/CONVENTIONS.md): the rules every change follows, and how they are enforced
- [Audit](docs/AUDIT.md): code review and infrastructure roadmap
- [Roadmap](docs/ROADMAP.md): missing gameplay features, compared with the original sources
- [Platform](docs/PLATFORM.md): the planned website, accounts, game modes, matchmaking and rewards
- [Original client](docs/ORIGINAL_CLIENT.md): build and play the archived Flash client offline, for reference

## Project layout

```
common/   @skywar/common: types, enums, building/ship tables and request schemas shared by client and server
server/   @skywar/server: game state and rules, world generation, REST API
client/   @skywar/client: React UI, Pixi rendering; static assets in client/public
archive/  original Motion Twin sources (reference only)
tools/    originalClient: builds and runs the archived Flash client (npm run original-client)
docs/     architecture, HTTP API, development guide, conventions, audit, roadmap
```

## Todo

See [docs/ROADMAP.md](docs/ROADMAP.md) for the detailed list of missing gameplay features, and
[docs/AUDIT.md](docs/AUDIT.md#roadmap) for infrastructure.

- [x] Phase 0: fix the data tables and core rules (cycles, population build bonus, starvation)
- [x] Phase 1: economy and yard (ether geysers, building effects, unit limit, cancel/reorder, demolish)
- [x] Phase 2: fleets and travel (send, call back, colonise, scrap)
- [x] Phase 3: combat (fights, sieges, reports)
- [x] Phase 4: game lifecycle (joining, start island, give up, end of game)
- [x] Phase 5: technologies (research queue and effects)
- [ ] Phase 6: fog of war
- [ ] Phase 7: Race1
- [x] Phase 8: client screens (settings, war panel, fight replay, quick links, push updates)
- [ ] Phase 9: chat (done), bots, game modes, rankings and medals
- [x] Push updates (server-sent events)
- [ ] Authentication, persistence
- [ ] (Low prio) Dockerfile for prod deployment
- [x] Building placement constraints
- [x] Multi-player aware API (per-player views)
- [x] Logging with winston
- [x] REST API instead of socket.io
- [x] Race0 ships and buildings
- [x] Build mechanic

## License

Open SkyWar ©2023 by Zetsyog is licensed under Attribution-NonCommercial-ShareAlike 4.0 International. To view a copy of this license, visit http://creativecommons.org/licenses/by-nc-sa/4.0/
