# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

DragonsTV's student crew, running graphics for live Drexel broadcasts: men's and women's basketball and wrestling
duals. The crew rotates; skill is mixed and some operators are new each season. They work from laptops in the booth
(1440 x 900 first, no numpad), during a live game, under time pressure, often with more than one operator connected
at once. Before a game, someone prepares the data (teams, rosters, staff, talent, sponsors, the game and its crew and
rundown) on the same app.

## Product Purpose

The operator controller is the console that runs a DragonsTV show. It cues a graphic to the operator's own preview,
takes it to program for OBS and every other controller, steps multi-step graphics, and keeps the live game state
(score, clock, period, bouts) the graphics read. Its data page keeps the show's data correct and importable before air.

Success: a new crew member can run a game after a short walkthrough, and nothing wrong reaches air. Every action is
reachable by keyboard and by click; the destructive one (Clear All) is guarded.

## Positioning

A bespoke console shaped around this show's data model (games, teams, players, live state), not a generic,
per-graphic form-driven playout tool (OGraf, SPX-style). A game is its show: operators pick a game, never a separate
show object.

## Operating Context

- Pages: `#/show` (free panel, rundown, inspector, own preview beside program, other operators' previews, score bar),
  `#/data` (team drill-down, inline tables, record panel, roster import diffs, manual-edit locks with who and when),
  a scorebug page and a wrestling page (each with the free panel under its monitors), and tools for the live-data feeds (StatCrew XML, Daktronics AllSport serial, the crew's live page) and the installed app (version, updates, going back, pulling the database, Quit).
- Per-operator previews; no shared preview bus. A monitor follows one with `/renderer?bus=preview&operator=<id>`.
- Program goes to OBS through `/renderer`, a transparent 1920 x 1080 page.
- Live feeds and operators never both write the same field; only the operator hands a group to a feed or takes it back.
- Key map: arrows move the rundown, Enter cues, Space takes, N steps Next, Esc / Shift+Esc clear, Shift+Backspace
  Clear All (held 600 ms or pressed twice), 1 and 2 air the free-panel graphics. `?` lists keys; none fire while
  typing. On the Scorebug page only 1 and 2 work.
- Free panel holds only the Scorebug (1) and Score to Break (2). Talent lower thirds are rundown cues.

## Capabilities and Constraints

- React with React Aria Components and plain CSS; tokens in `src/app/tokens.css`.
- Talks to the show server only through the oRPC contract in `@dtv/api` over one WebSocket at `/rpc`; the server is
  the one writer of the database.
- Terms: program (on air), preview, cue, take, Next, rundown, free panel, crew, talent, lock.
- The owner's layout and behaviour decisions of 2026-10-21 (show and data page wireframes, the key map, per-operator
  previews) are settled and should not be reopened without a reason.

## Brand Commitments

Dark, dense broadcast console. Red marks program and green marks preview, the convention operators know from vision
mixers. IBM Plex Sans and Mono.

## Product Principles

1. Nothing wrong reaches air: what will happen on Take is visible before Take.
2. Keyboard first, never keyboard only.
3. Learnable by a new student in one walkthrough; the busy game-night path needs no menus.
4. Live state has one writer per field, and the console shows who that is.
5. Data edits are safe to make during a show: locks, diffs and conflicts are shown, not silently resolved.

## Accessibility & Inclusion

Used in a dim booth for two-hour games: program and preview states must not rely on red and green alone, and the
console must stay readable at 1440 x 900.
