# What the AGPL does not cover

The code of OpenSkyWar is licensed under the GNU Affero General Public License, version 3 or later
([LICENSE](LICENSE)). The files below are **not** covered by it. They come from SkyWar, the original game by
Motion Twin, and they belong to Motion Twin. OpenSkyWar does not grant any license to them. The archive came with
no license, so these files are not open source, and the AGPL gives no right to them.

| Path                                           | What it is                                                                  |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| `archive/`                                     | The original sources: the Flash client, the server pieces, the shared rules |
| `client/public/assets/`                        | The game's pictures, taken from the original SWFs and bitmaps               |
| `client/public/assets/font/original/`          | The fonts embedded in the original SWFs (below)                             |
| `web/public/assets/`, `web/public/favicon.ico` | The original website's pictures and icon                                    |
| `docs/original-client/screenshots/`            | Screenshots of the original client                                          |
| `docs/screenshots/`                            | Screenshots of OpenSkyWar, which show the original's pictures               |

[docs/ASSETS.md](docs/ASSETS.md) traces each picture of `client/public/assets` and `web/public/assets` to its
original.

The fonts in `client/public/assets/font/original/` are the subsets the original embedded in its SWFs, converted to
WOFF2. Each one belongs to its own foundry (Verdana, Georgia, Trebuchet and Arial Black to Microsoft; the others to
their makers), under that foundry's terms.

## Translated texts

The names, descriptions and stories of the buildings, units and technologies (`common/src/i18n/en/game.ts`) are
translations of the original game's texts (`Lang` in `archive/`). The code around them is under the AGPL; the
texts are Motion Twin's writing, in translation.

## Everything else

Everything else in the repository was written for OpenSkyWar and is under the AGPL. That includes the
stylesheets (`client/public/style/`, `web/src/`), the error page (`web/public/error.html`) and the documentation.
To publish a version of OpenSkyWar that is free of the original's files, replace the folders listed above.
