# dtv-rive

Broadcast graphics for DTV basketball, written as Rive scenes (`.rml`) and run
live from one show server. Operators drive the show from a controller in the
browser, OBS loads one page that draws what is on air, and stakeholders review
the same graphics on a static site. The scenes are 1920 x 1080 overlays: a
scorebug, lower thirds, matchup locators, a starting five, halftime cards and a
score to break. Earlier ports, the OGraf packaging and a Vite preview page were
removed; `git show pre-restructure:<path>` reads them from the `pre-restructure`
tag.

## Requirements

- [Bun](https://bun.sh)
- The Rive CLI (`rive`), logged in with `rive login`. Browsers reject unsigned
  `.riv` files without any error (the load never finishes), so every scene build
  (`bun run riv:build`) publishes through Rive's signing service.

```bash
bun install
bun run riv:build            # sign every scene into build/riv/; again after any .rml change
```

## Running a show

```bash
bun run start -- --seed      # seed data/db/dtv.sqlite, then serve on http://localhost:8975
bun run start                # serve the file as it is
bun run dev                  # the same, restarting when a source file changes
```

`PORT` and `DTV_DB` override the port and the database file. The server is the
one writer of the database, and every page talks to it through the oRPC
contract in `@dtv/api` over one WebSocket at `/rpc`.

| Page | What it is |
|---|---|
| `/` | The operator controller. The first visit asks for your name. `#/show` is the console, `#/out-of-town` the other games and their streams, `#/data` the data page |
| `/renderer` | The transparent 1920 x 1080 page OBS loads. It draws program |
| `/renderer/out-of-town` | The Out of Town full screen, always up, with every stream running. A second OBS source |
| `/renderer?bus=preview&operator=<name>` | One operator's preview, for a monitor |
| `/status` | The revision, the active game and the connected operators |

**The show page** has the free panel (the scorebug and Score to Break, always
one key away), the rundown of the active game's cues, an inspector for the
selected cue's fields, your own preview beside program, the other operators'
previews, and the score bar, which shows the live game and sets only its period
(a live data feed drives the rest). Cue a graphic to your preview, then Take puts it on
program for every controller and for `/renderer`. Next steps a multi-step
graphic on, and takes a one-step graphic off.

**The Out of Town page** lists the other games of Drexel's conference on the day of the active basketball game, with
scores from ESPN every ten seconds. Paste a game's HLS link (`.m3u8`) and its stream starts. `Hide video` puts the
logos and score back in the game's box on the full-screen graphic while the stream plays on; `Show video` brings it
back at once. `Feature` moves a game to the large box while the others close up around it; featuring another game trades
the two, and pressing the lit button makes the boxes even again. All of it works on air, and no stream restarts. Every
stream is silent. The page also airs both graphics, the full screen and the card.

To keep the full screen up as its own OBS scene, add `/renderer/out-of-town` as a browser source, and leave
"Shutdown source when not visible" off. It follows the Out of Town page whatever is on program, and Take, Off air and
Clear all do not touch it. The links are in
`out-of-town.json` beside the database, never in it, because a link may carry an account's token and `db:push` uploads
the database to a public bucket. They last three days. The server relays every stream, and
`/renderer/out-of-town` and each open controller pull their own copies through it. `/renderer` pulls them only while the
full screen is on program, so there its videos take a few seconds to come up.

A link only has to work when you paste it. The server opens the stream then, remembers where it plays from and keeps it
open with nobody watching, so leaving the page, a reload or a restart brings the video back after the link has run out. If a
school's host ends the stream itself, the row says so and the game needs a new link.

**The data page** edits teams, rosters, staff, talent, sponsors, venues and
games. A manual edit locks the field so an import will not overwrite it; the
lock icon says who and when, and a click unlocks it. A roster CSV import shows
its changes as a diff before you apply it. `Load…` in the team list loads a
program and season from [sportsdataverse](https://github.com/sportsdataverse/sportsdataverse-data/releases):
conferences, records, standings, team and player stats, rosters and Drexel's
home games, with a report of what it wrote and what it could not place. A
second load of the same season writes nothing. A game is its show: games are
created, given their crew and made active here, and the show page runs the
active game's rundown.

**Keys** on the show page (`?` lists them; none fire while you type). The
scorebug page has the free panel too, with 1 and 2 and no other keys:

| Key | Does |
|---|---|
| ↑ ↓ | Move the rundown selection; your preview follows it |
| Enter | Cue the selected row to your preview again, as after a take |
| Space | Take your preview |
| N | Next on the graphic on program |
| Esc / Shift+Esc | Clear your preview / clear the program lower third |
| Shift+Backspace | Clear All, held for 600 ms or pressed twice |
| 1, 2 | Air or clear the free-panel buttons |

## The installed app

A machine can run the server as a Windows or macOS app instead of from a checkout. It holds the server, the pages, the
feeds, the assets and the signed scenes, and updates itself from the Tools page with no Git, Bun or Rive on the machine.

**Install on Windows.** Run [DtvGraphics-win-Setup.exe](https://pub-6c4e94726c2342a4aae434f63d569eee.r2.dev/DtvGraphics-win-Setup.exe).
The app is not code-signed, so Windows may warn: choose More info, then Run anyway.

**Install on macOS** (Apple silicon). In Terminal:

```bash
curl -fO https://pub-6c4e94726c2342a4aae434f63d569eee.r2.dev/DtvGraphics-osx-Setup.pkg
installer -pkg DtvGraphics-osx-Setup.pkg -target CurrentUserHomeDirectory
```

It goes into the Applications folder in your home folder, with no password, so it can update itself without one. The
same file downloaded in a browser works too, but macOS blocks it, as it is not signed, until you choose Open Anyway in
System Settings, Privacy & Security.

The app has no window of its own, and no Dock icon on macOS. It
opens the controller in the browser, and opening it again while it runs does the same. Quit it from the App tab of
the Tools page. OBS loads `/renderer` as before.

**Data.** The database, its backups and the settings are in `%LOCALAPPDATA%\DtvGraphics-data` on Windows and
`~/Library/Application Support/DtvGraphics-data` on macOS, which an update and an
uninstall leave alone. A new install starts with an empty database. Tools, App, Pull
database replaces it with the copy `bun run db:push` last uploaded. To use another file, quit the app and either
copy the file in as `dtv.sqlite` or name it with `DTV_DB`. Settings go in `dtv.env` in that folder, one `NAME=value`
a line, and are read when the app starts:

| Setting | Does |
|---|---|
| `PORT` | The server's port, 8975 unless set |
| `DTV_DB` | Another database file, such as a checkout's `data/db/dtv.sqlite` |
| `DTV_DB_ORIGIN` | Another place to pull the database from |
| `DTV_NO_BROWSER` | `1` keeps the app from opening the browser |
| `DTV_UPDATE_URL` | Another release feed |

The live page's URL and key are not in there: enter them on the Live view tab, which keeps them in `live-view.json` in the
same folder. The stream links from the Out of Town page are in `out-of-town.json` there.

**Update.** Tools, App, Check for updates, Download, Install. Nothing is checked or installed without a click.
Downloading is safe during a show. Installing is refused while a graphic is on program or a feed runs, because the
server is gone for a few seconds. `/renderer` reconnects by itself, and an open controller offers a reload.

**Pull the database.** Tools, App, Pull database. It replaces everything on this machine, edits included, so it asks
first, and it is refused while a graphic is on program or a feed runs. The server restarts on the new database with
nothing on air, and open controllers reload. The old database is kept as a `pre-pull` backup, and comes back by itself if
the new one cannot be opened. There is no button to upload: run `bun run db:push` in a checkout.

**Go back.** The App tab keeps the version before the last update and goes back to it on a click. A new version that
fails to start is undone without one, at once or the next time the app is opened. If the newer version changed the
database's layout, going back restores the backup taken before the update and keeps the newer file as a
`pre-restore` backup. To install any other version, quit the app and run `DtvGraphics-<version>-Setup.exe`, or
install `DtvGraphics-<version>-osx-Setup.pkg`, from the same address.

**Release.** On a Mac with Apple silicon, the .NET SDK, `wrangler login` and every scene signed, from a clean checkout:

```bash
bun run release -- --dry-run   # check and pack this commit for both systems, and upload nothing
bun run release                # the same, then upload it to the dtv-app R2 bucket and a GitHub release
bun run release -- --notes="What changed"   # with this above the commit list on GitHub
bun run app:e2e                # install, update, go back and quit a test copy of the app on this machine
```

The commit must be pushed, because the release tags it, and `gh` must be logged in. The version picks itself: `<year>.<month
and day>.<n>`, such as `2026.1223.0`, one past the newest of the day. The GitHub release stays a draft until the bucket has
everything. An upload or download that fails is tried again for a couple of minutes, and the release says so. If it
still stops, fix the cause and run it again: an install sees a version only once all of its files are up. Older versions stay in the bucket, which is public.
Nothing builds on a push. To run `app:e2e` on Windows and macOS in GitHub Actions, start the Installed app workflow by
hand: `gh workflow run installed-app.yml`. It tests the app and releases nothing.

## Data

Two Bun workspace packages hold the data model. `@dtv/domain` (`packages/domain/`)
has the entities, the basketball rules, edits and the importers, and runs in a
browser. `@dtv/db` (`packages/db/`) owns the SQLite file, `data/db/dtv.sqlite`.
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) describes both.

```bash
bun run db:seed              # migrate, then fill the file from data/seed/
bun run db:migrate           # bring the file to the schema the code expects
bun run db:backup            # copy the file to data/db/backups/; the newest 30 stay, and the newest of each reason
bun run db:push              # upload a snapshot to the dtv-db R2 bucket; needs `wrangler login`
bun run db:pull              # replace the file with the bucket's copy, over its public URL; no login
```

`db:push` takes the snapshot with `VACUUM INTO`, so it is safe while the server
runs. `db:pull` reads https://pub-80c21300152e43be9c3d1b41cf8aba59.r2.dev, and
`DTV_DB_ORIGIN` names another public URL. It refuses while
another process has the file open, checks the download with `PRAGMA
quick_check`, and backs up the local file with the reason `pre-pull` before it
replaces it. `DTV_DB_BUCKET` names another bucket for `db:push`. The bucket is public, so
anyone with the URL can download the database.

The signed scenes travel the same way. `bun run riv:build` uploads each scene it
publishes to the bucket under `riv/<scene>/<digest>.riv`, where the digest is a
hash of the scene's inputs, and downloads a scene from there instead of
publishing it when another machine already built the same inputs. On the show
machine, after `git pull`:

```bash
bun run riv:pull             # download every scene build/riv lacks for this checkout; no login
bun run riv:share            # upload current local builds the bucket lacks; needs `wrangler login`
```

`riv:pull` fails, naming the scenes, when the bucket holds no build of a scene
as this checkout has it: pull the code, or build those scenes on a machine
logged in to Rive.

`DTV_DB` names another database file, as it does for the server, and its backups
go in `backups/` beside it. Run `db:seed` with the server stopped, because the
server is the only process that writes the file. A second seed writes nothing,
and it never resets a row that someone changed.
[`data/seed/README.md`](data/seed/README.md) describes the seed files and the
roster CSV header.

## Checking a change

```bash
bun run check                # typecheck, check package imports, run the tests (the golden test binds every graphic against the seed)
rive . --verify              # check that the scenes compile
rive inspect . --summary     # problems, plus what got built by type
bun run codegen              # regenerate graphics/basketball-v2/scenes.gen.ts after changing a scene's inputs
```

The end-to-end proofs drive the real server and Chromium on a scratch database
(run `bun run riv:build` first). Each starts its own server, writes screenshots
under `build/`, and exits non-zero when a check fails:

```bash
bun apps/controller/scripts/proofs.ts        # two operators, all 17 graphics through preview, Take and program, a restart
bun apps/controller/scripts/game.ts          # a whole game from tip-off to final, fed over game.apply, with a SIGKILL mid-half
bun apps/controller/scripts/data-proofs.ts   # locks, edit conflicts, roster import
bun apps/controller/scripts/games-proofs.ts  # create a game, give it a crew, activate it, delete another
bun apps/renderer/scripts/proofs.ts          # steps, exits, reloads and rapid takes on /renderer
bun apps/renderer/scripts/compare.ts --baseline=<dir>   # every graphic's on-air frame against a capture
```

For a quicker look at one feature, the project's `verify` skill
(`.claude/skills/verify/`) runs a server on a scratch database and drives it in
a few short journeys.

## Graphics

The basketball v2 set, each a scene in `graphics/basketball-v2/` with a registry entry in `graphics/basketball-v2/graphics/`:

- Scorebug
- Player lower third
- Staff lower third
- Team lower third
- Talent lower third (single, double and triple)
- Starting five lower third
- Player to Watch lower third
- Player of the Game lower third
- Matchup locator
- Matchup locator lower third
- Halftime statistics card
- Halftime adjustments
- Conference standings
- Burning question
- Score to Break
- Out of Town full screen and card

Every graphic follows one design language: tinted glass panels, Zuume type and
short ease-out motion. The values are in
[`graphics/basketball-v2/DESIGN_SYSTEM.md`](graphics/basketball-v2/DESIGN_SYSTEM.md).

## Reviewing motion

```bash
rive . --screenshot --advance=1   # render the scorebug to build/dtv-rive.png
bun scripts/render_frames.ts graphics/basketball-v2/basketball_scorebug.rml \
  --frames=0-72:6 --out=build/frames/scorebug/intro --sheet=5
```

Add `--outro` to render the exit instead.

## Shipping a graphic

A verified `.rml` is not a deliverable. A scene ships as a scene plus a registry
entry: run `bun run codegen`, add the entry (`graphics/basketball-v2/graphics/`),
and `bun run check` runs the golden test that binds the entry against the seed.
`bun run riv:build` signs the scene into `build/riv/`. The controller offers it,
`/renderer` plays it and the stakeholder site lists it. The steps are in
[`AGENTS.md`](AGENTS.md), and the entry's shape is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) section 5. A new scene starts from
[`graphics/basketball-v2/DESIGN_SYSTEM.md`](graphics/basketball-v2/DESIGN_SYSTEM.md).

Until `rive push` binds the project to a Rive file, signed output carries a
watermark. `rive.yaml` already has a `push:` block. Pushing creates a file in
the Rive workspace, so do it deliberately.

## Stakeholder site

```bash
bun run site:build           # sign the scenes, then build the site into build/site/
bun run site:serve           # serve build/site/ on http://localhost:8988
bun run site:preview         # the same through wrangler dev, on http://localhost:8787
bun run site:deploy          # publish to Cloudflare Workers
```

## Layout

| Path | Contents |
|---|---|
| `graphics/basketball-v2/` | The graphics: `.rml` scenes, Luau controllers, generators and registry entries |
| `packages/domain/` | `@dtv/domain`: entities, sport rules, edits and importers |
| `packages/db/` | `@dtv/db`: the SQLite schema, migrations, commits, seed and backups |
| `packages/playout/` | `@dtv/playout`: scene facts, the registry kit, the show reducer and the projector |
| `packages/graphics/` | `@dtv/graphics`: `GRAPHICS`, the one list of graphics |
| `packages/renderer/` | `@dtv/renderer`: draws output frames; the only code that touches the Rive runtime |
| `packages/api/` | `@dtv/api`: the oRPC contract and the `connect`, `watch` and `first` helpers |
| `packages/sportsdataverse/` | `@dtv/sportsdataverse`: downloads and reads the sportsdataverse parquet files for a load |
| `apps/server/` | The server: the store, the oRPC router and `Bun.serve` |
| `apps/desktop/` | The installed app: the server as one executable, its updates, and the build, release and test scripts |
| `apps/controller/` | The operator controller at `/` (React, React Aria), and its proofs |
| `apps/renderer/` | The `/renderer` page for OBS, and its proofs and frame comparison |
| `apps/site/` | Stakeholder preview website: build script and viewer, published as static assets (`wrangler.jsonc`) |
| `data/seed/` | The seed: the vendored team dataset (`teams.json`), `fixtures.json` and roster CSVs |
| `data/db/` | The SQLite file and its backups, not committed |
| `scripts/build_riv.ts` | `bun run riv:build`: signs every scene into `build/riv/` |
| `scripts/check_deps.ts` | Fails `bun run check` when a package imports what its directory may not |
| `scripts/render_frames.ts` | Renders frames and contact sheets for reviewing motion |
| `scripts/baseline.ts` | Captures every scene's on-air frame and compares two captures, to prove a change left the pixels alone |
| `.claude/skills/verify/` | Scripts and recipes that drive the running app for a quick proof |
| `.claude/skills/one-off-graphic/` | The steps for a one-off graphic, from its text to a signed scene and a cue |
| `docs/` | The architecture and the porting tracker |
| `assets/` | Fonts and logos |

## More documentation

- [`AGENTS.md`](AGENTS.md): working rules for the Rive CLI and RML
- [`graphics/basketball-v2/README.md`](graphics/basketball-v2/README.md): the finished graphics and their fields
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): the packages, the data model, the API, the show, the controller and the renderer
- [`docs/GRAPHICS_PORTING.md`](docs/GRAPHICS_PORTING.md): porting tracker and RML gotchas
- [`apps/site/README.md`](apps/site/README.md): the stakeholder preview website and how to publish it
