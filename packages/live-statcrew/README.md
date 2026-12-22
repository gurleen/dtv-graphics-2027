# @dtv/live-statcrew

Watches a StatCrew basketball XML file and writes its box score, timeouts and bonus into a game on the running show server, through
`game.apply`. It is a separate process that imports only `@dtv/api` and `@dtv/domain`.

## Run it

```
bun run live:statcrew --file=<path> --game=<GameId> [--server=ws://localhost:8975/rpc] [--source=statcrew]
```

`--game` is a game id from the data page, such as `2026-27/2026-11-08/saint-josephs-mbb.at.drexel-mbb`. The tool
stops with a message if the game is not in the server's data or is not basketball. Bad arguments print the usage and
exit 2.

It polls the file's stat every 500 ms, because StatCrew replaces the file rather than writing in place. A file that
does not parse, such as a half-written one, is logged and skipped until the next change. A push that matches the
last one sent is skipped.

## What it writes

| Group | Commands |
|---|---|
| `stats` | `teamLine` for each side, from `<totals>`; `playerLine` for each player; `starters` for a side when exactly five matched players have `gs="1"`; `onCourt`, `pointsFrom`, `shots`, `officials`, `timeouts` and `bonus`, all below |

A StatCrew player joins a roster spot by jersey: the `uni` attribute against `Player.jersey`, both strings, so `0`
and `00` differ. Rosters come from the server's data and follow edits made while the tool runs. A player with no
roster spot is logged once as `home #23 SMITH,JOHN` and gets no command. The server refuses a whole batch that
names a player who is not in the game, so one unknown player would otherwise stop every update.

## Timeouts and bonus

The file has no count of either, so the tool works them out for the current period, `<status period>` (or the last
play's period on a file without one). Regulation is `<rules prds>`: 2 is halves, 4 quarters, and a file without it
goes by the game's program. With neither a status nor a play, the tool leaves both alone.

- **Timeouts left**: four a game, less each `TIMEOUT` play charged to the side. Media timeouts (`type="MEDIA"`) are charged
  to a team in the file but do not count. Halves carry at most three into the second half; each overtime adds one.
- **Bonus**: a side is in the bonus when the other side has 7 team fouls in the half (halves) or 5 in the quarter
  (quarters), from `<totals><statsbyprd pf>`. Overtime counts with the last regulation period. `<rules fouls>` is the
  foul-out limit, not the bonus.

These are NCAA rules. A different timeout allotment would be a change to `commands.ts`.

## The five on the floor

`onCourt` is the players marked `oncourt="Y"`, for each side. When the file marks any number but five, or marks a
player who is not on the roster, the tool sends nobody instead of leaving the last five up. A file with no `oncourt` at
all leaves the game's five alone. When the tool stops it sends nobody for both sides, because no one follows the
substitutions any more. The operator can then pick the five on the Scorebug page.

## Points by kind

`pointsFrom` is each side's points in the paint, off turnovers, on second chances, on the fast break and from the bench,
from `<totals><special>`. LiveStats files carry it. Without all five counts the tool sends none of them, and the cue
that asks for one says that no feed has counted it.

## What it does not write

Anything AllSport writes: the score and possession (the `score` group) and the clock, shot clock, period and phase
(the `clock` group). Those come from the AllSport console or the operator, so the two feeds run on one game at once
without contending. The plays themselves do not reach the game, only the shots below.

## Officials

`officials` is the names in `<venue><officials text="Ed Corliss, Steven Perry Jr, Tim Kelly">`, split at the commas; a
suffix after a comma of its own (`Perry, Jr.`) stays with its name. The stats crew types them, so a file can lack them,
and then no command is sent. The Scorebug page airs them and lets the operator save corrected names over them.

## Shots

`shots` is every `GOOD` and `MISS` play with a side and a `m:ss` time, in the file's order: its period, its clock, its
side, its value (`FT` is 1, `3PTR` is 3, any other type 2) and whether it went in. The made shots add up to the
file's score. Three sliders read them against the game clock: the Scorebug Slider's `insights` (runs, droughts and field
goal streaks), Scorebug Team Stats' `periods`, and Scorebug Game Flow.

## Plays

Whenever the `<plays>` section changes, the tool prints the whole play list as one stdout line: `@events ` and a JSON
list of `StatcrewPlay` (`@dtv/api`). The server's feed supervisor keeps the newest list as the feed's `events` and
leaves the line out of the log, and the Tools page's StatCrew tab shows it newest first as a check against StatCrew's
own screen. Run by hand, the line goes to the terminal.

## Authority

Every game starts with its operator as the writer of every group, and the controller has no control to hand a group
to a feed. On start the tool sends an `authority` command as source `operator` that gives `stats` to `--source`, and
logs the handover. On SIGINT, SIGTERM or a `stop` line on stdin (how the server stops it, since Windows cannot send a
child SIGINT) it clears the five on the floor and hands `stats` back to `operator`. If the operator takes it back while the tool runs, the next push
logs `the operator took stats back` and the tool keeps watching.

## Prove it

```
bun packages/live-statcrew/scripts/prove.ts
```

Starts a server on a scratch database at port 8996, runs the tool against a seeded game with a box score generated
from its rosters, replaces the file, and reads `game.watch` back. It also airs a Player Lower Third set to Game stats
and reads its stat line from program's `output.watch`, before and after the file changes. It stops the tool with a
`stop` line, as the server does. It exits non-zero on any failure.
