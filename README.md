# OpenSkyWar

**Build a town on a floating island, raise a fleet, and take the sky from your neighbours.**

[![CI](https://github.com/Zetsyog/skywar/actions/workflows/ci.yml/badge.svg)](https://github.com/Zetsyog/skywar/actions/workflows/ci.yml)
[![License: AGPL v3 or later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)](LICENSE)
[![Node.js 24 or later](https://img.shields.io/badge/node-%E2%89%A5%2024-brightgreen)](package.json)

![A town on a floating island, with ships being built in its yard](docs/screenshots/island.jpg)

OpenSkyWar is a multiplayer strategy game played in the browser, for 2 to 8 players. Your islands keep working while
you are away: a few visits a day are enough to build, research, negotiate and send your ships.

It is an open source remake of **SkyWar**, by Motion Twin. All credits for the original game and its art go to them;
the code here is new.

[How to play](docs/HOW_TO_PLAY.md) · [Try it on your computer](#try-it-on-your-computer) ·
[Host a server](docs/HOSTING.md) · [Contribute](#contributing)

## Features

**Islands and economy**

- 22 buildings to place on the tiles of your islands
- Two resources, material and ether, paid at each cycle
- A population that grows with your food, and builds faster as it grows
- A yard where you queue, reorder and cancel what is being built

**Fleets and combat**

- 10 ships, from the cheap Apicopter to the giant Gaia
- Free islands to colonise, enemy ones to raid once or again and again, with the kind of building to hit first
- A report for every attack, and an animated replay of the fight

**Research**

- 33 technologies, in the order you choose
- Research orders saved as presets, to use again in your next games

**Map and diplomacy**

- Fog of war: you see what is near your islands, and remember what you saw
- A chat with everyone, or only with the players you pick

**Playing online**

- A list of open games to join, or your own, with its number of players, map size and speed
- Log in with Discord, GitHub, Google or any OpenID Connect provider
- Player profiles, game history, results and mail

**On every screen**

- Layouts for computers, tablets and phones
- Changes show up live, without reloading
- Settings to turn the additions to the original game on or off

**For hosts**

- Ready to run with Docker or NixOS
- Games saved in PostgreSQL, so they survive a restart
- An admin page to handle accounts, games and reported messages

## Screenshots

|                                                                                                                                    |                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| ![The build menu, with the price of each building](docs/screenshots/build-menu.jpg)<br>**Build**: pick a tile, then a building     | ![The map, with a fleet selected and its range](docs/screenshots/map.jpg)<br>**Explore**: your fleet, its range and its orders |
| ![The technologies, in their research order](docs/screenshots/research.jpg)<br>**Research**: drag the technologies into your order | ![The replay of a fight over an island](docs/screenshots/fight.jpg)<br>**Fight**: replay the battle, volley by volley          |
| ![The chat between the players of a game](docs/screenshots/chat.jpg)<br>**Negotiate**: with everyone, or in secret                 | ![The home page, with the races and the open games](docs/screenshots/home.jpg)<br>**Play together**: join a game or create one |

<p align="center">
    <img src="docs/screenshots/phone.jpg" width="260" alt="The island on a phone, with a tab for each screen"><br>
    <b>On a phone</b>
</p>

## Status

The **Skatch** race is complete: a game can be played from its first island to its winner.

Not there yet:

- the second race, the **Dangren**
- computer players: you need at least one other person
- matchmaking, rankings and medals
- accounts with an email and a password
- languages other than English

The [roadmap](docs/ROADMAP.md#todo) says what comes next. There is no public server for now: run the game on your
computer, or [host it](docs/HOSTING.md) for your friends.

## Try it on your computer

You need [Nix](https://nixos.org/download/) with flakes enabled:

```sh
git clone https://github.com/Zetsyog/skywar.git
cd skywar
nix develop                          # a shell with Node.js and PostgreSQL
npm install
npm run db:start
cp server/.env.example server/.env
npm run dev
```

Without Nix, install Node.js 24 or later and PostgreSQL yourself. Skip `nix develop` and `npm run db:start`, and set
`DATABASE_URL` in `server/.env` to your database.

Then open:

- <http://localhost:5173/play/> for a practice game that has already started, with plenty of resources, very fast
  building and four rivals who do nothing;
- <http://localhost:5173> for the website. Any name logs you in.

## Contributing

Everything is in TypeScript: React and PixiJS for the game, React for the website, Express and PostgreSQL for the
server.

```sh
npm run dev         # the server, the website and the game, reloaded as you edit
npm run check       # types, lint and tests: run it before you push
npm run test:e2e    # the whole game in a browser
```

Start with the [development guide](docs/DEVELOPMENT.md): the setup, every command, the project layout and the common
tasks. The [roadmap](docs/ROADMAP.md#todo) lists what is left to do.

## Documentation

**For players and hosts**

- [How to play](docs/HOW_TO_PLAY.md): the goal, your first island, fleets and fights
- [Hosting](docs/HOSTING.md): run a server with Docker or NixOS, login providers, admins, backups and updates

**For developers**

- [Development guide](docs/DEVELOPMENT.md): setup, commands, configuration, tests, common tasks
- [Architecture](docs/ARCHITECTURE.md): how the client, the server and the engine fit together
- [HTTP API](docs/API.md): endpoints, payloads, errors
- [Code conventions](docs/CONVENTIONS.md): the rules every change follows
- [Roadmap](docs/ROADMAP.md): what is done and what is next, compared with the original
- [Platform](docs/PLATFORM.md): the design of the website, accounts, matchmaking and rewards
- [Audit](docs/AUDIT.md): code review and infrastructure

**About the original game**

- [Original client](docs/ORIGINAL_CLIENT.md): build and play the archived Flash client offline
- [Assets](docs/ASSETS.md): where each picture and font comes from

## License

The code of OpenSkyWar, © 2023-2026 Zetsyog, is free software: you can redistribute it and modify it under the
terms of the [GNU Affero General Public License](LICENSE), version 3 or (at your option) any later version. It comes
with no warranty.

The AGPL also covers the network: if you run a modified version as a public instance, you must offer its players
the source of your version ([docs/HOSTING.md](docs/HOSTING.md#modified-versions)).

The original game's files are **not** under the AGPL: `archive/`, the pictures and fonts in `client/public/assets`
and `web/public/assets`, and the texts translated from the original belong to Motion Twin. OpenSkyWar does not
license them. [LICENSE-ASSETS.md](LICENSE-ASSETS.md) lists them.
