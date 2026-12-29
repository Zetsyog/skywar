# Assets of the client and the website, and where they come from

Every file in `client/public/assets` comes from the original game: the bitmaps of the website
(`archive/web`, `archive/client/jeu/bmp`), or a symbol of the Flash client's SWFs (`archive/client/jeu/swf/gfx.swf`
and `base.swf`). This page says how to find the original of a file, which fonts and text styles the original
used, and the rules the layout follows to sit where the original did.

## Commands

`npm run original-assets -- <command>` (`tools/originalAssets/extract.sh`). The exports go to
`$XDG_CACHE_HOME/openskywar/original-assets` (`~/.cache` by default, or `OPENSKYWAR_ASSETS_CACHE`); nothing is written under `archive/`. The tools (ffdec, fontTools) come
from nixpkgs, as for [the original client](ORIGINAL_CLIENT.md).

| Command   | What it does                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------- |
| `export`  | Decompresses both SWFs and exports their fonts (TTF), bitmaps, shapes and sprites (SVG and PNG)     |
| `compare` | Prints, for each file of `client/public/assets`, whether the client refers to it and its original   |
| `styles`  | Prints the fonts of both SWFs and the text fields of every exported symbol: font, size, colour, box |
| `fonts`   | Converts the embedded fonts to WOFF2 in `client/public/assets/font/original`                        |
| `fight`   | Copies the fight replay's icons, explosion and spell to `client/public/assets/fight`                |
| `clean`   | Deletes the cache                                                                                   |

`compare` matches by md5 first, then by pixels against the PNG exports of the same size. A file put together
from several frames (a strip of frames, or a button state) is named in `MADE_FROM` in
`tools/originalAssets/compare.ts`. The SWF reader in `tools/originalAssets/swf.ts` also gives the display list of
a symbol (positions, scales, colour transforms, masks), which is where the layout's numbers come from.

## Where the files come from

All 408 files trace to an original; all are byte for byte the same, except the files put together from
several frames and `island/ground/grass_0.png`, which
has the same pixels as `base.swf` image 65.

| Folder                 | Files | Origin                                                                                                 |
| ---------------------- | ----: | ------------------------------------------------------------------------------------------------------ |
| `0_play_bg.jpg`        |     1 | `archive/web/www/gfx`                                                                                  |
| `background/`          |     3 | `gfx.swf` bitmaps: the map (`map.png`), the island sky, the race 1 map (`map_race1.png`, not used yet) |
| `building/`            |    88 | `archive`: the building pictures of the website                                                        |
| `fight/`               |    49 | `gfx.swf` `mcIconesBatiments` (buildings, construction, land), `mcExplosion`; `base.swf` `fxSpell`     |
| `font/original/`       |    10 | the fonts embedded in the SWFs, converted by `fonts.py` (below)                                        |
| `island/border/`       |    20 | `gfx.swf`: the island's edges                                                                          |
| `island/buildings/`    |    48 | `gfx.swf`: the buildings drawn on the island                                                           |
| `island/ground/`       |    16 | `gfx.swf` and `base.swf`: the ground tiles                                                             |
| `island/selection.png` |     1 | `base.swf` `mcDalleSelection`: the hovered tile's glowing diamond, 41 frames side by side              |
| `ship/icon/`           |    20 | `archive`: the website's ship icons, the same pictures as `gfx.swf` `mcMapShip`                        |
| `ship/square/`         |    20 | `gfx.swf`: the ship pictures of the build list                                                         |
| `technology/`          |    66 | `archive`: the technology pictures                                                                     |
| `ui/race0/`            |    59 | `archive/client/jeu/bmp` and `gfx.swf`/`base.swf`: frame, tabs, panels, buttons, the map's drag arrow  |
| `ui/chat/`             |     3 | `gfx.swf` `mcAvatarInterface`: frame, frags (27 frames side by side), speech bubble (2 frames)         |
| `ui/settings/`         |     4 | `gfx.swf` `mcParamPanel`: the checkbox's 2 frames, the close button's 2 states (SVG)                   |

Race 1 pictures stay in the tree even where the client does not use them yet (`map_race1.png`), for when race 1
comes. `compare` lists them as not referenced.

The ship icons and `mcMapShip` differ only by anti-aliasing. The fight replay draws them at 100%, 20 px, as the
original did.

## Phone chrome

Derived from the originals, not byte for byte (the only files of `client/public/assets` that are): `ui/race0/phone/`
holds the two repeating strips of the phone's bars, cut out and mirrored so that their ends meet by
`tools/originalAssets/crop.ts`. They stay Motion Twin's and outside the AGPL ([LICENSE-ASSETS.md](../LICENSE-ASSETS.md)).

| File                   | Origin                                                                      | Command                                                           |
| ---------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `bar_bottom.png`       | `ui/race0/border/bot.png`, x 505–695, the plain metal, mirrored             | `crop.ts border/bot.png phone/bar_bottom.png 505 0 190 55 mirror` |
| `bar_top.png`          | `ui/race0/border/top.png`, x 140–290, the plain edge, mirrored              | `crop.ts border/top.png phone/bar_top.png 140 0 150 23 mirror`    |
| `counter_material.png` | `ui/race0/border/bot.png`, x 190–330, y 19–53: the material counter's plate | `crop.ts border/bot.png phone/counter_material.png 190 19 140 34` |
| `counter_ether.png`    | `ui/race0/border/bot.png`, x 340–480, y 19–53: the ether counter's plate    | `crop.ts border/bot.png phone/counter_ether.png 340 19 140 34`    |

The board handles use `ui/race0/panel/yellow_button.png` itself, as a `border-image`.

## Fonts

The original embedded subsets of its fonts in the SWFs. The client serves them as WOFF2 under a name of their own
(`"SW Verdana"` and so on), so that an installed font of the same name cannot take their place, and falls back
on the system fonts for missing glyphs.

| File                        | SWF font                    | Glyphs        | CSS                             |
| --------------------------- | --------------------------- | ------------- | ------------------------------- |
| `verdana.woff2`             | `gfx.swf` 1045, Verdana     | 820, Latin    | `--font-ui`                     |
| `verdana-bold.woff2`        | `gfx.swf` 144, Verdana bold | 820, Latin    | `--font-ui`, bold               |
| `georgia-bold.woff2`        | `gfx.swf` 523, Georgia bold | capitals      | `--font-title`                  |
| `trebuchet-bold.woff2`      | `gfx.swf` 440, Trebuchet MS | digits        | `--font-digits`                 |
| `arial-black.woff2`         | `gfx.swf` 412, Arial Black  | digits        | `--font-life`                   |
| `lithograph-bold.woff2`     | `gfx.swf` 9                 | digits        | race 1 panels, not used yet     |
| `sinking-ship-bold.woff2`   | `gfx.swf` 14                | capitals      | race 1 panels, not used yet     |
| `arcade-classic.woff2`      | `gfx.swf` 128               | small letters | `mcScrollText`, `--font-scroll` |
| `chopin-script.woff2`       | `base.swf` 29               |               | `mcIslandTitle`, not used yet   |
| `prestige-elite-bold.woff2` | `base.swf` 189              |               | `mcPanelTitle`, not used yet    |

`gfx.swf` fonts 48 and 280 are Verdana bold and regular with 54 000 glyphs (2.5 MB each). Their glyphs are only
used by "device font" fields, which Flash drew with the system's Verdana; the client draws those with
`--font-ui` too. A field's font id still says whether it is bold: 48 is.

## Text styles

From the SWFs' text fields (`styles`) and the Haxe code that fills them. The code wins when it sets its own
style, for example `<b>` around the map's island names (`Map.hx`).

| Client element                       | Original                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| island title (`.isle-title`)         | `mcPanel`: Georgia bold 18 #000020                                                        |
| top counters (`.resource-indicator`) | `mcDigit`: Trebuchet bold 14 #3d3827                                                      |
| units (`#units-indicator`)           | `panelUnits`: Verdana bold 10 #d0d091                                                     |
| costs (`.construction-order .cost`)  | `mcCapsule`: Trebuchet bold 10 #37392d                                                    |
| ship life (`.life-bar-text`)         | `slotShip`: Arial Black 9 #fff                                                            |
| building panel                       | `mcPanelText`: Verdana 10 #898d6b; title `<font size=20><b>` (`Building.hx`)              |
| fleet targets title                  | `mcPanel` "Cibles": Verdana bold 14 #212322                                               |
| fleet time                           | `mcPanel`: Verdana bold 10 #aaa56b                                                        |
| yellow buttons (`.panel-btn`)        | `mcYellowButton`: Verdana bold 10 #000                                                    |
| war cards                            | `slotAttack`: title Verdana bold 10 in the player's colour, text 10 #fff, date 10 #acae95 |
| map names, travel time               | `mcIsleName`: Verdana bold 10 #ff9900; `mcTimeTravel`: Verdana bold 10                    |
| hint (`#hint`)                       | `mcHint`: Verdana 10 #494136; titles `<b><font size=14>` (`Cs.hx`, `Tec.hx`)              |
| message box                          | `mcMsgBox`, `mcMsgBut`: Verdana bold 10, title #7e5500, text #ffaa00                      |
| settings                             | `mcParamPanel`: titles Verdana bold 12, lines Verdana bold 10, #ffaa00                    |
| chat                                 | `mcChatField`: Verdana 10 #8fc083; names `mcAvatarCadre`: Verdana bold 10                 |

## Layout rules

The positions are those of the original: the `_x`/`_y` the Haxe code sets (`Inter.hx`, `inter/Board.hx`,
`inter/pan/*.hx`, `inter/mod/*.hx`), and the display lists of the symbols. The CSS comments name the symbol or
the function each number comes from. Flash rules that matter when moving them to CSS:

- A text field draws its glyphs 2 px inside its box, on every side. The CSS places the glyphs, so it adds those
  2 px to the field's position, and wraps text 4 px narrower than the field.
- A line is the font's ascent and descent plus the field's leading, usually 2 px: 14.15 px for Verdana 10,
  19 px for 14 px titles. The glyphs sit at the top of the line and the leading under it. CSS splits the leading
  above and under the glyphs, so a multiline block starts 1 px higher and ends 1 px lower. A single line uses
  `line-height: normal`, which is the font's height, since the WOFF2 files carry the original metrics.
- Flash draws bitmaps at whole pixels (0.5 goes up) but vector shapes at any position: an SVG export keeps its
  half pixels.
- `Col.setColor(mc, c)` adds c − 255 to each channel; on white, that is a multiply tint. `setPercentColor(mc, p, c)`
  mixes p% of c in.
- Buttons made by `Trick.makeButton` have the frames out, over, pressed. Clips with `onPress` show the hand.
- `blendMode = "overlay"` becomes `mix-blend-mode: overlay` (the chat's lines and frames).

## Known differences

- The reference screenshots in `docs/original-client/screenshots` come from Ruffle. Ruffle draws device fonts
  without bold or italic, with lines taller than Flash, and ignores overlay blending and knockout glows. They
  give positions, not text styles. Where they disagree with the SWF, the client follows the SWF: the chat's
  lines, for example, are fainter than in the screenshots because they are blended in overlay.
- The building picture's orange arch (depth 20 of the panel) would hide the picture; the client keeps the
  picture visible under it.
- The fight replay does not blend the island's tiles in overlay, as the screenshots show them.
- The research presets' knockout glow is not drawn.
- Not in the original: the attack report (its cards had no details), the fight replay's controls, and the
  settings' last line (how to open the panel, and the button to leave the game). They use the original's styles:
  the war cards, `mcMsgBut`, the yellow panel button.

## The website

`web/public/assets` holds the images of the original website the new one is drawn with, copied byte for byte
from `archive/web/www/gfx`. The layout in `web/src/site.css` sits the page in them as the original did.

| File                                                                           | Original                                     | Used for                                                                                                                                                    |
| ------------------------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `favicon.ico` (in `web/public`)                                                | the original site's icon                     | The tab icon of the site, and of the game served beside it                                                                                                  |
| `intro.jpg`                                                                    | `gfx/intro.jpg`                              | The landing: the picture and its frame                                                                                                                      |
| `banner1.jpg` to `banner4.jpg`                                                 | `gfx/banner1.jpg` to `4`                     | The header of a visitor, one picked at random per visit                                                                                                     |
| `bg_menu_visitor.jpg`                                                          | `gfx/bg_menu_visitor.jpg`                    | The menu bar of a visitor                                                                                                                                   |
| `head_bg.jpg`                                                                  | `gfx/head_bg.jpg`                            | The header of a player: menu bar, credit counter, round buttons, name bar. Its bottom 51 px are also the title bar of a visitor's page                      |
| `tile_bg.jpg`                                                                  | `gfx/tile_bg.jpg`                            | The riveted sides of the content, repeated down                                                                                                             |
| `foot_bg.jpg`                                                                  | `gfx/foot_bg.jpg`                            | The footer                                                                                                                                                  |
| `bonom.gif`, `lock.gif`                                                        | `gfx/smiley/bonom.gif`, `gfx/icons/lock.gif` | The pictures at the left of the name and password fields                                                                                                    |
| `mailblink.gif`                                                                | `gfx/mailblink.gif`                          | The mail button while a mail is unread                                                                                                                      |
| `perso_header.png`                                                             | `gfx/home/perso_header.png`                  | The top of a box, under its title                                                                                                                           |
| `jeu_tile.png`                                                                 | `gfx/home/jeu_tile.png`                      | The middle of a box, repeated down                                                                                                                          |
| `jeu_footer.png`                                                               | `gfx/home/jeu_footer.png`                    | The bottom of a box                                                                                                                                         |
| `perso_header_profile.png`                                                     | `gfx/perso_header.png`                       | The top of the profile's box, with its three round buttons: add contact, private message, invite                                                            |
| `perso_{addcontact,pm,invite}_{o,a}.png`                                       | `gfx/`                                       | Those buttons hovered and pressed; not used until contacts, private messages and invites exist                                                              |
| `perso_histo_{i,o,a}.png`                                                      | `gfx/`                                       | The button of a history row to the game's results: idle, hovered, pressed                                                                                   |
| `jeu_noselect.png`, `jeu_race0{1,2}select.jpg`                                 | `gfx/home/`                                  | The game browser of the home page: the three grey portraits, the chosen race in colour; the open games and the new game below, in a box's middle and bottom |
| `podium.jpg`                                                                   | `gfx/podium.jpg`                             | The podium of the results page                                                                                                                              |
| `class_tableau_{haut,tile2,tile1,bas}.jpg`                                     | `gfx/`                                       | The ranking table of the results page: its top, the band of the column names, a row per player, its bottom                                                  |
| `art/win01.jpg`, `art/loose01.jpg`                                             | `gfx/art/`                                   | The picture of a game won or lost, in its mail and on its results                                                                                           |
| `icons/{home,back,next,end}_{off,over,no}.gif`                                 | `gfx/icons/`                                 | The pager's arrows to the first, previous, next and last page: normal, hovered, greyed                                                                      |
| `icons/mailon.gif`, `icons/mailoff.gif`                                        | `gfx/icons/`                                 | The envelope of a mail in the list, unread and read                                                                                                         |
| `icons/retour.png`, `icons/delete.gif`                                         | `gfx/icons/`                                 | A mail's back link and delete button                                                                                                                        |
| `icons/bt_{valider,continuer,newgame,annuler,abandonner}_{norm,clic,gris}.png` | `gfx/icons/`                                 | The round buttons: confirm a form (and join a game), back to the game, start a new one, cancel a game, leave it; normal, pressed, greyed                    |
| `or_`, `argent_`, `bronze_`, `defaite_assaut.png`                              | `gfx/`                                       | The rank of each player in the results and the history                                                                                                      |
| `error_top.png`, `error_tile.png`, `error_bottom.png`                          | `gfx/`                                       | The panel of the error pages                                                                                                                                |
| `confirm.png`                                                                  | `gfx/confirm.png`                            | The panel of a confirmation                                                                                                                                 |
| `screens/`                                                                     | `gfx/screens/`                               | The screenshots of the presentation and their thumbnails                                                                                                    |
| `backgrounds/`                                                                 | `gfx/backgrounds/`                           | The wallpaper of the bonus page, in five sizes                                                                                                              |

## Every file

The output of `npm run original-assets -- compare` when this page was written. Second column: whether the client
refers to the file, by its path (`yes`) or through a path it builds (`template`).

<details>
<summary>408 files</summary>

```
0_play_bg.jpg                                    yes       archive/web/www/gfx/0_play_bg.jpg (same bytes)
background/island.jpg                            yes       gfx/images/108.jpg (same bytes)
background/map.png                               yes       gfx/images/242.png (same bytes)
background/map_race1.png                         no        gfx/images/217.png (same bytes)
building/archimortar.png                         template  archive/web/www/gfx/buildings/archimortar.png (same bytes)
building/architect.png                           template  archive/web/www/gfx/buildings/architect.png (same bytes)
building/barracks.png                            template  archive/web/www/gfx/buildings/barracks.png (same bytes)
building/bunker.png                              template  archive/web/www/gfx/buildings/bunker.png (same bytes)
building/canon.png                               template  archive/web/www/gfx/buildings/canon.png (same bytes)
building/cauldron.png                            template  archive/web/www/gfx/buildings/cauldron.png (same bytes)
building/corn.png                                template  archive/web/www/gfx/buildings/corn.png (same bytes)
building/dojo.png                                template  archive/web/www/gfx/buildings/dojo.png (same bytes)
building/factory.png                             template  archive/web/www/gfx/buildings/factory.png (same bytes)
building/farm.png                                template  archive/web/www/gfx/buildings/farm.png (same bytes)
building/field.png                               template  archive/web/www/gfx/buildings/field.png (same bytes)
building/fire_station.png                        template  archive/web/www/gfx/buildings/fire_station.png (same bytes)
building/flowers.png                             template  archive/web/www/gfx/buildings/flowers.png (same bytes)
building/forest.png                              template  archive/web/www/gfx/buildings/forest.png (same bytes)
building/fort.png                                template  archive/web/www/gfx/buildings/fort.png (same bytes)
building/foundry.png                             template  archive/web/www/gfx/buildings/foundry.png (same bytes)
building/fountain.png                            template  archive/web/www/gfx/buildings/fountain.png (same bytes)
building/gardener.png                            template  archive/web/www/gfx/buildings/gardener.png (same bytes)
building/golem.png                               template  archive/web/www/gfx/buildings/golem.png (same bytes)
building/golem_launcher.png                      template  archive/web/www/gfx/buildings/golem_launcher.png (same bytes)
building/hot_spring.png                          template  archive/web/www/gfx/buildings/hot_spring.png (same bytes)
building/hut.png                                 template  archive/web/www/gfx/buildings/hut.png (same bytes)
building/img0.jpg                                template  archive/web/www/gfx/buildings/img0.jpg (same bytes)
building/img1.jpg                                template  archive/web/www/gfx/buildings/img1.jpg (same bytes)
building/img10.jpg                               template  archive/web/www/gfx/buildings/img10.jpg (same bytes)
building/img11.jpg                               template  archive/web/www/gfx/buildings/img11.jpg (same bytes)
building/img12.jpg                               template  archive/web/www/gfx/buildings/img12.jpg (same bytes)
building/img13.jpg                               template  archive/web/www/gfx/buildings/img13.jpg (same bytes)
building/img14.jpg                               template  archive/web/www/gfx/buildings/img14.jpg (same bytes)
building/img15.jpg                               template  archive/web/www/gfx/buildings/img15.jpg (same bytes)
building/img16.jpg                               template  archive/web/www/gfx/buildings/img16.jpg (same bytes)
building/img17.jpg                               template  archive/web/www/gfx/buildings/img17.jpg (same bytes)
building/img18.jpg                               template  archive/web/www/gfx/buildings/img18.jpg (same bytes)
building/img19.jpg                               template  archive/web/www/gfx/buildings/img19.jpg (same bytes)
building/img2.jpg                                template  archive/web/www/gfx/buildings/img2.jpg (same bytes)
building/img20.jpg                               template  archive/web/www/gfx/buildings/img20.jpg (same bytes)
building/img21.jpg                               template  archive/web/www/gfx/buildings/img21.jpg (same bytes)
building/img22.jpg                               template  archive/web/www/gfx/buildings/img22.jpg (same bytes)
building/img23.jpg                               template  archive/web/www/gfx/buildings/img23.jpg (same bytes)
building/img24.jpg                               template  archive/web/www/gfx/buildings/img24.jpg (same bytes)
building/img25.jpg                               template  archive/web/www/gfx/buildings/img25.jpg (same bytes)
building/img26.jpg                               template  archive/web/www/gfx/buildings/img26.jpg (same bytes)
building/img27.jpg                               template  archive/web/www/gfx/buildings/img27.jpg (same bytes)
building/img28.jpg                               template  archive/web/www/gfx/buildings/img28.jpg (same bytes)
building/img29.jpg                               template  archive/web/www/gfx/buildings/img29.jpg (same bytes)
building/img3.jpg                                template  archive/web/www/gfx/buildings/img3.jpg (same bytes)
building/img30.jpg                               template  archive/web/www/gfx/buildings/img30.jpg (same bytes)
building/img31.jpg                               template  archive/web/www/gfx/buildings/img31.jpg (same bytes)
building/img32.jpg                               template  archive/web/www/gfx/buildings/img32.jpg (same bytes)
building/img33.jpg                               template  archive/web/www/gfx/buildings/img33.jpg (same bytes)
building/img34.jpg                               template  archive/web/www/gfx/buildings/img34.jpg (same bytes)
building/img35.jpg                               template  archive/web/www/gfx/buildings/img35.jpg (same bytes)
building/img36.jpg                               template  archive/web/www/gfx/buildings/img36.jpg (same bytes)
building/img37.jpg                               template  archive/web/www/gfx/buildings/img37.jpg (same bytes)
building/img38.jpg                               template  archive/web/www/gfx/buildings/img38.jpg (same bytes)
building/img39.jpg                               template  archive/web/www/gfx/buildings/img39.jpg (same bytes)
building/img4.jpg                                template  archive/web/www/gfx/buildings/img4.jpg (same bytes)
building/img40.jpg                               template  archive/web/www/gfx/buildings/img40.jpg (same bytes)
building/img41.jpg                               template  archive/web/www/gfx/buildings/img41.jpg (same bytes)
building/img42.jpg                               template  archive/web/www/gfx/buildings/img42.jpg (same bytes)
building/img43.jpg                               template  archive/web/www/gfx/buildings/img43.jpg (same bytes)
building/img5.jpg                                template  archive/web/www/gfx/buildings/img5.jpg (same bytes)
building/img6.jpg                                template  archive/web/www/gfx/buildings/img6.jpg (same bytes)
building/img7.jpg                                template  archive/web/www/gfx/buildings/img7.jpg (same bytes)
building/img8.jpg                                template  archive/web/www/gfx/buildings/img8.jpg (same bytes)
building/img9.jpg                                template  archive/web/www/gfx/buildings/img9.jpg (same bytes)
building/laboratory.png                          template  archive/web/www/gfx/buildings/laboratory.png (same bytes)
building/magic_tree.png                          template  archive/web/www/gfx/buildings/magic_tree.png (same bytes)
building/menhir.png                              template  archive/web/www/gfx/buildings/menhir.png (same bytes)
building/mine.png                                template  archive/web/www/gfx/buildings/mine.png (same bytes)
building/orb.png                                 template  archive/web/www/gfx/buildings/orb.png (same bytes)
building/pump.png                                template  archive/web/www/gfx/buildings/pump.png (same bytes)
building/purification_tank.png                   template  archive/web/www/gfx/buildings/purification_tank.png (same bytes)
building/quarry.png                              template  archive/web/www/gfx/buildings/quarry.png (same bytes)
building/school.png                              template  archive/web/www/gfx/buildings/school.png (same bytes)
building/sculptor.png                            template  archive/web/www/gfx/buildings/sculptor.png (same bytes)
building/shrine.png                              template  archive/web/www/gfx/buildings/shrine.png (same bytes)
building/source.png                              template  archive/web/www/gfx/buildings/source.png (same bytes)
building/sprayer.png                             template  archive/web/www/gfx/buildings/sprayer.png (same bytes)
building/stone_forge.png                         template  archive/web/www/gfx/buildings/stone_forge.png (same bytes)
building/temple.png                              template  archive/web/www/gfx/buildings/temple.png (same bytes)
building/townhall.png                            template  archive/web/www/gfx/buildings/townhall.png (same bytes)
building/university.png                          template  archive/web/www/gfx/buildings/university.png (same bytes)
building/watch_tower.png                         template  archive/web/www/gfx/buildings/watch_tower.png (same bytes)
building/weaver.png                              template  archive/web/www/gfx/buildings/weaver.png (same bytes)
building/windmill.png                            template  archive/web/www/gfx/buildings/windmill.png (same bytes)
building/workshop.png                            template  archive/web/www/gfx/buildings/workshop.png (same bytes)
building/yeller.png                              template  archive/web/www/gfx/buildings/yeller.png (same bytes)
fight/building/archimortar.png                   template  gfx/images/613.png (same bytes)
fight/building/architect.png                     template  gfx/images/619.png (same bytes)
fight/building/barracks.png                      template  gfx/images/591.png (same bytes)
fight/building/bunker.png                        template  gfx/images/617.png (same bytes)
fight/building/canon.png                         template  gfx/images/605.png (same bytes)
fight/building/cauldron.png                      template  gfx/images/647.png (same bytes)
fight/building/corn.png                          template  gfx/images/627.png (same bytes)
fight/building/dojo.png                          template  gfx/images/639.png (same bytes)
fight/building/factory.png                       template  gfx/images/609.png (same bytes)
fight/building/farm.png                          template  gfx/images/601.png (same bytes)
fight/building/field.png                         template  gfx/images/583.png (same bytes)
fight/building/fire_station.png                  template  gfx/images/607.png (same bytes)
fight/building/flowers.png                       template  gfx/images/653.png (same bytes)
fight/building/forest.png                        template  gfx/images/643.png (same bytes)
fight/building/fort.png                          template  gfx/images/621.png (same bytes)
fight/building/foundry.png                       template  gfx/images/615.png (same bytes)
fight/building/fountain.png                      template  gfx/images/625.png (same bytes)
fight/building/gardener.png                      template  gfx/images/635.png (same bytes)
fight/building/golem.png                         template  gfx/images/641.png (same bytes)
fight/building/golem_launcher.png                template  gfx/images/665.png (same bytes)
fight/building/hot_spring.png                    template  gfx/images/637.png (same bytes)
fight/building/hut.png                           template  gfx/images/631.png (same bytes)
fight/building/laboratory.png                    template  gfx/images/599.png (same bytes)
fight/building/magic_tree.png                    template  gfx/images/663.png (same bytes)
fight/building/menhir.png                        template  gfx/images/629.png (same bytes)
fight/building/mine.png                          template  gfx/images/645.png (same bytes)
fight/building/orb.png                           template  gfx/images/657.png (same bytes)
fight/building/pump.png                          template  gfx/images/589.png (same bytes)
fight/building/purification_tank.png             template  gfx/images/655.png (same bytes)
fight/building/quarry.png                        template  gfx/images/581.png (same bytes)
fight/building/school.png                        template  gfx/images/595.png (same bytes)
fight/building/sculptor.png                      template  gfx/images/633.png (same bytes)
fight/building/shrine.png                        template  gfx/images/651.png (same bytes)
fight/building/source.png                        template  gfx/images/661.png (same bytes)
fight/building/sprayer.png                       template  gfx/images/659.png (same bytes)
fight/building/stone_forge.png                   template  gfx/images/649.png (same bytes)
fight/building/temple.png                        template  gfx/images/623.png (same bytes)
fight/building/townhall.png                      template  gfx/images/579.png (same bytes)
fight/building/university.png                    template  gfx/images/597.png (same bytes)
fight/building/watch_tower.png                   template  gfx/images/593.png (same bytes)
fight/building/weaver.png                        template  gfx/images/585.png (same bytes)
fight/building/windmill.png                      template  gfx/images/603.png (same bytes)
fight/building/workshop.png                      template  gfx/images/587.png (same bytes)
fight/building/yeller.png                        template  gfx/images/611.png (same bytes)
fight/construction.png                           yes       gfx/shapes/574.png (same bytes)
fight/construction_big.png                       yes       gfx/shapes/576.png (same bytes)
fight/explosion.png                              yes       gfx/sprites/DefineSprite_103 (mcExplosion), frames 1 to 19 side by side
fight/land.png                                   yes       gfx/images/573.png (same bytes)
fight/spell.png                                  yes       base/sprites/DefineSprite_79_fxSpell/1.png (same bytes)
font/original/arcade-classic.woff2               yes       a font of the SWFs, converted by fonts.py
font/original/arial-black.woff2                  yes       a font of the SWFs, converted by fonts.py
font/original/chopin-script.woff2                yes       a font of the SWFs, converted by fonts.py
font/original/georgia-bold.woff2                 yes       a font of the SWFs, converted by fonts.py
font/original/lithograph-bold.woff2              yes       a font of the SWFs, converted by fonts.py
font/original/prestige-elite-bold.woff2          yes       a font of the SWFs, converted by fonts.py
font/original/sinking-ship-bold.woff2            yes       a font of the SWFs, converted by fonts.py
font/original/trebuchet-bold.woff2               yes       a font of the SWFs, converted by fonts.py
font/original/verdana-bold.woff2                 yes       a font of the SWFs, converted by fonts.py
font/original/verdana.woff2                      yes       a font of the SWFs, converted by fonts.py
island/border/1001.png                           template  gfx/images/1001.png (same bytes)
island/border/1003.png                           template  gfx/images/1003.png (same bytes)
island/border/1005.png                           template  gfx/images/1005.png (same bytes)
island/border/1008.png                           template  gfx/images/1008.png (same bytes)
island/border/1010.png                           template  gfx/images/1010.png (same bytes)
island/border/1012.png                           template  gfx/images/1012.png (same bytes)
island/border/1015.png                           template  gfx/images/1015.png (same bytes)
island/border/1017.png                           template  gfx/images/1017.png (same bytes)
island/border/1019.png                           template  gfx/images/1019.png (same bytes)
island/border/1021.png                           template  gfx/images/1021.png (same bytes)
island/border/1023.png                           template  gfx/images/1023.png (same bytes)
island/border/1025.png                           template  gfx/images/1025.png (same bytes)
island/border/1027.png                           template  gfx/images/1027.png (same bytes)
island/border/1029.png                           template  gfx/images/1029.png (same bytes)
island/border/1031.png                           template  gfx/images/1031.png (same bytes)
island/border/1033.png                           template  gfx/images/1033.png (same bytes)
island/border/1035.png                           template  gfx/images/1035.png (same bytes)
island/border/994.png                            template  gfx/images/994.png (same bytes)
island/border/996.png                            template  gfx/images/996.png (same bytes)
island/border/998.png                            template  gfx/images/998.png (same bytes)
island/buildings/archimortar.png                 template  gfx/images/902.png (same bytes)
island/buildings/architect.png                   template  gfx/images/908.png (same bytes)
island/buildings/barracks.png                    template  gfx/images/880.png (same bytes)
island/buildings/bunker.png                      template  gfx/images/906.png (same bytes)
island/buildings/canon.png                       template  gfx/images/894.png (same bytes)
island/buildings/cauldron.png                    template  gfx/images/936.png (same bytes)
island/buildings/corn.png                        template  gfx/images/916.png (same bytes)
island/buildings/dojo.png                        template  gfx/images/928.png (same bytes)
island/buildings/factory.png                     template  gfx/images/898.png (same bytes)
island/buildings/farm.png                        template  gfx/images/890.png (same bytes)
island/buildings/field.png                       template  gfx/images/872.png (same bytes)
island/buildings/fire_station.png                template  gfx/images/896.png (same bytes)
island/buildings/flowers.png                     template  gfx/images/942.png (same bytes)
island/buildings/forest.png                      template  gfx/images/932.png (same bytes)
island/buildings/fort.png                        template  gfx/images/910.png (same bytes)
island/buildings/foundry.png                     template  gfx/images/904.png (same bytes)
island/buildings/fountain.png                    template  gfx/images/914.png (same bytes)
island/buildings/gardener.png                    template  gfx/images/924.png (same bytes)
island/buildings/golem.png                       template  gfx/images/930.png (same bytes)
island/buildings/golem_launcher.png              template  gfx/images/954.png (same bytes)
island/buildings/hot_spring.png                  template  gfx/images/926.png (same bytes)
island/buildings/hut.png                         template  gfx/images/920.png (same bytes)
island/buildings/laboratory.png                  template  gfx/images/888.png (same bytes)
island/buildings/magic_tree.png                  template  gfx/images/952.png (same bytes)
island/buildings/menhir.png                      template  gfx/images/918.png (same bytes)
island/buildings/mine.png                        template  gfx/images/934.png (same bytes)
island/buildings/orb.png                         template  gfx/images/946.png (same bytes)
island/buildings/planned_1x1.png                 template  gfx/images/863.png (same bytes)
island/buildings/planned_2x2.png                 template  gfx/images/865.png (same bytes)
island/buildings/progress_1x1.png                template  gfx/images/859.png (same bytes)
island/buildings/progress_2x2.png                template  gfx/images/861.png (same bytes)
island/buildings/pump.png                        template  gfx/images/878.png (same bytes)
island/buildings/purification_tank.png           template  gfx/images/944.png (same bytes)
island/buildings/quarry.png                      template  gfx/images/870.png (same bytes)
island/buildings/school.png                      template  gfx/images/884.png (same bytes)
island/buildings/sculptor.png                    template  gfx/images/922.png (same bytes)
island/buildings/shrine.png                      template  gfx/images/940.png (same bytes)
island/buildings/source.png                      template  gfx/images/950.png (same bytes)
island/buildings/sprayer.png                     template  gfx/images/948.png (same bytes)
island/buildings/stone_forge.png                 template  gfx/images/938.png (same bytes)
island/buildings/temple.png                      template  gfx/images/912.png (same bytes)
island/buildings/townhall.png                    template  gfx/images/868.png (same bytes)
island/buildings/university.png                  template  gfx/images/886.png (same bytes)
island/buildings/watch_tower.png                 template  gfx/images/882.png (same bytes)
island/buildings/weaver.png                      template  gfx/images/874.png (same bytes)
island/buildings/windmill.png                    template  gfx/images/892.png (same bytes)
island/buildings/workshop.png                    template  gfx/images/876.png (same bytes)
island/buildings/yeller.png                      template  gfx/images/900.png (same bytes)
island/ground/ether_0.png                        template  gfx/images/986.png (same bytes)
island/ground/ether_1.png                        template  gfx/images/988.png (same bytes)
island/ground/ether_2.png                        template  gfx/images/990.png (same bytes)
island/ground/grass_0.png                        yes       base/images/65.png (same pixels)
island/ground/grass_1.png                        template  gfx/images/969.png (same bytes)
island/ground/grass_2.png                        template  gfx/images/971.png (same bytes)
island/ground/grass_3.png                        template  gfx/images/973.png (same bytes)
island/ground/grass_4.png                        template  gfx/images/975.png (same bytes)
island/ground/grass_5.png                        template  gfx/images/977.png (same bytes)
island/ground/grass_6.png                        template  gfx/images/979.png (same bytes)
island/ground/grass_7.png                        template  gfx/images/981.png (same bytes)
island/ground/grass_8.png                        template  gfx/images/983.png (same bytes)
island/ground/rock_0.png                         template  gfx/images/957.png (same bytes)
island/ground/rock_1.png                         template  gfx/images/959.png (same bytes)
island/ground/rock_2.png                         template  gfx/images/961.png (same bytes)
island/ground/rock_3.png                         template  gfx/images/963.png (same bytes)
island/selection.png                             yes       base/sprites/DefineSprite_177 (mcDalleSelection), frames 1 to 41 side by side
ship/icon/ic_apicopter.png                       template  archive/web/www/gfx/ships/ic_apicopter.png (same bytes)
ship/icon/ic_atlas.png                           template  archive/web/www/gfx/ships/ic_atlas.png (same bytes)
ship/icon/ic_balloon.png                         template  archive/web/www/gfx/ships/ic_balloon.png (same bytes)
ship/icon/ic_bomber.png                          template  archive/web/www/gfx/ships/ic_bomber.png (same bytes)
ship/icon/ic_condor.png                          template  archive/web/www/gfx/ships/ic_condor.png (same bytes)
ship/icon/ic_dragon.png                          template  archive/web/www/gfx/ships/ic_dragon.png (same bytes)
ship/icon/ic_drakkar.png                         template  archive/web/www/gfx/ships/ic_drakkar.png (same bytes)
ship/icon/ic_fish.png                            template  archive/web/www/gfx/ships/ic_fish.png (same bytes)
ship/icon/ic_gaia.png                            template  archive/web/www/gfx/ships/ic_gaia.png (same bytes)
ship/icon/ic_ghost.png                           template  archive/web/www/gfx/ships/ic_ghost.png (same bytes)
ship/icon/ic_giant_turtle.png                    template  archive/web/www/gfx/ships/ic_giant_turtle.png (same bytes)
ship/icon/ic_goliath.png                         template  archive/web/www/gfx/ships/ic_goliath.png (same bytes)
ship/icon/ic_harpie.png                          template  archive/web/www/gfx/ships/ic_harpie.png (same bytes)
ship/icon/ic_hippocamp.png                       template  archive/web/www/gfx/ships/ic_hippocamp.png (same bytes)
ship/icon/ic_hoplite.png                         template  archive/web/www/gfx/ships/ic_hoplite.png (same bytes)
ship/icon/ic_mire.png                            template  archive/web/www/gfx/ships/ic_mire.png (same bytes)
ship/icon/ic_skywalker.png                       template  archive/web/www/gfx/ships/ic_skywalker.png (same bytes)
ship/icon/ic_snail.png                           template  archive/web/www/gfx/ships/ic_snail.png (same bytes)
ship/icon/ic_squid.png                           template  archive/web/www/gfx/ships/ic_squid.png (same bytes)
ship/icon/ic_turtle.png                          template  archive/web/www/gfx/ships/ic_turtle.png (same bytes)
ship/square/apicopter.png                        template  gfx/images/348.png (same bytes)
ship/square/atlas.png                            template  gfx/images/363.png (same bytes)
ship/square/balloon.png                          template  gfx/images/376.png (same bytes)
ship/square/bomber.png                           template  gfx/images/378.png (same bytes)
ship/square/condor.png                           template  gfx/images/360.png (same bytes)
ship/square/dragon.png                           template  gfx/images/402.png (same bytes)
ship/square/drakkar.png                          template  gfx/images/351.png (same bytes)
ship/square/fish.png                             template  gfx/images/390.png (same bytes)
ship/square/gaia.png                             template  gfx/images/386.png (same bytes)
ship/square/ghost.png                            template  gfx/images/384.png (same bytes)
ship/square/giant_turtle.png                     template  gfx/images/398.png (same bytes)
ship/square/goliath.png                          template  gfx/images/404.png (same bytes)
ship/square/harpie.png                           template  gfx/images/354.png (same bytes)
ship/square/hippocamp.png                        template  gfx/images/394.png (same bytes)
ship/square/hoplite.png                          template  gfx/images/392.png (same bytes)
ship/square/mire.png                             template  gfx/images/357.png (same bytes)
ship/square/skywalker.png                        template  gfx/images/406.png (same bytes)
ship/square/snail.png                            template  gfx/images/396.png (same bytes)
ship/square/squid.png                            template  gfx/images/400.png (same bytes)
ship/square/turtle.png                           template  gfx/images/388.png (same bytes)
technology/aciether.jpg                          template  archive/web/www/gfx/technos/aciether.jpg (same bytes)
technology/adv_sculptor.jpg                      template  archive/web/www/gfx/technos/adv_sculptor.jpg (same bytes)
technology/arcadie_flame.jpg                     template  archive/web/www/gfx/technos/arcadie_flame.jpg (same bytes)
technology/astronomy.jpg                         template  archive/web/www/gfx/technos/astronomy.jpg (same bytes)
technology/bombing_tactic.jpg                    template  archive/web/www/gfx/technos/bombing_tactic.jpg (same bytes)
technology/breeding.jpg                          template  archive/web/www/gfx/technos/breeding.jpg (same bytes)
technology/canon_powder.jpg                      template  archive/web/www/gfx/technos/canon_powder.jpg (same bytes)
technology/communication.jpg                     template  archive/web/www/gfx/technos/communication.jpg (same bytes)
technology/conclave_aid.jpg                      template  archive/web/www/gfx/technos/conclave_aid.jpg (same bytes)
technology/cubic_fusion.jpg                      template  archive/web/www/gfx/technos/cubic_fusion.jpg (same bytes)
technology/dangren_heritage.jpg                  template  archive/web/www/gfx/technos/dangren_heritage.jpg (same bytes)
technology/disabled.png                          yes       archive/web/www/gfx/technos/disabled.png (same bytes)
technology/divine_harpoon.jpg                    template  archive/web/www/gfx/technos/divine_harpoon.jpg (same bytes)
technology/dragonfly_trowel.jpg                  template  archive/web/www/gfx/technos/dragonfly_trowel.jpg (same bytes)
technology/dryad.jpg                             template  archive/web/www/gfx/technos/dryad.jpg (same bytes)
technology/escort.jpg                            template  archive/web/www/gfx/technos/escort.jpg (same bytes)
technology/etheral_fist.jpg                      template  archive/web/www/gfx/technos/etheral_fist.jpg (same bytes)
technology/etheral_gate.jpg                      template  archive/web/www/gfx/technos/etheral_gate.jpg (same bytes)
technology/etheral_propulsion.jpg                template  archive/web/www/gfx/technos/etheral_propulsion.jpg (same bytes)
technology/etheroduc.jpg                         template  archive/web/www/gfx/technos/etheroduc.jpg (same bytes)
technology/etheruption.jpg                       template  archive/web/www/gfx/technos/etheruption.jpg (same bytes)
technology/fertilizer.jpg                        template  archive/web/www/gfx/technos/fertilizer.jpg (same bytes)
technology/fire_breath.jpg                       template  archive/web/www/gfx/technos/fire_breath.jpg (same bytes)
technology/flexible_cuirass.jpg                  template  archive/web/www/gfx/technos/flexible_cuirass.jpg (same bytes)
technology/flexible_piston.jpg                   template  archive/web/www/gfx/technos/flexible_piston.jpg (same bytes)
technology/fortified_cloth.jpg                   template  archive/web/www/gfx/technos/fortified_cloth.jpg (same bytes)
technology/fossil_seed.jpg                       template  archive/web/www/gfx/technos/fossil_seed.jpg (same bytes)
technology/geology.jpg                           template  archive/web/www/gfx/technos/geology.jpg (same bytes)
technology/golemissary.jpg                       template  archive/web/www/gfx/technos/golemissary.jpg (same bytes)
technology/granit_skin.jpg                       template  archive/web/www/gfx/technos/granit_skin.jpg (same bytes)
technology/graveyard.jpg                         template  archive/web/www/gfx/technos/graveyard.jpg (same bytes)
technology/hare_potion.jpg                       template  archive/web/www/gfx/technos/hare_potion.jpg (same bytes)
technology/helice.jpg                            template  archive/web/www/gfx/technos/helice.jpg (same bytes)
technology/horn_of_plenty.jpg                    template  archive/web/www/gfx/technos/horn_of_plenty.jpg (same bytes)
technology/invasion.jpg                          template  archive/web/www/gfx/technos/invasion.jpg (same bytes)
technology/laser_firefly.jpg                     template  archive/web/www/gfx/technos/laser_firefly.jpg (same bytes)
technology/lens.jpg                              template  archive/web/www/gfx/technos/lens.jpg (same bytes)
technology/levitation.jpg                        template  archive/web/www/gfx/technos/levitation.jpg (same bytes)
technology/martial_art.jpg                       template  archive/web/www/gfx/technos/martial_art.jpg (same bytes)
technology/martial_law.jpg                       template  archive/web/www/gfx/technos/martial_law.jpg (same bytes)
technology/military_service.jpg                  template  archive/web/www/gfx/technos/military_service.jpg (same bytes)
technology/missile.jpg                           template  archive/web/www/gfx/technos/missile.jpg (same bytes)
technology/missile_strawman.jpg                  template  archive/web/www/gfx/technos/missile_strawman.jpg (same bytes)
technology/napalmiel.jpg                         template  archive/web/www/gfx/technos/napalmiel.jpg (same bytes)
technology/parachute.jpg                         template  archive/web/www/gfx/technos/parachute.jpg (same bytes)
technology/pillage.jpg                           template  archive/web/www/gfx/technos/pillage.jpg (same bytes)
technology/pilon.jpg                             template  archive/web/www/gfx/technos/pilon.jpg (same bytes)
technology/poison_claws.jpg                      template  archive/web/www/gfx/technos/poison_claws.jpg (same bytes)
technology/porous_marble.jpg                     template  archive/web/www/gfx/technos/porous_marble.jpg (same bytes)
technology/razor_fin.jpg                         template  archive/web/www/gfx/technos/razor_fin.jpg (same bytes)
technology/recycle.jpg                           template  archive/web/www/gfx/technos/recycle.jpg (same bytes)
technology/restore.jpg                           template  archive/web/www/gfx/technos/restore.jpg (same bytes)
technology/royal_chimney.jpg                     template  archive/web/www/gfx/technos/royal_chimney.jpg (same bytes)
technology/sewing_machine.jpg                    template  archive/web/www/gfx/technos/sewing_machine.jpg (same bytes)
technology/shields.jpg                           template  archive/web/www/gfx/technos/shields.jpg (same bytes)
technology/stakes.jpg                            template  archive/web/www/gfx/technos/stakes.jpg (same bytes)
technology/sterilizing_bath.jpg                  template  archive/web/www/gfx/technos/sterilizing_bath.jpg (same bytes)
technology/steroid_oat.jpg                       template  archive/web/www/gfx/technos/steroid_oat.jpg (same bytes)
technology/stretch_sail.jpg                      template  archive/web/www/gfx/technos/stretch_sail.jpg (same bytes)
technology/telescopic_spear.jpg                  template  archive/web/www/gfx/technos/telescopic_spear.jpg (same bytes)
technology/tractor.jpg                           template  archive/web/www/gfx/technos/tractor.jpg (same bytes)
technology/translucid_paper.jpg                  template  archive/web/www/gfx/technos/translucid_paper.jpg (same bytes)
technology/varnish.jpg                           template  archive/web/www/gfx/technos/varnish.jpg (same bytes)
technology/vrille.jpg                            template  archive/web/www/gfx/technos/vrille.jpg (same bytes)
technology/winch.jpg                             template  archive/web/www/gfx/technos/winch.jpg (same bytes)
technology/zoreth_stone.jpg                      template  archive/web/www/gfx/technos/zoreth_stone.jpg (same bytes)
ui/chat/avatar_frame.png                         yes       gfx/images/153.png (same bytes)
ui/chat/frags.png                                yes       gfx/sprites/DefineSprite_162 (mcAvatarInterface frag), frames 1 to 27 side by side
ui/chat/talk.png                                 yes       gfx/sprites/DefineSprite_159 (mcAvatarInterface talk), frames 1 and 2 side by side
ui/race0/border/bot.png                          yes       gfx/images/124.png (same bytes)
ui/race0/border/left.png                         yes       gfx/images/113.png (same bytes)
ui/race0/border/right.png                        yes       gfx/images/122.png (same bytes)
ui/race0/border/top.png                          yes       gfx/images/115.png (same bytes)
ui/race0/btn/chat_active.png                     yes       gfx/images/260.png (same bytes)
ui/race0/btn/isle_active.png                     yes       gfx/images/256.png (same bytes)
ui/race0/btn/map_active.png                      yes       gfx/images/254.png (same bytes)
ui/race0/btn/research_active.png                 yes       gfx/images/258.png (same bytes)
ui/race0/drag_arrow.png                          yes       base/sprites/DefineSprite_40_mcDragArrow/1.png (same bytes)
ui/race0/panel/bt_close_down.png                 yes       archive/client/jeu/bmp/bt_close_down.png (same bytes)
ui/race0/panel/bt_close_over.png                 yes       archive/client/jeu/bmp/bt_close_over.png (same bytes)
ui/race0/panel/bt_close_up.png                   yes       archive/client/jeu/bmp/bt_close_up.png (same bytes)
ui/race0/panel/bt_down_down.png                  template  archive/client/jeu/bmp/bt_down_down.png (same bytes)
ui/race0/panel/bt_down_over.png                  template  archive/client/jeu/bmp/bt_down_over.png (same bytes)
ui/race0/panel/bt_down_up.png                    template  archive/client/jeu/bmp/bt_down_up.png (same bytes)
ui/race0/panel/bt_up_down.png                    template  archive/client/jeu/bmp/bt_up_down.png (same bytes)
ui/race0/panel/bt_up_over.png                    template  archive/client/jeu/bmp/bt_up_over.png (same bytes)
ui/race0/panel/bt_up_up.png                      template  archive/client/jeu/bmp/bt_up_up.png (same bytes)
ui/race0/panel/build.png                         yes       gfx/shapes/526.png (same bytes)
ui/race0/panel/building.png                      yes       gfx/shapes/528.png (same bytes)
ui/race0/panel/cadre_chantier.png                yes       gfx/images/422.png (same bytes)
ui/race0/panel/cadre_construction.png            yes       base/images/148.png (same bytes)
ui/race0/panel/cadre_recherche.png               template  archive/client/jeu/bmp/cadre_recherche.png (same bytes)
ui/race0/panel/capsule_bonom.png                 yes       archive/client/jeu/bmp/capsule_bonom.png (same bytes)
ui/race0/panel/capsule_ether.png                 yes       archive/client/jeu/bmp/capsule_ether.png (same bytes)
ui/race0/panel/capsule_materiau.png              yes       archive/client/jeu/bmp/capsule_materiau.png (same bytes)
ui/race0/panel/fleet/bg_target_bottom.png        yes       gfx/images/536.png (same bytes)
ui/race0/panel/fleet/btn_auto_drop.png           yes       gfx/images/551.png (same bytes)
ui/race0/panel/fleet/btn_auto_drop_active.png    yes       gfx/images/553.png (same bytes)
ui/race0/panel/fleet/btn_auto_drop_disabled.png  yes       gfx/images/555.png (same bytes)
ui/race0/panel/fleet/btn_oneway.png              yes       gfx/images/541.png (same bytes)
ui/race0/panel/fleet/btn_oneway_active.png       yes       gfx/images/543.png (same bytes)
ui/race0/panel/fleet/btn_round.png               yes       gfx/images/546.png (same bytes)
ui/race0/panel/fleet/btn_round_active.png        yes       gfx/images/548.png (same bytes)
ui/race0/panel/fleet/controls.png                yes       gfx/shapes/535.png (same bytes)
ui/race0/panel/fleet/next.png                    yes       gfx/images/503.png (same bytes)
ui/race0/panel/fleet/next_down.png               yes       gfx/images/507.png (same bytes)
ui/race0/panel/fleet/next_over.png               yes       gfx/images/505.png (same bytes)
ui/race0/panel/fleet/objectives.png              yes       gfx/shapes/471.png (same bytes)
ui/race0/panel/fleet/prev.png                    yes       gfx/images/510.png (same bytes)
ui/race0/panel/fleet/prev_down.png               yes       gfx/images/514.png (same bytes)
ui/race0/panel/fleet/prev_over.png               yes       gfx/images/512.png (same bytes)
ui/race0/panel/fleet/progress.png                yes       gfx/images/409.png (same bytes)
ui/race0/panel/fleet/ship_slot.png               yes       gfx/shapes/370.png (same bytes)
ui/race0/panel/fleet.png                         yes       gfx/shapes/532.png (same bytes)
ui/race0/panel/icone_bonom.png                   template  archive/client/jeu/bmp/icone_bonom.png (same bytes)
ui/race0/panel/icone_ether.png                   template  archive/client/jeu/bmp/icone_ether.png (same bytes)
ui/race0/panel/icone_food.png                    template  archive/client/jeu/bmp/icone_food.png (same bytes)
ui/race0/panel/icone_materiau.png                template  archive/client/jeu/bmp/icone_materiau.png (same bytes)
ui/race0/panel/icone_tissu.png                   template  archive/client/jeu/bmp/icone_tissu.png (same bytes)
ui/race0/panel/island.png                        yes       gfx/images/517.png (same bytes)
ui/race0/panel/yard_active.png                   yes       gfx/images/683.png (same bytes)
ui/race0/panel/yard_activity.png                 template  gfx/images/676.png (same bytes)
ui/race0/panel/yard_bar.png                      yes       gfx/images/292.png (same bytes)
ui/race0/panel/yard_building.png                 template  gfx/images/680.png (same bytes)
ui/race0/panel/yard_ship.png                     template  gfx/images/678.png (same bytes)
ui/race0/panel/yellow_button.png                 yes       gfx/images/669.png (same bytes)
ui/race0/panel/yellow_button_over.png            yes       gfx/images/672.png (same bytes)
ui/race0/slider.png                              yes       archive/client/jeu/bmp/slider.png (same bytes)
ui/settings/checkbox.svg                         yes       gfx/sprites/DefineSprite_190/1.svg (same bytes)
ui/settings/checkbox_on.svg                      yes       gfx/sprites/DefineSprite_190/2.svg (same bytes)
ui/settings/close.svg                            yes       gfx button 198 (mcParamPanel cross), up state: shape 195
ui/settings/close_over.svg                       yes       gfx button 198 (mcParamPanel cross), over state: shapes 196 and 197
```

</details>
