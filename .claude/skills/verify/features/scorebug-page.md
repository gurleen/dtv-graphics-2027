# Scorebug page

When the active game is basketball, the Scorebug nav item opens the page that airs the scorebug's sliders and the player lower thirds. It has three columns. The sliders panel holds a row per slider in four groups: Right now, On the floor, The teams compared, and Game day. The players panel holds both rosters with tonight's points, rebounds, assists and fouls, a dot per player for who is on the floor, and, once a player is picked, a stat line editor over that player's lower third, slider and head to head. The rail is my preview, Take and program, with the Show page's free panel under it: the scorebug on key 1 and Score to Break on key 2. Every row shows the text it would put on air, or why it cannot air, with `Preview` and `Air` beside it. `Preview` empties the rest of my preview first, so Take sends only that row. A wrestling dual opens [the wrestling console](./wrestling-console.md) instead.

## Sub-features

- `right-now` airs what the play by play says about each team (`insights`) and each team's players with two fouls or more (`fouls`).
- `on-floor` airs all ten players, or one team's five with their headshots over a figure of the operator's choice.
- `floor-pick` sets a team's five with the dots in its roster. The picks stay on the page until they make five, then go to the live game as one `onCourt` command. `Undo` drops unfinished picks, and `Starters` puts the starters back. While StatCrew holds the `stats` group, the dots are read only and its tag shows.
- `compared` airs team stats, scoring by period, leaders or the game flow. `Stats ▾` opens the chips that pick up to six stats, in order.
- `game-day` airs the venue, the commentators, who is reporting, the officials, or the next home game. `Reporting` starts on the crew member whose role says sideline or reporter, and the chips pick another.
- `officials` airs the names StatCrew's file carries. `Edit officials` saves others on the game's show, which win until `Use StatCrew's`.
- `custom-lines` airs typed titles and subtitles. `Add` saves one on the game's show (`customLines`), so it survives a reload and every operator sees it. Its ✕ removes it, except on air.
- `player-rows` airs a picked player's lower third and slider, with tonight's stats, the season's, or a bio, and a head to head with the last player picked on the other team.
- `latest-scorer` picks whoever scored last: from StatCrew's plays when its feed reads this game, else from whose points last went up while the page was open.
- `preview-alone` leaves my preview holding only the row just previewed, whatever the Show page left on its other layers. It is one `cue` command with `alone`, so a refused one leaves my preview as it was.
- `free` airs the scorebug and Score to Break from the free panel, by button or by keys 1 and 2. See [free-panel-and-rundown.md](./free-panel-and-rundown.md).

## How to get to it (user POV)

- Activate `Saint Joseph's at Drexel` on the Show page's picker, then click `Scorebug` in the top bar.
- The panels are `getByRole('region', { name: 'Scorebug sliders' })` and `getByRole('region', { name: 'Players' })`. Each group in the first is a region with the group's name.
- A row is `.quick-row`. It carries `data-pgm` on air and `data-pvw` in my preview. Its text is `.quick-value`, and the reason that it cannot air is `.cue-error`. `Air` turns into `Off air` while the row is on program.
- A comparison's row holds `.comparison`, a table with a column per stat. The leader's cell has `data-leads`.
- A roster is `.roster`. Its `.floor-text` reads `5 on the floor`, `4 picked, 1 to go` or `Floor not set`. A dot is the toggle named `#<jersey> <last name> on the floor`. A player is the `.roster-player` button. The stat chips are `.stat-chip`.

## Driving it with journeys and lib.ts

Preconditions: a fresh `dtv.sh up`, with the doctor passing. The seed has both fives on the floor, a line for all ten starters and 113 shots.

- **The live sliders.** `.claude/skills/verify/journeys/scorebug-sliders.ts --port=8998` exits 0 with 33 checks passed. It airs On the floor and makes a substitution one dot at a time, hands the stats to StatCrew and back, swaps a stat in the comparison and takes it, moves a rebound on air, airs a head to head, and types a height and weight on the Data page so that a bio can air.
- **Reporting, officials and custom lines.** `.claude/skills/verify/journeys/scorebug-custom-lines.ts --port=8998` exits 0. It airs the reporter, airs a feed's officials and corrects one on air, adds a custom line, reloads, and removes it as another operator.
- **The free panel.** `.claude/skills/verify/journeys/scorebug-free-panel.ts --port=8998` exits 0. It needs no signed scenes.
- **Preview alone.** `.claude/skills/verify/journeys/scorebug-preview-alone.ts --port=8998` exits 0 with 45 checks passed. It presses Preview over a stacked preview on this page and on the wrestling console, and checks that program, another operator's preview and the Show page's Enter are unchanged. It needs no signed scenes.
- **The page.** `.claude/skills/verify/journeys/scorebug-page.ts --port=8998` exits 0 with 19 checks passed. It airs the venue, sends a basket for the latest scorer, and takes the lower third it builds.
- **The rundown form.** `.claude/skills/verify/journeys/scorebug-slider.ts --port=8998` exits 0 with 17 checks passed. It edits a seeded commentators cue in the inspector, where the params are a union on `Kind`.
- **What aired.** Read `window.dtvMonitors.program.frame` for the lower layer's bound `values`, such as `stat1HomeValue` or `homePlayer1Name`. `scenes.gen.ts` lists every name.

## Gotchas

- Keys 1 and 2 are the only show keys here. Space, N, Esc and the rest work on the Show page alone, so the panel has no `Keys` button.
- `Bio` cannot air for a seeded player: the seed has no height, weight or hometown, because the real players' are not made up. Type one on the Data page first.
- A substitution moves nothing on program until the fifth pick. Check `live.onCourt` through `s.live(GAME)`, not the dots.
- An insights row can change or vanish as the game clock runs. Its times are in game time, so they hold while the clock is stopped, as it is in the seed.
- The bound `stat` and `column` values keep the scene's numbering, so a comparison of three stats leaves `stat4` blank.
