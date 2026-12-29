# HTTP API

The server speaks JSON, in [JSON:API](https://jsonapi.org/) style documents: successful responses wrap their content
in `data`, errors are returned in an `errors` array. The types below are defined in `common/src/data.ts`,
`common/src/requests.ts` and `common/src/accounts.ts`.

Base URL: `http://localhost:3000` (in the browser, through the dev proxy: `/api`).

## Identifying the player

A game of the website is played by [accounts](#accounts): they join it from the [game browser](#the-game-browser),
and every `/game/:gid` route acts on behalf of the player the session's account is in that game. Without a session,
the reads (`GET`) give the lobby view of someone who has not joined, and the orders and the player's own views (chat,
fights) return `401`; with the session of an account not in the game, `403 Not in this game`. The `X-Player-Id`
header is ignored there, and `POST /game/:gid/join` is refused (`403`).

A **dev game** (`DEV_SEED`, created on start) has no accounts: `POST /game/:gid/join` returns a player id, and the
other routes act on behalf of the player given by the `X-Player-Id` header, or the `player` query parameter (for
the event stream, as `EventSource` cannot send a header). A missing header means player 0; an unknown player id is
a `401`. So do all the games when the server runs without accounts, as the tests of the game routes do.

The planned `/modes` and `/queue` endpoints are in [PLATFORM.md](PLATFORM.md).

```sh
curl -H "X-Player-Id: 1" localhost:3000/game/0
```

## Caching and compression

The views (`GET /game/:gid`, `/island/:id`, `/chat`, `/fight/:id`) carry an `ETag` made of the game's revision
and the player. Send it back in `If-None-Match` and the server answers `304 Not Modified` with no body while the
game has not changed, without making the view again. The game changes on every tick and every order, so the tag
holds within a tick. `Cache-Control: private, no-cache` makes a browser ask each time, and `Vary: X-Player-Id` keeps
the players' copies apart; `fetch` in the browser does all this by itself. A tag from before a server restart never
matches.

Answers are compressed (gzip or brotli, from `Accept-Encoding`), the event stream too: it is flushed after each
message.

```sh
curl -i -H "If-None-Match: \"<etag>\"" localhost:3000/game/0
```

## Endpoints

### `GET /health`

Returns `{"status":"ok"}`. Use it for liveness checks.

### `GET /game/:gid`

The game as seen by the player: a `GameInfo` resource.

```json
{
    "data": {
        "type": "games",
        "id": "0",
        "attributes": {
            "status": 2,
            "playerId": 0,
            "playersMax": 5,
            "players": [{ "id": 0, "name": "Player 0", "race": 0, "status": 0, "frags": 0, "power": 120 }],
            "ranking": null,
            "events": [/* GameEvent, oldest first */],
            "islands": [/* IslandInfo: full view for your islands, public view for the others */],
            "playerResources": { "material": 9749, "ether": 9999 },
            "travels": [/* TravelInfo: your fleets in flight */],
            "travelTicksPerUnit": 0.3,
            "researchTicksPerTime": 0.01,
            "mapWidth": 946,
            "mapHeight": 1073,
            "tickDuration": 5,
            "cycleTicks": 1,
            "currentTime": 42,
            "startTime": 1766450723483
        }
    }
}
```

| Field          | Meaning                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| `status`       | `GameStatus`: 0 install, 1 wait, 2 play, 3 end                                                             |
| `playerId`     | The player the view was made for, `null` for someone who has not joined                                    |
| `playersMax`   | Players the game waits for before it starts                                                                |
| `ranking`      | Player ids from first to last once the game has ended, otherwise `null`                                    |
| `events`       | Game events: `isle_won`, `isle_razed`, `frag`, `give_up`, and your `search_done`                           |
| `tickDuration` | Seconds per tick                                                                                           |
| `cycleTicks`   | Ticks per cycle: income and per-cycle effects come on ticks that are multiples of it                       |
| `lastChatId`   | Id of the latest chat message you can read, `null` when there is none                                      |
| `currentTime`  | Current tick                                                                                               |
| `startTime`    | Timestamp (ms) of tick 0, `0` until the game starts. Tick `t` happens at `startTime + t·tickDuration·1000` |

### `GET /game/:gid/island/:id`

One island: an `IslandInfo` resource. You get the full view of your own islands and the public view of the others.

| Attribute                                 | Full view                                                                    | Public view                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------- |
| `name`, `x`, `y`, `grid`                  | yes                                                                          | yes                                                     |
| `owner`                                   | yes                                                                          | yes                                                     |
| `population`, `food`, `attack`, `defense` | yes                                                                          | 0                                                       |
| `placedBuildings`                         | built buildings and buildings under construction                             | in sight, or as last seen                               |
| `ruins`                                   | what is left of destroyed buildings                                          | in sight, or as last seen                               |
| `seenAt`                                  | `null`                                                                       | tick of the view shown when it is a memory, else `null` |
| `yard`                                    | build queue                                                                  | `[]`                                                    |
| `availableConstructions`                  | every construction of your race, with its lacks                              | `[]`                                                    |
| `fleets`                                  | every player's ships on the island, one fleet each                           | your own ships there                                    |
| `events`                                  | island news, oldest first: the last 50                                       | `[]`                                                    |
| `growth`                                  | next inhabitant, as a counter in ticks; `null` when the island does not grow | `null`                                                  |

`grid` is a 40×40 array indexed `grid[x][y]`: 0 is void, 1 is land, 2 is land with an ether geyser. Buildings that
need an ether source (Pump, Foundry) stand on a geyser, and no other building may cover one.

Each `yard` entry has an `id`, unique in the game, which the cancel and swap orders name it by: its place in the
yard changes as the items before it finish. It has a `counter` in ticks. `counter.start` is `-1` while the item waits in the queue; otherwise the
item is expected to end at tick `counter.end`. The end is an estimate at the current duration, which changes with the
population: it moves when the population changes, and is very far away while the island has nobody. Each entry also
has `started`, `paused` (started, but the island has nobody or lost a required building or technology) and
`progress` (0 to 1). `waits` says what the first entry lacks to start, as lacks (below); it is empty once that entry
is started, and for the entries behind it. Building entries also carry `x` and `y`.

Each `availableConstructions` entry has `lacks`, the reasons it cannot be ordered now; it can be ordered when the
list is empty. `waits` lists what it lacks to start now: it can be ordered all the same, and waits in the yard. A
required building that is under construction or queued on the island is in `waits`, not in `lacks`; so are resources,
population and the unit limit. A lack is one of `{ kind: "building", building }`, `{ kind: "technology", technology }`,
`{ kind: "resources", missing }` (a `Cost`), `{ kind: "unique" }`, `{ kind: "yardFull" }`, `{ kind: "unitLimit" }` and
`{ kind: "population" }`. Conditions that depend on the tile (void, taken, geyser) are not listed.

`events` entries are `{ tick, kind }`, with `kind` one of `starvation`, `new_building` (with `building`),
`new_ship` (with `ship`), `colonize` (with `playerId`, the new owner), `attack` and `archimortar` (with an
`AttackSummary`: `fightId`, the two players, the damage done and the losses on each side) and `defeat` (the island
was razed: `playerId` who razed it, `ownerId` who lost it). Attack, defeat and colonise news are also shown to the
other player involved in the public view.

Each `fleets` entry is `{ ownerId, units }`. A unit (`UnitInfo`) has `id`, `type`, `life`, `status` (`poison`,
`parasite`) and its stats as its owner's technologies make them: `maxLife`, `power`, `armor`, `speed`, `range` and
`capacities`.

`GameInfo.playerResources` also gives `units` (built, travelling or being built), `maxUnits`, `income`
(`{ material, ether }` per cycle for all your islands), `technologies`, `targetPercents` (the chance of each target
priority of a fleet, by rank), and the research:

| Field                  | Meaning                                                                        |
| ---------------------- | ------------------------------------------------------------------------------ |
| `research`             | The queue: `{ technology, progress, counter }`, with a counter as for the yard |
| `researchRate`         | Research time multiplier, below 1 when faster                                  |
| `disabledTechnologies` | Researched technologies switched off                                           |
| `researchModels`       | Saved research orders: `{ name, technologies }`                                |

A technology of research time `t` in the table takes `max(1, round(t × researchTicksPerTime × researchRate))` ticks
(`researchTicks` in `common`). Each `players` entry has `frags` (townhalls destroyed) and `power`, a score that
grows with everything the player finishes.

### `GET /game/:gid/fight/:id`

The history of a fight (`FightInfo`), for its attacker and defender only (`404` for anyone else). The server keeps
each game's 200 most recent fights. `units` and `buildings` list who took part; `history` is a list of events (`assault`,
`flower`, `stakes`, `destroy`) between actors (a unit, a building, the population or the stakes).

### `GET /game/:gid/events`

A [server-sent event](https://html.spec.whatwg.org/multipage/server-sent-events.html) stream of the game as the
player sees it: one message when it opens, then one after each tick and each accepted order (`2xx` reply to a
`POST`, `PUT`, `PATCH` or `DELETE`). Each message is a `GameStreamMessage`:
`data: {"tick": <currentTime>, "status": <GameStatus>, "game": <GameInfo>}`, where `game` is what `GET /game/:gid`
gives the player, so a client need not fetch it. A client refetches the other views it shows (an island, the chat)
when a message comes. In a dev game, name the player with `?player=<id>` (`EventSource` cannot send `X-Player-Id`); an unknown
player is a `401`. A stream does not follow a join: open it again with the new id. The stream asks browsers to reconnect after 5 s, and sends a comment line every 25 s
so proxies keep it open.

### `POST /game/:gid/join`

Join a dev game that has not started (a game of the website is joined from the [game browser](#the-game-browser)). Returns `{ "type": "players", "id": "1", "attributes": { "playerId": 1 } }`.

```json
{ "name": "Ada", "race": 0 }
```

The name has 1 to 20 characters and must be free (case ignored). Only race 0 can play for now.

### `POST /game/:gid/settle`

Take a free start island, once, with the townhall on tile `(x, y)`. The island gets a finished townhall and one
inhabitant. The game starts when it has `playersMax` players and they have all settled.

```json
{ "islandId": 3, "x": 12, "y": 12 }
```

### `GET /game/:gid/chat`

The chat messages you can read, oldest first: yours, and those whose channel holds you. With `?since=<id>`, only
those after that message. Each is a `ChatMessage`:

```json
{ "id": 4, "from": 1, "channel": 7, "text": "Hello", "time": 1766450723483 }
```

`channel` is a bitmask of player ids: bit `1 << id` is set for each player who reads the message, the sender included.
`time` is when it was sent (ms). The server keeps every message of the game.

### `POST /game/:gid/chat`

Write in the chat (`ChatWrite`): `{"text": "Hello", "channel": 255}`. The text is trimmed and has 1 to 150
characters. The channel keeps only the bits of the game's players, and always gets yours. Like every accepted order,
it pushes an update to the game's event streams.

### `POST /game/:gid/chat/:id/report`

Report another player's message to the admins: `{"reason": "Insults"}` (1 to 500 characters). The report keeps the
message and the 10 before it and 5 after it that you read. `404` for a message you cannot read, or in a dev game
(its players are no accounts); `400 Own message` for yours; `409 Already reported` the second time.

### `POST /game/:gid/giveup`

Leave the game. Your islands stay as they are, but nothing grows or is built there any more. No body. Your account
is then free to join another game; your result in this one comes at its end.

### `PUT /game/:gid/research`

Replace the research queue, first researched first. Each technology once, of your race and not yet known; one that
stays in the queue keeps its progress. A player starts with every technology of its race queued, in the order of
the technology table.

```json
{ "list": ["shields", "vrille"] }
```

### `POST /game/:gid/research/swap`

Swap two places of the queue: `{ "a": 0, "b": 1 }`.

### `POST /game/:gid/technology`

Switch a researched technology on or off. Only `escort` can be switched off.

```json
{ "technology": "escort", "enabled": false }
```

### `POST /game/:gid/build`

Queue a building or a ship on one of your islands. The body is a `BuildRequest`:

```json
{ "kind": "building", "islandId": 0, "type": "townhall", "x": 12, "y": 12 }
```

```json
{ "kind": "ship", "islandId": 0, "type": "apicopter", "count": 5 }
```

- `type` is a `BuildingType` or `ShipType` value (lowercase, for example `watch_tower`).
- `x` and `y` are integers from 0 to 39, required for buildings and not allowed for ships.
- `count` (ships only, 1 to 99, default 1) queues several ships in one order. The order is checked once; each ship
  is checked and charged when it starts.

The yard of an island holds at most 100 items, each ship counted; an order that would go over is refused whole.

On success the response is `{"data": []}`. The order costs nothing until it starts. It starts right away if the queue
was empty and nothing is missing. Otherwise it waits for its turn, then for the resources, people, unit room and
required buildings it lacks; everything behind it waits too.

### `POST /game/:gid/yard/cancel`

Cancel the yard item `id` on one of your islands. With `group: true`, also cancel the queued (not started)
ships of the same type right before and after it, the stack the yard panel draws. A started item refunds its full
cost; a building under construction is removed from the island.

```json
{ "islandId": 0, "id": 17, "group": true }
```

### `POST /game/:gid/yard/swap`

Move the yard item `id` to the place of the item `destId`. Started items keep their progress; the new
head starts at once. At most 3 items may be started at once.

```json
{ "islandId": 0, "id": 17, "destId": 15 }
```

### `POST /game/:gid/destroy`

Demolish the finished building covering tile `(x, y)` on one of your islands. Nothing is refunded, except the full
cost with the RECYCLE technology. The townhall cannot be demolished.

```json
{ "islandId": 0, "x": 12, "y": 12 }
```

### Travels in `GET /game/:gid`

`GameInfo.travels` lists your fleets in flight (other players' travels are not shown yet). Each `TravelInfo` has:

| Field         | Meaning                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------- |
| `id`          | Travel id, for `PATCH` and `DELETE /game/:gid/travel/:id`                                |
| `units`       | The units in flight (`UnitInfo`)                                                         |
| `originId`    | Island the fleet was sent from: where it goes back                                       |
| `startId`     | Island the current leg starts from                                                       |
| `destId`      | Island the current leg goes to                                                           |
| `move`        | `{ start, end }` in ticks: the fleet is at `startId` at `start` and at `destId` at `end` |
| `isReturning` | On its way back to `originId`; it cannot be called back                                  |
| `options`     | `{ oneShot, autoColonize, priorities }`, as sent                                         |
| `attributes`  | `golemissary`, `launched` (Race1)                                                        |

A leg takes `max(1, round(distance / speed × travelTicksPerUnit))` ticks, where `speed` is the fleet's (its slowest
unit; ×1.3 towards your own island with a Watch tower). `common` exports `fleetRange`, `fleetSpeed`, `arrivalSpeed`
and `travelDuration` to compute it.

### `POST /game/:gid/travel`

Send units standing on an island to another island in range. The fleet flies at the speed of its slowest unit and as
far as its shortest range.

```json
{
    "islandId": 0,
    "units": [3, 4, 5],
    "destId": 6,
    "options": { "oneShot": true, "autoColonize": false, "priorities": [] }
}
```

- `units`: 1 to 99 unit ids, each yours and standing on `islandId`.
- `options.oneShot`: one way: the fleet fights once, then comes back if the island is still held (it stays if it won),
  even to an island you do not own. `false` is a continuous attack: the fleet comes back the same way, then
  leaves again for the island at once, as the same travel, while someone else holds it and you own the origin.
- `options.autoColonize`: on a free island that nobody holds, the first colonist lands. Not on the way back.
- `options.priorities`: `BuildingCategory` numbers to hit first, each once, with the chances of
  `targetPercents`.

On arrival at your own island the units join your fleet there; at a free island they stay; at an island someone
else owns or holds, they fight, and both players get an `attack` news item.

### `PATCH /game/:gid/travel/:id`

Replace the `options` of one of your travels. The body is the options object.

### `DELETE /game/:gid/travel/:id`

Call a fleet back: it turns around where it is and flies back to `originId`, where it lands: its `oneShot` becomes
`true`. Refused on the way back or when you no
longer own the origin.

### `POST /game/:gid/drop`

Land colonists on the free island where they stand. Every selected unit with the Colonization capacity (Balloon,
Apicopter with PARACHUTE) lands and is gone; the island becomes yours, with their population cost as inhabitants.
Selected units without Colonization stay. Refused if the island has an owner or another player's units stand there.

```json
{ "islandId": 6, "units": [12] }
```

### `POST /game/:gid/units/destroy`

Scrap units that are yours and not travelling, wherever they stand. Nothing is refunded.

```json
{ "units": [3, 4] }
```

## Accounts

Mounted at `/auth` and `/me`. The types are in `common/src/accounts.ts` (and `common/src/site.ts` for the
site's routes below); the design is in
[PLATFORM.md](PLATFORM.md#authentication). A session is the `skywar_session` cookie (`httpOnly`, `SameSite=Lax`,
`Secure` on https), set by a login and sent back by the browser; `/me` answers `401 Not logged in` without one.
Every request that changes something (not `GET`, `HEAD`, `OPTIONS`), on the whole API, is refused with
`403 Forbidden origin` when its `Origin` is not the site's (`PUBLIC_URL`, or `CLIENT_ORIGIN`), or when it has none
and the browser says `Sec-Fetch-Site: cross-site`. Tools that send no `Origin` pass. The login routes (`/login`,
`/link`, `/callback`, `POST /signup`, `/dev`) answer `429 Too many logins` past 20 requests in 5 minutes from one
address.

### `GET /auth/providers`

How one logs in on this instance: a `LoginOptionsInfo`, with the providers configured and whether the dev login
is on.

```json
{
    "data": {
        "type": "login-options",
        "id": "login-options",
        "attributes": { "providers": [{ "id": "github", "label": "GitHub" }], "devLogin": true }
    }
}
```

### `GET /auth/login/:provider?return=/path`

Starts an OAuth login with `discord`, `github`, `google` or `oidc` (`404 Unknown provider` for one not configured):
it keeps the state, the PKCE verifier and the return path in a 10-minute `skywar_oauth` cookie and redirects
(`303`) to the provider. `return` must be a path of the site (it starts with `/`, not `//`), else it is `/`.

### `GET /auth/link/:provider`

The same, to link the provider's account to the account logged in. Without a session it redirects to
`/login?return=/settings`.

### `GET /auth/callback/:provider`

Where the provider sends the browser back (register `PUBLIC_URL/api/auth/callback/<provider>` as the redirect
URI). It always redirects (`303`), to a page of the website:

| Case                                     | Goes to                                                        |
| ---------------------------------------- | -------------------------------------------------------------- |
| A known identity                         | the return path, with a new session                            |
| An identity new to the instance          | `/welcome?return=…`, with a 30-minute `skywar_signup` cookie   |
| Linking, done                            | `/settings?linked=<provider>`                                  |
| Linking an identity of another account   | `/settings?error=taken`                                        |
| Cancelled at the provider                | `/login?error=cancelled` (or `/settings?error=…` when linking) |
| No `skywar_oauth` cookie, or a bad state | `/login?error=state`                                           |
| The provider refused the code            | `/login?error=provider`                                        |
| The account is banned                    | `/login?error=banned&reason=…&until=…` (no `until`: no end)    |

### `GET /auth/signup`

The signup waiting for its display name: a `SignupInfo` with the provider and a `suggestedName` (the provider's
name, if it is a valid display name that no one has, else empty). `404 No signup` without one, or once it expired.

### `POST /auth/signup`

Creates the account of the signup, logs it in and returns its `AccountInfo`.

```json
{ "displayName": "Alice" }
```

A display name has 3 to 20 letters, digits, spaces, `_` or `-`, with no space at either end or two in a row
(`DisplayNameSchema`); it is unique on the instance whatever the case: `409 Name taken`.

### `POST /auth/dev`

The dev login, when `DEV_LOGIN` is on (`404 No dev login` otherwise): logs in as the account of that name, made
the first time, and returns its `AccountInfo`. `409 Name taken` when an account made otherwise has the name;
`403 Banned` for a banned account, with the reason and the end of the ban.

```json
{ "name": "Alice" }
```

### `POST /auth/logout`

Ends the session of the request and clears the cookie.

### `GET /me`

The account logged in: an `AccountInfo`, with in its `meta` what the player's header shows (`AccountMeta`): the
unread mail, the unread friend requests and messages (`0` until the social page exists), the credit balance (the sum
of the account's `credit_ledger` rows), and the game the account is in until it ends for it (`waiting` or
`playing`, as last saved: a change of status is saved within a second; `creator` when the account made it), or
`null`, and whether the account is an admin (`isAdmin`). Only this route gives the meta: a login or a rename
answers the account without it.

```json
{
    "data": {
        "type": "accounts",
        "id": "1",
        "attributes": { "displayName": "Alice", "email": null, "createdAt": "2026-12-27T10:00:00.000Z" },
        "meta": {
            "unreadMail": 1,
            "unreadSocial": 0,
            "credits": 0,
            "currentGame": { "id": 3, "status": "playing", "creator": false },
            "isAdmin": false
        }
    }
}
```

### `PATCH /me`

Renames the account (`{ "displayName": "Alicia" }`, as for the signup; `409 Name taken`) and returns it.

### `GET /me/identities`

The provider accounts it can log in with: `IdentityInfo[]` (id `provider:subject`, with the provider's name and
email at the last login).

### `DELETE /me/identities/:provider/:subject`

Unlinks one. `409 Last identity` for the last one, with which the account could no longer log in;
`404 Identity not found`.

### `GET /me/sessions`

The browsers logged in: `SessionInfo[]`, the session of the request with `current: true`.

### `DELETE /me/sessions/:id`

Ends a session (`404 Session not found` for one not of the account).

### `DELETE /me/sessions`

Ends every session but the current one.

### `GET /me/games?page=`

The player's own games, the last joined first: `HistoryGameInfo[]` (id: the game's), with the race, the number of
players, and the rank and result (`won`, `lost`, `gaveUp`) once the game ended, else `null`. A paged list.

### `GET /me/preferences`

The game client's settings and research profiles, kept in the account: a `PreferencesInfo`. `settings` has every
flag of `ClientSettings`, the ones never stored at their default; `researchProfiles` lists the profiles of each race,
oldest first. `meta.imported` is `false` until the account stores any: the client then imports what the browser
kept.

```json
{
    "data": {
        "type": "preferences",
        "id": "preferences",
        "meta": { "imported": true },
        "attributes": {
            "settings": { "inGameHelp": true, "fastLinks": false, "...": "..." },
            "researchProfiles": { "race0": [{ "name": "Defence", "technologies": ["shields", "military_service"] }] }
        }
    }
}
```

### `POST /me/preferences/import`

`{ "settings": {...}, "researchProfiles": {...} }`, as `GET` gives them: stored only when the account has nothing
stored yet, so a second browser's import changes nothing. Answers the account's preferences, as `GET`. Unknown
settings are dropped; at most 12 profiles per race, of different names of 1 to 20 characters (`400` otherwise).

### `PUT /me/preferences/settings`

Every settings flag, as booleans; a flag left out takes its default. Unknown ones are dropped.

### `PUT /me/preferences/research-profiles/:race/:name`

Saves a profile of the race (`race0`, `race1`) under that name, in place of the one of that name if there is one:
`{ "technologies": ["shields", "vrille"] }`. `409 Too many profiles` for a 13th, `404` for a race that is not one,
`400` for a name of more than 20 characters.

### `DELETE /me/preferences/research-profiles/:race/:name`

Deletes it (`404 Profile not found`).

## The site

Players, results and mail, for the website's pages. Every route needs a session (`401 Not logged in`).

**Paged lists** take `?page=` (from 1; anything else is the first page), give 20 rows a page, and say where the
page is in the document's `meta`:

```json
{ "data": [], "meta": { "page": 2, "pages": 3, "total": 45 } }
```

### `GET /players?q=&page=`

The players whose display name starts with `q` (2 to 20 characters, case ignored; `400 Invalid search`), by
name: `PlayerSummaryInfo[]` with the name and `memberSince`. A paged list.

### `GET /players/:id`

A player's profile, by account id: a `ProfileInfo` with the name, `memberSince`, and the games they played to the
end (`played`, `won`, `lost`, `gaveUp`). Never the email, the identities or the sessions. `404 Player not found`.

### `GET /results/:gid`

How a game ended, for its players only: a `ResultsInfo` with `createdAt` (when the first player joined),
`endedAt`, `running` while it goes on, and each player (account id, name, race, rank, result, and `stats`:
frags, power and islands at the end), by rank once it ended. `404 Game not found` for someone who did not play
it, so game ids say nothing. The end-of-game hook (`platform/results/results.ts`) writes what it shows.

### The game browser

The games waiting for their players, and joining, creating, starting, cancelling and leaving one. An account plays
one game at a time, until it ends or they are out of it (defeated, gave up): joining or creating a second one is
`409 Already in a game`. A dev game is not the browser's
(`404 Game not found`, as for an unknown id). The rules' refusals are `400 Order refused`.

#### `GET /games`

The games waiting for their players, by id: `OpenGameInfo[]`, each with its players (name, race, `settled` once
on a start island; the creator first), `playersMax`, `islands`, `tickSeconds` and `createdAt` (ISO 8601). The
document's `meta` (`OpenGamesMeta`) lists the speeds a game may be created with on this server:
`{ "speeds": ["normal", "fast", "ultrafast"], "settleMinutes": 30 }`, without `ultrafast` in production.
`settleMinutes` (`SETTLE_TIMEOUT`, 0 for no limit) is how long a player has to choose a start island after joining:
past it, they are out of the game, as if they had left it, with a `settleTimeout` mail. When it is the creator, the
game is cancelled.

#### `POST /games`

Create a game and join it as its creator; returns `{ "type": "games", "id": "4" }`. The settings are presets
(`GameSettings`), which the server turns into the game's config (`platform/games/settings.ts`):

```json
{ "players": 5, "map": "medium", "speed": "normal", "race": "race0" }
```

| Setting   | Values                        | Config                                                                                                                                  |
| --------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `players` | 2 to 8                        | `PLAYERS_MAX`: the game starts once it has them all, each on a start island                                                             |
| `map`     | `small`, `medium`, `large`    | `MAX_ISLANDS` = players × 1, 1.6 or 2.2, rounded up: 2 × `MAX_ISLANDS` + 1 islands                                                      |
| `speed`   | `normal`, `fast`, `ultrafast` | `TICK_DURATION` = 60 s (the original's), 20 s or 3 s; `ultrafast`, for debugging, outside production only (else `400 Invalid settings`) |

`503 Too many games` when the server hosts `GAME_POOL` games already.

#### `POST /games/:gid/join`

Join the game with a race (`{ "race": "race0" }`), under the account's display name; returns the game as
`POST /games` does. The players already in it get a `gameJoined` mail.

#### `POST /games/:gid/start`, `POST /games/:gid/cancel`

Its creator starts the game with the players it has (2 at least, each on a start island), or cancels it; both
before it starts. A cancelled game leaves no trace in its players' history: they are out of it, and get a
`gameCancelled` mail. Both answer once that is written. `403 Not in this game` for an account not in it; the
others get `400`.

#### `POST /games/:gid/leave`

A player but the creator leaves the game before it starts, as if they had never joined: their start island is free
again.

### `GET /mail?page=`

The messages of the instance to the account, the newest first: `MailInfo[]`, each a `kind` and its `params`
(translated by the site), `createdAt` and `readAt` (`null` while unread). A paged list. Kept 90 days.

| `kind`             | `params`                           | Written when                                                 |
| ------------------ | ---------------------------------- | ------------------------------------------------------------ |
| `gameJoined`       | `gameId`, `name`, `players`, `max` | Someone joined a game the account is in, before it starts    |
| `gameStarted`      | `gameId`                           | A game of the account started                                |
| `gameCancelled`    | `gameId`                           | It was cancelled before its start                            |
| `settleTimeout`    | `gameId`, `minutes`                | The account chose no start island in time                    |
| `gameDefeated`     | `gameId`                           | The account lost its Townhall, or all it had, before the end |
| `gameEnded`        | `gameId`, `rank`, `players`        | A game of the account ended                                  |
| `newBrowser`       | `userAgent`                        | A login from a browser the account has no session in         |
| `identityLinked`   | `provider`                         | A provider's account was linked                              |
| `identityUnlinked` | `provider`                         | One was unlinked                                             |

### `PATCH /mail`, `DELETE /mail`

`PATCH` marks all the account's mail read (the body is ignored); `DELETE` deletes all of it. Both answer an empty `200`.

### `GET /mail/:id`, `PATCH /mail/:id`, `DELETE /mail/:id`

One mail; `PATCH` marks it read (it keeps the time it was first read, the body is ignored) and returns it;
`DELETE` deletes it. `404 Mail not found` for a mail not of the account.

## Administration

Mounted at `/admin`, for the admins only: `401` without a session, `403 Not an admin` for anyone else. The types
are in `common/src/admin.ts`; the design is in [PLATFORM.md](PLATFORM.md#administration). Every action below that
changes something is written to the admin log.

| Route                              | Does                                                                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /admin/accounts?q=&page=`     | `AdminAccountInfo`s by id: the start of a display name, an id or an email in `q`; every account without |
| `GET /admin/accounts/:id`          | `AdminAccountDetailInfo`: also its identities, browsers logged in, games, open reports of its messages  |
| `POST /admin/accounts/:id/ban`     | `{"reason": "…", "days": 7}` (`days` 1 to 3650, or none: no end); `400` yourself, `409` an admin        |
| `DELETE /admin/accounts/:id/ban`   | lift the ban, mail `banLifted`; `404 Not banned`                                                        |
| `PATCH /admin/accounts/:id`        | `{"displayName": "…"}`, mail `renamedByAdmin`; `409 Name taken`                                         |
| `POST /admin/accounts/:id/warn`    | `{"text": "…"}` (1 to 500 characters), mail `adminWarning`                                              |
| `GET /admin/games?page=`           | `AdminGameInfo`s, the games saved, the newest first                                                     |
| `POST /admin/games/:gid/stop`      | end it now, mail `gameStopped`; `404 Game not hosted`, `400` already ended                              |
| `DELETE /admin/games/:gid`         | forget it, hosted and saved, with its chat, fights and players; mail `gameDeleted`                      |
| `POST /admin/games/:gid/restore`   | host it again from its last snapshot; `404 No snapshot`, `409 Game ended`, `503 Too many games`         |
| `GET /admin/reports?status=&page=` | `ChatReportInfo`s: `open` (by default, oldest first) or `resolved` (the last resolved first)            |
| `POST /admin/reports/:id/resolve`  | `{"resolution": "dismissed"}` or `"actioned"`; `409 Already resolved`                                   |
| `GET /admin/log?page=`             | `AdminLogInfo`s, the newest first; `admin` is `null` for `npm run admin`                                |

## Errors

```json
{
    "errors": [
        {
            "status": "400",
            "title": "Order refused",
            "detail": "There is already a building here",
            "source": { "pointer": "/game/0/build" }
        }
    ]
}
```

| Status | `title`                                                       | When                                                                 |
| ------ | ------------------------------------------------------------- | -------------------------------------------------------------------- |
| 400    | `Invalid request body` / `Invalid JSON`                       | The body does not match the schema; `detail` lists the fields        |
| 400    | `Order refused`                                               | A game rule refuses the order; `detail` gives the reason (see below) |
| 400    | `Invalid game id` / `Invalid island id` / `Invalid travel id` | An id is not a non-negative integer                                  |
| 401    | `Not logged in`                                               | Unknown `X-Player-Id`, or no session on `/me`                        |
| 403    | `Forbidden origin`                                            | A change sent from another site (see [Accounts](#accounts))          |
| 409    | `Name taken` / `Last identity` / `Already signed up`          | See [Accounts](#accounts)                                            |
| 429    | `Too many logins`                                             | Over the login rate limit                                            |
| 404    | `Game not found` / `Island not found` / `Not found`           | Unknown id or route                                                  |
| 404    | `Player not found` / `Mail not found`                         | See [The site](#the-site)                                            |
| 400    | `Invalid search`                                              | See [The site](#the-site)                                            |
| 500    | `Internal error`                                              | Server bug; details go to the server log only                        |

Reasons given with `Order refused`:

- `You must own the island to do this`
- `Cannot build on void`: a tile under the building is void or outside the grid
- `This building must stand on an ether geyser` / `Cannot build on an ether geyser`
- `There is already a building here` / `A building is already planned here`
- `Missing required buildings` / `Missing required technologies`
- `This building is unique and you already have one` / `This building is unique per island and this island already has one`
- `The yard is full: at most 100 constructions`
- `This construction is no longer in the yard`
- `At most 3 constructions can be in progress at once`
- `There is no building here` / `You cannot demolish your townhall: you would lose the game` /
  `This building is under construction: cancel it in the yard`
- `Island not found` / `Player not found` / `Travel not found`
- `Select at least one unit` / `A unit is selected twice`
- `Unit N is travelling` / `Unit N is not one of your units on this island` / `Unit N is not one of your units`
- `The fleet is already on this island`
- `Your fleet cannot reach this island (range R, distance D)`
- `This fleet is already on its way back` / `You no longer own the island this fleet left from`
- `This island already has an owner` / `Another player's units hold this island` /
  `None of the selected units can colonise`
- `This game has already started` / `This game is full` / `A name has 1 to 20 characters` /
  `This name is already taken` / `The Dangren cannot be played yet`
- `You already have an island` / `The game is not running` / `You are no longer in the game`
- `A technology is listed twice` / `Your race cannot research T` / `You already know T` /
  `There is no research at this place in the queue`
- `You have not researched this technology` / `This technology cannot be switched off`
- `At most 12 research orders can be saved` / `A research order name has 1 to 20 characters`
