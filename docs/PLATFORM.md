# Platform

The target organization of the project once it has accounts: a website around the game, as the original had.
Nothing here is built yet. This is the design that the next steps follow. [ARCHITECTURE.md](ARCHITECTURE.md)
describes what exists today.

Decisions taken:

- **Accounts** with OAuth first (Discord, GitHub, Google, any OpenID Connect provider), then email + password once
  the instance has SMTP. Both log in to the same account. Every player has an account: no guest play.
- **Self-hostable**: anyone can run an instance. Everything is configured by environment variables, outside
  services are optional, and Docker and Nix are both supported.
- **English, i18n-ready**: every string goes through a translation layer.
- **Rewards**: the medals of the original ([`Medail.hx`](../archive/web/src/Medail.hx)) **and** a credit currency.
  Credits are earned by playing and are never sold.
- **A separate `web/` workspace** for the website. `client/` stays the game only.
- **PostgreSQL** for accounts, statistics and saved games.

## User journey

```
landing ──► signup / login ──► home ──► game modes ──► queue ──► match found ──► /play/:gid ──► results ──► home
            (password, OAuth)  (profile, credits,      (pick one) (waiting)      (game client)  (stats, medals,
                                medals, rankings)                                                credits, rank)
```

Until matchmaking exists, and afterwards for custom games, the home page leads to a **game browser** instead: the
open games, join one, or create one with its `GameConfig` (players, map size, speed). The creator can start it early
or cancel it while it waits.

Everything before `/play/:gid` and after the end of the game is the website. Only the game itself is the client.

## Workspaces

```
common/  @skywar/common   game types and rule tables, plus platform types: modes, medals, account DTOs, zod schemas
engine/  @skywar/engine   the game: state, rules and views, pure and deterministic (no HTTP, no database)
server/  @skywar/server   one Node process: hosts the engine's games, the platform modules, Postgres
client/  @skywar/client   the game (React + Pixi), served at /play/:gid
web/     @skywar/web      the website (React + React Router), served at /
```

The website and the game client are separate apps:

- The site does not load Pixi and the game's assets. Its pages stay light.
- `client/` keeps a single job: draw a game and send orders.
- They change at different paces, and each can be tested on its own.

They only meet through URLs (`/play/:gid`, `/results/:gid`, `/login`) and the session cookie. Code both need goes in
`common`, never from one app into the other.

## Server: one process, two layers

The server stays a single process (a modular monolith). Games live in memory in a `GameHost` and are ticked
there, and matchmaking creates them there, so splitting into services would only add a network hop and a protocol.

```
server/src/
  game/          today's code: gameHost (games, tick loop), gameRouter, events; the rules are in @skywar/engine
  platform/
    auth/          OAuth (Discord, GitHub, Google, OpenID Connect), sessions, the Origin check, requireAccount (done);
                   passwords (argon2id) later
    accounts/      display name, linked identities, sessions (done); settings, saved research models
    modes/         the mode catalogue, turned into a GameConfig
    matchmaking/   one queue per mode, private duel codes; a match calls the GameHost to create the game
    results/       the end-of-game hook: statistics, medals, credits, ranking points
    stats/         career counters, medals (port of Medail.hx), rankings and their weekly snapshot
    credits/       the append-only ledger and the balance
  db/            Postgres pool, query builder (Kysely), migrations, repositories
  persistence/   save and load the Game snapshots
  app.ts         mounts /auth, /me, /players, /rankings, /modes, /queue and /game
```

```
┌────── web (browser) ──────┐        ┌───────────────────────── server (Node) ─────────────────────────┐
│ login, profile, rankings, │─HTTP──►│ platform/ ── auth, accounts, modes, matchmaking, stats, credits │
│ modes, queue, results     │◄─SSE───┤     │  creates games, reads results          │                  │
└───────────────────────────┘        │     ▼                                        ▼                  │
┌──── client (browser) ─────┐        │ game/ ── GameHost, engine             db/ ── Postgres           │
│ the game at /play/:gid    │─HTTP──►│     ▲  (no DB, no accounts)                  ▲                  │
│                           │◄─SSE───┤     └──────── persistence/ (snapshots) ──────┘                  │
└───────────────────────────┘        └─────────────────────────────────────────────────────────────────┘
```

**Dependency rule**: `game/` never imports `platform/`, `db/` or `persistence/`, and the engine imports nothing of
the server (ESLint already checks that, see [CONVENTIONS.md](CONVENTIONS.md#3-modules)). The rules stay pure over
plain data, as today. The platform drives the games through a small interface:

| `GameHost` method                 | Used by                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| `create(seed, options)` (done)    | matchmaking, then joins its players with `applyOrder`       |
| `onGameEnded(listener)`           | results, called from `checkGameEnd` in `rules/lifecycle.ts` |
| `snapshot(gid)`, `restore` (done) | persistence                                                 |

An ESLint `import-x/no-restricted-paths` rule enforces the direction, next to `import-x/no-cycle`
(see [CONVENTIONS.md](CONVENTIONS.md)).

## URLs and serving

Everything is served from one origin, so the session cookie reaches the API and there is no CORS:

| Path                                                           | Served by |
| -------------------------------------------------------------- | --------- |
| `/`, `/login`, `/signup`, `/modes`, `/queue`, `/rankings`, ... | web       |
| `/players/:id`, `/results/:gid`, `/settings`                   | web       |
| `/play/:gid`                                                   | client    |
| `/api/*`                                                       | server    |

- **Dev** (done): `npm run dev` runs the server (3000), the web app (5173) and the client (5174). The web's Vite
  server proxies `/api` to the server and `/play` to the client's Vite server (built with `base: "/play/"`), so
  everything is opened at `http://localhost:5173`. Until [step 4](ROADMAP.md#4-playing) the game is at `/play/`,
  without a game id.
- **Prod**: a reverse proxy (Caddy or nginx) serves `web/dist` at `/`, `client/dist` at `/play/` and forwards
  `/api` to the server. Serving both folders from Express is a fallback for a single-container deployment.

## Authentication

Done (migration `0002_accounts`), except the password parts:

| Table        | Holds                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| `accounts`   | id, display name (unique whatever the case), email (only as a provider verified it), created at           |
| `identities` | provider and subject (the key), account, the provider's name and email, created at; a password hash later |
| `sessions`   | id (public, to revoke it), SHA-256 of the token, account, created at, last seen at, expires at, browser   |
| `signups`    | an OAuth login with no account yet, waiting 30 minutes for its display name                               |

- An OAuth login is the authorization-code flow with PKCE (library: `arctic`), for Discord, GitHub, Google and a
  generic OpenID Connect provider. A provider is offered only when the instance configures it. An account can link
  more identities from its settings page. The first OAuth login creates an account and asks for a display name.
- Passwords come after the first release, with SMTP: hashed with argon2id, with email verification and reset.
  Without SMTP an instance stays OAuth only, so no account depends on a password it cannot reset.
- The session id is a random token in an `httpOnly`, `Secure`, `SameSite=Lax` cookie. Sessions live in Postgres,
  so they can be listed and revoked. Requests that change something also check the `Origin` header (CSRF).
- Rate limiting on login and signup.
- A dev login (a name, no password) stands in for the providers in development and in the end-to-end tests. It is
  on by default outside production, and the server refuses to start with it in production.

The routes are in [API.md](API.md#accounts); the flow is in `server/src/platform/auth/authRouter.ts`.

## Administration

- **Admins**: the accounts listed in `ADMIN_ACCOUNTS` (provider and subject, or email), plus those given the role
  by an npm script.
- **Admin page** on the website: ban and unban accounts, force a new display name; stop, delete or restore a game
  from its last snapshot; review chat reports (a player reports a message from the diplomacy screen).
- Every admin action is written to an `admin_log` table.

**In the game API**, `resolvePlayer` (`server/src/game/gameRouter.ts`) finds the player from the session: session →
account → the `game_players` row of that game. This replaces the `X-Player-Id` header. The header stays accepted
in dev games (`DEV_SEED`) only, so the fake players, the e2e tests and the original-client tools keep working.

## Game modes

The catalogue lives in `common/src/modes.ts`, from [`GameMode.hx`](../archive/web/src/GameMode.hx): Assault,
beginners' Assault, Challenge, Duel, private Duel, clan Duel and Skirmish. Each mode defines:

- the number of players and the map size;
- the `GameConfig` overrides (speed, starting resources);
- the entry cost in credits, possibly 0;
- whether it counts for the ranking and the medals;
- who may enter (beginners' Assault: accounts with few games or a low rank).

Clan Duel waits for clans, which are out of scope.

## Matchmaking

- A queue per mode, in memory (one process). Entering checks the session, the credit balance, and that the account
  is not already queued or playing that mode.
- A match forms when enough players wait: 2 for a Duel, the mode's count for an Assault. An Assault can also start
  after a timeout with fewer players, or be filled with bots once AI players exist
  ([ROADMAP.md](ROADMAP.md#bots-game-modes-rankings-and-medals)).
- A private Duel is an invite link with a code instead of a queue.
- The web page follows `GET /api/queue/events`, an event stream like the game's (`server/src/game/events.ts`). On
  `matched`, it goes to `/play/:gid`.
- Forming a match is one transaction: debit the entry credits, write the `games` and `game_players` rows, then
  create the game in the `GameHost`, with every player already joined.
- Queues are lost on restart. That is acceptable: the waiting page shows the error and the player enters again.

## The game client after authentication

- The game id comes from the URL (`/play/:gid`) instead of `VITE_API_URL`.
- The player is known from the cookie: `storedPlayerId` and `forgetPlayer` (`client/src/remote.ts`) and the name
  form of `LobbyScreen` go away. The lobby keeps picking the start island and the townhall tile.
- A `401` sends the player to the web's `/login`, back to the game afterwards. A `403` (not in this game) goes to
  the home page.
- The end-of-game banner links to `/results/:gid`.

## Persistence

| Table                  | Holds                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `games` (done)         | id, status, seed, dev game, state version, tick, `state` (`jsonb`: the plain-JSON `Game`), created and saved at; mode, started and ended at to come |
| `game_players`         | game, account, player id in the game, final rank, result                                                                                            |
| `chat_messages` (done) | game, message id, sender, channel, text, time: the `GameHistory` chat, append-only                                                                  |
| `fights` (done)        | game, fight id, tick, the record (`jsonb`: island, attacker, defender, units, buildings, history), append-only                                      |
| `account_stats`        | the career counters of `MedailCounters`: victories, losses, ether, Gaias, islands, production, frags, damage                                        |
| `medals`               | account, kind, earned at, expires at (Solo and Bisou last 30 days)                                                                                  |
| `credit_ledger`        | account, amount (+ or −), reason, game, time                                                                                                        |
| `ranking_snapshots`    | the weekly ranking, for the `First` medal and the history                                                                                           |
| `research_models`      | the saved research orders, moved from `Player.researchModels` to the account ("saved for later games")                                              |

- **Game snapshots**: the state is already plain JSON, and `engine/test/state.test.ts` checks that a restored game
  evolves like the original. The server writes every game that changed at most every `SAVE_INTERVAL` and on
  shutdown, and restores the running games on start (done: `server/src/persistence.ts`). The chat and the fights are not in the state: they go to their tables as they come
  (`GameHistory`), so a snapshot does not rewrite them.
- **Credits** are a ledger: the balance is the sum of the account's rows, cached in `accounts` if needed. Nothing
  ever updates a balance in place, so every credit can be traced to a game or a reason.
- **Migrations** are SQL in `server/src/db/migrations.ts` (in TypeScript, so the build carries them), run on start
  and by `npm run db:migrate`.
- **Dev and tests**: Postgres comes from the Nix flake (`npm run db:start`). The server tests run on PGlite, a
  PostgreSQL in memory, so they need no server. The rule tests do not need one, since the engine does not touch the
  database.

## End of game and rewards

When `checkGameEnd` ends a game, the `GameHost` calls its `onGameEnded` listeners with the game and its ranking
(`ranking` in `rules/lifecycle.ts`). The results module then, in one transaction:

1. writes the final rank and result in `game_players`, and the final state in `games`;
2. adds the game's counters to each account's `account_stats`;
3. runs the port of `Medail.computeRewards` and stores new medals, removes the ones replaced or expired;
4. credits each account: taking part, winning, the first game of the day;
5. adds ranking points, for the modes that count.

Some counters are not tracked by the engine yet (ether produced, Gaias, damage dealt). They are engine work: add
them to `Player` in `state.ts` first, as stored counters like `power` and `frags`.

## Website pages

| Page                 | Content                                                                            |
| -------------------- | ---------------------------------------------------------------------------------- |
| Home                 | news, credits, medals, running games (done: a greeting and the link to the game)   |
| Signup, login        | password form and OAuth buttons (done: OAuth buttons and the dev login)            |
| Profile, player page | statistics, medals, game history; the public page shows what others may see        |
| Rankings             | the weekly ranking and the all-time high scores, per counter                       |
| Game modes           | the catalogue, entry costs, the button to enter the queue                          |
| Queue                | waiting, players found so far, cancel                                              |
| Results              | the ranking of a game, what each player gained: medals, credits, rank              |
| Settings             | display name, password, linked OAuth identities, sessions (done, but the password) |

The look reuses the original site's images in [`archive/web/www/gfx`](../archive/web/www/gfx) (home, medals, flags).

## Scaling

One process is enough for a long time, if the costs below are kept down. Each game is independent, so the way out,
when it is needed, is to shard by game rather than split into services. The seams for that are built first, the
distribution only when one process is not enough.

### Where the load is

Measured on 2026-12-26 with dev games (5 players, 17 islands, early game) on one core:

| One game                              | Cost            |
| ------------------------------------- | --------------- |
| A tick                                | ~0.1 ms         |
| A player's view (`gameView` + `JSON`) | ~0.44 ms, 70 KB |
| The whole state (a snapshot)          | 78 KB           |

1. **Views, not rules.** Every tick and every accepted order pings every stream of the game, and each client then
   fetches its whole view again (`GET /:gid`, the island, the chat when open). All games tick at the same moment, so
   every client asks in the same second. With 5,000 players online that is ~5 s of blocked event loop and ~350 MB of
   uncompressed JSON per minute, against ~0.1 s for ticking 1,000 games. One order makes all 5 players fetch.
2. **State that grows**: `island.news` and `chat` are never trimmed, and the news goes out in every view. Late games
   cost more than the figures above.
3. **Snapshots**: writing the whole state of every game every N ticks rewrites mostly unchanged data.
4. **One event loop** for ticks, views, HTTP and SSE. And state kept in the process blocks a second instance: game
   ids (`nextGameId++`), the SSE streams, the matchmaking queues.

### Cheap fixes

With them, one process should hold a few thousand players at once, enough for most instances. The load test
(`npm run load-test`, [DEVELOPMENT.md](DEVELOPMENT.md#load-test)) measured it, on 2026-12-27, with dev games of 5
players and 5 s ticks, the clients in 8 other processes of the same machine:

| Players (games × 5) | Server busy | Event loop delay p99 | Push delay p50 / p99 | Sent      |
| ------------------- | ----------- | -------------------- | -------------------- | --------- |
| 50                  | 2 %         | 1.2 ms               | 8 / 15 ms            | 58 KB/s   |
| 1,000               | 29 %        | 4.8 ms               | 7 / 22 ms            | 1.15 MB/s |
| 2,000               | 63 %        | 18 ms                | 8 / 130 ms           | 2.34 MB/s |
| 4,000               | 100 %       | 265 ms               | 283 / 1,070 ms       | 3.32 MB/s |

A player costs about 0.3 ms of the event loop and 5.8 KB per tick: the pushed game view, compressed, and the
island fetch (the island changes every tick, so it is rarely a 304). One process holds about 2,500 players at 5 s
ticks, so some 30,000 at 60 s if the cost stays per tick; past that, games go to worker threads. Staggering matters
when games start together: 50 players all ticking at once wait 26 ms (p50) for their push instead of 8. A chat
message (an order) pushes the whole view to every player of its game: writing every 5 s multiplies the bytes by 5.

- **Staggered ticks** (done): each game ticks from its own origin, so the fetches spread over the tick.
- **View cache** (done) per game, player and revision, with `ETag` / `304`, and gzip on the API.
- **Push the view** (done) (or what changed in it) on the event stream, instead of a ping followed by a fetch.
- **Bounded state** (done): the news capped per island; chat and fight history in append-only tables, out of the game
  state.
- **Snapshots** only of the games that changed, at staggered times. Or the seed plus an order log, with a snapshot
  now and then: the engine is deterministic (`withRng`), and the log also gives replays.

### Seams

- **The engine as a package** (`@skywar/engine`): state, rules and views, pure and deterministic, no Express, no
  database. Done: `engine/`.
- **Orders as data**: every request that changes a game becomes a typed `Order` (the zod schemas in `common`),
  applied by one `applyOrder(game, player, order)`. Players, bots, a worker's messages and the order log all go
  through it.
- **`GameHost`** between the HTTP routes and the platform on one side and the games on the other: `create`,
  `applyOrder`, `view`, `subscribe`, `snapshot`, `restore`. Done: `server/src/game/gameHost.ts`, with the routes in
  `gameRouter.ts`. Its methods are synchronous; a host in a worker thread makes them return promises.
- **Process-local state behind interfaces**: the update publisher (in memory, then Postgres `LISTEN / NOTIFY` or
  Redis), the queue store, and game ids from a Postgres sequence.

### When one process is not enough

1. **Worker threads**: one host per thread, games sharded by id; the main thread keeps HTTP and SSE.
2. **Several processes**: each owns a set of games; the reverse proxy routes `/api/game/:gid` to its owner, the
   publisher and the queues move to a shared store, and a game moves between nodes through its snapshot.

## Out of scope for now

- Clans, clan Duel, avatars ([`Skin.hx`](../archive/com/Skin.hx)).
- The original's paid "bank": credits are only earned.
- Guest play.
- Several server instances, until one process is not enough (see [Scaling](#when-one-process-is-not-enough)).

## Implementation order

Each step ships on its own:

1. The engine package, `Order` and `GameHost`, and the cheap fixes of [Scaling](#scaling); then Postgres,
   migrations, and the game snapshots (games survive a restart).
2. Accounts with OAuth, and the `web/` workspace with login (done).
3. The game browser, `/play/:gid` in the client, and the game API resolving the player from the session.
4. Administration.
5. Self-hosting: configuration, Docker, Nix, the hosting guide. **First public release.**
6. Password accounts with SMTP, news, account deletion and export, spectating and replays; sharding when one
   process is not enough.
7. The mode catalogue, matchmaking, and the redirect to the game.
8. Results: statistics, medals, credits, rankings, and their pages.

[ROADMAP.md](ROADMAP.md#website-and-accounts) details each step.
