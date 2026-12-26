# Vision

What each player sees of the other players' islands and fleets, and what they remember. The original server is not
in the archive, so most of this is **inferred** from `DataMapPlanet._view` in
[`Datas.hx`](../archive/com/Datas.hx), `BuildingLogic.built` / `destroyed` and the original client's mock data
([`Api.hx`](../archive/client/jeu/src/Api.hx)). The rules are in `engine/src/rules/vision.ts`, and what a client
receives is decided in `engine/src/views.ts`.

## What gives sight

Only islands. Each island of a player sees around itself for its **view range**: the largest view of its finished
buildings, and at least 100 (`BASE_VIEW`). Only the Watch tower has a view, 300 **(inferred)**, so the range is 100
or 300. A player also sees an island where they have units docked **(inferred)**.

Nothing else gives sight. Fleets have no view, stationed or in flight: no view value exists for ships in the
archive. The Scout capacity only acts in fights (`Resolver.hx`).

## What is public

Every island's position, shape, name and owner, and the island news that names the player (attacks, defeats and
colonisations they took part in).

## What a player sees in sight

On another player's island in sight: its buildings (under construction included, with their life), its ruins and
every fleet docked there. Population, food, attack, defence, the yard and the growth stay hidden.

Another player's travel is seen while its current position is in sight, without its orders.

## What is remembered

Each player keeps their last view of each island they saw and do not own (`Player.memory`): its buildings and
ruins, and the tick they were seen. Fleets move, so they are not remembered. **(inferred)**

- **Refreshed** at the end of every tick for every island in sight, and after every fight on an island, for the
  attacker and for the defender if they lost it. A fleet that attacked and flew home remembers the island as the
  fight left it.
- **Shown** while the island is out of sight: the island view gives the remembered buildings and ruins, and `seenAt`,
  the tick they were seen. The island screen says how long ago that was.
- An island never seen shows no buildings.
