# Architecture

This repo is becoming a Bun monorepo that runs DragonsTV shows from Rive scenes: basketball-v2 for basketball games and
wrestling-v2 for wrestling duals. It holds the scenes, a data model in SQLite, an oRPC API, a server, an operator controller, a `/renderer` page for OBS, and the
stakeholder site at `preview.dragonstv.io`. The live-data packages are separate processes that use the same API.

This document describes the target design and why it has this shape. The shared plan doc tracks progress phase by
phase. Section 8 says how the design was chosen.

## 1. Packages and what each may import

```
package.json            workspaces: apps/*, packages/*, graphics/*
rive.yaml               unchanged; the repo root stays the Rive project
data/seed/              teams.json (vendored), fixtures.json, rosters/*.csv
data/db/                dtv.sqlite and backups/ (gitignored)
graphics/basketball-v2  @dtv/basketball-v2: scenes, generators, scenes.gen.ts, one registry entry per graphic
graphics/wrestling-v2   @dtv/wrestling-v2: the same for a wrestling dual
packages/domain         @dtv/domain: the data model, sport rules, edits, import planning. Pure; runs in a browser.
packages/db             @dtv/db: the SQLite file. DDL derived from the domain, migrate, commit, seed, backup.
packages/playout        @dtv/playout: scene facts, the registry kit, the show reducer, the projector
packages/graphics       @dtv/graphics: GRAPHICS, the one list of graphics, and parseCue
packages/renderer       @dtv/renderer: draws output frames. The only code that touches the Rive runtime.
packages/api            @dtv/api: the oRPC contract and the client helpers
packages/sportsdataverse @dtv/sportsdataverse: downloads and reads the sportsdataverse parquet files
packages/live-*         live-data packages: separate processes that use the API; all but live-view write through it
packages/live-statcrew  @dtv/live-statcrew: watches a StatCrew XML file and pushes the box score to a game
packages/live-allsport  @dtv/live-allsport: reads a Daktronics AllSport 5000 serial stream and pushes the clock, score and more to a basketball or wrestling game
packages/live-view      @dtv/live-view: pushes snapshots of a basketball game to the crew's live page over HTTPS; only reads from the server
apps/server             Bun.serve: the store (the one writer), the oRPC router, static files
apps/controller         React: the show, scorebug, out of town, data and tools pages
apps/desktop            the installed app: the server as one executable, packed and updated with Velopack
apps/renderer           the /renderer page for OBS
apps/site               the stakeholder site: build script and viewer
```

| Workspace | May import |
|---|---|
| `@dtv/domain` | zod |
| `@dtv/db` | domain, `bun:sqlite` |
| `@dtv/playout` | domain, zod |
| `@dtv/basketball-v2` | playout, domain, zod; its golden test may also import db |
| `@dtv/wrestling-v2` | basketball-v2 (its Score to Break plays basketball's scene), playout, domain, zod; its golden test may also import db |
| `@dtv/graphics` | basketball-v2, wrestling-v2, playout, domain, zod; its tests may also import db |
| `@dtv/renderer` | playout, domain, `@rive-app/canvas-single`, hls.js |
| `@dtv/api` | playout, domain, zod, `@orpc/*`, partysocket |
| `@dtv/sportsdataverse` | domain, hyparquet, hyparquet-compressors |
| `apps/server` | api, db, graphics, playout, domain, sportsdataverse, zod, `@orpc/server`, and the controller and `/renderer` pages as HTML imports |
| `apps/desktop` | the server's `serve`, db, velopack, `node:*`, and the feed tools' entry files in `src/feeds.ts` only; its end-to-end test may import playwright, domain and playout |
| `apps/controller` | api, renderer, graphics, playout, domain, react, React Aria Components, `@fontsource`; its proofs may import playwright |
| `apps/renderer` | api, renderer, graphics |
| `apps/site` | its build script may import db and wrestling-v2 (for the demo dual); its browser code may not |
| `packages/live-*` | api, domain |
| `@dtv/live-statcrew` | api, domain, fast-xml-parser, zod, `node:*` |
| `@dtv/live-allsport` | api, domain, zod, `node:*`, `bun:ffi` (Windows COM ports) |
| `@dtv/live-view` | api, domain, zod, `node:*` |

Bun hoists every dependency into one `node_modules`, so an undeclared import still compiles. `scripts/check_deps.ts`
fails `bun run check` when a file imports a package its directory may not, or reaches into another package's files.
Each package exposes only `.` in its `exports`.

The graph runs one way: domain, then playout, then the sport packages, then graphics, then the apps. The renderer
and the API never import storage code, so the OBS page and every live-data package stay small.

## 2. The data model

### Entities

Every entity is a zod schema in `packages/domain`. The TypeScript type is `z.infer` of it, the API validates input
with it, and the SQLite tables derive from the `ENTITIES` registry. There is no second definition to keep in sync.
Text is stored in natural case ("Josh Reed"). The projector applies capitals once, because Rive has no case
transform.

| Entity | Id example | Holds | Seeded from |
|---|---|---|---|
| Conference | `caa` | name, short name (`CAA`), logo, ESPN id | teams.json |
| School | `drexel` | name, short name, mascot, abbreviation (`DREX`), `primaryColor`, `secondaryColor`, logo, website, ESPN id | teams.json |
| Team | `drexel-mbb` | one sport program of a school: `schoolId`, `program`, optional `branding` overrides | teams.json, one per program |
| Season | `2026-27` | name | fixtures |
| TeamSeason | `drexel-mbb@2026-27` | conference that season, overall and conference W-L, streak, standings rank, season team stats | teams.json, fixtures |
| Player | `drexel-mbb@2026-27/reed-josh` | one roster spot: names, jersey (a string, so `0` and `00` differ), position code, class, redshirt, height (`6-4`), weight, hometown, headshot, motion headshot, the importer's `sourceKey` | rosters/*.csv, fixtures |
| PlayerSeasonStats | the player's id | games played and stat totals, a union on `sport` | fixtures, later a feed |
| Staff | `drexel-mbb@2026-27/spiker-zach` | names, title, detail (`11th season`) | fixtures |
| Talent | `rob-brooks` | names, default role | fixtures |
| Sponsor | `independence-blue-cross` | name, `logoOnDark` (white wordmark), `logoOnLight` (full colour) | fixtures |
| Sponsorship | the graphic's id | the sponsor that presents a graphic, and any entry that is `sponsoredWith` it | fixtures |
| Venue | `daskalakis-athletic-center` | name, city, state | fixtures |
| Game | `2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb` | season, program, away and home team, venue, start, conference game, event title | fixtures |
| Show | the game's id | the game's broadcast: crew (talent with an optional role for the night), rundown (cues), and the custom slider lines and officials' names typed on the Scorebug page | fixtures |

A game is its show. The Show row is the game's broadcast facet, keyed by the game's id and deleted with the game.
It is optional: a game with no Show row has an empty crew, rundown and custom lines (`showOf`), and the first edit to any of them
stores the row. A show has no name; it is named from its game's matchup (`matchupLabel`, `Saint Joseph's at
Drexel`). Operators only ever see games.

A Team is one program of a school. `PROGRAMS` maps each program code to its sport and gender (`mbb` is men's
basketball, `wbb` women's basketball). Women's soccer is one more row there plus a soccer module in `sports/`.

A Team's `branding` overrides the school's abbreviation, colours, or logo for that program only. Binds read the
resolved values from `TeamView.brand`, never from the school directly, so an override reaches every graphic.

A Player is a roster spot, one person on one team in one season. A returning player gets a new row next season.
That keeps a cue's single `PlayerId` enough to resolve the jersey, class, and headshot of that season.

### Stats

"Stat" is three things in this model.

1. A sport's stat line. `basketball.StatLine` counts points, makes and attempts, rebounds, assists, and so on,
   each defaulting to 0.
2. Stored lines. Season totals live in `PlayerSeasonStats` and `TeamSeason.stats`. Tonight's lines live in the
   game's live state, per player and per team.
3. The stat catalogue. `PLAYER_SEASON_STATS` and `PLAYER_GAME_STATS` map a key to a label and a formatter (`ppg`
   is `PPG`, the points total over games played). `TEAM_GAME_STATS` does the same for a team tonight, and `aheadOn`
   says which team is ahead on one. A cue picks stats by key, so a graphic never hard-codes a stat.

Stat unions are discriminated on `sport`, and the store checks that a stored line has its team's sport (see "Checks
SQLite cannot make" below).

### Ids

Every id is a branded slug (`PlayerId = z.string().regex(SLUG).brand<'PlayerId'>()`), so a `TeamId` cannot go where
a `SchoolId` belongs. Seeded and imported rows get deterministic ids from their natural key (`idFor.player(team,
season, first, last)`), so a seed or an import that runs twice writes the same rows. An id never changes after
creation, even when the name it came from is edited. Each id schema that names a row carries `.meta({ ref: '<kind>' })`, so `paramForm` in
`@dtv/playout` turns a graphic's params schema into a form with a picker for each id, and the controller needs no
form code per graphic. The 361 team names in teams.json produce no slug collisions.

### Live game state

Live state is not an entity. It changes several times a second, so it has its own table and its own stream, and it
never travels with the World. `SPORT_MODULES` holds one row per sport with its live schema, its command schema,
`initial`, `apply`, and `nextChange`. The row is checked with `satisfies`, so a sport without a module fails the
build. Every game has live state. The transaction that inserts a game also inserts its sport's `initial`, and
deleting the game deletes it.

`BasketballLive` holds the phase, period, game clock, shot clock, score, timeouts, bonus, possession, starters,
`onCourt` (each side's five on the floor, or nobody while no one has said), team and player stat lines, `pointsFrom`
(points in the paint, off turnovers and the like, null until a feed counts them), `shots` (every field goal and free
throw attempt from a play-by-play feed, which the insights, scoring by period and game flow sliders read), `officials` (their names from the stats feed), and
`authority`. Commands set absolute values (`score home 74`), never deltas, so a
resent packet changes nothing and two operators who press +2 for one basket agree on 74. `onCourt` takes all five or
none, so a substitution is never half made on air.

`authority` names one writer per field group: `clock` (game clock, shot clock, period, phase) and `score` (score,
possession) for AllSport, `stats` (box score, starters, the five on the floor, shots, timeouts, bonus) for StatCrew. A
feed and an operator never both write the score. Only the `operator` source can hand a group to a feed or take it back.

A running clock is `{ running: true, remainingMs, since }`, anchored on the server's time. Nothing ticks it.
Every display is computed from `now` at projection time, so a restart cannot lose time. A clock command is
anchored at the server's time when it arrives, so a resent `clockSet` with `running: true` starts again from its
`remainingMs`. The controller sends a `game.apply` again only when the socket dropped it, for up to 10 s, and a feed
sends its current time. A `clockSet` that landed just as the socket dropped, and is sent again, can therefore
give back up to the length of the drop. `clock start` and `clock stop` are safe to repeat.

### Prefilled data and manual edits

Most data arrives prefilled, and people correct it on the data page. These rules let both write the same tables.

- Every batch names its origin. `manual` is a person on the data page. `import` is the seed, an importer, or a
  live-data package.
- Each row keeps a list of locks beside its document. A lock names its field, the `?client=` label of the batch
  that set it, and that batch's commit time, so the data page can say who locked a field and when. A manual put
  locks the fields it changed, and a later manual edit of a locked field takes the lock over. A manual insert
  locks the fields it sets to something other than null or the field's schema default, so `position: ''` or
  `redshirt: false` that nobody typed stays open to imports. An import put writes only unlocked fields and reports
  the fields it skipped. The data page can unlock a field, and the next import updates it again.
- A put with `onExisting: 'keep'` writes a row only when the row is missing. The seed uses it, so `bun run db:seed`
  never resets a record that a feed or an import updated since.
- A manual batch carries `basis`, the World revision its writer read. A put or delete of a row written after that
  revision fails the whole batch with `CONFLICT`, so one editor never overwrites another. A delete is a write. The
  store finds it in the journal, so a stale put cannot bring a deleted row back.
- Importers return warnings for the data page to show. On teams.json they report what we measured on the vendored
  file: `conference_id` 7 is both the Big Ten and the EIWA, `conference_id` 10 carries two names for the CAA, 12
  logo files are shared by 31 schools, 35 records have no valid alternate colour, 38 have no logo, and the CAA list
  still includes Delaware.

The roster importer runs in two steps. `parseRosterCsv` reports every bad row. `planRoster` matches each row to an
existing player by `sourceKey`, then by the id the row would get, then by jersey and last name, then by full name.
Ids never change, so the id pass finds a player whose name a person corrected since the file was written. It returns adds, updates, an
unchanged count, players missing from the file, and the edits. The data page shows the plan, and the operator
commits it with `data.apply`. Planning the same file again returns an empty plan. Missing players are deleted only
when the operator asks (`prune`).

The sportsdataverse loader fills a program-season from the ESPN parquet files that
[sportsdataverse-data](https://github.com/sportsdataverse/sportsdataverse-data/releases) publishes nightly: the
groups (each Division I team's conference), the schedule, team and player box scores, and this season's and last
season's rosters. `data.load` downloads them (`@dtv/sportsdataverse`), `sportsdataverseEdits` plans the edits on
the current World, and the store commits them as one import batch, so locked fields stay as people set them. It
writes each team's conference, record, streak, rank and season stats, every roster with jerseys, heights, weights, headshots and
season stats, and Drexel's home games. Every file keys a team by ESPN id, which is `School.espnId`, and a player
by ESPN athlete id, which becomes `sourceKey: 'espn:<id>'`. A player the retired stats.ncaa.org loader keyed `ncaa:`
takes the ESPN key of the row that is him: the same name once diacritics and suffixes like Jr. fold away, or the same
jersey with the first name or a family-name token. A finished season's roster file is rebuilt from what ESPN serves
later and can leave out players who played, so a player missing from it but named in the player box is matched there.
A roster row with no jersey is not loaded, but an `ncaa:` player with its whole name takes its key and keeps his jersey.
Any other `ncaa:` player of a team-season ESPN describes is deleted with his stats, unless a show's cue, a live game
or a lock on him or his stats holds him; then he stays and the report warns `ncaa-player-kept`. A Division I team with no school gets one, named and coloured from the schedule
(`onExisting: 'keep'`, so a curated edit stands). A game's day is its New York day, and it starts at ESPN's time
when ESPN has one and at 7 pm New York time otherwise; a neutral-site game is not a home game. Only finals count,
postseason included. Rank breaks a tie in conference record head to head, then by overall win percentage. The
files mark no conference tournament games reliably, so `regularSeasonEnd` finds the end of each conference's
regular season from the schedule's shape and the conference record stops there; overall records and streaks count
every game. ESPN copies last season's rosters forward before the new ones are out, so a team with no box score yet
this season is skipped with a `stale-roster` warning when none of its returners moved up a class and at least one
freshman, sophomore or junior should have. Only a returner with a class on both sides counts. A player taken over
from the NCAA files can have no ESPN class or a higher one than ESPN gives him, so a missing class or one that
moved down decides nothing, and a senior stays put in a new season too. Last season's classes come from the `espn:` players an earlier load wrote, since ESPN rebuilds
last season's roster file from whatever it serves at rebuild time; that file is read only for a team the World has
none of. A dataset not published for the season yet is a warning, not a failure. teams.json stays the curated
branding of the schools it has: its colours and `images.dragonstv.io` logos differ from ESPN's for 173 of them,
Drexel included, so the loader never writes a school that exists.

### Storage

Each entity kind is one table of JSON documents. The referencing and unique fields are lifted into STORED generated
columns, so SQLite still enforces foreign keys and natural keys while the zod schema stays the one definition.
Bun 1.4.3 ships SQLite 3.54.0, which rejects a dangling id on a generated column. Foreign keys are deferred, so a
batch may put a team before its school.

```sql
CREATE TABLE players (
	id TEXT PRIMARY KEY,
	doc TEXT NOT NULL CHECK (json_valid(doc)),
	seq INTEGER NOT NULL,
	locked TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(locked)),
	team_id TEXT GENERATED ALWAYS AS (doc ->> '$.teamId') STORED NOT NULL
		REFERENCES teams (id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
	season_id TEXT GENERATED ALWAYS AS (doc ->> '$.seasonId') STORED NOT NULL
		REFERENCES seasons (id) DEFERRABLE INITIALLY DEFERRED,
	source_key TEXT GENERATED ALWAYS AS (doc ->> '$.sourceKey') STORED
) STRICT;
```

Three more tables hold what is not an entity.

- `journal (seq, at, actor, kind, payload)` records every data batch, live command, and show command. A
  `Revision` is a journal sequence number, so revisions only grow, across restarts too.
- `live (game_id, doc, seq)` holds each game's live state.
- `show_state (id = 1, doc, seq)` holds the active game, program and the operators' previews, so a restart brings
  program back as it was.

`migrate` compares each table's SQL with what `tableSql(kind)` derives and rebuilds the tables that differ, with
SQLite's documented rebuild. A second run finds nothing to do. An added field needs no migration, because every
load parses each document and the schema's `.default()` fills it in. A rename is `renameField`, a `DocMigration`
applied once under `PRAGMA user_version`. It moves the field in each document and in each row's locks. A
table rebuilt in the same run copies its rows through the pending migrations, so its generated columns read the
renamed field. A document that fails its schema on load stops the server and names its kind and id.

Document migration 1 gave locks their author. Before it, the `locked` column held bare field names. It sends every
row through the migration once and rewrites each name as a lock with a null actor and time, so the store reads only
one form and refuses a malformed lock the way it refuses a malformed document.

Document migration 2 made a show its game's broadcast. Each show is rekeyed to its old `gameId` and loses `name`
and `gameId`, with their locks. A rebuilt row takes its id from the migrated document, so the primary key follows. A
migration's `before` runs first in the same transaction and sees the stored documents as they were: it refuses the
migration, naming the shows, when a show has no game or two shows share one, because a rekey would lose one. It also
rewrites `show_state`'s `showId` to the old show's `gameId`. Old journal rows of `activate {show}` stay as they
are; they only feed the command-id memory. Later migrations take version 3 on.

`VACUUM INTO` writes a backup without blocking readers. The server takes one before every migration, at every game
activation, and on shutdown, and `bun run db:backup` takes one on demand. `bun run db:push` uploads one to R2, and
`bun run db:pull` replaces the file with it over the bucket's public URL, after a `pre-pull` backup. The newest 30 are kept, and the newest of
each reason, so a run of activations never evicts the only backup taken before a migration.

After a data commit the server reloads the World from SQLite instead of patching memory, so a cascaded delete can
never leave memory behind the file. A candidate measured a median of 1.22 ms to load 2,527 seed-shaped rows.

### Checks SQLite cannot make

Some rules span rows, which the document layout cannot express as SQL `CHECK` constraints. The store checks them
on every write and refuses the batch with `INCONSISTENT`.

- Both teams of a game play in the game's program.
- `TeamSeason.stats` and `PlayerSeasonStats.stats` have the sport of their team's program.
- A `game.apply` names the sport of its game.
- A `game.apply` names only players of the game's teams that season, and starters and the five on the floor only of
  their side's team. It fails with `NOT_IN_GAME` otherwise, so a typo cannot grow the live player lines.
- Every rundown cue names a graphic in the registry, and its params and overrides fit that graphic.
- The active game is not deleted. The store holds the active game, so it refuses the batch with `INCONSISTENT` and
  names the game. Another game must be activated first. Deleting any other game deletes its show and live state.
- A show is deleted only with its game. A batch that deletes a show row alone is `INCONSISTENT`.

## 3. The API

### One contract, one socket

The contract lives in `@dtv/api` and uses oRPC 1.15.7 (`oc`, `eventIterator`, `type`). The server implements it
with `implement(contract)`. Callers import `@dtv/api` and never the server, so no client's typecheck pulls in
SQLite.

| Procedure | Input | Output | Errors |
|---|---|---|---|
| `data.watch` | none | stream of `WorldSnapshot` | none |
| `data.apply` | `EditBatch` | `{ revision, skipped }` | `CONFLICT`, `INVALID_REFERENCE`, `DUPLICATE`, `INCONSISTENT` |
| `data.planRoster` | team, season, csv, prune | the plan, or the bad rows | none |
| `data.load` | program, season | the load's report: rows inserted and updated, skipped locks, warnings | `UNAVAILABLE`, and `data.apply`'s |
| `game.watch` | game | stream of `GameLive` | none |
| `game.apply` | `GameApplyInput` | `{ revision, live }` | `NOT_AUTHORITY`, `NOT_IN_GAME`, `NO_GAME` |
| `show.watch` | operator | stream of `ShowView` | none |
| `show.command` | `{ id, command }` | `{ revision, changed }` | `REJECTED` |
| `tools.statcrew.watch` | none | stream of `StatcrewFeed` | none |
| `tools.statcrew.start` | file, game | `StatcrewFeed` | `NO_GAME`, `NO_FILE` |
| `tools.statcrew.stop` | none | `StatcrewFeed` | none |
| `tools.allsport.watch` | none | stream of `AllsportFeed` | none |
| `tools.allsport.start` | port, game, score | `AllsportFeed` | `NO_GAME`, `NO_PORT` |
| `tools.allsport.stop` | none | `AllsportFeed` | none |
| `tools.allsport.ports` | none | the serial devices on the server | none |
| `tools.liveview.watch` | none | stream of `LiveviewFeed` | none |
| `tools.liveview.start` | game | `LiveviewFeed` | `NO_GAME`, `NOT_CONFIGURED` |
| `tools.liveview.stop` | none | `LiveviewFeed` | none |
| `outOfTown.watch` | none | stream of `OutOfTownBoard` | none |
| `outOfTown.setLink` | game, url or null | `OutOfTownBoard` | `INVALID` |
| `outOfTown.setShown` | game, shown | `OutOfTownBoard` | `INVALID` |
| `app.watch` | none | stream of `AppStatus` | none |
| `app.check`, `app.download`, `app.install`, `app.goBack`, `app.quit` | none | none | `UNAVAILABLE` |
| `output.watch` | bus | stream of `OutputFrame` | none |

There are no per-entity procedures. `data.watch` gives every client the whole World, and `data.apply` is the one
data write a client composes; `data.load` is an import the server plans itself. A live-data package needs only `data.apply` for reference data and `game.apply` for live state.

`tools.*` controls processes the server supervises, for the Tools page. A browser cannot start a process, so
`apps/server/src/feed-supervisor.ts` spawns a feed tool as a child, one supervisor each for `packages/live-statcrew`,
`packages/live-allsport` and `packages/live-view`. It keeps the child's last 200 output lines and its state (`stopped`, `running`, or
`exited` for a process that ended on its own), and stops it with a `stop` line on its stdin so the tool hands its field groups back
to the operator; a process that ignores it is killed after 5 s. Not SIGINT: on Windows that kills the child before it
can hand back. Each tool supplies its own argv and a `validate` that
says why a start is refused (`NO_GAME`, `NO_FILE`, `NO_PORT`, `NOT_CONFIGURED`). A tool stays an ordinary API client that also runs by
hand, and the server never imports it. `start` is idempotent: the same inputs while running change nothing, and other
values stop the old run first. The server's own SIGINT and SIGTERM handler stops every feed before it closes the
socket, so the handback lands. `tools.allsport.ports` lists the serial devices a console could be on:
`/dev/cu.*` on macOS, `/dev/ttyUSB*` and `/dev/ttyACM*` on Linux, and the non-Bluetooth COM ports in the registry on
Windows.

The live view feed goes the other way: it reads `data.watch`, `game.watch` and `tools.statcrew.watch` and posts whole
snapshots to the crew's live page, so it holds no field group. An operator saves the
page's URL and key on the Live view tab. The server keeps them in `live-view.json` beside the database, not in it, because
`db:push` uploads the database to a public bucket and a pull replaces it. It never sends the key to a client, and hands both to
the child as `LIVE_PUSH_URL` and `LIVE_PUSH_TOKEN` in its environment, which keeps the key off argv. Until something is saved,
those variables in the server's own environment serve, and `start` refuses with `NOT_CONFIGURED` without both.
It ends when its stdin closes too, so a crashed server does not leave it pushing.

`outOfTown.*` is the conference's other games on the active game's day (`apps/server/src/out-of-town.ts`). The server asks
ESPN's scoreboard every 10 s while a game is on or near and every 60 s otherwise, joins it with each game's stream link,
and hands the games to every bind as `context.outOfTown`. None of it is an entity or live state. The links, and ESPN's
last answer so that a restart changes nothing on air, are in `out-of-town.json` beside the database, for the reason
`live-view.json` is. When ESPN does not answer, the last scores stay up and the page says how old they are.
`setFeatured` puts a game in the large box. Each game carries its `box` and `featured`, and the order is saved with the
links, so a restart keeps it. Featuring over another featured game trades their two boxes and moves no other.
`DTV_ESPN_ORIGIN` points the server at a stand-in; the proof suites use one that nothing answers.

A browser may not read a stream from a host that sends no CORS headers, so the server relays them at
`/streams/<ESPN game id>/<hash of the link>/index.m3u8`. It rewrites every URL in a playlist to come back through itself,
signed, so the relay fetches only what a playlist an operator linked to names. A new link is a new URL, which is how
a renderer knows to start again.

A link is often good for minutes, while the stream it opened plays on from addresses of its own. So the server keeps what
each link last opened, beside the link: its master playlist, or the address it redirected to. A player that starts asks
the link first, for the newest addresses, and gets the kept ones when the link no longer answers with a playlist.
`stream-hold.ts` opens each link the moment it is pasted and then asks for its lightest playlist at a player's pace, so a
host that closes idle streams keeps this one. It downloads no video. A host that checks the link's own expiry on every
request still ends the stream for everyone, and only a new link brings it back.

`app.*` is the installed app, for the Tools page's App tab. The server owns the rules (`apps/server/src/app.ts`): one
step at a time, and no install, going back or database pull while a graphic is on program or a feed runs. `apps/desktop` supplies the
steps as an `AppControl`. A server run from a checkout has none, so its status has no version and every step is refused.

Every client talks over one WebSocket at `/rpc`, with `RPCHandler` from `@orpc/server/bun-ws` and `RPCLink` from
`@orpc/client/websocket` over partysocket's `ReconnectingWebSocket`. The controller holds about five streams at
once. Over HTTP/1.1, server-sent events would use five of the six connections a browser allows per host. When the
socket drops, the link ends every open call, and the `watch` helper opens each stream again. A candidate's probe
killed the server, started a new one a second later, and saw the new server's value 1,519 ms after the kill.
`perMessageDeflate` is on, because a World snapshot is about 430 KB of JSON and 34 KB compressed.

A frame that oRPC cannot decode is logged and dropped, and the server keeps serving. A stream that throws ends
with an error for its caller only.

The `?client=` label on the socket names the caller in the journal. It is not authentication. The design trusts
the local network.

### Streams send whole values, newest only

Every `watch` yields complete values. A change marks the stream dirty and wakes it. The stream recomputes its value
and sends it only if it differs from the last one sent. Newest-only holds at the stream, which skips the values a
slow consumer never pulled, not in the socket's send buffer, which still delivers what it holds in order. A client
that reconnects has caught up as soon as its first value arrives.

Each stream wakes only on the changes its value reads. `data.watch` wakes on data commits and compares revisions.
`game.watch` wakes on live changes and on data commits, which add and remove games, and compares its game's state.
`show.watch` wakes on data, live, and show changes, because a cue's label and error come from its bind, which may
read the live game. `output.watch` wakes on data, live, show, and clock changes. A clock tick therefore never
serializes the World.

### Show commands carry ids

Live commands are absolute and data puts are whole documents, so a repeat of either changes nothing. Show commands
include `toggle`, which is relative by nature, and a client cannot tell whether a command sent just before a drop
landed. So `show.command` takes a client-chosen `id`. The server remembers the last 256 ids and answers a
repeated id with the first result instead of applying the command again. After a restart it recovers the ids of
commands that changed state from the journal. A rejected or unchanged command is remembered only in memory,
because repeating it changes nothing.

### oRPC version

The design pins `^1.15.7`, which installs 1.16.0. The v2 line is in beta. Three files import oRPC:
`packages/api/src/contract.ts` and `client.ts`, and `apps/server/src/router.ts`. Moving to v2 renames
`@orpc/server/bun-ws` and `eventIterator`, and the server and every client must move together because the wire
format changed.

## 4. Show and playout

All of this is pure and lives in `@dtv/playout`. The server runs it for the live show. The site runs the same code
in the browser over a fixed World.

### Layers

Graphics that share a screen region share a layer. A take on a layer replaces what is there, out and then in, so two
graphics that would overlap are never on air together.

| Layer | Graphics |
|---|---|
| `bug` | Scorebug, Score to Break, Halftime Adjustments; for wrestling, Bout Scorebug and its Score to Break |
| `lower` | Player, staff, team, and talent lower thirds, Starting Five, Player To Watch, Player Of The Game, Matchup Locator lower third, Burning Question, the Scorebug Sliders; for wrestling, Bout Matchup, Wrestler Lower Third, Bout Result |
| `card` | Matchup Locator, Halftime Statistics, Conference Standings, Press Conference, Halftime Slate, Bars Slate; for wrestling, Probable Lineups and Dual Scorecard |

An entry can name layers it covers in `clears`. The double and triple talent lower thirds clear `bug`, because they
overlap the scorebug. Press Conference clears `bug`, and the Halftime Slate and Bars Slate clear `bug` and `lower`, because they fill
the frame. The Bout Matchup clears `bug`, and Probable Lineups and the Dual Scorecard clear `bug` and `lower`. Take, air, and toggle share one placement rule. Putting a graphic on air takes off the layers
it covers, and putting a graphic on a covered layer takes off the graphic that covers it. A take whose preview holds
both puts only the covering graphic on air, so the two are never on air together.

### Free panel and rundown

A cue is a graphic id, its params, optional overrides, and a note. The free panel is derived, not stored. It lists
every registry entry that has a `free(context)` function, with params computed from the show. The scorebug's params
are `{}`. The owner keeps the panel to two buttons for now (2026-10-21): the scorebug on 1 and Score to Break on 2.
The talent lower thirds are rundown cues. The show page and every sport's scorebug page show the panel, with the same
number keys. An entry whose `free` returns null gets no button. The rundown is `Show.rundown`, an ordered list of cues edited through
`data.apply` with a `basis`.

### Preview and program

Program is one shared bus, because there is one output. Each operator has their own preview. A take sends the
taker's preview and nobody else's, so one operator can never put another operator's half-built cue on air. Every
operator still sees every preview. There is no shared preview bus: a multiviewer or a second screen follows one operator with
`/renderer?bus=preview&operator=<id>` (the owner's answer of 2026-10-21).

`/renderer/out-of-town` draws a third kind of bus, `{ kind: 'always', graphic }`: one graphic with its default params, up
for as long as the page is. `alwaysBus` makes it from the registry on every projection, so it is not in the show's state and
no take or clear reaches it.

A slot is a cue on a bus, frozen when it was cued. It holds the graphic, the params, the overrides, the ref it
came from, and its step. It does not hold a `Cue`, because a free-panel graphic has no cue id. Binds still read
the live World and live game, so a corrected name or a new score shows at once. An edited rundown cue reaches air only through `refresh`. A new slot id on a
layer is what tells a renderer to play out and then in.

| Command | Effect |
|---|---|
| `cue operator ref alone?` | Into my preview, on the graphic's layer. With `alone`, as every scorebug page's Preview sends it, my preview's other layers empty in the same step; a refused cue leaves them. The same cue with equal params keeps its slot, and changes nothing if there is nothing to empty. |
| `uncue operator layer` | Out of my preview. |
| `take operator` | Each layer of my preview goes to program, and what it overlaps comes off. My preview empties. |
| `air operator ref` | Straight to program, for free-panel keys, and what it overlaps comes off. No change if that cue is already on air. |
| `toggle operator ref` | Clear it if it is on program, else air it. |
| `clear layer slot?` | Off air. With a slot id, only if the layer still holds that slot. |
| `clearAll` | Everything off air. |
| `step layer slot to` | Moves a graphic to step `to`. A step past the last takes it off air; a graphic without steps has one, so Next takes it off. |
| `refresh layer slot` | Re-reads the on-air cue's params from the rundown. Refused if the cue now names another graphic. |
| `patch layer slot overrides` | Replaces the on-air overrides, for a last-second text fix. A resend changes nothing. |
| `activate game` | Makes a game, and so its show, active, takes a backup, and empties previews. Program stays on air. Refused for a game that does not exist; a game with no Show row runs with an empty crew and rundown. |

### Two operators at once

The server applies commands one at a time. bun:sqlite is synchronous and the server is one process, so each command
is one reducer step and one transaction that nothing interleaves with.

| Situation | Result |
|---|---|
| A and B cue different lower thirds | Each lands in its owner's preview. Nothing collides. |
| A and B both take a lower third | The later take wins the layer. The renderer plays the first out and the second in. |
| A clears the lower third as B takes a new one | A's clear names the slot A saw. If B's take landed first, the clear changes nothing. |
| A and B both press Next on Starting Five | Both send `to: 1`, computed from the step they saw. It moves once. |
| A and B both press +2 for one basket | Both send `score home 74`. The score is 74. |
| A and B both press toggle on the scorebug | It goes on, then off. A surface that knows the state sends `air` or `clear`. |
| A person edits a player while a feed writes stats | Different documents and different writers. Both land. |

### Keyboard, mouse, and other control surfaces

Every way of running the show sends the same `show.command` calls. The controller binds keys and clicks to them
for now. A Stream Deck plugin or another surface later is one more client of `@dtv/api`, with no server change. A
surface that shows the on-air state sends `air` and `clear`. A surface with no display of its own sends `toggle`,
which the server decides against the current program.

The owner chose the controller's design on 2026-10-21, from four rounds of questions and three wireframes:

- A dark, dense broadcast console for laptops (1440 x 900 first), with red for program and green for preview,
  set in IBM Plex Sans and Mono. React Aria Components with plain CSS and the tokens in
  `apps/controller/src/app/tokens.css`.
- The show page has three columns. The free panel, the on-air layers and an inspector for the selected cue are on
  the left and the rundown is in the middle, at equal width. The right rail holds my preview,
  Take, Next and program, then thumbnails of the other operators' previews. The live game (score, clocks, period, possession, timeouts, fouls, bonus) shows along the bottom, read only.
- The data page has a team list on the left, tables per team (roster, staff, season stats, team and branding) in
  the middle, and the selected record on the right. Its Games list shows each game with its crew and rundown; a
  selected game shows its fields, its crew editor and Make active. Each locked field shows who locked it and when, and unlocks
  with a click. A roster import shows a diff table before it applies. A refused edit shows theirs beside yours.
- The Out of Town page (`#/out-of-town`) has a row per game: its stream small and silent, the score, the HLS link,
  Hide or Show video, and Feature. Cue rows for both graphics are above and the scorebug page's monitor rail is on the right.
- The tools page (`#/tools`) has a tab list down the left side, one row of a table in
  `apps/controller/src/tools/registry.ts` per tool, and each tab deep-links as `#/tools/<id>`. The StatCrew tab
  starts and stops the live-statcrew feed and shows its state and log. The AllSport tab does the same for the
  live-allsport feed, with a port field that lists the server's serial devices and a Score switch. The Live view tab has
  a form for the live page's URL and key, then the game, and its log names the host the feed pushes to. AllSport's game list holds basketball
  and wrestling games; the StatCrew and Live view tabs' hold basketball only (`FEED_SPORTS` in `@dtv/api`, which the server's `validate` also reads).
- Keyboard first, with every action also on a click. Space takes, Up and Down
  select a rundown row and my preview follows it, Enter cues the selected row again, N is Next (it takes a one-step graphic off air), Esc clears my preview, Shift+Esc clears the program lower third, and 1 to 9 air the free panel.
  Keys do nothing while typing. Only Clear All is guarded, by a hold or a second press.
- The controller changes only the game's period and phase, from the score bar's period dropdown over `game.apply` as
  `operator`, and only while the operator holds the clock group. Phase 5 had game keys and other score-bar controls;
  they were removed because a live data feed drives the rest of the game over `game.apply`. `?` lists every key, from the same
  table the key handler reads.
- A show command that the socket drops is sent again, under the same id, until the server
  answers or 10 s pass. Its control shows it pending meanwhile, and a plain failure after.

- The App tab shows the installed app's version and checks for, downloads and installs updates, goes back a version,
  pulls the shared database and quits, each on a click. A pull reloads open controllers, because revisions start over and
  an edit begun on the old data must not be saved. A controller page left open across an update offers a reload in the top bar.

### The clock

The server keeps one timer, set to the earliest `nextChange` across live games. That is the next second change
above a minute, the next tenth below it, or the next shot-clock second. When the timer fires, output streams
re-project. Renderers never tick a clock, so every output shows the same digits.

A registry entry that shows the time of day declares `ticks: 'second'` (the Bars Slate does). While any slot on
program or in any operator's preview holds such a graphic, the timer also fires at the next whole second. The store
sets the timer again after every show command, so a take or clear starts or stops it at once.

## 5. Graphics and the renderer

### One registry entry per graphic

```ts
export const scoreToBreak = defineGraphic({
	id: 'basketball-v2/score-to-break',
	scene: SCENES.score_to_break,
	params: z.object({ side: z.enum(['left', 'right']).default('left'), status: z.string().min(1).optional() }),
})({
	name: 'Score to Break',
	sport: 'basketball',
	layer: 'bug',
	demo: { side: 'left' },
	site: 'full-frame',
	free: () => ({ side: 'left' }),
	label: (params) => `Score to Break · ${params.side}`,
	bind(params, context) {
		const { sides, program } = requireGame(context);
		const live = requireBasketball(context);
		return { alignRight: params.side === 'right', awayScore: live.score.away /* ...every property */ };
	},
	frozenOnAir: ['alignRight'],
	exitSignal: '_onScreen',
});
```

Each entry names the `sport` whose games offer it, or `null` for a graphic any game can play (the slates, the talent
and staff lower thirds, a team). `graphicsFor(registry, sport)` in `@dtv/playout` lists what a show offers: its game's
sport's entries and the null ones, or every entry when no game is active. The free panel reads it, and so should every
picker. `GRAPHICS` in `@dtv/graphics` joins the sport packages; a wrestling entry may play a basketball-v2 scene, as
`wrestling-v2/score-to-break` does.

A bind is pure. It returns every public property except `isPlaying`, which the renderer owns, so a misspelled
property fails to compile. `defineGraphic` takes two calls so that `free: () => ({ side: 'left' })` keeps its
literal type. A file of `@ts-expect-error` cases in `bun run check` proves the types refuse a misspelled property,
a wrong value kind, `isPlaying`, and a bad internal property name.

### Scene facts come from the .rml

`packages/playout/scripts/scene-codegen.ts` reads each `.rml` of each package `bun run codegen` names and writes
that package's `scenes.gen.ts`. The file holds the
artboard, the state machine, the view model, every timeline's length in milliseconds, the public and internal
properties with their kinds, and the Default instance's values. `--check` fails when the file is stale. The codegen refuses a scene without one
artboard, one state machine, a Default view-model instance, a public boolean `isPlaying`, and `Intro` and `Outro`
timelines. Numbered properties become groups (`row1Team` to `row13Streak` is group `row`), so a bind returns rows
and the projector writes the numbered names.

Durations now come from the timelines, so the OGraf rule of keeping definition durations in sync with the scenes
goes away. The golden test binds each entry's `demo` against the seed data and compares the result with the
scene's Default instance. It proves the bind, the seed, and the scene agree, and it fails while a scene has no
entry.

### Two rules in the projector

The projector uppercases every string property once. It also binds an image URL for every image property. A bind
returns `null` for a missing image, and the projector binds `/assets/images/blank.png` in its place. The player
lower third binds the headshot placeholder instead. A scene's embedded test logo therefore never reaches air.

### The four behaviours OGraf carried

| Behaviour | Here |
|---|---|
| Burning Question waits two frames before `isPlaying` | Every graphic does. The renderer writes values, waits two frames, then sets `isPlaying`. The answer is step 1, so Next reveals it and every take starts at the question. |
| Step graphics | `steps: { count, values(step), transition }` in the entry. A step is one more value written. |
| Score to Break holds `alignRight` until `_onScreen` reads 0 | `frozenOnAir: ['alignRight']` and `exitSignal: '_onScreen'`. |
| Motion headshot overlay | `overlay: { kind: 'motion-media', ... }` in the entry, drawn by one renderer module. |

### Each layer is a state machine

`createRenderer({ host, registry, rivUrl, blankImage })` returns `render(frame)` and `dispose()`. It holds no data
and runs no binds. One module serves the `/renderer` page, the controller's preview and program monitors, and the
site. Each layer runs this table, as a pure function of state and event that returns effects:

| State | Event | Next state and effects |
|---|---|---|
| empty | a frame | loading: create the instance, write values, decode images, wait two frames |
| loading | any frame | loading, with the newest frame pending |
| loading | loaded | entering (set `isPlaying`) after writing a pending frame for the same slot, or straight to a pending frame for another slot |
| loading | load failed | empty. The layer does not load that slot again until a new slot arrives. A pending frame for another slot loads. |
| entering | a frame for the same slot | entering, writing the changed values except `frozenOnAir` ones. A step change waits. |
| entering | another slot or none | entering, with the change pending. The intro finishes first. |
| entering | intro done | on, or leaving if a change is pending |
| on | a frame for the same slot | on, writing changed values except `frozenOnAir` ones. A step change writes the step's values and enters again for `steps.transition`. |
| on | another slot or none | leaving (clear `isPlaying`) |
| leaving | any frame | leaving, keeping only the newest pending frame |
| leaving | exited (the exit signal, or the outro's length) | dispose, then loading the pending frame, or empty |
| any | a frame whose bind failed | unchanged. The layer keeps what it shows, whatever slot the frame names. |

`entering` covers any animation that must land before the next change: the Intro, or a step's transition timeline.
A step change during one is held and played when it lands.

Layers run independently, so on program the scorebug stays up while a lower third comes and goes. With
`sequential: true`, as the controller's preview monitors set it, a layer that reaches `entering` holds its `isPlaying`
until no other layer is `leaving`. A preview shows one cue at a time, so a cue on another layer starts its intro only
after the last cue has played out.

The intro finishes before an outro starts because of how the scenes are built. In `basketball_scorebug.rml`,
clearing `isPlaying` during the Intro jumps to the Outro state with no exit time, and the Outro resets to its own
first frame. A half-played intro would snap to the full pose before leaving.

`instance.ts` is the only module that touches Rive. It loads with `new Rive({ riveFile, canvas, artboard,
stateMachine, autoBind: false })` and binds the Default view-model instance by name. One `RiveFile` per `.riv` is
fetched once and shared. Images go through one cache that counts users and calls `unref()` when the last one lets
go. The runtime is `@rive-app/canvas-single`, which inlines its wasm, because `@rive-app/canvas` fetches its wasm
from a CDN that a venue network may block.

### Video over a scene

A Rive scene cannot draw a live stream. An entry's `videos` says which of its boxes hold one: `tiles` gives each box's
stream, place and whether it is shown, in stage pixels, and `intro`, `stagger` and `outro` are the scene's frames at
which a box may open and close. `overlays/video-wall.ts` lays a `<video>` over each and writes how far it is open to
the scene's own number (`showing`), so the score bar changes over with it.

`place` names the scene's numbers for where each box stands. The wall alone writes them (`owns`), because a box's video
and score bar must move as one. When a tile turns up in another box, the two boxes trade contents and places in one
frame, which shows nothing, and then travel for 44 frames (`overlays/place.ts`). The canvas draws the numbers written
the frame before, so each video is styled one frame after them. Videos stand over the whole canvas, so one that passes
behind another box is clipped to what that box leaves uncovered. The `<video>` is never replaced or moved in the document.

The players belong to the renderer, not to the graphic (`overlays/streams.ts`). `OutputFrame.streams` names every
stream there is, and `/renderer/out-of-town` (`streams: 'always'`) plays them all from the first frame, hidden or not, so
a game is live the moment it is shown. Program (`'aired'`) starts them when the full screen airs and stops them when it
leaves, because the owner airs it from the other page and two copies of every stream would be waste. A monitor (`'shown'`, the default) plays one only while its box
shows it, at the lowest quality. A box shows a stream only while its clock moves: one frozen for 4 s goes back to the
score, and one lost for 15 s starts again. Every player is muted at volume 0, and is muted again if anything changes
that.

### The site

The site build seeds an in-memory database and writes `world.json` with the snapshot and one demo game per sport,
each with its live state and a show with one cue per graphic it plays, from each entry's `demo`. A graphic for any
sport plays on the basketball game. The seed starts the wrestling dual before its first bout, so the site plays it at
the moment the wrestling scenes show (`demoDual` in `@dtv/wrestling-v2`, which the golden test uses too). It copies the signed scenes, the images the cues bind,
and the fonts. In the browser, `createLocalShow` (in `@dtv/playout`, pure) runs the same reducer and projector as the
server over that fixed World, and the same renderer draws it. The site needs no server.

A person's edit on the site is a rundown edit: `edit` rewrites the cue's params or overrides in the local show and
refreshes the slot on air. A property in `frozenOnAir` takes the graphic again, because the scene reads it only
before the intro.

## 6. The installed app

`apps/desktop` compiles the server, its pages and the three feed tools into one executable with `Bun.build`, and
Velopack packs it with `assets/` and `build/riv/`. A feed is the same executable started with the feed's name. The
npm `velopack` package and the `vpk` tool in `.config/dotnet-tools.json` must be the same version.

- **Velopack replaces the install folder**, so nothing the show writes is in it. `src/paths.ts` names the data folder.
- **An update is on trial until it serves.** Before an install, `src/app.ts` stops the feeds, takes a `pre-update`
  backup and writes `update.json`. A version that throws while starting is swapped for the one before it at once; one
  that dies without a word is swapped the next time the app is opened. `src/record.ts` holds those rules.
- **On macOS the app leaves Finder at once**: it starts itself again as a process Finder does not know, because Finder only
  points at an app it already runs, and opening the app again must open the controller. Its installer offers only the
  user's own Applications folder, because in the shared one every update would ask for a password.
- **The version before is kept on the machine**, in `<data>/previous`, so going back needs no network.
- **The database goes back only if it must**: when the backup's schema differs from the file's, or when the older
  version cannot open the file. `restore` in `@dtv/db` backs up the newer file first.
- **A database pull restarts the server, not the app.** `src/app.ts` downloads and checks the shared copy beside the
  database, takes its graphics off air, asks again whether the server may stop, then swaps the file and serves it. If that
  fails it serves the `pre-pull` backup. `pull.ts` in `@dtv/db` has the steps, which `db:pull` shares.
- **`/renderer` reloads itself** after a version change, once nothing is on air, because its code came from the old one.
  `/renderer/out-of-town` always has its graphic up, so it reloads at once.
- **The feed is a static folder** in the public `dtv-app` R2 bucket. `scripts/release.ts` uploads the packages before
  the feed files, `releases.win.json` and `releases.osx.json`, so an install never sees a version that is not all there.
  Each transfer is tried up to six times (`retry.ts`), and a release that gives up first lets its other uploads end.

`scripts/e2e.ts` proves all of this against an installed copy, on Windows and macOS in GitHub Actions.

## 7. Build order

Each phase ends in a check that runs on the real artifact.

| Phase | Lands | Gate |
|---|---|---|
| 2.1 Data | workspaces, `@dtv/domain`, `@dtv/db`, the seed | typecheck, tests on a real SQLite file, a second seed writes nothing, a second migrate does nothing, lock and basis tests, the teams.json warnings |
| 2.2 Live | `@dtv/api`, the show reducer and projector, the scene codegen with two registry entries, `apps/server` | a second client sees the first client's writes over the WebSocket, streams reconnect after a server restart, the clock re-projects on its boundaries |
| 3 Renderer and site | the other registry entries, `@dtv/renderer`, `/renderer`, the signed `.riv` build, the site on the new renderer, then `ograf/` deleted | the golden test for all 17 scenes, `/renderer` frames compared with the phase 0 captures, the site build |
| 4 Controller | wireframes first, then the show page and the data page | two controllers in two browsers stay in sync; every graphic goes through preview, take and program |
| 5 Show day | game keys, resend through a drop, saved shows, the verify skill | a scripted game from tip-off to final through the controller and `/renderer` in Chromium, with a server kill mid-half (OBS left out at the owner's request) |

## 8. Open questions for the owner

- Is a Player as one roster spot per season right, or do career stats across seasons matter soon?
- Should the scorebug say `2ND HALF` (as Score to Break does) or `2ND PERIOD` (as its own scene does)? Women's
  games have quarters.
- Is Saint Joseph's secondary colour `#101010` or `#a7a9ac`? Three scenes say one and two say the other.
- When `/renderer` reloads mid-show, the graphics on air play their intros again. Is that acceptable, or should
  they appear without the intro?
- Are sponsorships the same for every show, as designed, or set per show?
- The seed covers both basketball programs for 2026-27 at all 361 schools, from the men's list. Is that the right
  scope?
- What header does the learfield-roster-app CSV export use? The column map is a guess until checked.

## 9. How this design was chosen

Four models designed the system from the same brief and grounding: Opus, Fable, Sonnet, and Haiku. Each wrote a
design and a typechecked sketch, scored on six criteria (domain fidelity, ownership and sync, interface depth,
playout correctness, buildability, and data lifecycle). The Opus design scored highest (27 of 30, against 25 for
Sonnet, 20 for Fable, and 17 for Haiku) and is the base. A cross-model judge was started and then skipped at the
owner's request, so no independent judge confirmed the pick.

The base contributed the one-writer store, per-operator previews, slot-scoped clears, absolute live commands, the
one-socket transport with its reconnect probe, zod as the only schema with JSON documents in SQLite, the registry
entry shape, and the scene codegen.

Parts taken from the other designs:

- From Sonnet. Field locks and the origin rule, import warnings, finishing the intro before the outro, not
  reloading a failed slot, command ids, and compile-time tests of the registry types.
- From Fable. Per-program branding overrides.
- From Haiku. Checking that stat and live-state sports match their team and game.

Changes made during the synthesis:

- `step` names the target step instead of a delta, for the same reason live commands are absolute.
- The renderer does not preload the next graphic during an outro. That removes a state from the table, and it can
  come back if a measured take is too slow.
- The seed has no overwrite mode. With field locks, a reset is an unlock followed by an import.
- School colours are two flat fields, so a person can lock one without the other.

Rejected:

- Server-sent events over HTTP, for the six-connection limit.
- Binds in the browser, because every output would need the data, the rules, and a clock, and two renderers on
  different code could show different text.
- One shared preview guarded by a revision on `take`. It detects the conflict by refusing a take mid-show, where
  per-operator previews remove the conflict.
- A wide API of 28 to 32 procedures.
- Drizzle tables as the source of truth. Sport unions still need zod, which means two schema languages, and storage
  would become the root of the browser-side domain types.

Three of the four designs set values, wait two frames, and then set `isPlaying` for every graphic. Three derive
scene facts from the scenes, and three send every show change through one command union. Those choices are in the
synthesis without debate.
