# OpenSkyWar

Open source re-implementation of the game SkyWar by MotionTwin.
All credits go to Motion Twin and SkyWar game.
The goal is to reimplement the original skywar game. But only the assets were taken as is. All of the code is original content.

All code is written in typescript. The web client is using React. The web server is using express.js

## Project organisation
`server/` contains the server code

`client/` contains the client code

`common/` contains common interface code used by client and server

## Todo

- [ ] Add building placement constraints (partial)
- [ ] Add ether tiles at generation
- [ ] Better documentation
- [ ] Colinisation mechanic (requires fleet)
- [ ] Fight mechanic
- [ ] Fleet selection UI
- [ ] Fleet movement mechanic
- [ ] Technologies
- [ ] Handle multiple user
- [ ] Max unit mechanic
- [ ] (Low prio) Dockerfile for prod deployment
- [ ] (Low prio) Login
- [ ] (Low prio) Implement Race1
- [x] Implement logging using winston (WIP)
- [x] Replace socket.io code with REST API
- [x] Add Race0 ship and buildings
- [x] Build mechanic

## License

Open SkyWar ©2023 by Zetsyog is licensed under Attribution-NonCommercial-ShareAlike 4.0 International. To view a copy of this license, visit http://creativecommons.org/licenses/by-nc-sa/4.0/
