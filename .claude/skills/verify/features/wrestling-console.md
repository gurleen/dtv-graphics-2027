# Wrestling console

When the active game is a wrestling dual, the Scorebug nav item opens the wrestling console instead of basketball's sliders. It has three columns. The lineup lists the ten weights in weight order with each bout's number from the night's start weight, a wrestler picker and a rank field per side, each row's result, the dual score, team-point deductions and the dual's phase. The bout column shows the bout on the mat: period and clock with who writes them, the scoring mode and hold time, Swap bands, a card per side with its band, the score on air, the scoreboard score when they differ, a card per held change with its calls and countdown, stall warnings, hand-scoring buttons while the operator holds the score, riding time, and the result controls. The rail is my preview, Take and program, then the free panel, whose Bout scorebug and Score to break buttons are the Show page's. Direct cue rows for the wrestling graphics stand under the lineup. The Show page's score bar shows the dual score, the weight, period, bout score on air, clock, a count of held changes, and Start or Stop while the operator holds the clock.

## Sub-features

- `lineup` sets the start weight (`startWeight`), which renumbers the rows, picks a wrestler per side (`lineup`, the weight's wrestlers listed first), and saves a typed rank through `data.apply` as a manual edit that locks the field. A refused save shows under the lineup.
- `on-the-mat` puts a bout on the mat by clicking its row (`current`; `phase live` for the first bout; `period 1` and `clockSet` 3:00 while the operator holds the clock). Next bout does the same for `nextWeight`.
- `call-mode` holds a hand-scored or fed gain off air until a call button or key releases it (`release`), or its hold runs out, which the page counts down itself because `game.watch` pushes only on stored changes.
- `direct-mode` airs a gain at once; switching to Direct airs everything held.
- `bands` swaps the red and green bands (`redSide`).
- `riding` sets who is on top (`top`) and shows the leader and margin, ticking while the clock runs, with `+1` once the margin reaches a minute.
- `result` confirms the proposal from the aired score, a fall at the elapsed match time (editable), forfeit, injury default or disqualification for either side; Undo sends `result null`.
- `cues` airs the bout scorebug (the free-panel ref, so it agrees with the Show page's button), the bout matchup and bout result for the bout on the mat, each wrestler's lower third, the probable lineups, and the dual scorecard. A row's `Preview`, and the Bug pops row's, empties the rest of my preview first, as on [basketball's page](./scorebug-page.md).
- `free` airs the bout scorebug and Score to break from the free panel, by button or by keys 1 and 2, which no call uses.
- `scorebar` is the Show page's dual score bar.

## How to get to it (user POV)

- Activate `Lehigh at Drexel` on the Show page's picker, then click `Scorebug` in the top bar.
- `getByRole('region', { name: 'Lineup' })` holds `.lineup-row[data-weight="<weight>"]` rows with `data-current` for the bout on the mat and `data-done` once it has a result. The start weight's trigger is `[data-testid="start-weight"]`. A rank field is the textbox named `<weight> <ABBR> rank`; a picker is the row's second and fourth `.picker-button`.
- `getByRole('region', { name: 'Bout' })` holds `.side-card[data-side][data-band]`, `[data-testid="aired-away|home"]`, `[data-testid="board-away|home"]` (only while they differ), `.held-card` (the oldest has `data-first`), the groups `Score <ABBR> by hand`, `.segment` toggles (Direct, Call, `<ABBR> on top`, Neutral), `[data-testid="riding"]`, `Start`/`Stop`, `Confirm …`, `Fall · <ABBR>`, `Forfeit, default, DQ…`, `Undo` and `Next bout · <weight> ›`.
- Keys act on the oldest held change and only for a call that scores its points: T takedown, E escape, R reversal, N near fall, P penalty, S stalling, M riding time, Space no call. They take no modifier and do nothing while a text field, dialog or open list has focus.
- The cue rows are in `getByRole('region', { name: 'Wrestling graphics' })`, each a `.quick-row` with `data-pgm`/`data-pvw`.
- The Show page's bar is `footer.scorebar[aria-label="Dual"]` with `[data-testid="dual-away|home"]`, `bout-weight`, `bout-away|home`, `bout-clock` and `held-count`.

## Driving it with journeys/wrestling-console.ts and lib.ts

Preconditions: a fresh `dtv.sh up`, the doctor passing. The seed's dual starts at 133 with every weight filled, the operator holding every field group, Call mode and a 5 s hold.

- **Run.** `.claude/skills/verify/journeys/wrestling-console.ts --port=8992` exits 0 with 50 checks passed, in about 40 s.
- It sets the start weight to 157 and back, picks Whitlock at 125 for Drexel and ranks him 12, reloads, puts 157 on the mat by its row, scores +3 by hand and calls it with T, lets a +2 air on its own, switches to Direct, swaps bands, rides Drexel with the clock running, confirms DEC 4-3, undoes and confirms it again, airs the bout scorebug and takes the bout result, moves to 165 and checks the Show page's bar. Each step is read back with `s.live(GAME)`, `s.world()` or `s.view('alex')`.
- **Preview alone.** `.claude/skills/verify/journeys/scorebug-preview-alone.ts` covers this console's cue rows and Bug pops after basketball's page.
- **Bug pops.** `.claude/skills/verify/journeys/bug-pops.ts --port=8998` exits 0 with 12 checks passed. Under the bout, the Bug pops panel's cue row follows the side and pop chosen: Kessler's wrestler pop, Brooks's stalling pop once he has a warning, a Drexel takedown challenge overturned, a custom pop that cannot air without a title, and Air puts the wrestler pop on program's lower layer.
- **Bug stage.** `.claude/skills/verify/journeys/bug-stage.ts --port=8998` exits 0 with 10 checks passed. With 157 on the mat, a clock start and a +2 leave the Bout scorebug cue on up next; the Scorebug switch's Live takes it to the bout and Up next takes it back.
- **Off the mat.** `.claude/skills/verify/journeys/off-the-mat.ts --port=8998` exits 0 with 11 checks passed. It puts 157 on the mat, scores +2 and starts the clock, then presses Off the mat in the Result row: the clock stops, 157 keeps its score with no result, the panel shows no bout, and 157 goes back on from its row with its score.

## Gotchas

- The page derives what moves on its own (a hold running out, the clock, riding) at its own clock: the stored `held` list keeps an expired change until a later command banks it, so read the API through `wrestling.airedScore(live, weight, Date.now())`, not `bouts[w].held`.
- The monitors stay black for wrestling graphics until `bun run riv:build` has signed the wrestling scenes into `build/riv/`; the renderer logs `Could not load /riv/bout_scorebug.riv`. The cue rows and the show view still prove what is on program.
- An empty result cell has no size, so click a row by its right edge to put a bout on the mat, as the journey does.
