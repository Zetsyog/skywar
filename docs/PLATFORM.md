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
server/  @skywar/server   one Node process: the game engine, the platform modules, Postgres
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

The server stays a single process (a modular monolith). Games live in memory in `GameManager` and are ticked
there, and matchmaking creates them there, so splitting into services would only add a network hop and a protocol.

```
server/src/
  game/          today's code: state, rules/, views, gameManager, events, worldGenerator
  platform/
    auth/          passwords (argon2id), OAuth (Discord, GitHub), sessions, the requireAccount middleware
    accounts/      profile, display name, settings, saved research models
    modes/         the mode catalogue, turned into a GameConfig
    matchmaking/   one queue per mode, private duel codes; a match calls GameManager to create the game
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
┌──── client (browser) ─────┐        │ game/ ── GameManager, rules, views    db/ ── Postgres           │
│ the game at /play/:gid    │─HTTP──►│     ▲  (no DB, no accounts)                  ▲                  │
│                           │◄─SSE───┤     └──────── persistence/ (snapshots) ──────┘                  │
└───────────────────────────┘        └─────────────────────────────────────────────────────────────────┘
```

**Dependency rule**: `game/` never imports `platform/`, `db/` or `persistence/`. It stays pure rules over plain
data, as today. The platform drives it through a small interface:

| `GameManager` method              | Used by                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| `createGame(config, players)`     | matchmaking, with the players already joined                |
| `onGameEnded(listener)`           | results, called from `checkGameEnd` in `rules/lifecycle.ts` |
| `snapshot(gid)`, `restore(state)` | persistence                                                 |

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

- **Dev**: `npm run dev` runs the server, the web app and the client. The web's Vite server proxies `/api` to the
  server and `/play` to the client's Vite server (built with `base: "/play/"`).
- **Prod**: a reverse proxy (Caddy or nginx) serves `web/dist` at `/`, `client/dist` at `/play/` and forwards
  `/api` to the server. Serving both folders from Express is a fallback for a single-container deployment.

## Authentication

| Table        | Holds                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------- |
| `accounts`   | id, display name (unique), email, created at                                             |
| `identities` | account, provider (`password`, `discord`, `github`), subject, password hash for password |
| `sessions`   | opaque id, account, created at, expires at                                               |

- An OAuth login is the authorization-code flow with PKCE (library: `arctic`), for Discord, GitHub, Google and a
  generic OpenID Connect provider. A provider is offered only when the instance configures it. An account can link
  more identities from its settings page. The first OAuth login creates an account and asks for a display name.
- Passwords come after the first release, with SMTP: hashed with argon2id, with email verification and reset.
  Without SMTP an instance stays OAuth only, so no account depends on a password it cannot reset.
- The session id is a random token in an `httpOnly`, `Secure`, `SameSite=Lax` cookie. Sessions live in Postgres,
  so they can be listed and revoked. Requests that change something also check the `Origin` header (CSRF).
- Rate limiting on login and signup.

## Administration

- **Admins**: the accounts listed in `ADMIN_ACCOUNTS` (provider and subject, or email), plus those given the role
  by an npm script.
- **Admin page** on the website: ban and unban accounts, force a new display name; stop, delete or restore a game
  from its last snapshot; review chat reports (a player reports a message from the diplomacy screen).
- Every admin action is written to an `admin_log` table.

**In the game API**, `resolvePlayer` (`server/src/gameManager.ts`) finds the player from the session: session →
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
- The web page follows `GET /api/queue/events`, an event stream like the game's (`server/src/events.ts`). On
  `matched`, it goes to `/play/:gid`.
- Forming a match is one transaction: debit the entry credits, write the `games` and `game_players` rows, then
  create the game in `GameManager`, with every player already joined.
- Queues are lost on restart. That is acceptable: the waiting page shows the error and the player enters again.

## The game client after authentication

- The game id comes from the URL (`/play/:gid`) instead of `VITE_API_URL`.
- The player is known from the cookie: `storedPlayerId` and `forgetPlayer` (`client/src/remote.ts`) and the name
  form of `LobbyScreen` go away. The lobby keeps picking the start island and the townhall tile.
- A `401` sends the player to the web's `/login`, back to the game afterwards. A `403` (not in this game) goes to
  the home page.
- The end-of-game banner links to `/results/:gid`.

## Persistence

| Table               | Holds                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `games`             | id, mode, status, seed, `state` (`jsonb`: the plain-JSON `Game`), created, started and ended at              |
| `game_players`      | game, account, player id in the game, final rank, result                                                     |
| `account_stats`     | the career counters of `MedailCounters`: victories, losses, ether, Gaias, islands, production, frags, damage |
| `medals`            | account, kind, earned at, expires at (Solo and Bisou last 30 days)                                           |
| `credit_ledger`     | account, amount (+ or −), reason, game, time                                                                 |
| `ranking_snapshots` | the weekly ranking, for the `First` medal and the history                                                    |
| `research_models`   | the saved research orders, moved from `Player.researchModels` to the account ("saved for later games")       |

- **Game snapshots**: the state is already plain JSON, and `server/test/state.test.ts` checks that a restored game
  evolves like the original. The server writes every running game every N ticks and on shutdown, and restores the
  running games on start.
- **Credits** are a ledger: the balance is the sum of the account's rows, cached in `accounts` if needed. Nothing
  ever updates a balance in place, so every credit can be traced to a game or a reason.
- **Migrations** are SQL files in `server/src/db/migrations`, run on start and by an npm script.
- **Dev and tests**: Postgres comes from the Nix flake (or a `docker compose` file without Nix). The API tests get
  a throwaway database. The rule tests do not need one, since `game/` does not touch the database.

## End of game and rewards

When `checkGameEnd` ends a game, `GameManager` calls its `onGameEnded` listeners with the game and its ranking
(`ranking` in `rules/lifecycle.ts`). The results module then, in one transaction:

1. writes the final rank and result in `game_players`, and the final state in `games`;
2. adds the game's counters to each account's `account_stats`;
3. runs the port of `Medail.computeRewards` and stores new medals, removes the ones replaced or expired;
4. credits each account: taking part, winning, the first game of the day;
5. adds ranking points, for the modes that count.

Some counters are not tracked by the engine yet (ether produced, Gaias, damage dealt). They are engine work: add
them to `Player` in `state.ts` first, as stored counters like `power` and `frags`.

## Website pages

| Page                 | Content                                                                     |
| -------------------- | --------------------------------------------------------------------------- |
| Home                 | news, the account's credits, medals and running games ("back to the game")  |
| Signup, login        | password form and OAuth buttons                                             |
| Profile, player page | statistics, medals, game history; the public page shows what others may see |
| Rankings             | the weekly ranking and the all-time high scores, per counter                |
| Game modes           | the catalogue, entry costs, the button to enter the queue                   |
| Queue                | waiting, players found so far, cancel                                       |
| Results              | the ranking of a game, what each player gained: medals, credits, rank       |
| Settings             | display name, password, linked OAuth identities, sessions                   |

The look reuses the original site's images in [`archive/web/www/gfx`](../archive/web/www/gfx) (home, medals, flags).

## Out of scope for now

- Clans, clan Duel, avatars ([`Skin.hx`](../archive/com/Skin.hx)).
- The original's paid "bank": credits are only earned.
- Guest play.
- Several server instances: queues and running games would need a shared store (Redis) and a way to move games.

## Implementation order

Each step ships on its own:

1. Postgres, migrations, and the game snapshots (games survive a restart).
2. Accounts with OAuth, and the `web/` workspace with login.
3. The game browser, `/play/:gid` in the client, and the game API resolving the player from the session.
4. Administration.
5. Self-hosting: configuration, Docker, Nix, the hosting guide. **First public release.**
6. Password accounts with SMTP, news, account deletion and export, spectating and replays.
7. The mode catalogue, matchmaking, and the redirect to the game.
8. Results: statistics, medals, credits, rankings, and their pages.

[ROADMAP.md](ROADMAP.md#website-and-accounts) details each step.
