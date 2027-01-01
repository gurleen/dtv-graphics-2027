# Out of Town page

When the active game is basketball, the Out of Town nav item lists the other games of Drexel's conference that day. A row holds the game's stream, small and silent, its score from ESPN, a field for its HLS link, Hide or Show video, and Feature. Above the rows are cue rows for the two graphics, the full screen and the card. The rail is the Scorebug page's, with Clear card. A link starts its stream at once on `/renderer/out-of-town`, and it plays on while the game is hidden. `/renderer` loads the streams only while the full screen is on program.

## Sub-features

- `links` sets a game's link by a paste into an empty field, by Enter or by `Set`, and takes it away with `Remove`. A link that is not HLS, is refused or is not a URL says so in the row.
- `hide-show` turns a game's video on the full screen off and on. No box moves, and the stream plays on.
- `feature` puts a game in the large box. Featuring another trades the two boxes, and pressing the lit one makes all even. On air the boxes travel with their videos, which play on.
- `own-page` is `/renderer/out-of-town`, which has the full screen up with every stream running whatever is on program.
- `silent` keeps every player muted at volume 0, on this page and on `/renderer`.
- `air` previews and airs both graphics on the `card` layer.
- `dead-stream` gives a box back to the logos and score about four seconds after its stream stops, and brings the video back by itself.
- `brief-link` keeps a stream startable after its link has run out, with nobody watching in between. Game two's link in the journey is one of these.
- `kept` keeps links what is hidden and the box order through a reload and a server restart, in `out-of-town.json` beside the database.

## How to get to it (user POV)

- Activate `Saint Joseph's at Drexel` on the Show page's picker, then click `Out of Town` in the top bar.
- A row is the list item named `<away> at <home>`. Its `.game-state` says what its stream is doing. The buttons are named `Hide the video of …`, `Show the video of …`, `Feature …` and `Remove the link for …`.
- The cue rows are `.quick-row`, as on the Scorebug page.
- On both renderer pages, the players are `[data-streams] video`. One on show has opacity 1.

## Driving it with journeys/out-of-town.ts

Preconditions: ffmpeg, both ports free, and the signed `out_of_town_board` and `out_of_town_card` for everything after the links.

- **Run.** Start `.claude/skills/verify/scripts/out-of-town-host.ts --port=8999`, which stands in for ESPN and for two stream hosts. Then `DTV_ESPN_ORIGIN=http://localhost:8999 .claude/skills/verify/scripts/dtv.sh up --port=8998`, and `.claude/skills/verify/journeys/out-of-town.ts --port=8998`.
- **Without the signed scenes.** Add `--links-only`. It exits 0 with 19 checks passed in under a minute. The full run is 44 checks in about a minute and a half.

## Gotchas

- The switch checks record every frame for 1.6 s, so run nothing heavy beside them.
- To see the boxes mid-travel, override `performance.now` in an init script and slow it down. A screenshot at full speed lands after the move.
- `dtv.sh` points the server at an ESPN that does not answer unless `DTV_ESPN_ORIGIN` names one, so without the stand-in the page has no games.
- Both renderers log a 403 to the console during the run: that is the journey's refused link, tried again.
- Stop the stand-in by its own pid. It ends its two ffmpeg processes and deletes its segments on SIGTERM.
