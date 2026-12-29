# Running the original Flash client

The original game client (`archive/client/jeu`) can be built and played locally, as a reference to check how
the original game behaved. Built without the `prod` flag, its `Api.hx` never contacts a server: it makes up a
world, islands, a production queue and fights, and answers every action itself. That makes it a standalone,
offline build.

Only the game screen can be run this way. The archive has no code for the original website (`archive/web` holds
images and some game-rule classes, but no templates, styles or server), so its pages cannot be served.

To trace the client's pictures and fonts to the SWFs, see [ASSETS.md](ASSETS.md).

## Quick start

```sh
npm run original-client            # build on first run, then open the client in Ruffle
npm run original-client -- build   # rebuild from scratch
npm run original-client -- clean   # delete the cache
```

The script is `tools/originalClient/run.sh`; it can be run directly. Arguments after `play --` go to Ruffle, for
example `npm run original-client -- play -- --fullscreen`.

Everything is downloaded and built in `~/.cache/openskywar/original-client` (override with
`OPENSKYWAR_ORIGINAL_CACHE`). Nothing under `archive/` is modified.

The first run takes a few minutes: it downloads Haxe 2.10, the original Motion Twin libraries, and with Nix the
32-bit libraries and Ruffle. Later runs start immediately.

## Requirements

- x86_64 Linux, with `curl`, `git`, `node`, `patch`, `sha256sum` and `tar` (all in the devshell).
- With Nix (recommended): nothing else. The script takes 32-bit glibc and zlib, and Ruffle, from the nixpkgs
  pinned in `flake.lock`.
- Without Nix: 32-bit glibc and zlib (Debian/Ubuntu: `dpkg --add-architecture i386 && apt install libc6:i386
zlib1g:i386`) and [Ruffle](https://ruffle.rs) on `PATH`, or `RUFFLE=/path/to/ruffle`.

## What the client shows

The data is random on every launch. You play "Joueur 1", race 0 (`raceId=0`), against 7 fake players. The map,
island view, building queue (add, cancel, reorder), ship panel, technologies (reorder research, research
strategies) and fight reports all work against the generated data. Every action is answered locally after a short
fake delay; nothing is sent to a server.

Every island that has an owner starts with a fleet docked, and about half of the fake players have a fleet in
flight. You can select a fleet on the map, pick ships in its panel, and send it, call it back, drop it (a BALLOON
colonises an empty island) or delete ships (Del). Travels take the real travel time divided by 60, so a 45-minute
hop takes 45 seconds; the travel time shown when you hover an island is still the real one. There are no fights:
when it arrives, a fleet lands, except a one-way fleet that reaches another player's island. That fleet goes back
to its origin, as on the server.

Not available: avatars and chat portraits (they need the separate avatar movie, `archive/client/lecteur avatar`,
which is not built), and anything that needs a real game to progress.

## How the build works

The original build used Haxe 2 (AS2, Flash 8) and Motion Twin's internal tools. The script reproduces it:

| Original                                              | Here                                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Haxe 2.x                                              | Haxe 2.10, the last release with the Flash 8 target. It is a 32-bit binary, run through the 32-bit loader.                                                                                                                                                         |
| `mt.*` libraries (Motion Twin, not in the archive)    | Eternaltwin's `alphabounce/libs-haxe` at commit `11df69dc`, the original libraries before their port to Pixi.                                                                                                                                                      |
| `mt.net.Codec`, `mt.Timer` (missing from those libs)  | Stubs in `tools/originalClient/overlay`: the codec only encrypts server requests, and nothing updates the timer.                                                                                                                                                   |
| `swfmake` (unreleased) merging `base.swf` into output | `base.swf` linked as a second `-swf-lib`, without the six symbols it repeats from `gfx.swf` (`dropexports.mjs`): its copies of `slotShip` and `mcMapShip` are placeholders, which drew the fleet panel's ships as blue boxes. The `swf-mark` watermark is dropped. |
| Compressed `gfx.swf` / `base.swf`                     | Decompressed first (`unswf.mjs`): Haxe 2.10 rejects them compressed.                                                                                                                                                                                               |
| Offline code in `Api.hx`, incomplete and out of date  | `api-dev-mode.patch`, applied to a copy (see [Offline fixes](#offline-fixes)).                                                                                                                                                                                     |
| Flash Player with flashvars from the page             | Ruffle with `raceId`, `game`, `version` and `k`; the building pictures are copied next to the movie as `../img/`.                                                                                                                                                  |

### Offline fixes

The offline mode was a development aid and was left incomplete. `api-dev-mode.patch` makes it usable:

- Passes `null` for the `onConfirm` argument that four fake answers left out (Haxe 2.10 refuses it), and adds
  `_disabledTec` to the fake status.
- Generates the 8 players the fake world lacked. Without them the client read the player race as `undefined`, so
  the technology screen was empty, and names showed as "undefined".
- Keeps the fake status between calls, so changes start from the current state.
- Answers locally the calls that always went to the server: switching a technology on or off (only Escort, a
  race 1 technology, can be), loading a research strategy, saving strategies, and the debug "next cycle" key.
  Before, they left the loading overlay up while retrying a request that could not succeed.
- Reordering the research queue moves the item (and gives the research timer to the new head) instead of
  rebuilding the status from a template; reordering the building queue moves the item instead of deleting it.
- Generates fleets (`RANDOM_SHIP`, which was off and whose travels had no valid origin), and resolves travels
  that are over when the world is fetched. Before, a fleet stayed at the end of its line, and the client
  fetched the world again on every frame.
- Sent fleets get the real travel time (sped up), their origin island and a unique id, instead of a random time,
  origin `0` and an id that could be reused.
- Answers calling back a fleet, dropping it and deleting ships locally. Before, the first two answered nothing and
  `null`, and deleting ships sent a server request.
- Makes one island per island of the map (17), not 24. The player was put on island 21, which the map does not
  have, so they owned nothing and had no fleet; fake players placed past the 17th were lost too.
- Dates every world answer: `World.load` sets the clock from it, and the clock went back to the last refresh on
  each fleet order, so a new fleet started behind its island.
- Redraws the map after a fleet is sent, and does not redraw it while the player picks a destination: the
  refresh that follows each arrival (frequent with the speed-up) left the move mode.

The build copies the sources into the cache, so `build` throws away any edit made there. For a lasting change to
the client, add a patch next to `api-dev-mode.patch` and apply it in `run.sh`.

## Changes from the original

The modern client follows the original's behaviour. A client-only change gets a setting in the "Changes from the
original" section of the settings panel (`client/src/settings.ts`), with the original's behaviour as the default
unless the change is a fix. A change that cannot have a setting is listed here, with the reason.

| Change                                                                                                               | Why there is no setting                                                                     |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| The fight replay's random delays, shakes and explosions are values that depend only on the time (`fight/replay.ts`). | The replay is a function of time so it can be paused, stepped and sought; random would not. |
| The fight replay shows the damage of the Stakes, as shots from the island.                                           | The original skipped them, so ships lost life with nothing to show why.                     |
| No avatars or chat portraits.                                                                                        | They need the avatar movie (`archive/client/lecteur avatar`), which is not ported.          |
| No "Bonus" settings: the menu's slide (`PAR_MENU_ANIM`) and the island's wobble (`PAR_BLOB`).                        | Both are off in the original by default, so the default looks the same; not ported yet.     |
| The diplomacy screen has a report button on another player's message, on hover (not in the dev game).                | Reporting is how the admins learn of abuse: a setting would let a player hide it.           |
