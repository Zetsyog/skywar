# Roadmap: missing features

This document lists what the original SkyWar had and OpenSkyWar does not have yet, in the order it should be built.
Each item names the file in [`archive/`](../archive) that defines the rule and the modern files it will touch.

Today the game has world generation with ether geysers, island grids, building placement, a production queue with
cancel and reorder, demolition, building effects, the unit limit, resource income per cycle, population growth and
starvation, fleets that travel between islands, colonisation and scrapping, for Race0 (Skatch) only. The Race0 tables match the archive.

## Sources and gaps in the archive

- [`archive/com/`](../archive/com): rules shared by the original client and server (buildings, ships, technologies,
  constants, island generation).
- [`archive/web/src/`](../archive/web/src): server pieces: the yard ([`Yard.hx`](../archive/web/src/Yard.hx)), the
  combat resolver ([`fight/`](../archive/web/src/fight)), bot map analysis, medals.
- [`archive/client/jeu/src/`](../archive/client/jeu/src): the Flash client: map, island, fleet, research, chat and
  fight panels.

The server's `db.*` classes (`Isle`, `Travel`, `GameUser`, ...) are **not** in the archive. Rules that lived only
there (island neutralisation, travel resolution, research rate, start of game) are inferred from the client and the
resolver. They are marked **(inferred)** below and need a decision when implemented.

## Suggested order

Phases 0 to 3 give a playable Race0 game: build, send fleets, fight, colonise. Phase 4 adds a start and an end to a
game. Phase 5 adds technologies, Phase 6 hides information, Phase 7 adds the second race. Client work (Phase 8) is
listed separately but should ship together with each server phase.

Infrastructure (authentication, persistence, push updates, `archive/` in Git LFS) is tracked in
[AUDIT.md](AUDIT.md#roadmap). Persistence matters more from Phase 2 on, because travels and research last hours.

---

## Phase 0: data tables and core rules (done)

The building and ship tables match [`Race0.hx`](../archive/com/Race0.hx) and
[`ShipLogic.hx`](../archive/com/ShipLogic.hx), Archimortar included, with `maxUnits`, research bonuses,
`requiresEtherSource` and `technologyRequirements` (`common/test/tables.test.ts` checks them). Income is paid
once per cycle. The yard applies the population build bonus and the Factory bonus to ships while an item is being
built, and stops when the island has nobody. A ship's population is taken when it is finished. Starvation removes
people and adds a `Starvation` news item. Left for later phases: the effects of these fields (unit limit and
geysers in Phase 1, Archimortar in Phase 3, technologies in Phase 5).

## Phase 1: economy and yard (done)

- **Ether geysers**: `1 + type` land tiles outside the 3×3 centre become geysers (`Tile.ETHER`, port of
  `Tools.buildIsle`). Buildings with `requiresEtherSource` stand on one, and no other building may cover one. The
  island `type` is now drawn from 0 to 2, as `seed.random(3)` in the original (it was 0 to 3).
- **Building effects** as hooks per building type in `server/src/rules/effects.ts`: extra income (Quarry + GEOLOGY,
  Pump + ETHERODUC) and per-cycle effects (Workshop + RESTORE, Fire station). The Windmill's food per Field is derived
  in `islandModifiers`.
- **Unit limit**, derived and never stored (`server/src/rules/units.ts`): ships count `max(1, population)` from the
  moment they start, against the limit of the player's buildings plus COMMUNICATION, capped at `MAX_UNITS`.
- **Yard actions**: several ships in one order (`count`), cancel one item or a stack of queued ships (refunded once
  started), reorder with at most 3 items started, and pause while a required building or technology is missing.
- **Demolish** (`POST /:gid/destroy`): not the townhall; RECYCLE refunds the cost; no ruin is left.
- **Ruins**: `island.ruins`, drawn on the island, cleared by a new building; `addRuin` is ready for Phase 3.
- **Island news** `NEW_BUILDING` and `NEW_SHIP`, and **player power** (`costToPower`), sent as `PlayerInfo.power`.

Left for later phases: the Race1 hooks (Mine, Purification tank, Source, Forest, Temple, Stone forge, Magic tree,
Fountain) wait for the Race1 tables (Phase 7), and the Archimortar's `onCycle` hook for combat (Phase 3). The
technology hooks work as soon as Phase 5 grants technologies.

## Phase 2: fleets and travel (done)

Sources: [`Protocol.hx`](../archive/com/Protocol.hx), `DataTravel` and `FleetStatus` in
[`Datas.hx`](../archive/com/Datas.hx), [`inter/pan/Fleet.hx`](../archive/client/jeu/src/inter/pan/Fleet.hx),
[`inter/Map.hx`](../archive/client/jeu/src/inter/Map.hx), `Tools.getTravelTime`, `Resolver.doColonization`.

- **Unit stats are derived**: a unit stores its id, type, life and statuses (`status`: Poison, Parasite).
  `effectiveShipStats(def, technologies, attributes)` in `common/src/rules/fleet.ts` ports
  `ShipLogic.applyUserTechnos` and `Tools.getShipCaracs`; the views, travel and the client use it.
  `GamePlay.TEC_VARNISH_BONUS` is not in the archive, so VARNISH adds 0 life for now.
- **Several fleets per island** (`Island.fleets`, one per player). The owner sees them all; others see only their own.
- **Travels** (`game.travels`): owner, units, origin, current leg (start and destination islands, start and end
  ticks), `isReturning`, options `{ oneShot, autoColonize, priorities }` and attributes. Units in flight are in no
  island fleet, and still count against the unit limit.
- **Send** (`POST /:gid/travel`): units yours and on that island; the destination within the fleet's shortest range
  (WINCH: Balloons and Bombers use the best range of the fleet). Speed is the slowest unit's (Parasite halves it;
  WINCH as for range), ×1.3 towards your own island with a Watch tower. Time =
  `distance / speed × TICK × TRAVEL_TIME_RATIO`, with `TRAVEL_TIME_RATIO = 3`.
- **Change options** in flight (`PATCH /:gid/travel/:id`) and **call back** (`DELETE /:gid/travel/:id`): refused on
  the way back or if the origin is no longer yours. **(inferred)** The fleet turns around where it is.
- **Arrival (inferred)**: on your own island the units join its fleet; on a free island they stay, and with
  auto-colonise the first colonist lands. On an occupied island `resolveFight` is a stub that never wins, so the fleet
  goes back to its origin, or stays when the origin was lost (so it does not bounce between islands).
- **Land colonists** (`POST /:gid/drop`): on a free island nobody else holds; every selected colonist lands, the
  island is yours with their population cost as inhabitants, and a `colonize` news item names you.
- **Scrap units** (`POST /:gid/units/destroy`): stationed units only, nothing refunded.
- **Client**: the map's fleet panel and send mode (see Phase 8).

Left for later phases: the fight on arrival and the continuous attack every cycle (Phase 3), target priorities in the
client (Phase 3, where they matter), enemy travels in the game view (Phase 6), the Golem launcher's
`FleetAttribute.LAUNCHED` and GOLEMISSARY (Phase 7).

## Phase 3: combat

A port of [`archive/web/src/fight/`](../archive/web/src/fight) (`Resolver.hx`, `FullUnit.hx`, `BuildingRandom.hx`,
`Target.hx`, `Logger.hx`) into `server/src/rules/combat/`. Every random draw goes through `withRng`, so a fight can be
replayed and tested.

- **Sides**: the arriving fleet, plus the attacker's units already on the island, against the island's other units.
  Buildings in the yard are included: they can be damaged and destroyed.
- **Before the fight**: a Giant Turtle gives Pack to its whole side; a Scout cancels the other side's Initiative; a
  Sprayer cancels the attackers' Stealth and halves their target priorities.
- **Unit attacks**: units with Initiative first, then the others, in volleys grouped by owner and type.
    - Damage = `max(0, power + raid − armor) × damageFactor`.
    - `Multi(n)`: n attacks. `Raid(n)`: extra damage. `Repartition`: damage left over after a kill goes to a new
      target. Pack: the side keeps one target until it dies. Corrosive: the target gets Poison.
- **Choosing targets**: enemy ships first. When no defender is left, attackers hit buildings or the population,
  picked by `BuildingRandom`: weighted by the fleet's priority list (building categories) and the player's priority
  percentages (`_tprio`; BOMBING_TACTIC adds a 60% target; `FleetTarget(n)` adds n%).
- **Defence**: each building with `power > 0` (Canon, Yeller, Fort, Dojo, Golem, ...) shoots a random attacker without
  Stealth. Golems get +15 per Cauldron and the ETHERAL_FIST bonus; Dojos the MARTIAL_ART bonus. Each inhabitant
  shoots for `island.attack`. With MISSILE_STRAWMAN each Field shoots twice for 10.
- **After the fight**: STAKES does 5 damage to every attacker; each Flower gives Parasite to an attacker (not with
  VARNISH); bombers drop their `Bomb(n)` on buildings.
- **Population**: `killed = floor(damage / (10 × island.defense))`.
- **Outcomes**:
    - Townhall or Temple destroyed: the island is razed, the attacker gets a frag, game event `Frag`.
    - Island neutralised (**inferred**: no townhall and no population left): razed, game event `IsleRaz`.
    - INVASION: the attacker takes the island with 1 inhabitant and a Fort where the townhall stood.
    - Auto-colonise: no owner and no defender left, so a colonist lands.
    - Rewards: PILLAGE gives 25% of a destroyed building's cost; GRAVEYARD gives back 20% of a lost unit's ether.
- **Unit statuses every cycle**: Regeneration +1 life; Poison −1 life, never below 1; Parasite halves speed until
  cured (VARNISH, STERILIZING_BATH).
- **Archimortar** ([`Race0.hx`](../archive/com/Race0.hx)): every cycle, hits a random building on the nearest enemy
  island within 300 for `30 − armor`. Can destroy the townhall and raze the island. Uses the Phase 1 `onCycle` hook.
- **Reports**:
    - A summary (`DataAttack`) as island news for both players: `Attack`, `Archimortar`, `Colonize`, `Defeat`.
    - The full history (`DataFight`: `Assault`, `Flower`, `Stakes`, `Destroy` events), stored per fight and served by
      `GET /:gid/fight/:id` for the replay screen.
- **Player death (inferred)**: a player with no island and no unit is DEAD. Game events (`GEvent.hx`): `IsleWon`,
  `IsleRaz`, `Frag`, `Giveup`.

## Phase 4: game lifecycle and players

- **Game status** `INSTALL → WAIT → PLAY → END` (`_GameMode`). `setStatus` in `server/src/game.ts` has a TODO for
  the allowed transitions.
- **Joining**: a player picks a race, then a start island and the townhall's tile (`StartThere(island, x, y)`;
  errors `ISLE_HAS_OWNER`, `ALREADY_SETTLED`; reply `Settled`). **Inferred**: the game starts when it has `_plMax`
  players; `Lang.WAITING_PLAYERS` ("waiting for new players: game paused") suggests it can also pause.
- **Start**: `START_MATERIAL` 100, `START_ETHER` 30, plus the race's free technologies (Phase 5).
- **Giving up**: status ABANDON, game event `Giveup`. **Inferred**: the player's islands stay as they are.
- **End (inferred)**: one player (or team) left → END, reply `GameEnded`, final ranking from frags, power and
  survival.
- Turn the dev bootstrap `seedDevGame` into a scripted join, so dev and real games use the same code.
- Real multiplayer needs authentication first ([AUDIT.md](AUDIT.md) item 2.1).

## Phase 5: technologies

Data: `GamePlay.getTechno` (race, time, price) and `_Tec` in [`Datas.hx`](../archive/com/Datas.hx). Effects:
`Lang.IGH_RESEARCH` (descriptions), `ShipLogic.applyUserTechnos`, `GamePlay.do*`, the resolver. Screens:
[`inter/mod/Tec.hx`](../archive/client/jeu/src/inter/mod/Tec.hx),
[`inter/pan/Research.hx`](../archive/client/jeu/src/inter/pan/Research.hx).

- **Table** in a new `common/src/rules/technologies.ts`: 30 Race0 and 33 Race1 technologies with research time, price
  tier, description and story text (`Lang.IGH_RESEARCH`, `Lang.FLAVOUR_RESEARCH`, to translate).
- **Research queue** per player: `SearchOrder(list)` sets the order, `SearchSwap(a, b)` reorders it. The first item
  progresses over `time × SEARCH_TIME_RATIO × searchRate`; game event `SearchDone` when it completes.
- **Research rate (inferred)**: `searchRate = 1 / (1 + bonuses)`. School (0.25) and University (0.40) count once per
  player; each Laboratory (0.10) and Hot spring (0.15) counts; ZORETH_STONE adds 0.25. Derive it from the buildings
  instead of storing it.
- **Price**: the meaning of the price tiers (free, 3, 10, 30, 100) is not in the archive. `getFreeTechnos` suggests
  that only free technologies are available at first. To decide: research points, or no price.
- **Effects**, in three kinds:
    1. Derived stats, computed from the player's technologies and never stored: every `applyUserTechnos` change to
       ships; food (FERTILIZER +2 and TRACTOR +4 per Field, BREEDING +3 per island); attack and defence
       (MILITARY_SERVICE +1/+1, STAKES +2 attack); building armour (ETHERAL_GATE +1, GRANIT_SKIN on Golems); unit limit
       (COMMUNICATION +30); build times (`Race0Building.getIsleBuildTime`, `ShipLogic.getIsleBuildTime`: VRILLE
       Quarry ×0.5, MARTIAL_LAW buildings ×1.25, SEWING_MACHINE Balloon, Bomber, Mire, Atlas and Drakkar ×0.7).
    2. Once, on completion: DANGREN_HERITAGE +200 material; CONCLAVE_AID +40 material and +40 ether for each later
       research; existing units gain the extra life of SHIELDS, VARNISH, STEROID_OAT, POROUS_MARBLE (`GamePlay.do*`).
    3. Every cycle: ROYAL_CHIMNEY (1 ether → 3 material), RESTORE, STERILIZING_BATH, and the extra income from the
       Phase 1 hooks.
- **Unlocks**: the `technologyRequirements` added in Phase 0 start working.
- **Toggles** (`EnableTec(t, on)`): only ESCORT can be switched off (`GamePlay.canBeDisabled`). ESCORT: each
  non-Apicopter ship also produces an Apicopter, using 1 inhabitant.
- **Saved research orders** (`SaveTecModels`): up to 12 per race (`Tec.MODEL_MAX`).

## Phase 6: fog of war

- **View range**: an island's view starts at 100 (`BuildingLogic.destroyed` resets it to 100) and buildings with a
  `view` modifier raise it (Watch tower). The original takes the **largest** value; `islandModifiers` currently adds
  them up.
- **What others see (inferred** from `DataMapPlanet._view` and `McPlanet.flView`): buildings, fleets and travels
  within the view range of one of your islands. The island attributes `PA_WATCH_TOWER` and `PA_GOLEM_LAUNCHER` are
  always public.
- Enemy travels show up once inside your view range.
- All of it goes in `server/src/views.ts`, which is the only place that decides visibility.

## Phase 7: Race1 (Dangren)

- **Buildings**: 22 entries from [`Race1.hx`](../archive/com/Race1.hx): Temple, Fountain, Corn, Menhir, Hut,
  Sculptor, Gardener, Hot spring, Dojo, Golem, Forest, Mine, Cauldron, Stone forge, Shrine, Flowers, Purification
  tank, Orb, Sprayer, Source, Magic tree, Golem launcher. Sprites are already in `client/public/assets`.
- **Ships**: 10 entries from [`ShipLogic.hx`](../archive/com/ShipLogic.hx), Turtle to Skywalker, with the
  capacities Scout, Corrosive, Regeneration, Aura(Pack) and FleetTarget.
- **Build times**: Golem ×0.5 per Sculptor; Forest ×0.5 with FOSSIL_SEED; all buildings ×0.7 with DRAGONFLY_TROWEL;
  summoned units (Turtle, Hippocamp, Snail, Giant turtle, Squid) ×0.85 per Shrine; other units ×0.9 per Sculptor and
  ×0.5 with LASER_FIREFLY.
- **Special rules**: the Golem launcher gives launched Hoplites and Goliaths +100 speed and +200 range; with
  GOLEMISSARY a Hoplite or Goliath attacking alone does double damage.
- **Power**: `2 × material + 2 × ether`.
- Most of the rules depend on Phases 1 to 5. The data tables can be added at any time.

## Phase 8: client screens

The Flash panels in [`archive/client/jeu/src/inter/`](../archive/client/jeu/src/inter) show the original layout.

- **Island** (done with Phase 1): geysers and ruins on the grid; a yard panel with progress, cancel (shift-click for
  a stack of ships) and drag to reorder; building details with demolish; build menus that grey out what cannot be
  built and say why; island news in the Activity tab. Still to do: the total time of the yard.
- **Map** ([`pan/Fleet.hx`](../archive/client/jeu/src/inter/pan/Fleet.hx),
  [`Map.hx`](../archive/client/jeu/src/inter/Map.hx)):
    - Done with Phase 2: unit selection with range and speed, the range and travel time when hovering an island,
      one-way / continuous / auto-land buttons, land, scrap; travels drawn on their route with moving ships, call back
      and change options.
    - Still to do: target priorities (with Phase 3), a "next island" shortcut, centring the map on the player's
      island.
- **Research** screen: queue, saved orders, toggles.
- **News**: the attacks panel per island ([`pan/War.hx`](../archive/client/jeu/src/inter/pan/War.hx)) and the fight
  replay ([`Fight.hx`](../archive/client/jeu/src/inter/Fight.hx), [`Fight2.hx`](../archive/client/jeu/src/inter/Fight2.hx);
  background `client/public/assets/background/fight.png`).
- **Status bar**: units / unit limit and income per cycle are shown (Phase 1); current research is still to do.
- **Lobby**: choose a race and a start island.
- **Settings** (`_ParamFlag`, [`Param.hx`](../archive/client/jeu/src/Param.hx)): in-game help, unit life display,
  chat display options; stored in the browser.
- **Next island** shortcut (`_ServerRequest.Next`).
- Push updates ([AUDIT.md](AUDIT.md) item 3.9) so travels and fights show without waiting for the next poll.

## Phase 9 (late): social and site features

- **Chat** ([`mod/Chat.hx`](../archive/client/jeu/src/inter/mod/Chat.hx), `ChatGet`, `ChatWrite(message, canal)`):
  the channel is a bitmask of players, so a message goes to everyone or to chosen players. Display options for time
  and names.
- **AI players** ([`BotMap.hx`](../archive/web/src/BotMap.hx)): a unit power score, a danger map, choosing an island
  to colonise, the shortest path between islands within range. Only this map analysis is in the archive; the bot's
  decisions have to be designed.
- **Game modes** ([`GameMode.hx`](../archive/web/src/GameMode.hx)): Assault (and a beginners' Assault), Challenge,
  Duel, private Duel, clan Duel, Skirmish. The Archimortar already spares allies in clan duels.
- **Statistics, rankings and medals** ([`Medail.hx`](../archive/web/src/Medail.hx)): per-player counters (wins,
  losses, ether, Gaias, islands, production, frags, damage), the medal levels, a weekly ranking.
- Not planned in detail: clans, avatars (`archive/client/avatar`, [`Skin.hx`](../archive/com/Skin.hx)), the help pages
  of the original site.
