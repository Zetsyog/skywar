# Roadmap: missing features

This document lists what the original SkyWar had and OpenSkyWar does not have yet, in the order it should be built.
Each item names the file in [`archive/`](../archive) that defines the rule and the modern files it will touch.

Today the game has world generation, island grids, building placement, a production queue, resource income and
population growth, for Race0 (Skatch) only.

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

## Phase 0: data tables and core rules

Differences between [`common/src/rules/`](../common/src/rules) and
[`Race0.hx`](../archive/com/Race0.hx), [`ShipLogic.hx`](../archive/com/ShipLogic.hx) and
[`GamePlay.hx`](../archive/com/GamePlay.hx). Small, and worth doing first because later phases build on them.

- **Ticks and cycles are mixed up (probable bug).** In the original, a time unit is `TIME_FACTOR` (45 s) and a
  _cycle_ is `TICK = 10 × TIME_FACTOR`. Income (`tickResources`, "par cycle") and per-cycle effects run once per
  cycle. Build times, population growth (240) and research times are in time units. The server pays income on every
  time unit, so 10 times too fast. Fix: add `TICKS_PER_CYCLE = 10` to `GameConfig` and run the cycle systems only
  when `currentTime % TICKS_PER_CYCLE === 0`. Files: `server/src/rules/index.ts`, `economy.ts`, `state.ts`.
- **Table values that differ from the archive:**
    - Field costs 15 material, not 50.
    - Factory is a CONSTRUCTION building, not DEFENSE.
    - Condor speed is 300, not 200.
- **Missing fields:**
    - `maxUnits`: Townhall 20, Barracks 2 (Race1: Temple 20, Hut 1, Dojo 5). Goes in `BuildingDef.playerModifier`.
    - University `uniqueResearchBonus: 0.4` (a TODO in `buildings.ts`).
    - `requiresEtherSource` on Pump and Foundry (Race1: Fountain, Sculptor, Hot spring, Stone forge, Sprayer, Source,
      Cauldron), from `BuildingLogic.requiresEtherSource`.
    - `technologyRequirements` on buildings and ships: Canon, Fort, Archimortar and Bomber need CANON_POWDER; Ghost
      needs ETHERAL_PROPULSION; Gaia needs CUBIC_FUSION. These stay unbuildable until Phase 5.
- **Archimortar is missing** from the table: life 200, build time 500, 900 material and 400 ether, needs Factory and
  CANON_POWDER, size 2. Its effect is in Phase 3.
- **The population build bonus is not applied.** `Yard.getProductionDuration` multiplies every duration by
  `getPopulationBuildBonus(pop) = sqrt(4 / max(0.5, pop / 2))`: twice as long with 2 people, half as long with 32,
  stopped with 0. `populationBuildBonus` exists in `server/src/rules/economy.ts`, but nothing calls it.
- **Build-time bonuses** (`Race0Building.getIsleBuildTime`, `ShipLogic.getIsleBuildTime`): ×0.9 per Factory for
  ships (the TODO in `shipBuildTime`). With Phase 5: VRILLE (Quarry ×0.5), MARTIAL_LAW (buildings ×1.25),
  SEWING_MACHINE (Balloon, Bomber, Mire, Atlas, Drakkar ×0.7).
- **Population costs are paid at the wrong time.** A ship's population is taken **when it is finished**. A finished
  ship waits until the island has enough people (`Yard.computeProduction`). A building needs
  `population > cost.population` (strict) to start. The modern code takes the population when production starts.
- **Starvation is not applied.** `populationStarveTime` exists, but `produceResources` never removes people. Add a
  `Starvation` news item when it happens.

## Phase 1: economy and yard

- **Ether geysers.** At the end of `Tools.buildIsle` ([`Tools.hx`](../archive/com/Tools.hx)), `1 + type` land tiles
  outside the 3×3 centre become geysers. Buildings with `requiresEtherSource` must stand on a geyser; other buildings
  cannot (`SLOT_NOT_ETHER`, `Lang.LACK_GEYSER`). Files: `common/src/data.ts` (new `Tile.ETHER`),
  `server/src/worldGenerator.ts`, `server/src/rules/placement.ts`, the client terrain layer (sprite
  `client/public/assets/island/buildings/ether.png` exists).
- **Building effects as hooks.** Add optional rule functions per building in a new `server/src/rules/effects.ts`
  instead of more `if` chains:
    - `extraIncome(game, island)`: Quarry + GEOLOGY (+1 material), Pump + ETHERODUC (+1 ether), Mine (+1 material
      per Golem), Purification tank (+1 ether per Fountain and Source), Source + ETHERUPTION (+4 ether), Forest +
      DRYAD (+1 ether), Temple + HORN_OF_PLENTY (+8 / +8).
    - `onCycle(game, island)`: Workshop + RESTORE (repairs a ship by 5), Fire station (repairs buildings by 1),
      Archimortar (Phase 3), Stone forge, Magic tree, Fountain + STERILIZING_BATH.
- **Windmill**: +2 food per Field on its island. Derive it in `islandModifiers` instead of copying the original's
  `built` / `destroyed` bookkeeping.
- **Unit limit** (`ShipLogic.canBuild`): `units + max(1, population cost) ≤ maxUnits`, where `maxUnits` is the sum
  of the player's buildings plus COMMUNICATION, capped at `MAX_UNITS` (99). Units are counted when a production
  starts and given back if it is cancelled. Refusal text `Lang.POP_LIMIT`.
- **Yard actions** ([`Protocol.hx`](../archive/com/Protocol.hx), [`Yard.hx`](../archive/web/src/Yard.hx)):
    - `BuildShip(n)`: queue n ships in one order.
    - `BuildCancel(index, group)`: cancel one item or its whole group. A started item refunds its cost and units; a
      building under construction is removed from the island.
    - `YardSwap(index, dest)`: reorder the queue. A started item keeps its progress. At most 3 items may be started
      at once (`MAX_STARTED_PROD_LIMIT_REACHED`).
    - Pause and resume: production pauses when the population is 0 or a requirement is lost, and resumes later. The
      remaining time is rescaled when the population or the buildings change (`updateProductionTime`).
- **Demolish** (`DestroyBuilding(x, y)`): remove one of your buildings. The townhall cannot be demolished
  (`CANNOT_DESTROY_TOWNHALL`). RECYCLE (Race1) refunds 100% of the cost.
- **Ruins**: a destroyed building leaves a ruin (`isle.addRuin`, `DataPlanet._ruins`) that the island screen draws.
- **Island news** (`_NewsType` in [`Datas.hx`](../archive/com/Datas.hx)): `NewBuilding`, `NewShip`, `Starvation`,
  then the combat entries from Phase 3. This fills the unused `IslandInfo.events`.
- **Player power** (`GamePlay.costToPower`, `addPower`): a score that grows with everything built; used for rankings.
  Race0: `material + 2.5 × ether`.
- **API**: `POST /:gid/yard/cancel`, `POST /:gid/yard/swap`, `POST /:gid/destroy`; a `count` field in
  `BuildRequestSchema`.

## Phase 2: fleets and travel

Sources: [`Protocol.hx`](../archive/com/Protocol.hx), `DataTravel` and `FleetStatus` in
[`Datas.hx`](../archive/com/Datas.hx), [`inter/pan/Fleet.hx`](../archive/client/jeu/src/inter/pan/Fleet.hx),
[`inter/Map.hx`](../archive/client/jeu/src/inter/Map.hx), `Tools.getTravelTime`. `Mission` in
`common/src/data.ts` is a start.

- **State**: `game.travels[]` with owner, units, origin, destination, start and end tick, options
  `{ oneShot, autoColonize, priorities[] }` and attributes (`FA_LAUNCHED`, `FA_GOLEMISSARY`). Units in a travel are
  not in any island fleet. Units also get a `status` bitmask (Poison, Parasite).
- **Effective ship stats**: one function `effectiveShipStats(def, technologies, attributes)`, a port of
  `ShipLogic.applyUserTechnos` and `Tools.getShipCaracs`, used by travel, combat, the views and the client.
- **Send a fleet** (`StartTravel(island, units, dest, options)`): the units must be yours, on that island and not
  travelling. The fleet's range is the smallest range among the selected units; a farther destination is refused
  (`FLEET_RANGE_TOO_SHORT`).
- **Speed and travel time**:
    - Fleet speed is the speed of the slowest unit. Parasite halves a unit's speed.
    - WINCH: Balloons and Bombers use the speed and range of the best unit in the fleet.
    - Travelling to your own island with a Watch tower: speed ×1.3 (`WATCH_TOWER_COEF`).
    - Golem launcher (Race1): Hoplite and Goliath +100 speed, +200 range.
    - Time = `distance / speed × TICK × TRAVEL_TIME_RATIO`, with `TRAVEL_TIME_RATIO = 3`.
- **Change options in flight** (`ModifyTravel`).
- **Cancel** (`CancelTravel`): the fleet turns back. Refused on the way back (`TRAVEL_CANCEL_ERROR_RETURN`) or if the
  origin island is no longer yours (`TRAVEL_CANCEL_ERROR_ORIGIN`; the client warns about this before sending).
- **Arrival (inferred)**: on your own island the units join its fleet. Anywhere else a fight starts (Phase 3). A
  one-way fleet ("aller simple") goes home if it did not win. A continuous attack ("attaque continue") fights again
  every cycle until it is destroyed or no defender is left. With auto-colonise, a colonist lands if it can.
- **Land a colonist** (`Drop(island, units)`): on a free island where your fleet is stationed. The island becomes
  yours, with the colonist's population cost as its population. Colonists: Balloon, Turtle, Skywalker, and Apicopter
  with PARACHUTE.
- **Scrap units** (`DestroyUnits(units)`).
- **Files**: new `server/src/rules/travel.ts`, called from `tick()`. API: `POST /:gid/travel`,
  `PATCH /:gid/travel/:id`, `DELETE /:gid/travel/:id`, `POST /:gid/drop`, `POST /:gid/units/destroy`. `gameView`
  includes the travels the player may see (Phase 6).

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
       (COMMUNICATION +30); build times.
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

- **Island**:
    - Geysers and ruins on the grid.
    - Yard panel: progress, total time, cancel, drag to reorder
      ([`pan/Yard.hx`](../archive/client/jeu/src/inter/pan/Yard.hx)).
    - Demolish, and building details ([`pan/Building.hx`](../archive/client/jeu/src/inter/pan/Building.hx)).
    - Build menus that grey out what cannot be built and say why (`_Lack`: missing building, technology, resources,
      already built, unit limit; [`pan/ConstructBuilding.hx`](../archive/client/jeu/src/inter/pan/ConstructBuilding.hx),
      [`pan/ConstructShip.hx`](../archive/client/jeu/src/inter/pan/ConstructShip.hx)).
- **Map** ([`pan/Fleet.hx`](../archive/client/jeu/src/inter/pan/Fleet.hx),
  [`Map.hx`](../archive/client/jeu/src/inter/Map.hx)):
    - Send a fleet: unit selection, range, travel time when hovering an island, one-way / continuous / auto-colonise
      buttons (assets in `client/public/assets/ui/race0/panel/fleet`), target priorities, land a colonist, scrap.
    - Travels drawn as lines with moving ships; cancel and change options.
- **Research** screen: queue, saved orders, toggles.
- **News**: the attacks panel per island ([`pan/War.hx`](../archive/client/jeu/src/inter/pan/War.hx)) and the fight
  replay ([`Fight.hx`](../archive/client/jeu/src/inter/Fight.hx), [`Fight2.hx`](../archive/client/jeu/src/inter/Fight2.hx);
  background `client/public/assets/background/fight.png`).
- **Status bar**: units / unit limit, income per cycle, current research.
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
