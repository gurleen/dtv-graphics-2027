---
name: game-prep
description: Prepare the DTV show for a game day (Drexel MBB or WBB) - load the latest records, stats and rosters, check both rosters and staff against the schools' official sites, add the opponent's staff, download headshots for background removal, build the show's crew and rundown, prove every cue binds, and push the DB to R2. Use for "prep tonight's game", "get the data/rundown ready for <opponent>", "fetch players/staff/headshots for <game>", or "push the db" before a broadcast.
---

# Game prep

Everything lives in `data/db/dtv.sqlite`; the show machine pulls it from R2 (`bun run db:pull`). A prep
run changes only that file and `data/headshots/`, never the repo's tracked files. The scripts in
`scripts/` write through the server's own store (`apps/server/src/store.ts`), so every write is journaled,
validated and backed up exactly as the controller's would be.

Run every command from the repo root. `S` below is your scratchpad.

## 0. Preconditions

1. **The server must be stopped.** `lsof -t data/db/dtv.sqlite` prints nothing. `store.ts` refuses otherwise.
2. **Local must not be behind R2.** Compare the journal heads:

   ```sh
   curl -sS -o $S/r2.sqlite "https://pub-80c21300152e43be9c3d1b41cf8aba59.r2.dev/dtv.sqlite?v=$RANDOM"
   sqlite3 $S/r2.sqlite "select max(seq) from journal"; sqlite3 data/db/dtv.sqlite "select max(seq) from journal"
   ```

   If R2 is ahead, someone used the show machine since: `bun run db:pull` first (it backs up the local file).
3. **Find the game.** Home games come from the sportsdataverse load. Ids are
   `<season>/<date>/<away team>.at.<home team>`, teams are `<school>-<mbb|wbb>`:

   ```sh
   sqlite3 data/db/dtv.sqlite "select id, doc->>'startsAt', doc->>'title' from games where id like '%<YYYY-MM-DD>%'"
   ```

   The opponent's ESPN id (headshots, ESPN API) is `select doc->>'espnId' from schools where id='<school>'`.
   Drexel is 2182; Saint Joseph's 2603; Penn State 213.

## 1. Season data

```sh
bun .claude/skills/game-prep/scripts/store.ts load mbb      # or wbb; a season arg defaults to 2026-27
```

This is the data page's `Load…` button: every D-I team's record, streak, team and player stats, rosters
(ESPN), and Drexel's home games. Read the two teams' records back from `team_seasons` and sanity-check them
against the schedule in step 3.

## 2. Rosters and staff against the official sites

```sh
bun .claude/skills/game-prep/scripts/official.ts <team id> <sidearm roster url>
```

for both teams (Drexel: `https://drexeldragons.com/sports/mens-basketball/roster`, or `womens-basketball`;
SJU: `https://sjuhawks.com/sports/...`). It lists jerseys missing on either side, name/position/class
differences, the coaches page's staff, and the staff the DB has.

- **Fix real differences** with a manual batch of full player docs (read the doc, change the field, put it
  back): it locks the field so the next load keeps it. Accents (ESPN's "Jagre" is "Jägre"), `R-So.` →
  `redshirt: true`, `5th`/`Gr.` → `GR`, `G/F` are the usual ones.
- A **missing player** gets a row via a full put with id `<team>@<season>/<last>-<first>` (slugified).
- **Staff**: if the team has none for the season, write an import batch. Shorten titles for the lower third
  (drop "Men's Basketball", "Head Men's Basketball Coach" → `Head Coach`), keep coaches, operations,
  trainer and strength staff; skip graduate managers and communications staff. The head coach's `detail` is
  `Nth season` at that school, from the bio page. Shape:

  ```json
  { "edits": [ { "op": "put", "kind": "staff", "onExisting": "keep", "value": {
      "id": "saint-josephs-mbb@2026-27/donahue-steve", "teamId": "saint-josephs-mbb", "seasonId": "2026-27",
      "firstName": "Steve", "lastName": "Donahue", "title": "Head Coach", "detail": "2nd season" } } ] }
  ```

```sh
bun .claude/skills/game-prep/scripts/store.ts apply $S/staff.json --import
bun .claude/skills/game-prep/scripts/store.ts apply $S/players.json          # manual: locks what it changes
```

## 3. Schedule and projected starters

```sh
bun .claude/skills/game-prep/scripts/espn.ts mbb 2182 <opponent espn id>
```

Games played with scores, the next three, and the starters of each team's last two games. Use the starters
for a projected `starting-five` (note "Projected … confirm at the table") and Drexel's next game for the
press conference overrides (`nextGameOpponent` like `AT PENN` / `VS AMERICAN`, `nextGameDate` `MM/DD/YY`).

## 4. Headshots: download, then hand off

```sh
bun scripts/headshots.ts fetch <espn id> <mbb|wbb> <sidearm roster url>
```

Files land in `data/headshots/<espnId>/<program>/<jersey>.png`. Check Drexel's folder covers every jersey
on its roster too; fetch it again if not. **Never push a headshot that still has its background.**

Remove backgrounds with Cloudflare image transformations (`segment=foreground`). Every Cloudflare step here
(the cut-outs, `headshots:push`, `db:push`) runs through `bunx wrangler` and its login, which is the DTV
account (`bunx wrangler whoami` shows account 5d1327e34a50e7f692ce2c587f35be93). Don't ask the user for an API
token; if wrangler is on another account, see step 7.

```sh
bun .claude/skills/game-prep/scripts/cutout.ts data/headshots/<espnId>/<program> $S/cutout
```

It stages each original under `dtv-images/_staging/` (images.dragonstv.io; transformations were turned on
for the dragonstv.io zone on 2026-11-20), saves the full-size transparent PNG, and deletes the staged copy.
The schools' sites refuse Cloudflare's fetcher, which is why the originals are staged rather than
transformed from their URLs. Review the cut-outs on a dark background before installing them: render an
HTML grid of `$S/cutout/*.png` over a team-colour gradient with Playwright's Chromium and look at hair and
shoulder edges. The macOS Finder quick action (Remove Background) is the fallback, and only the user can run it.

```sh
cp $S/cutout/*.png data/headshots/<espnId>/<program>/
sips -g hasAlpha data/headshots/<espnId>/<program>/*.png | grep -c "hasAlpha: yes"   # every file
CLOUDFLARE_ACCOUNT_ID=5d1327e34a50e7f692ce2c587f35be93 bun run headshots:push
```

Spot-check a few from `https://pub-64b137d0bba74538ba1be1f9a07df1ce.r2.dev/<espnId>/<program>/<jersey>.png`
with `cmp` against the local file.

A replaced headshot already in the bucket needs `--force`, and the show server's `data/cache/headshots`
copy deleted.

## 5. The show: crew and rundown

The show row's id is the game id. Start from the last real show of the same program
(`select id, doc from shows order by id`; the `2026-11-08` SJU MBB show is a demo, not a template).

- **Crew**: MBB has been Rob Brooks (play-by-play) and Mike Tuberosa (analyst); WBB Ari Bluestein and Pam
  Durkin (analyst on the left of the double). Ask if unsure; `select id, doc->>'role' from talent`.
- **Cue shape**: `{ "id": "<graphic>-<6 hex>", "graphic": "basketball-v2/<graphic>", "params": {}, "overrides": {}, "note": "" }`.
  Params are per graphic, in `graphics/basketball-v2/graphics/<graphic>.ts`.
- **Usual order**: `bars-slate`, `coming-up-next`, `matchup-locator`, `matchup-locator-lower-third`,
  `talent-lower-third-double`, a `player-to-watch` per team (season stats by default: pick each team's
  leading scorer from `player_stats`), `starting-five`, `staff-lower-third` per head coach, `halftime-slate`
  (`window: open`), `halftime-statistics`, `halftime-adjustments` (empty, "Fill in at halftime"),
  `player-of-the-game` (placeholder, "pick after the game"), `press-conference` (`side: home` + next-game overrides).
- **Big 5 games** (Drexel's pod games, MBB): set the game's `title` to `Big 5 Classic` (the matchup lower
  third's event tab) and add `big5-format`, `big5-pod-schedule`, `big5-stakes`, `series-history-carousel`,
  `big5-champions`, and `series-history` (the in-game bug). Their data is hard-coded in
  `graphics/basketball-v2/graphics/big5.ts` (pods, results, series): if a pod game has been played since,
  that file needs the score, which is a code change, not prep. Check `big5-stakes`' default text still
  reads right for the pod's state.

Write `{ "edits": [ { "op": "put", "kind": "game", "value": <full game doc> }, { "op": "put", "kind": "show", "value": { "id": <game id>, "crew": [...], "rundown": [...] } } ] }`
and apply it (manual). `store.ts` checks every cue's params and overrides against the registry first.

## 6. Prove it

```sh
bun .claude/skills/game-prep/scripts/proof.ts <game id>
```

Copies the DB to a temp file, activates the game, cues each rundown entry to a preview bus and prints the
values `/renderer` would draw, or the bind error. It must end `all N cues bind`. Read the values: records,
coach seasons, starters' names, next game.

## 7. Push the DB

```sh
bun run db:push
```

then re-download from R2 (step 0's curl) and check `max(seq)` and the show's rundown length match local.

`db:push` uses wrangler's login, like the cut-outs and `headshots:push`. The `dtv-db`, `dtv-headshots` and
`dtv-images` buckets are in the DTV Cloudflare account; if wrangler is logged in to another account
(`bunx wrangler whoami`, e.g. Sharing Excess) uploads fail with `401 Authentication error`. Do not log wrangler
out of the other account yourself: ask the user to run `bunx wrangler login` with the DTV account. Only if they
can't, a DTV R2 API token works for any of these commands: prefix it with
`CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=5d1327e34a50e7f692ce2c587f35be93`.

## Report

Tell the user: both records, roster fixes made, staff added, the projected fives, the rundown in order
with any notes, which headshots were cut out and uploaded, and whether the DB push landed.
