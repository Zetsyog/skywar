# HTTP API

The server speaks JSON, in [JSON:API](https://jsonapi.org/) style documents: successful responses wrap their content
in `data`, errors are returned in an `errors` array. The types below are defined in `common/src/data.ts` and
`common/src/requests.ts`.

Base URL: `http://localhost:3000` (in the browser, through the dev proxy: `/api`).

## Identifying the player

There is no authentication yet. Every `/game/:gid` route acts on behalf of the player given by the `X-Player-Id`
header, or player 0 when it is missing. An unknown player id returns `401`.

```sh
curl -H "X-Player-Id: 1" localhost:3000/game/0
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
            "players": [{ "id": 0, "name": "Player 0", "status": 0 }],
            "islands": [/* IslandInfo: full view for your islands, public view for the others */],
            "playerResources": { "material": 9749, "ether": 9999 },
            "mapWidth": 946,
            "mapHeight": 1073,
            "tickDuration": 5,
            "currentTime": 42,
            "startTime": 1766450723483
        }
    }
}
```

| Field          | Meaning                                                                         |
| -------------- | ------------------------------------------------------------------------------- |
| `status`       | `GameStatus`: 0 install, 1 wait, 2 play, 3 end                                  |
| `tickDuration` | Seconds per tick                                                                |
| `currentTime`  | Current tick                                                                    |
| `startTime`    | Timestamp (ms) of tick 0. Tick `t` happens at `startTime + t·tickDuration·1000` |

### `GET /game/:gid/island/:id`

One island: an `IslandInfo` resource. You get the full view of your own islands and the public view of the others.

| Attribute                                 | Full view                                        | Public view |
| ----------------------------------------- | ------------------------------------------------ | ----------- |
| `name`, `x`, `y`, `grid`                  | yes                                              | yes         |
| `owner`                                   | yes                                              | yes         |
| `population`, `food`, `attack`, `defense` | yes                                              | 0           |
| `placedBuildings`                         | built buildings and buildings under construction | `[]`        |
| `yard`                                    | build queue                                      | `[]`        |
| `availableConstructions`                  | what can be ordered now, with costs              | `[]`        |
| `fleet`                                   | ships on the island                              | `null`      |
| `events`                                  | island news, oldest first: `{ tick, kind }`      | `[]`        |

`grid` is a 40×40 array indexed `grid[x][y]`: 0 is void, 1 is land.

Each `yard` entry has a `counter` in ticks. `counter.start` is `-1` while the item waits in the queue; otherwise the
item is expected to end at tick `counter.end`. The end is an estimate at the current duration, which changes with the
population: it moves when the population changes, and is very far away while the island has nobody. Building entries
also carry `x` and `y`. `kind` in `events` is `starvation` for now.

### `POST /game/:gid/build`

Queue a building or a ship on one of your islands. The body is a `BuildRequest`:

```json
{ "kind": "building", "islandId": 0, "type": "townhall", "x": 12, "y": 12 }
```

```json
{ "kind": "ship", "islandId": 0, "type": "apicopter" }
```

- `type` is a `BuildingType` or `ShipType` value (lowercase, for example `watch_tower`).
- `x` and `y` are integers from 0 to 39, required for buildings and not allowed for ships.

On success the response is `{"data": []}`. The order is charged when it starts, which happens right away if the
queue was empty.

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

| Status | `title`                                             | When                                                                 |
| ------ | --------------------------------------------------- | -------------------------------------------------------------------- |
| 400    | `Invalid request body` / `Invalid JSON`             | The body does not match the schema; `detail` lists the fields        |
| 400    | `Order refused`                                     | A game rule refuses the order; `detail` gives the reason (see below) |
| 400    | `Invalid game id` / `Invalid island id`             | An id is not a non-negative integer                                  |
| 401    | `Not logged in`                                     | Unknown `X-Player-Id`                                                |
| 404    | `Game not found` / `Island not found` / `Not found` | Unknown id or route                                                  |
| 500    | `Internal error`                                    | Server bug; details go to the server log only                        |

Reasons given with `Order refused`:

- `You must own the island to start construction on it`
- `Cannot build on void`: a tile under the building is void or outside the grid
- `There is already a building here` / `A building is already planned here`
- `Missing required buildings` / `Missing required technologies`
- `This building is unique and you already have one` / `This building is unique per island and this island already has one`
- `Not enough resources` / `Not enough population`
