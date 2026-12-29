# Roadmap

What OpenSkyWar has, what it still needs, and in which order. Each feature names the file in
[`archive/`](../archive) that defines the rule in the original SkyWar and the modern files it touches.

## Todo

Done, for Race0 (Skatch):

- [x] [Data tables and core rules](#data-tables-and-core-rules-done): cycles, population build bonus, starvation
- [x] [Economy and yard](#economy-and-yard-done): ether geysers, building placement, building effects, unit limit,
      cancel and reorder, demolish
- [x] [Fleets and travel](#fleets-and-travel-done): send, call back, colonise, scrap
- [x] [Combat](#combat-done): fights, continuous attacks, reports
- [x] [Game lifecycle and players](#game-lifecycle-and-players-done): joining, start island, give up, end of game
- [x] [Technologies](#technologies-done): research queue and effects
- [x] [Fog of war](#fog-of-war-done): the islands' view range
- [x] [Client screens](#client-screens-done): settings, war panel, fight replay, quick links, tooltips
- [x] [Chat](#chat-done)
- [x] Server: REST API with per-player views, push updates (server-sent events), logging with winston

To do, in this order:

- [ ] [Race0 polish](#race0-polish), in this order:
    - [x] [Client options](#client-options-done): every client-only change from the original gets its own setting
    - [x] [Selection cursor on top](#selection-cursor-on-top-done): a setting to keep it over the buildings in front
    - [x] [Vision and island memory](#vision-and-island-memory-done): document the fog of war, remember what was seen
    - [x] [Research profiles](#research-profiles-done): named research orders per race, saved and loaded, kept in the
          account (in the browser before [Playing](#4-playing-done))
    - [x] [Dynamic descriptions](#dynamic-descriptions-done): exact amounts for the current context, base and modifiers,
          stacking and caps
    - [x] [Unavailable constructions](#unavailable-constructions-done): list them in the build menus, with why
    - [x] [Real-time progress bars](#real-time-progress-bars-done): progress moves every second, not every tick
- [ ] [Website and accounts](#website-and-accounts), first public release: "play with accounts"
    - [x] [Ready to scale](#1-ready-to-scale-done): the engine package, orders as data, `GameHost`, staggered ticks,
          view cache, pushed views, bounded state, load test
    - [x] [Persistence](#2-persistence-done): PostgreSQL, migrations, game snapshots of the games that changed
    - [x] [Accounts](#3-accounts-done): OAuth login (Discord, GitHub, Google, OpenID Connect), the `web/` workspace,
          i18n-ready
    - [x] [Playing](#4-playing-done): the game browser, `/play/:gid` with the session, the website pages (headers,
          presentation, signup, bonus, home, players, history and results, mail, error pages), the settings and
          research profiles in the account
    - [x] [Administration](#5-administration-done): admin role, accounts, games, chat reports, the admin log
    - [x] [Self-hosting](#6-self-hosting-done): configuration, Docker, Nix, hosting guide
- [ ] [Website after the first release](#website-after-the-first-release): password accounts with email, news,
      friends and private messages, account deletion and export, spectating and replays, sharding when needed
- [ ] [Bots, game modes, rankings and medals](#bots-game-modes-rankings-and-medals): mode catalogue and
      matchmaking, AI players, statistics, medals, credits and rankings
- [ ] [Race1 (Dangren)](#race1-dangren)

[Nice to have](#nice-to-have):

- [x] Responsive website and client, for phones and tablets ([RESPONSIVE.md](RESPONSIVE.md)); left: a check on real
      phones, and the icons to install it
- [ ] Mobile app for iOS and Android
- [ ] Clans and avatars
- [ ] Deployment templates for managed platforms: Fly.io, Railway, Render
- [ ] [Eye candy](#eye-candy):
    - [ ] Transitions between screens: loading icon, old screen kept until the new one is ready, zoom into the island

Infrastructure items (`archive/` in Git LFS, ...) are tracked in [AUDIT.md](AUDIT.md#roadmap).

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

## Order

Race0 comes first, and every feature is finished for it before the second race is added. What is done gives a
playable Race0 game with a start and an end, technologies and a fog of war. Client work ships together with the
server feature it belongs to.

Race0 polish comes before the website: it is what playing Race0 showed was missing. Every client-only change of
behaviour from the original has a setting, so it can be switched back (see [Client options](#client-options-done)).

The website and accounts come next: games last hours, so they must survive a restart, and game modes, matchmaking,
statistics and rankings all need accounts. Bots, game modes, rankings and medals follow, on top of the website.
Race1 comes last: most of its rules depend on the Race0 ones, and its data tables can be added at any time.

---

## Data tables and core rules (done)

The building and ship tables match [`Race0.hx`](../archive/com/Race0.hx) and
[`ShipLogic.hx`](../archive/com/ShipLogic.hx), Archimortar included, with `maxUnits`, research bonuses,
`requiresEtherSource` and `technologyRequirements` (`common/test/tables.test.ts` checks them). Income is paid
once per cycle. The yard applies the population build bonus and the Factory bonus to ships while an item is being
built, and stops when the island has nobody. A ship's population is taken when it is finished. Starvation removes
people and adds a `Starvation` news item. The effects of these fields came later (the unit limit and
geysers with the economy and yard, the Archimortar with combat, the rest with technologies).

## Economy and yard (done)

- **Ether geysers**: `1 + type` land tiles outside the 3×3 centre become geysers (`Tile.ETHER`, port of
  `Tools.buildIsle`). Buildings with `requiresEtherSource` stand on one, and no other building may cover one. The
  island `type` is now drawn from 0 to 2, as `seed.random(3)` in the original (it was 0 to 3).
- **Building effects** as hooks per building type in `engine/src/rules/effects.ts`: extra income (Quarry + GEOLOGY,
  Pump + ETHERODUC) and per-cycle effects (Workshop + RESTORE, Fire station). The Windmill's food per Field is derived
  in `islandModifiers`.
- **Unit limit**, derived and never stored (`engine/src/rules/units.ts`): ships count `max(1, population)` from the
  moment they start, against the limit of the player's buildings plus COMMUNICATION, capped at `MAX_UNITS`.
- **Yard actions**: several ships in one order (`count`), cancel one item or a stack of queued ships (refunded once
  started), reorder with at most 3 items started, and pause while a required building or technology is missing.
- **Ordering ahead** (a change from the original, which refuses what cannot start now): an order costs nothing until it
  starts. It may lack resources, people or unit room, or need a building still in the yard: the queue then
  waits at it. A yard holds at most 100 items.
- **Demolish** (`POST /:gid/destroy`): not the townhall; RECYCLE refunds the cost; no ruin is left.
- **Ruins**: `island.ruins`, drawn on the island, cleared by a new building; `addRuin` is used by combat.
- **Island news** `NEW_BUILDING` and `NEW_SHIP`, and **player power** (`costToPower`), sent as `PlayerInfo.power`.

Left for later: the Race1 hooks (Mine, Purification tank, Source, Forest, Temple, Stone forge, Magic tree,
wait for the Race1 tables. The Archimortar (combat) and the Fountain's STERILIZING_BATH (technologies) are done.

## Fleets and travel (done)

Sources: [`Protocol.hx`](../archive/com/Protocol.hx), `DataTravel` and `FleetStatus` in
[`Datas.hx`](../archive/com/Datas.hx), [`inter/pan/Fleet.hx`](../archive/client/jeu/src/inter/pan/Fleet.hx),
[`inter/Map.hx`](../archive/client/jeu/src/inter/Map.hx), `Tools.getTravelTime`, `Resolver.doColonization`.

- **Unit stats are derived**: a unit stores its id, type, life and statuses (`status`: Poison, Parasite).
  `effectiveShipStats(def, technologies, attributes)` in `common/src/rules/fleet.ts` ports
  `ShipLogic.applyUserTechnos` and `Tools.getShipCaracs`; the views, travel and the client use it.
  VARNISH adds 10 life (`GamePlay.TEC_VARNISH_BONUS`).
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
  auto-colonise the first colonist lands. On an occupied island the fleet fights (see Combat).
- **Land colonists** (`POST /:gid/drop`): on a free island nobody else holds; every selected colonist lands, the
  island is yours with their population cost as inhabitants, and a `colonize` news item names you.
- **Scrap units** (`POST /:gid/units/destroy`): stationed units only, nothing refunded.
- **Client**: the map's fleet panel and send mode (see Client screens).

Left for later: enemy travels in the game view (done with the fog of war), the Golem launcher's
`FleetAttribute.LAUNCHED` and GOLEMISSARY (Race1).

## Combat (done)

A port of [`archive/web/src/fight/`](../archive/web/src/fight) (`Resolver.hx`, `FullUnit.hx`, `BuildingRandom.hx`,
`Target.hx`, `Logger.hx`) in `engine/src/rules/combat/`. Each fight runs inside one `withRng` call, so the same
state and seed give the same fight.

- **Sides**: the arriving fleet, plus the attacker's units already on the island, against the island's other units,
  buildings (those in the yard too, whose damage is kept on the yard item) and inhabitants.
- **Order** as in `Resolver.hx`: Giant Turtle, Scout and Sprayer effects; units with Initiative; the other units;
  towers, MISSILE_STRAWMAN Fields and inhabitants; STAKES, Flowers and bombs. Dead units are cleared between steps.
  Damage, Multi, Raid, Repartition, Pack, Corrosive and the target table (`BuildingRandom`: the fleet's priorities
  weighted by the player's percents) follow the original.
- **Inhabitants**: each shoots for the island's attack; `floor(damage / (10 × defense))` of them die. An island with
  no building has attack 1 and defence 1 **(inferred)**; MILITARY_SERVICE adds +1/+1 and STAKES +2 attack.
- **Outcomes**: townhall (or Temple) destroyed → the island is razed, its owner dies (see Game lifecycle) and the
  attacker gets a frag. **Inferred**: an
  island with no inhabitant and no townhall left is razed too. Razing turns every building into a ruin and clears the
  owner, yard and population. Then INVASION, auto-colonise, PILLAGE and GRAVEYARD.
- **Target percents (inferred)**: none by default, one at 60% with BOMBING_TACTIC.
- **After the fight**: the fleet flies back to its origin if the island is still held; otherwise it stays. **Our
  choice, not in the archive**: it does so even if the origin is not the player's. It fights there if someone else
  holds it, and stays there whatever the outcome. A continuous attack ("Aller retour": « se déplace sans cesse vers l'île indiquée tant que celle-ci est
  occupée », `Lang.hx` `FLEET_ROUND_DESC`) then leaves again. **Inferred**: it leaves at once, only from an origin
  the player owns, and calling it back makes it one way.
- **Unit statuses every cycle (inferred)**: Regeneration +1 life; Poison −1 life, never below 1.
- **Archimortar**: every cycle, hits a random building of the nearest enemy island within 300 for `30 − armor`.
- **Reports**: `ATTACK`, `ARCHIMORTAR` and `DEFEAT` island news with an `AttackSummary`, for both players; the
  history of the 200 most recent fights, served by `GET /:gid/fight/:id` to their two players. Game events `ISLE_WON`,
  `ISLE_RAZED`, `FRAG`.
- **Client**: target priorities in the fleet panel; a "Report" button on attack news opens the fight log as text.

The animated fight replay came with the client screens.

## Game lifecycle and players (done)

- **Game status** `INSTALL → WAIT → PLAY → END`: `setStatus` refuses any other move. A new game waits for players.
- **Joining** (`POST /:gid/join {name, race}`): only while waiting, up to `PLAYERS_MAX` (default 5), with a unique
  name of 1 to 20 characters. The Dangren are refused until Race1. The reply is the player id, which the client keeps
  and sends as `X-Player-Id` (no authentication: [AUDIT.md](AUDIT.md) item 2.1).
- **Settling** (`POST /:gid/settle {islandId, x, y}`, `StartThere`): a free island, once per player, with a finished
  townhall on a tile where it can stand and 1 inhabitant. **Inferred**: the game starts when it is full and every
  player has settled.
- **Start**: `START_MATERIAL` 100, `START_ETHER` 30. No free technologies are granted (see Technologies).
- **Giving up** (`POST /:gid/giveup`): status ABANDON and a `GIVE_UP` event. **Inferred**: the islands stay, but
  nothing grows or is built there any more.
- **Death** (`rules/death.ts`): a player whose townhall is destroyed is DEAD at once (`Resolver.hx` `Frag(killer, dead)`;
  `Lang.hx`: losing it loses the game), and may give no order but chat messages. **Inferred**: so is a living player
  with no island and no unit.
- **What the dead leave (our choice, not in the archive)**: their units disappear, stationed or in flight. Their other
  islands become phantoms: they keep their owner, buildings and inhabitants, but towers, inhabitants, Stakes, Flowers
  and Sprayers no longer act. They must be razed before anyone colonises them. The islands of a player who gave up
  defend themselves until their townhall falls.
- **End (inferred)**: a game of two or more players ends when at most one of them is alive. The ranking puts the living
  first, then frags, then power.
- **Lobby view**: `GET /:gid` without a player gives the map and the players, with `playerId: null`.
- **Dev game**: `seedDevGame` joins and settles its players through the same rules; in a dev game a request without
  `X-Player-Id` is player 0.
- **Client**: as the original's `MODE_INSTALL`, the map offers the free islands, and the island screen places the
  townhall under the mouse; a text scrolls at the top while the player picks an island, while the game waits for
  players (`Lang.WAITING_PLAYERS`) and once it is over (`Lang.GAME_END`). The settings hold "Start now", "Cancel the
  game" and "Leave the game" before the start, and "Give up" after it. The game's events (frags, razed and taken
  islands, players who give up) are lines of the chat. At the end, a box leads to the results.

Left for later: choosing a race (Race1).

## Technologies (done)

- **Table** in `common/src/rules/technologies.ts`: race, research time and price tier of the 63 technologies
  (`GamePlay.getTechno`), checked against the archive; names, descriptions and stories in `common/src/lang.ts`.
- **Price**: what the tiers were paid with is not in the archive, so **the price is ignored**: every technology of
  the player's race can be researched, for its research time only. Free technologies are not granted at the start.
- **Research queue** (`PUT /:gid/research`, `POST /:gid/research/swap`): technologies of the player's race not yet
  known, each once. A technology that stays in the queue keeps its progress. The first one advances every tick and
  takes `max(1, round(time × TIME_FACTOR × SEARCH_TIME_RATIO × rate))` ticks; a `SEARCH_DONE` event follows.
- **Research rate (inferred)**: `1 / (1 + bonuses)`, derived from the finished buildings: School 0.25 and University
  0.40 once per player, 0.10 per Laboratory (and 0.15 per Hot spring with Race1), 0.25 with ZORETH_STONE.
- **Once, on completion**: DANGREN_HERITAGE +200 material; with CONCLAVE_AID +40 material and +40 ether per later
  research; units that exist, stationed or in flight, gain the life of SHIELDS, VARNISH (which also cures Parasite)
  and STEROID_OAT; POROUS_MARBLE caps life at the new maximum.
- **Derived**: ship stats, food (FERTILIZER +2 and TRACTOR +4 per Field; BREEDING +3 per island, **inferred**),
  island attack and defence, building armour, the unit limit, build times (VRILLE, MARTIAL_LAW, SEWING_MACHINE),
  target percents.
- **Every cycle**: ROYAL_CHIMNEY turns 1 ether into 3 material at the townhall **(inferred** from the description);
  STERILIZING_BATH: each Fountain removes Parasite, else Poison, from one of the owner's units on its island
  (`Race1.hx`; **inferred**: the owner's units only).
- **ESCORT**: each finished ship that is not an Apicopter comes with an Apicopter, for 1 inhabitant, when the island
  has more than one and the unit limit allows. It is the only technology that can be switched off
  (`POST /:gid/technology {technology, enabled}`).
- **Saved research orders**: up to 12, named 1 to 20 characters; now the
  [research profiles](#research-profiles-done) of the account.
- **Client**: the research screen (queue with drag and arrows, available and known technologies, the ESCORT switch)
  and the current research in the status bar. Its save and load buttons came with the
  [research profiles](#research-profiles-done).

Left for later: the Race1 effects (Race1), the price if its meaning is ever found.

## Fog of war (done)

The original server is not in the archive, so most of this is **inferred** from `DataMapPlanet._view`,
`BuildingLogic.built` / `destroyed` and the original client's mock data ([VISION.md](VISION.md) has the whole of
it, island memory included). What a client receives is decided in `engine/src/views.ts`.

- **View range**: `islandViewRange` is the **largest** view of the island's finished buildings, and at least
  `BASE_VIEW` = 100 (`BuildingLogic.destroyed` resets it to 100). No building of the archive has a view; the
  **Watch tower gets 300 (inferred**, the larger of the two values in `Api.hx`). The owner gets it as `view` in
  the island view.
- **Sight**: a point is in sight of a player when it lies within the view range of one of their islands.
- **Other players' islands**: position, shape, name and owner are public. When the island is in sight, or the player
  has units docked there (**inferred**), they also see its buildings (under construction included), ruins and every
  fleet. Population, food, attack, defence, the yard and the growth stay hidden. Otherwise they only see their own
  units there. The news only shows what names the player, as before.
- **Travels**: a player sees their own travels, and the others' whose current position (along the current leg, by
  tick) is in sight. The server publishes every tick, so a travel shows up as soon as it comes into range. Another
  player's travel is sent without its orders (`options` at their defaults, `originId` set to `startId`). Unit
  stats use the owner's technologies, as in the original client (`Tools.getShipCaracs`).
- **Client**: nothing new to draw; a building on another player's island can be looked at, but not demolished or
  cancelled.

Left for later: the public island attributes `PA_WATCH_TOWER` and `PA_GOLEM_LAUNCHER` (Race1, nothing reads them
yet).

## Client screens (done)

The Flash panels in [`archive/client/jeu/src/inter/`](../archive/client/jeu/src/inter) show the original layout.
Most screens came with the server feature they belong to:

- **Island** (economy and yard): geysers and ruins on the grid; a yard panel with progress, cancel (shift-click for a stack of
  ships) and drag to reorder; building details with demolish; build menus that grey out what cannot be built and
  say why.
- **Map** (fleets and combat): unit selection with range and speed, the range and travel time when hovering an island,
  one-way / continuous / auto-land, land, scrap, target priorities; travels drawn on their route with moving ships,
  call back and change options.
- **Research** screen (technologies): queue, saved orders, the ESCORT switch.
- **Status bar**: units / unit limit, income per cycle, current research.
- **Start island** (game lifecycle): picked on the map, the townhall placed on the island screen.

The client screens then added the rest:

- **Yard total time** under the yard (`PAR_DISPLAY_YARD_TOTAL_TIME`, [`pan/Yard.hx`](../archive/client/jeu/src/inter/pan/Yard.hx)):
  what is left of the item being built, then every other item one after the other.
- **Map** opens centred on the player's first island; the island screen shows that island when the URL names none.
- **Next island and next fleet**: the roadmap used to name `_ServerRequest.Next` for this, but `Api.next` is a debug
  key that runs the engine one step. The original's shortcuts are the **quick links** of the island screen
  (`Isle.attachLinks`): an arrow at the screen's edge towards each island within 400, in its owner's colour, larger
  under 300; and the **previous / next fleet** buttons of the fleet panel (`Map.selectNextFleet`), through the
  player's stationed fleets and travels from left to right. Both are built.
- **War panel** ([`pan/War.hx`](../archive/client/jeu/src/inter/pan/War.hx)): the Activity tab shows a card per
  news item, titled in the colour of the player it is about (`Cs.COLOR_DANGREN`, which `Cs.initColors` puts in
  place of `Cs.COLORS`; taken from the player id since players have no stored colour), with the time and the text; an attack lists its air phase and ground phase and opens its
  report.
- **Fight replay** ([`Fight.hx`](../archive/client/jeu/src/inter/Fight.hx),
  [`Fight2.hx`](../archive/client/jeu/src/inter/Fight2.hx)), from the report, over
  the race's background (`background/map.png`, as the original's snapshot of the screen): the island's
  `mcIconesBatiments` tiles and buildings, defenders on the left, attackers flying in from the right, every volley, Flowers and destruction of the history, then the attackers fly back. It
  is a pure function of time, so it can be paused, stepped, skipped and sped up; the original's random delays,
  shakes and explosions are replaced by values that stay the same when seeking. It runs at the original's 40 frames a
  second, with its explosions (`mcExplosion`), Parasite cloud (`fxSpell`) and fading trails.
- **Settings** (`_ParamFlag`, [`Param.hx`](../archive/client/jeu/src/Param.hx)), opened by a button or Esc and kept
  in the browser, with the original's defaults: in-game help (hints on the navigation, island counters and tabs),
  quick links (all islands or own only), yard total time, island names and unit life on the map. The technology
  mask and ship stacking flags came with the [client options](#client-options-done). The chat flags (time, name,
  readers) came with the chat.
- **Push updates** ([AUDIT.md](AUDIT.md) item 3.9): `GET /game/:gid/events` streams a message after each tick and
  each accepted order; the client refetches then, and polls only every 30 s while the stream is open.

Left for later: choosing a race on the website (Race1).

Matching the screenshots of the original (`docs/original-client/screenshots/`) then added:

- **Tooltips** (`Inter.makeHint`): one hint box that follows the mouse, kept inside the screen. The in-game help
  shows only while that setting is on; descriptions, ship stats, what a construction lacks and live times always
  show.
- **Cycle slider** (`Inter.mcSlider`): the knob on the bottom bar crosses its rail once per cycle; its hint gives the
  time left.
- **Look of the original**: the units capsule and the heart that opens the settings at the top left (income moved
  to the hints of the resource counters, "Give up" to the settings), the settings in two columns, the islands of the
  map as tinted miniatures with their geysers and their owner in colour, the arched illustration of a building
  (`building/img<n>.jpg`, numbered as `_Bld`), the war cards with a header in the player's colour, and the
  yard's progress filling its capsule.
- **Depth order of the island** (`Isle.hx updateDepths`): every tile's rock, ground, building and selection are
  drawn together, tile by tile, in the original's depth order (`client/src/isleDepth.ts`), so a tree in front of a
  building covers it and the selection is under the tiles in front. The tiles under a building show plain grass
  (`installBld`). The ground is still cached, in runs between the buildings.

## Chat (done)

Sources: [`mod/Chat.hx`](../archive/client/jeu/src/inter/mod/Chat.hx), `ChatGet`, `ChatWrite(message, canal)`.

The channel is a bitmask of players, so a message goes to everyone or to chosen players; the server keeps every
message (`GET` and `POST /game/:gid/chat`). The diplomacy screen has a frame per player whose speech bubble adds or
removes them (ctrl-click: only them, or everyone), the log with time, readers and sender as the settings say, and a
nav button that blinks on unread messages. Avatars are left out.

## Race0 polish

What playing Race0 showed was missing, in the order of the [Todo](#todo).

### Selection cursor on top (done)

On the island screen, the selection of the hovered or selected tile (`marked` in
`client/src/components/IsleScreen.tsx`) can be hidden by a building in front of it. The original does the same: its
`DP_SELECTION` is under the buildings, and a hovered building glows instead. So this is not a bug but a change from
the original: the "Show the selected tile over the buildings" setting draws it on top (off by default).

### Client options (done)

Any client behaviour that differs from the original client gets its own entry in `Settings`
(`client/src/settings.ts`), so it can be switched back. The default keeps the original's behaviour unless the change
is a fix. These settings are grouped in a "Changes from the original" section of the settings panel. The rule is in
[CONVENTIONS.md](CONVENTIONS.md#9-client-and-website).

- The audit found two of the original's own flags missing: the **technology mask** (`PAR_TECHNO_MASK`, on by
  default) and **ship stacking** (`PAR_STACK_SHIP`, on by default). Both are now in the Island section. With the
  mask off, the build menus list the constructions that lack only a technology, with the technology in their hint
  ([`Planet.hx`](../archive/client/jeu/src/Planet.hx)).
- The changes that cannot have a setting (the fight replay's fixed delays, avatars, the "Bonus" flags) are listed
  in [ORIGINAL_CLIENT.md](ORIGINAL_CLIENT.md#changes-from-the-original), with why.

### Vision and island memory (done)

How vision works is written down in [VISION.md](VISION.md).

- **Memory (inferred)**: per player and per island they do not own, the last view they had (`Player.memory`): its
  buildings, with their life, and its ruins, with the tick it was taken (`engine/src/rules/vision.ts`). It is
  refreshed at the end of every tick while the island is in sight, and after every fight there for the attacker,
  and for the defender if they lost the island. Out of sight, the island view gives the memory and its tick
  (`seenAt`), and the island screen says how long ago it was seen. The owner is public, so it is not remembered.
- **Sources of sight**: islands only, decided after looking in the archive: `DataMapPlanet._view` is the only view
  value, and the Scout capacity acts only in fights. No view around fleets.

### Research profiles (done)

The research screen's save and load buttons (`ResearchPresets` in `client/src/components/ResearchScreen.tsx`, as
[`Tec.hx`](../archive/client/jeu/src/inter/mod/Tec.hx) `saveModel` and `loadBuildPanel`) save the known technologies
and the queue as a named profile, and load one. A profile is the order of the technologies, so it is kept per race
and only the profiles of the player's race are offered. Loading one puts its technologies still queued first, in
its order, then the rest of the queue, through `PUT /:gid/research`.

- **Storage**: in the account since [Playing](#4-playing-done), so a profile outlives the game and follows the
  player; in the browser's local storage without a login.
- **Limits** as the original's research models: up to 12 per race, named 1 to 20 characters. Saving under a name
  that exists replaces that profile; the load panel deletes one. There is no rename, as in the original: saving
  again under the new name and deleting the old one does it.
- The per-game `PUT /:gid/research/models` and `Player.researchModels` were removed when the profiles moved to the
  account.

### Dynamic descriptions (done)

The hint of a building in the build menu and in the yard gives the exact amounts it brings **on that island**,
after its description: food, attack, defence, view, income, research speed and unit limit. They come from
`buildingEffects` in `common/src/rules/modifiers.ts`, which the server also adds up for the island's food, attack,
defence, view and income (`islandStat`), so the hint cannot disagree with the game. Ships already showed their
stats with the player's technologies (`effectiveShipStats`).

- **Format**: the total first, then its breakdown: "**+6 food** (base +2, Windmill +2, Ethereal fertilizer +2,
  Tractor +4)". A source that is not there yet (a technology not known, a building not built) is greyed, and not
  in the total, so the hint also says what would raise the amount.
- **Stacking**: declared with each effect: per building, one per island, once per player (School, University: the
  hint says when the player has one already) or only the largest (view). The Windmill's food per Field shows on the
  Windmill and on each Field, and is counted once.

Left for later: armour and build time, and the cap of the unit limit (`MAX_UNITS` is not sent to the client).

### Unavailable constructions (done)

The build menus (`client/src/components/IslandInfoPanel.tsx`) hide the buildings and ships whose building or
technology is missing (`isRequirementLack`), as the original did. Two settings list them, with what is missing in
their hint (`lackText` in `client/src/lacks.ts`):

- a missing **technology**: the original's own technology mask, in the Island section (see
  [Client options](#client-options-done)). As in the original, the entry is drawn as the others;
- a missing **building**: "Show the buildings and units whose building is missing", in "Changes from the original"
  (off by default). The entry is greyed, since the original never shows it.

### Real-time progress bars (done)

The bar of the item being built, in the yard and over the building on the island, moves every second
(`constructionProgress` in `client/src/time.ts`), interpolated from its counter, instead of jumping once per tick.
The original moved it every frame from its counter ([`pan/Yard.hx`](../archive/client/jeu/src/inter/pan/Yard.hx)
`update`), so this is a fix and has no setting. The research ring and the travels already moved this way. Only the
head of the yard is interpolated, since it is the only item that progresses; a waiting or paused item stays still.

## Website and accounts

The website around the game, as the original had. The design is in [PLATFORM.md](PLATFORM.md); these are steps 1
to 5 of its [implementation order](PLATFORM.md#implementation-order). The first public release is **"play with
accounts"**: steps 1 to 6 below. Matchmaking, rewards and the extras come after it.

OpenSkyWar is open source and meant to be hosted by anyone, so every step keeps an instance easy to run: everything
is configured by environment variables, and anything that needs an outside service (an OAuth provider, later SMTP)
is optional and switched on by its configuration.

### 1. Ready to scale (done)

The seams and cheap fixes of [PLATFORM.md](PLATFORM.md#scaling), before persistence, since snapshots go through
them. Each ships on its own, in this order:

- **Engine package** `@skywar/engine` (done): the state, rules, views and the dev game moved from `server/src/` to
  `engine/`, with no Express, no winston and no I/O; an ESLint rule keeps it so. The engine logs through its own
  `getLogger`, which the server points at winston (`setLogSink`).
- **Orders as data** (done): every request that changes a game is a typed `Order` (`common/src/orders.ts`, built
  from the request schemas), applied by one `applyOrder(game, playerId, order)` in the engine. The HTTP API did not
  change: each route only turns its request into an Order.
- **`GameHost`** (done): `GameManager` split into the HTTP routes (`server/src/game/gameRouter.ts`) and an
  `InProcessGameHost` (`server/src/game/gameHost.ts`: `create`, `applyOrder`, `view`, `subscribe`, `snapshot`,
  `restore`, and the tick loop); the routes only see the `GameHost` interface. Game ids come from an allocator
  the host is given, ready to come from a Postgres sequence.
- **Staggered ticks** (done): each game ticks from its own origin instead of all at once. When a game starts
  playing, the host sets its `startTime` and runs tick 0; each game has its own timer, and a restored game goes on
  from now without playing the ticks it missed. The engine no longer reads the clock.
- **Views** (done): cached per game, player and revision, with `ETag` / `304`; gzip on the API. The host gives each
  game a revision on every change (`GameHost.revision`) and keeps its views until then; the routes tag the views
  with the revision and the player, and answer `304` without making the view.
- **Pushed views** (done): the event stream carries the player's view (or what changed in it) instead of a ping that
  makes every client fetch. Each message has the player's whole game view (about 3.5 KB compressed in the dev game:
  the stream is compressed and flushed per message); the client takes it instead of fetching `GET /game/:gid`, and
  still refetches the island and chat views, which the `ETag`s keep cheap. Sending only what changed is left for
  when the full view costs too much.
- **Bounded state** (done): the news capped per island; chat and fight history kept apart from the game state, so
  they go to append-only tables with persistence. Each island keeps its last 50 news (`addNews`). A rule puts a chat
  message or a fight record in `game.outbox`; the host moves it to a `GameHistory` (`server/src/game/history.ts`, in
  memory for now, with the last 200 fights per game) after each order and tick, and the chat and fight views read it
  there.
- **Load test** (done): a script that runs N games with M fake players fetching as the client does, and reports the
  event loop delay and the bytes sent, to check the fixes and to know when one process is not enough.
  `npm run load-test` (`server/scripts/`: the server and the fake players in child processes); the figures are in
  [PLATFORM.md](PLATFORM.md#cheap-fixes): one process holds about 2,500 players at 5 s ticks.

### 2. Persistence (done)

PostgreSQL, the migrations (run on start and by `npm run db:migrate`), and the game snapshots: every running game
that changed is written at most every `SAVE_INTERVAL` (60 s), each at its own times, and on shutdown, and restored
on start, so games survive a restart. **Decided**: snapshots alone (the order log, for replays, can come later on
top). The `games`, `chat_messages` and `fights` tables ([PLATFORM.md](PLATFORM.md#persistence)); `game_players`
comes with the accounts it links to. A snapshot carries the engine's `STATE_VERSION`. Postgres for dev comes from
the Nix flake (`npm run db:start`); the tests run on PGlite. Since the accounts, `DATABASE_URL` is required.

### 3. Accounts (done)

- **OAuth only** at first (done): Discord, GitHub, Google and any OpenID Connect provider (Keycloak, Authentik,
  ...), on `arctic`, with PKCE (GitHub has none). A provider shows on the login page only when the instance
  configures its whole set of variables; a partial set stops the server on start. The first login keeps the
  provider's answer in a `signups` row and asks for a display name (`/welcome`); an account links more identities
  from its settings, and unlinks any but the last. Passwords come later, with email (see
  [after the first release](#website-after-the-first-release)), so no account depends on a password that cannot be
  reset. A **dev login** (`DEV_LOGIN`, on outside production and refused in production) logs in by name, for
  development and the end-to-end tests.
- **Every player has an account**: no guest play. The game API still takes `X-Player-Id` until
  [step 4](#4-playing-done) binds it to the session.
- **Sessions** (done) in Postgres (the token's SHA-256 only), in an `httpOnly`, `SameSite=Lax` cookie, `Secure` on
  https, for `SESSION_DAYS` (30) after the last use; listed and revoked from the settings page. The `Origin` check
  against CSRF covers every request that changes something; login, callback, signup and dev login are rate limited
  (20 per 5 minutes per address; `TRUST_PROXY` behind a reverse proxy). Code: `server/src/platform/auth/`,
  `server/src/platform/accounts/`, `server/src/db/accountStore.ts` and `sessionStore.ts`; routes in
  [API.md](API.md#accounts).
- **The `web/` workspace** (done; React + React Router): landing, login, welcome, home, settings and a 404, with the
  original site's images from [`archive/web/www/gfx`](../archive/web/www/gfx) ([ASSETS.md](ASSETS.md#the-website)).
  In dev its Vite server is the one origin: it proxies `/api` to the server and `/play` to the game client, now
  built with `base: "/play/"`. The server game modules moved to `server/src/game/`, which may not import the
  platform.
- **i18n-ready** (done): English only, but every string of the website and of the game client goes through
  i18next (`common/src/i18n/`: the `game`, `client` and `web` namespaces, typed), `common/src/lang.ts` included, so
  another language is a new folder next to `en/`. A lint rule refuses text written in the JSX of both apps.

### 4. Playing (done)

- **Game browser** (done), until matchmaking and afterwards for custom games, on the home page, in one frame: the
  race first, then the open games with their players, settings and age (a button to join each with that race, and
  one to refresh the list), then the new game: 2 to 8 players, a small, medium or large map, and a speed, normal
  (60 s ticks, the original's), fast (20 s) or, outside production, ultra fast (3 s). The settings are presets the
  server turns into the game's `GameConfig` ([API.md](API.md#the-game-browser)). The creator can start it early or cancel it while it waits;
  another player can leave it, which frees their start island (player ids are never given twice). The account's
  game is on the home page ("Back to my game"). The mails of a game's life (joined, started, defeated, cancelled)
  come from the host's `onLifeEvent`, and a cancelled game leaves no trace in the history. The server creates a
  game on start only with `DEV_SEED` (the dev game), hosts up to `GAME_POOL` games, saves a game at once when its
  status changes, and lets an ended game go 10 minutes after its end is saved.
- **`/play/:gid`** (done): the client takes the game from the URL and the player from the session, as in
  [PLATFORM.md](PLATFORM.md#the-game-client-after-authentication). `X-Player-Id` stays for dev games only.
- **Website pages** (done, [PLATFORM.md](PLATFORM.md#website-pages)), in the original's look, from screenshots of
  it. What they still wait for from the game browser is listed there:
    - **Public pages**: the landing at `/` (the `intro.jpg` frame, a small login form, links to the signup and the
      presentation), `/present`, `/login`, `/signup`, `/welcome` and `/bonus` (the wallpapers). Every other page
      needs a login.
    - **Two headers**: the visitor's (`bg_menu_visitor.jpg` and one of `banner1.jpg` to `banner4.jpg` at random) and
      the player's (`head_bg.jpg`: the menu bar, the credit counter, the settings, social, mail and logout buttons).
    - **Home**: back to the current game, or the game browser: choose the race, then join an open game or create
      one with its settings. One game at a time per account, until it ends or they are out of it.
    - **Time to choose an island** (`server/src/platform/games/settleTimeout.ts`): a player without a start island
      30 minutes after joining (`SETTLE_TIMEOUT`) loses their seat, so they do not keep the game from starting; a
      creator's game is cancelled. A player with an island is never taken out: a game lasts about a week, and
      being away is normal.
    - **Players**: search by name, and the profiles with the games played, won, lost and given up.
    - **History and results**: the player's own games, and `/results/:gid` (the podium and every player's
      statistics), also linked from the end-of-game box. Only the game's players open it.
    - **Mail**: the messages of the instance, for the games (joined, started, defeated, ended, cancelled) and the
      account (new browser, identities); `mailblink.gif` in the header while one is unread.
    - **Error pages**: the original's red panel (`error_top.png`) for 404, 403, an unreachable server, the login
      errors and a page that crashes; the green one (`confirm.png`) for confirmations.
- **Settings and research profiles in the account** (done): the [settings](#client-screens-done) and the
  [research profiles](#research-profiles-done) are kept in an `account_preferences` row
  (`server/src/db/preferenceStore.ts`, routes in [API.md](API.md#get-mepreferences)), so every browser of the
  account has them. The client (`client/src/preferences.ts`) reads them when the game opens; while the account has
  none, it imports what the browser kept, once. A change shows at once and is sent on its own (a setting, a saved or
  deleted profile), so two browsers do not undo each other's profiles; a refused one is reported. Without a login
  (the dev game), they stay in the browser.

### 5. Administration (done)

Migration `0006_admin`; the routes are in [API.md](API.md#administration), the code in `server/src/platform/admin/`
and `web/src/pages/AdminPage.tsx`.

- **Admin role**: `ADMIN_ACCOUNTS` lists the admins, comma-separated: `provider:subject` (an identity, e.g.
  `github:123456`, `dev:alice` for a dev login) or an email (as a provider verified it). A malformed entry stops the
  server on start. `npm run admin -- grant|revoke <id or name>` gives the role to an existing account or takes it
  away (`accounts.is_admin`), and `npm run admin -- list` lists who has it; it needs only `DATABASE_URL`, so it
  runs the same next to Docker, Nix or a managed platform. The role is checked on the admin routes and in
  `GET /me` (`meta.isAdmin`, which shows the "Admin" link in the header); anyone else gets the 403 panel.
- **Admin page** (`/admin`, a tab per section):
    - **Accounts**: search by the start of a name, an id or an email; an account's identities, sessions, games and
      open reports. **Ban** with a reason, for some days or with no end: its sessions are revoked, its logins
      refused (`/login?error=banned` shows why and until when; the dev login answers `403`), and it leaves its game
      as if it gave up (a waiting game: it leaves it, or cancels it if it created it). An admin cannot ban
      themselves or another admin. A ban that runs out lifts itself; an admin can lift one, which sends a mail.
      **Rename** (the account gets a mail), and **warn** (a mail with the admin's text).
    - **Games**: every game saved, the newest first, with its status, players, last tick saved and whether it is
      hosted. **Stop** ends it now (`endGame` in the engine): a running game with its ranking as it is, its results
      and mail as if played to its end; a waiting game as cancelled. **Delete** forgets it, hosted and saved, with
      its chat, fights and players, who get a mail and are free to join another game. **Restore** hosts it again
      from its last snapshot (a hosted game goes back to it): the chat messages and fights written since are
      dropped, so their ids are free again. A game that ended, or whose snapshot did, is not restored: its results
      are written.
    - **Chat reports**: a player reports another player's message from the diplomacy screen (a button on hover of
      the line, with a reason; not in the dev game, whose players are no accounts). The report keeps a copy of the
      message and of the 10 messages before it and 5 after it that the reporter could read, with the senders'
      names, so it outlives the game. A player reports a message once. Admins dismiss a report or mark it acted on
      (after a ban, a rename or a warning from the account's tab).
- **The log**: every admin action, the npm script's included, is written to `admin_log` (who, what, on what, with
  its details, when), in the same transaction as the change where the change is in the database. The Log tab lists
  it.

### 6. Self-hosting (done)

- **Configuration**: every setting is an environment variable, checked on start with a message that names it, and
  listed with its default in `server/.env.example`. `STATIC_DIR` (a folder with `web/` and `client/`) makes the
  server serve the website at `/`, the game at `/play/` (each page answered with its app's `index.html`, a missing
  file with a 404) and the API under `/api/`; without it the API stays at `/`, behind a proxy that strips `/api`.
  `LOG_LEVEL` is checked, `LOG_FILE=0` leaves out `skywar.log` where stdout is kept, and the colours are only for a
  terminal. `npm run admin` and `npm run db:migrate` are built into `server/dist/bin/`, so they run without `tsx`.
- **Docker**: the [`Dockerfile`](../Dockerfile) builds one image, the server with the production dependencies and
  both apps (`STATIC_DIR`), as a non-root user, with a healthcheck on `/api/health` and the `skywar-admin` command.
  [`deploy/docker/`](../deploy/docker) runs it with PostgreSQL 17 and Caddy (HTTPS for `DOMAIN`).
- **Nix**: the flake's `packages.openskywar` ([`nix/package.nix`](../nix/package.nix): the server,
  `openskywar-admin`, the apps in `share/`) and `nixosModules.default` ([`nix/module.nix`](../nix/module.nix),
  `services.openskywar`: the systemd service, a local PostgreSQL over its socket, an nginx virtual host with ACME
  that serves both apps itself, secrets in an `environmentFile`). `nix flake check` boots it in a VM
  ([`nix/test.nix`](../nix/test.nix)).
- **Error page for the proxy**: `web/public/error.html` and its images, shown by Caddy and nginx when the server
  does not answer (`502`, `503`, `504`).
- **Hosting guide** ([HOSTING.md](HOSTING.md)): both setups, registering each OAuth app, the first admin, backups,
  updates (and what a new `STATE_VERSION` does to running games), logs, and what another proxy must do.
- **CI** builds the image and starts the compose setup, builds the Nix package and runs the VM test. Nothing is
  published: an instance builds its own image.
- Managed platforms are a [nice to have](#nice-to-have).

## Website after the first release

In this order, each on its own:

- **Password accounts with email**: the instance configures an SMTP provider; then signup with email and password
  (argon2id), email verification and password reset. Without SMTP, the instance stays OAuth only.
- **News from Markdown**: the news are Markdown files in a folder of the instance (a default one in the repo), with a
  date and a title. No editor in the website. The `/news` page lists them, `/news/:slug` shows one, the home page the
  latest; a new item also makes a mail.
- **Friends and private messages**: the social page (`/friends`, the round button of the header): friend requests
  from a profile, accept, decline, remove, block; private messages between friends, which can be reported to the
  admins.
- **Account deletion and data export**: an account downloads its data (profile, statistics, games, chat messages) as
  JSON, and can delete itself. **Decision needed**: games and rankings keep a "deleted player" in its place.
- **Spectating and replays**: watch a running game, or replay a finished one from its results page. **Decision
  needed**: what a spectator sees with the fog of war (everything, or one player's view after the end), and what a
  replay is built from (the snapshots, or a log of every order and the seed).
- **Sharding, when the load test says one process is not enough**
  ([PLATFORM.md](PLATFORM.md#when-one-process-is-not-enough)): first a `GameHost` per worker thread, games sharded by
  id; then several processes, `/api/game/:gid` routed to the owner of the game, the update publisher and the queues in
  a shared store (Postgres `LISTEN / NOTIFY` or Redis), game ids from a Postgres sequence.

Matchmaking, game modes, results and rewards follow in the next section.

## Bots, game modes, rankings and medals

Steps 7 and 8 of [PLATFORM.md](PLATFORM.md#implementation-order) (mode catalogue, matchmaking, results, statistics,
medals, credits, rankings, and their pages), plus AI players.

- **Game modes** ([`GameMode.hx`](../archive/web/src/GameMode.hx)): Assault (and a beginners' Assault), Challenge,
  Duel, private Duel, clan Duel, Skirmish. The Archimortar already spares allies in clan duels.
- **AI players** ([`BotMap.hx`](../archive/web/src/BotMap.hx)): a unit power score, a danger map, choosing an island
  to colonise, the shortest path between islands within range. Only this map analysis is in the archive; the bot's
  decisions have to be designed.
- **Statistics, rankings and medals** ([`Medail.hx`](../archive/web/src/Medail.hx)): per-player counters (wins,
  losses, ether, Gaias, islands, production, frags, damage), the medal levels, a weekly ranking.
- **Website** ([PLATFORM.md](PLATFORM.md#website-pages)): the home page's new game form leads to the game modes and
  the queue; the profile gains the career counters, the medals and the rank; the results page the medals and credits
  each player gained; the header's counter shows the credit balance; mail for the medals, credits and the weekly
  ranking.

## Race1 (Dangren)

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
- Most of the rules depend on the Race0 ones. The data tables can be added at any time.

## Nice to have

- **Responsive client** (done): the website and the game screens on phones and tablets. The phases, and the checks left
  to do, are in [RESPONSIVE.md](RESPONSIVE.md).
- **Mobile app** for iOS and Android.
- **Clans and avatars** (`archive/client/avatar`, [`Skin.hx`](../archive/com/Skin.hx)), and the clan Duel that
  waits for clans.
- **Managed platforms**: a deployment template each for Fly.io (`fly.toml`), Railway and Render (`render.yaml`),
  with their managed Postgres, on top of the Docker image of [Self-hosting](#6-self-hosting-done). They can be cheap ways
  to host an instance.
- Not planned: the help pages of the original site.

### Eye candy

- **Transitions between screens** ([`Inter.hx`](../archive/client/jeu/src/Inter.hx): `mcLoading`, `nbLoading`,
  `initZoom` / `updateZoom`): while a screen loads, a loading icon shows at the bottom left of the overlay, and the
  old screen stays until the new one is ready. Opening an island zooms in from its place on the map to the island
  screen, and back out to the map.
