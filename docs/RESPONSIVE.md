# Responsive website and game client

The plan for the roadmap item "Responsive client, for phones and tablets" (see [ROADMAP.md](ROADMAP.md#nice-to-have)).

## Context

- `client/` (the game) is a fixed 990×650 frame. `client/public/style/main.css` (2300 lines) positions the panels with
  absolute pixel values, `MapScreen` and `IsleScreen` create a Pixi `<Application>` at constant `STAGE_WIDTH` ×
  `STAGE_HEIGHT` (800×500), and `client/index.html` has no viewport meta.
- `web/` (the site) is partly fluid (`max-width: 100%` on frames in `web/src/site.css`) but built around the 990px
  riveted frame and many fixed widths.
- The input is mouse-only in spirit: the map pans by drag (`PixiViewport`, wheel disabled) and the hints show on hover
  (`HintLayer`).

Decisions:

- **Scope**: both, in phases: the site first, then the game.
- **Devices**: tablets, and phones in landscape and in portrait. The priority between them is decided later, so each
  phase ships alone.
- **Fidelity**: hybrid. The original frame is scaled uniformly on tablets, and phones get an adaptive layout.
- **Touch**: drag pans, tap selects. No pinch-zoom, the original never zoomed.

## Breakpoints

Shared by both apps.

| Class           | Width                                  | Strategy                                                   |
| --------------- | -------------------------------------- | ---------------------------------------------------------- |
| desktop         | ≥ 1000px                               | unchanged, frame at 1:1                                    |
| tablet          | 640–999px (and short landscape phones) | scale the 990×650 frame down uniformly                     |
| phone-landscape | < 640px wide, landscape                | adaptive layout: map fills the viewport, panels as drawers |
| phone-portrait  | < 640px wide, portrait                 | adaptive, stacked, panels as bottom sheets                 |

One module per app, `useViewportClass()`, with the breakpoints as constants in `common/` so that web and client agree.
The site prefers CSS `@media`. The client needs the hook, since the Pixi sizes come from JS.

## Phase 1: website (`web/`)

The frame is made of 990px pictures (riveted sides, drawn header and footer), so it cannot be fluid. It follows the
hybrid decision instead: a tablet zooms the whole frame, a phone gets a compact layout without the pictures.

1. Done: `viewportClass` and `frameScale` in `common/src/viewport.ts`, and `useViewport` in `web/src/useViewport.ts`.
   `PlayerLayout` and `VisitorLayout` zoom the frame on a tablet (CSS `zoom`) and add the `compact` class on a phone.
2. Done: the `compact` rules at the end of `site.css`: flat paper and bars instead of the pictures, a wrapping menu,
   the header's round buttons as small named buttons (their pictures are in `head_bg.jpg`), the fixed widths of the
   screenshots grid and of the facts list.
3. Done: the player's pages on a phone (home, players, profile, history, results, mail, settings), checked at 375px
   with the API mocked: the beige boxes and the game browser lose their drawn bars and sides, the race portraits and
   the podium are zoomed to fit (`--slots-zoom`, `--podium-zoom`, set by `frameProps`), the ranking scrolls
   sideways. No page overflows the width.
4. Done: the landing (`IntroFrame`: zoomed on a small tablet, the island as a fading banner on a phone), the error
   pages, the admin tabs (tables scroll sideways), the wrapping forms and tabs. Checked at 320, 375, 700 and 800px
   with the API mocked: nothing overflows.
5. Done, not run yet: `e2e/responsive.spec.ts` opens the pages of a visitor and of a player at four widths and fails
   on any sideways scroll. It needs the end-to-end stack (PostgreSQL from the Nix devshell), so it has not run.

**Phase 1 is complete.**

Ships alone. Low risk, mostly CSS.

## Phase 2: game client on tablets (scale the frame)

The frame is scaled down as a whole when the window is smaller than 990×650 (a tablet, a small window).

1. Done: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` in
   `client/index.html`.
2. Done: `fitScale(width, height)` in `common/src/viewport.ts`, and `client/src/frameFit.ts`, which measures the window
   (resize, orientation change) and sets `--frame-scale` on the page. In `main.css`, `#app-container` has
   `transform: scale(var(--frame-scale))` around its middle, and negative margins that give back the room the scaling
   frees, so that it stays centered and the page does not scroll. The DOM overlay and the Pixi canvases scale
   together, so no panel changed. A CSS `transform` rather than `zoom`: pointer positions then come out the same in
   every browser.
3. Done: Pixi's pointer mapping holds under the transform (it divides by the canvas's drawn size). Checked with a
   touch tap at 700×500 and an iPad size: a tap on an island opens it. The hint of `HintLayer` divides the mouse
   position by the scale. No change of the Pixi `resolution` was needed: scaling down draws the canvas smaller than
   its bitmap. (It is still 1, as on the desktop: a high-density screen shows the same softness as before.)
4. Done: `touch-action: none` on the canvases and `overscroll-behavior: none`, so that a finger on the map drags it
   and does not scroll or pull the page; no tap highlight.
5. Done: a tap on a tile or an island opens its panel, and it stays open. A tap is followed by the browser's own mouse
   events, whose click landed on the `back-button` overlay that the tap had just opened, and closed it at once: the
   build menu and the tile's selection vanished. The overlay now closes on the press (`IsleScreen`, `MapScreen`).
   Reproduced with touch emulation before the change, and fixed after it, at 820 and 1180 px wide.
6. Done: on a coarse pointer (`@media (pointer: coarse)` in `main.css`), the small buttons (the four tabs, the
   settings heart, the research presets, the chat's talk icons) grow an invisible margin, so that they take a finger
   (about 30 px or more once scaled; the chat field is taller). `min-height: 100dvh` follows the address bar of a
   phone. The buttons of the island's panels were not measured: they need a game with a yard.
7. To do: check hovers on a real device. The hints (`HintLayer`) show on hover: a tap shows the DOM ones through the
   emulated mouse events, but the Pixi ones (the map's islands) use pointer events and may flash. Not seen on a
   device yet.
8. Done, not run: `e2e/tablet.spec.ts` (the frame fits an iPad, a tap on a tile opens the build menu and it stays).
   It needs the end-to-end stack, like `e2e/responsive.spec.ts`.

This also gives phone landscape a small but working fallback early.

## Phase 3: game client on phones (adaptive layout)

Map first, with drawers and sheets. Mockups (Penpot, file "Skywar", page 1): portrait map with a fleet sheet, portrait
isle closed and with its board sheet, landscape map with a fleet drawer, landscape isle.

A phone is a window up to 639px wide, or a short one (up to 499px) on a touch screen, which is a phone held sideways
(`isPhoneWindow` in `common/src/viewport.ts`). The plan's "phone-landscape < 640px wide" never happens, since phones
are 667px or more wide sideways.

1. Done: `client/src/frameFit.ts` measures the window and gives `useStageSize()`: the original 800×500 in the frame, the
   whole window on a phone. It sets `html.phone` and `html.portrait`. The map and the isle canvases follow it
   (`StageResize` in `PixiViewport.tsx`, since an `<Application>` reads its size once).
2. Done: the overlay on a phone (`PhoneOverlay`): a top bar with the units, the two counters and the settings, and a
   bottom tab bar with the four screens (SVG icons, the unread dot of the chat). No frame art.
3. Done: the info panels keep their art at its own size, as a right-hand drawer (landscape) or a bottom sheet (portrait),
   which scrolls when it is taller than the room (`layout-phone.css`, all under `html.phone`). A fleet's panel opens
   with its selection. The island's board is closed behind a handle, and a tile, a building or the handle opens it.
4. Done: the isle is centered in the window, and a finger drags it (a move over 8px) or taps a tile (lifted
   without moving). The island links follow the window.
5. Done, then changed: the bottom sheet had three heights and a grip to resize it. It is now one size, all the room between the
   bars less a 40px strip of the screen behind it (the island's handle sits there, and a tap on it closes a fleet's panel),
   as a resizable sheet was harder to use than a full one (`--sheet-height` in `layout-phone.css`).
6. Done: research and chat. Research: the grid takes as many columns as fit the window (`phoneColumns`: 4 on a 375px
   phone, 7 on a 667px one), the line turns with them, and the screen scrolls. A tap opens a card under the grid (the
   technology's text, "Earlier" and "Later" in the queue, the switch of ESCORT), as HTML5 drag and hover do not work on a
   touch screen; the presets sit at the top right. Chat: the players in a strip along the top that scrolls sideways,
   the messages filling the room, the field (16px, so that iOS does not zoom) at the bottom above the tab bar, the
   report buttons always shown. The strip is a new `.chat-players` wrapper, with no box on the desktop.
7. Done: the fight replay, the message boxes, the join box and the settings. The replay keeps its 800×500 picture (its
   layout is computed in it) and the canvas is drawn at the size that fits between the bars, with the controls under it
   as 40px buttons: a change from the plan, which said to pan it at its own size, since a fight is seen as a whole. The
   question and join boxes are up to 320px wide with 44px buttons. The settings are one column of the original's
   sections, scrolling, with a 36px cross. The replay has no e2e case
   (it needs a fight to exist).
8. Done: the base font. The boards are laid out in pixels, so their art and their text are zoomed together (CSS `zoom`
   on `.infoPanel` and on the settings' sections): 1.4, so that their 10px text is 14px (`boardZoom` in `frameFit.ts`,
   `--board-zoom`), less where the board would not fit (a 320px phone, a narrow landscape). The lengths of a zoomed box
   (its top, bottom and height) are divided by the zoom in `layout-phone.css`. The drawer is then 340px wide, 42% of
   an 812px window. The text outside the boards is 14px already, or 11–12px for the tab labels and the research times.
9. Done: the hints on phones. A hover does not exist on a touch screen, and the mouse events a tap makes up (enter,
   move, press) made the hints flash. `useHint` now ignores the mouse for a second after a touch, and a finger held
   600ms on an element shows its hint, above the finger and at 14px (`touchHintPosition`). It stays 4 seconds after the
   finger lifts, or until the next touch; the long press does not click. The research card of item 6 stays, as it also
   has actions. The map's islands have no hint of their own, as they never went through `HintLayer`. Still to check on a
   real device, as item 7 of phase 2 says.
10. Done: `e2e/phone.spec.ts` (the map fills the window, the tabs, the drawer, the sheet grip, research, chat and
    the settings), and unit tests of the window classes, the board zoom, the research columns and the touch hints. It was
    seen in a browser at the start of phase 4, see there.

## Assets

Reuse the existing art unchanged. Generate only what can be derived from it or drawn as vectors. Redrawn sprites or new
painted art need an artist.

- **Derived from the originals, by script**: 9-slice and tileable pieces of the riveted frame and the panels, crops,
  `@2x` variants, WebP conversion. The scripts live in `tools/` (with `sharp`, ImageMagick is not required), can be
  re-run, and write to the existing asset folders.
- **Original, from scratch**: the phone chrome (bottom sheets, drawer handles, tab bar, menu button) as SVG and CSS.
  These files are ours and fall under the AGPL.
- **Licensing**: the derived files remain Motion Twin's and stay outside the AGPL ([LICENSE-ASSETS.md](../LICENSE-ASSETS.md)).
  Keep them under the covered paths (`client/public/assets/`, `web/public/assets/`) and the original SVG and CSS files
  elsewhere, so that the two stay apart. Trace each derived file to its original in [ASSETS.md](ASSETS.md).
- **Mockups**: drawn in Penpot at the start of phase 3 (see above).

## Phase 4: polish

First seen in a browser (Chromium, 375×812 and 812×375, with a touch screen), which found and fixed what phase 3 had not shown:
the window's height was read from `innerHeight`, which is the zoomed-out viewport while the page is wider than the window,
so the map canvas was 1479px tall (a black band, and no way to pan to the bottom); the island's sky was an 800×500 picture
on a window-sized stage; the closed board slid over the tab bar.

1. Done: the stage's size is the layout viewport's (`frameFit.ts`), and `minimum-scale=1` in the viewport meta.
2. Done: the isle's sky covers the stage, and the island is drawn at the scale that fits between the bars (at least 85% of
   its size), centered on its own middle (`IsleScreen.tsx`: `isleScale`, `ISLE_CENTER`).
3. Done: the bars are above the boards (`z-index` of `#overlay.phone-overlay`).
4. Done: the art. The two bars use strips cut from the original's frame (`ui/race0/phone/`, made by
   `tools/originalAssets/crop.ts`, see [ASSETS.md](ASSETS.md#phone-chrome)); the board handles, the question box's buttons and
   the research card's buttons use `panel/yellow_button.png` as a `border-image`. The chat's players are one row. The two resource counters sit on the plates of the original's bottom bar (`phone/counter_*.png`), drawn at 70%.
5. Done: safe-area insets (top bar, tab bar, ticker, `viewport-fit=cover`), `prefers-reduced-motion` (`main.css`), a rotation
   keeps the canvas, the open board and the state (`e2e/phone.spec.ts`).
6. Done: `web/public/manifest.webmanifest` (`display: standalone`), linked from the site and the game, with the status bar
   and theme color. It lists only `favicon.ico`, the one icon there is: Chrome wants a 192 and a 512 PNG to offer the install,
   which need drawing (an artist), so the install prompt may not show yet. iOS adds it to the home screen anyway.
7. Done: a pass over every view at 375×812 and 812×375 (site and game, against the dev stack). Fixed: the closed drawer
   and an 8px stray widened the page, so it could be dragged sideways (`overflow` on `html.phone` and `#app-container`); the
   hint of a mouse that a screen with no hover never has (a stuck "Settings" label and glow); the chat's player strip took
   230px of a landscape phone, now drawn at 72%. Not seen: the fleet panel and the fight replay, which need a game with a
   fleet and a fight.
8. Done: two fingers zoom the island (`IsleScreen.tsx`: `panForZoom`, from 0.6 to 2 times the fitting size, around the
   fingers); the boards with a yard have one scroll bar, the list's; the touch hint is centered; the tab bar is 52px plus at most
   16px for a gesture bar (it was 56px plus the whole inset, which made it too tall on a Pixel).
9. To do: check on a real phone (`npm run dev:lan`, see [DEVELOPMENT.md](DEVELOPMENT.md#on-a-real-phone)).

## Verification

- **Unit**: `useViewportClass` and `useStageSize` with vitest (happy-dom) in `client/test` and `web/test`.
- **E2E**: Playwright (`e2e/`, `playwright.config.ts`) with device projects: iPad (portrait and landscape), iPhone
  (landscape and portrait), Pixel. Assert no horizontal overflow (`scrollWidth <= innerWidth`), that a tap on an island
  opens the panel, that a drag pans, and that a rotation keeps the state.
- **Visual**: Playwright screenshots per breakpoint for the site pages and each game screen, reviewed by hand.
- **Manual**: a real phone on the dev server over the LAN. Check the iOS address bar and the canvas sharpness.
- `npm run typecheck && npm test` in `web` and `client`, and the lint.

## Open questions

- The priority between tablet, phone landscape and phone portrait. The plan allows stopping after phase 2 or 3.
- Whether phone portrait (phase 3) is worth doing before the native app item.
