# Platform

The target organization of the project: a website around the game, as the original had. The accounts, the game browser,
the website, the administration and self-hosting are built; the mode catalogue, matchmaking, rankings, medals and
password accounts are not ([Implementation order](#implementation-order)). [ARCHITECTURE.md](ARCHITECTURE.md) describes
what exists today.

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

Until matchmaking exists, and afterwards for custom games, the home page is a **game browser** instead: the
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
    accounts/      display name, linked identities, sessions, the game client's settings and research profiles (done)
    players/       the player search and the profiles (done)
    modes/         the mode catalogue, turned into a GameConfig
    matchmaking/   one queue per mode, private duel codes; a match calls the GameHost to create the game
    results/       the end-of-game hook: statistics, medals, credits, ranking points
    stats/         career counters, medals (port of Medail.hx), rankings and their weekly snapshot
    credits/       the append-only ledger and the balance
    mail/          the messages of the instance to an account, written on game and account events
    social/        friends, blocks, private messages
  db/            Postgres pool, query builder (Kysely), migrations, repositories
  persistence/   save and load the Game snapshots
  app.ts         mounts /auth, /me, /players, /results, /news, /mail, /friends, /rankings, /modes, /queue and /game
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

| `GameHost` method                   | Used by                                                     |
| ----------------------------------- | ----------------------------------------------------------- |
| `create(seed, options)` (done)      | matchmaking, then joins its players with `applyOrder`       |
| `onGameEnded(listener)`             | results, called from `checkGameEnd` in `rules/lifecycle.ts` |
| `onGameStarted`, `onPlayerDefeated` | mail                                                        |
| `snapshot(gid)`, `restore` (done)   | persistence                                                 |

An ESLint `import-x/no-restricted-paths` rule enforces the direction, next to `import-x/no-cycle`
(see [CONVENTIONS.md](CONVENTIONS.md)).

## URLs and serving

Everything is served from one origin, so the session cookie reaches the API and there is no CORS:

| Path                                                                   | Served by    |
| ---------------------------------------------------------------------- | ------------ |
| `/`, `/present`, `/login`, `/signup`, `/welcome`, `/bonus`             | web (public) |
| `/news`, `/players`, `/players/:id`, `/history`, `/results/:gid`       | web          |
| `/mail`, `/friends`, `/settings`, `/modes`, `/queue`, `/rankings`, ... | web          |
| `/play/:gid`                                                           | client       |
| `/api/*`                                                               | server       |

- **Dev** (done): `npm run dev` runs the server (3000), the web app (5173) and the client (5174). The web's Vite
  server proxies `/api` to the server and `/play` to the client's Vite server (built with `base: "/play/"`), so
  everything is opened at `http://localhost:5173`. Until [step 4](ROADMAP.md#4-playing-done) the game is at `/play/`,
  without a game id.
- **Prod** (done, [HOSTING.md](HOSTING.md)): two setups. With `STATIC_DIR`, the server serves `web/dist` at `/`,
  `client/dist` at `/play/` and the API at `/api/`; the Docker image runs it so, with Caddy in front for HTTPS. Without
  it, a reverse proxy serves both folders and forwards `/api` to the server, stripped; the NixOS module sets up
  nginx so.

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

Done (migration `0006_admin`, [ROADMAP.md](ROADMAP.md#5-administration-done) has the details):

- **Admins**: the accounts `ADMIN_ACCOUNTS` names (`provider:subject`, or an email a provider verified), plus
  those given the role by `npm run admin -- grant <id or name>` (`accounts.is_admin`).
- **Admin page** (`/admin`): search the accounts, ban them (with a reason, for some days or with no end) and lift
  the ban, force a new display name, warn by mail; stop, delete or restore a game from its last snapshot; review the
  chat reports (a player reports a message from the diplomacy screen); read the log.
- A ban revokes the sessions, refuses the logins and takes the account out of its game as if it gave up.
- Every admin action is written to the `admin_log` table; the reports go to `chat_reports`, with a copy of the
  messages around the one reported.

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

Done:

- The game id comes from the URL (`/play/:gid`). `/play/` alone is the dev game (`VITE_API_URL`, `/api/game/0` by
  default), in development only: a production build sends it to the website.
- The player is known from the cookie: `storedPlayerId` and `X-Player-Id` stay for the dev game, as does the name
  form over the map (`JoinBox`). The race is chosen on the website before joining (see
  [Home](#home-the-current-game-or-a-new-one)). The client keeps picking the start island on the map and the townhall
  tile on the island screen; its settings give the creator "Start now" and "Cancel the game", the others "Leave the
  game".
- A `401` sends the player to the web's `/login`, back to the game afterwards. A `403` (not in this game) goes to
  the home page, as does opening a game one is not in.
- The end-of-game box leads to `/results/:gid`.

## Persistence

| Table                  | Holds                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `games` (done)         | id, status, seed, dev game, state version, tick, `state` (`jsonb`: the plain-JSON `Game`), created and saved at; mode, started and ended at to come |
| `game_players` (done)  | game, account, player id in the game, race, final rank, result, the player's statistics at the end (`jsonb`: frags, power, islands, ...)            |
| `chat_messages` (done) | game, message id, sender, channel, text, time: the `GameHistory` chat, append-only                                                                  |
| `fights` (done)        | game, fight id, tick, the record (`jsonb`: island, attacker, defender, units, buildings, history), append-only                                      |
| `account_stats`        | the career counters of `MedailCounters`: victories, losses, ether, Gaias, islands, production, frags, damage                                        |
| `medals`               | account, kind, earned at, expires at (Solo and Bisou last 30 days)                                                                                  |
| `credit_ledger` (done) | account, amount (+ or −), reason, game, time                                                                                                        |
| `ranking_snapshots`    | the weekly ranking, for the `First` medal and the history                                                                                           |
| `research_models`      | the saved research orders, moved from `Player.researchModels` to the account ("saved for later games")                                              |
| `mail` (done)          | account, kind, parameters (`jsonb`, translated when shown), created at, read at; kept 90 days                                                       |
| `friendships`          | two accounts, state (requested, accepted, blocked), who asked, created and updated at                                                               |
| `direct_messages`      | id, sender, recipient, text, sent at, read at                                                                                                       |
| `admin_log` (done)     | admin (null: the npm script), action, target kind and id, details (`jsonb`), time; append-only                                                      |
| `chat_reports` (done)  | game, message, reporter, reported account, reason, the messages around it (`jsonb`), created at, resolved at, by whom, how                          |

`accounts` also holds the admin role (`is_admin`) and the ban (since, until, reason) since `0006_admin`.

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

1. writes the final rank, the result and the player's statistics in `game_players`, and the final state in `games`;
   the [results page](#history-and-results) reads them;
2. adds the game's counters to each account's `account_stats`;
3. runs the port of `Medail.computeRewards` and stores new medals, removes the ones replaced or expired;
4. credits each account: taking part, winning, the first game of the day;
5. adds ranking points, for the modes that count.

Some counters are not tracked by the engine yet (ether produced, Gaias, damage dealt). They are engine work: add
them to `Player` in `state.ts` first, as stored counters like `power` and `frags`.

## Website pages

The look follows screenshots of the original site. This section sets what each page holds and who may open it.

Done (`web/src/pages/`): the public pages, both headers, home with the game browser, players and profiles, history,
results, mail and the error pages, with their routes ([API.md](API.md#the-site)). The game browser joins the
accounts to the games (`game_players`), the game links go to `/play/:gid`, the client's end-of-game box leads to
`/results/:gid`, and every game mail is written (joined, started, defeated, cancelled, ended). Not built: news,
social, rankings, terms (their menu entries and the social button are left out until they exist).

### Public pages

Only these open without a login:

| Page         | URL        | Content                                                                                                                                                                                                             |
| ------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing      | `/`        | Logged out: the `intro.jpg` frame (done), with a small login form (the providers' buttons, the dev login when it is on, name and password later), a link to the signup and one to the presentation. Logged in: home |
| Presentation | `/present` | The game: islands, fleets, races, how a game goes, screenshots; links to sign up and log in                                                                                                                         |
| Login        | `/login`   | The providers' buttons and the dev login (done); the password form later; a link to the signup                                                                                                                      |
| Signup       | `/signup`  | The same providers, worded for newcomers, leading to `/welcome`; the email and password form later; a link to the login                                                                                             |
| Display name | `/welcome` | The last step of a signup (done): the account does not exist yet                                                                                                                                                    |
| Bonus        | `/bonus`   | The wallpapers to download ([`gfx/backgrounds`](../archive/web/www/gfx/backgrounds): 1024×768 to 1680×1050)                                                                                                         |

Terms of use (`/terms`) will be public too. Logged out, any other page sends to `/login?return=...`
(`RequireAccount`, as `/settings` does). The error pages show to everyone.

### Pages of a player logged in

| Page       | URL             | Content                                                                                                                            |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Home       | `/`             | A greeting (done); the current game, or the game browser and a new game (done, below); the latest news                             |
| News       | `/news`         | The news, newest first, paged; one item at `/news/:slug`                                                                           |
| Players    | `/players`      | Search by display name (case ignored, from its start, 2 characters at least), paged: name, member since; each links to its profile |
| Profile    | `/players/:id`  | A player's page, by account id (names change): name, member since, statistics, medals, "Add friend"; no list of games              |
| History    | `/history`      | The player's own games, newest first, paged: date, settings, players, result, rank; each links to its results                      |
| Results    | `/results/:gid` | The end of a game: the podium, then every player's statistics; only the players of that game may open it                           |
| Mail       | `/mail`         | Messages from the instance, newest first, the unread in bold; one at `/mail/:id`; delete                                           |
| Social     | `/friends`      | Friends, friend requests sent and received, blocked players; `/friends/:id` the private messages with a friend                     |
| Settings   | `/settings`     | Display name, password, linked OAuth identities, sessions (done, but the password)                                                 |
| Rankings   | `/rankings`     | The weekly ranking and the all-time high scores, per counter                                                                       |
| Game modes | `/modes`        | The catalogue, entry costs, the button to enter the queue                                                                          |
| Queue      | `/queue`        | Waiting, players found so far, cancel                                                                                              |
| Admin      | `/admin`        | See [Administration](#administration)                                                                                              |

### Home: the current game or a new one

An account plays **one game at a time**: joining or creating a second one is refused (`409`), until the first ends
or the account is out of it (defeated, gave up: `game_players.left_at`). Its result in the first still comes at its end.

- In a game: "Back to my game" leads to `/play/:gid`, with the game's state (waiting for its players, or running).
  While it waits, its creator may cancel it, and another player leave it.
- In none, the game browser, one frame: "Choose your race" first (Skatch, or Dangren, greyed out until it can be
  played), then the games waiting for their players, with their age and "Join", and a "Refresh" button; then "Create
  a new game": the players, map size and speed (normal, fast, and ultra fast outside production), with "Create the
  game". Joining and creating both take the race chosen above. The client keeps only the start island and the
  townhall tile. `/games`, the game browser's old page, leads home.
- With matchmaking, the same form leads to the game modes and the queue instead.

### History and results

- A player sees only their own history for now. There is no `/players/:id/history`; opening it is a later decision.
- The results are one page for both ways in: the client's end-of-game box and the history link to `/results/:gid`.
  It shows the settings and the dates of the game, a podium of the first three (with the original's `or_`,
  `argent_` and `bronze_` images), then a row per player: rank, result (won, lost, gave up), race, frags, power,
  islands at the end; ether, Gaias and damage once the engine counts them; medals and credits gained once they
  exist.
- Someone who did not play the game gets a `404`, so game ids do not leak. A game still running shows that it is,
  with the link to play it.
- The end-of-game hook writes what the page shows (`game_players` and each player's statistics), so it never reads
  the snapshot.

### Profile statistics

They come in two steps, so the page is useful before the rewards:

1. With the game browser: games played, won, lost and given up, from `game_players`.
2. With the results: the career counters of `account_stats`, the medals, the ranking points and the rank.

The email, the identities and the sessions are never shown. A player's own profile links to the settings.

### Headers

The landing keeps its `intro.jpg` frame, with no header. The other pages have one of two headers, as the original:

- **Visitor** (logged out, on the presentation, bonus, login and signup pages): `bg_menu_visitor.jpg` (990×67), the
  menu bar, with the landing, presentation, bonus, login and signup; under it one of `banner1.jpg` to `banner4.jpg`
  (990×128), picked at random on each load of the site, or once per visit (`sessionStorage`). It never changes while
  the page is open: no timer.
- **Player** (logged in): `head_bg.jpg` (990×239, done), as it is drawn:
    - the long dark bar: home, games, news, players, history, my profile (`/players/<own id>`);
    - the brass counter of 3 digits: the **credit balance**, `000` until credits exist, `999+` above 999 (the exact
      balance in its tooltip);
    - the four round buttons, from left to right: **settings**; **social** (`/friends`, with a dot when a friend
      request or a private message is unread); **mail** (`/mail`, replaced by `mailblink.gif` while a mail is
      unread); **log out**. Settings and log out leave the dark bar, where they are today;
    - the lower bar: the player's name, linking to their profile.

`GET /api/me` carries what the header needs (unread mail and social, credit balance, current game). The site fetches
it again on each page change and every minute: no event stream is needed for it.

### Error pages

The original's panel shows every error: `error_top.png` (294×212, a crashed bomb), `error_tile.png` repeated down
under the text, `error_bottom.png` (its rounded end), so it fits a message of any length. `confirm.png` (294×414, the
same in green, a fixed height) shows confirmations ("Your account is deleted", "You left the game").

Each error has a title, a short text and a way out (home, log in, try again):

| Error              | When                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------- |
| Not found (`404`)  | An unknown page or player, the results of a game the player did not play (the 404 page today)            |
| Forbidden (`403`)  | The admin page without the role                                                                          |
| Banned             | A banned account: why, and until when                                                                    |
| Unreachable, `5xx` | The server does not answer: try again in a moment (today a bare line on the home and settings pages)     |
| Login              | The login errors (`/login?error=...`: cancelled, state, provider, taken), today a line above the buttons |
| Crash              | A page that fails to draw: an `errorElement` on the root route, instead of a blank page                  |

The panel sits in the visitor's or the player's layout, so the header and its links stay. For the reverse proxy, a
static copy (`error.html`, with the same images) answers when the server is down (`502`, `503`).

### Mail

Messages from the instance to an account; players never write mail, they use the social page. A mail is stored as a
kind and its parameters, translated when shown: the `mail` table (id, account, kind, parameters, created at, read
at), kept 90 days.

| Kinds    | Mail                                                                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Games    | A player joined your game; it is full; it started (pick your island); you were defeated; it ended (your rank, the link to the results); its creator cancelled it; you were removed from it (no island chosen in time, an admin) |
| Rewards  | A medal earned or lost (Solo and Bisou expire), credits received, the weekly ranking                                                                                                                                            |
| Account  | A login from a new browser (link to the sessions), an identity linked or unlinked; an admin action (new display name, warning, ban lifted)                                                                                      |
| Social   | A friend request accepted; the requests themselves are on the social page                                                                                                                                                       |
| Instance | An admin's announcement to every account (maintenance, a new release); a news item                                                                                                                                              |
| Clans    | Later, with clans: invitation, accepted, kicked, clan duel result, the leaders' decisions                                                                                                                                       |

The `platform/mail/` module writes the mail; `game/` does not know it. The game events reach it through the
`GameHost` listeners: `onGameEnded`, and new `onGameStarted` and `onPlayerDefeated`.

### Social

- Friend requests from a profile: accept, decline, remove; block (no requests, no messages from that player).
- Private messages between friends only, at `/friends/:id`. A message can be reported, as a chat message can (see
  [Administration](#administration)).
- The `friendships` and `direct_messages` tables (see [Persistence](#persistence)).

### API

`GET /api/me` gains the unread mail and social counts, the credit balance and the current game (done, in its
`meta`). The new routes all
need a session: the public pages use none but the login's.

| Route                                                                         | For                                 |
| ----------------------------------------------------------------------------- | ----------------------------------- |
| `GET /api/players?q=&page=`, `GET /api/players/:id`                           | the player search and the profiles  |
| `GET /api/me/games?page=`                                                     | the history                         |
| `GET /api/results/:gid`                                                       | the results, for the game's players |
| `GET /api/news`, `GET /api/news/:slug`                                        | the news                            |
| `GET /api/mail`, `GET`, `PATCH` (read) and `DELETE /api/mail/:id`             | the mail                            |
| `/api/friends` (requests, accept, remove, block), `/api/friends/:id/messages` | the social page                     |

[API.md](API.md) documents them as they are built.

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

- Clans, clan Duel, avatars ([`Skin.hx`](../archive/com/Skin.hx)). Their mail waits for them.
- The original's paid "bank": credits are only earned.
- Guest play.
- Several server instances, until one process is not enough (see [Scaling](#when-one-process-is-not-enough)).

## Implementation order

Each step ships on its own:

1. The engine package, `Order` and `GameHost`, and the cheap fixes of [Scaling](#scaling); then Postgres,
   migrations, and the game snapshots (games survive a restart).
2. Accounts with OAuth, and the `web/` workspace with login (done).
3. The game browser, `/play/:gid` in the client, and the game API resolving the player from the session; the
   [website pages](#website-pages) around it: the two headers, presentation, signup, bonus, home, players, profiles,
   history and results, mail, error pages (done).
4. Administration (done).
5. Self-hosting: configuration, Docker, Nix, the hosting guide (done). **First public release.**
6. Password accounts with SMTP, news, the social page, account deletion and export, spectating and replays;
   sharding when one process is not enough.
7. The mode catalogue, matchmaking, and the redirect to the game.
8. Results: statistics, medals, credits, rankings, and their pages.

[ROADMAP.md](ROADMAP.md#website-and-accounts) details each step.
