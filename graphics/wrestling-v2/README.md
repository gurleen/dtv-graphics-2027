# Wrestling v2

`@dtv/wrestling-v2`: the graphics for an NCAA wrestling dual meet. It is built the way
[basketball v2](../basketball-v2/README.md) is: each scene is generated from a `generate_<scene>.ts` beside it,
`bun run codegen` writes `scenes.gen.ts`, and each graphic has one registry entry in `graphics/`. Read
[`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) for what wrestling adds to basketball's design system, and
`docs/ARCHITECTURE.md` for how a scene reaches air.

The test data is Lehigh at Drexel, Drexel at home. The seed (`data/seed/fixtures.json`) holds that dual with ten
placeholder wrestlers a side and the lineup from 133. It starts before the first bout, so the golden test and the
stakeholder site play it on with `demoDual` (`demo.ts`) to the moment the scenes' Default instances show: 157 in
the 2nd period for the scorebug, and for the rest the break after Drexel's 8-5 decision at 157, with Lehigh up
10-6.

## Graphics

| Entry | Scene | Namespace | Layer | Params |
|---|---|---|---|---|
| `wrestling-v2/bout-scorebug` | `bout_scorebug.rml` | 58 | bug, free panel 1 | none |
| `wrestling-v2/score-to-break` | basketball-v2's `score_to_break.rml` | 46 | bug, free panel 2 | `side` |
| `wrestling-v2/bout-matchup` | `bout_matchup.rml` | 59 | lower, clears bug | `weight` (`current` by default), `title` (`Up next`) |
| `wrestling-v2/wrestler-lower-third` | `wrestler_lower_third.rml` | 60 | lower | `player`, `line` (`season` or `none`) |
| `wrestling-v2/wrestler-bio` | `wrestler_bio.rml` | 63 | lower | `player`, `notes` (up to three lines) |
| `wrestling-v2/bout-pop` | `bout_pop.rml` | 64 | lower | `kind` and its fields (below) |
| `wrestling-v2/bout-result` | `bout_result.rml` | 61 | lower | `weight` (`current` by default) |
| `wrestling-v2/probable-lineups` | `dual_scorecard.rml` | 62 | card, clears bug and lower | none |
| `wrestling-v2/dual-scorecard` | `dual_scorecard.rml` | 62 | card, clears bug and lower | `view`: `auto`, `live`, `final` |
| `wrestling-v2/tale-of-the-tape` | `tale_of_the_tape.rml` | 65 | card, clears bug and lower | `weight` (`current` by default) |
| `wrestling-v2/featured-bout` | `tale_of_the_tape.rml` | 65 | card, clears bug and lower | `weight` (`current` by default) |

A `weight` of `current` is the bout the bug shows: the one on the mat, or the start weight's before the first.

- **Bout scorebug.** The bout on the mat in three stages. The operator moves it from up next to live with the
  Scorebug switch on the bout panel, not the clock or a score; a confirmed result makes it final. Up next: the label `UP NEXT`, the weight in the centre
  and empty score cells. Live: `157 LBS · 2ND`, the clock, riding time on the leader's band colour (outlined as
  `RT +1` from a minute's advantage, then `SECURED` once the other wrestler could not ride it back in the regulation left), stall pips, and a call (`TAKEDOWN +3`) on the row for about 2.2 s once it
  airs. Final: the result code in the centre, `157 LBS · FINAL`, and the loser's row dimmed. Scores are the
  aired score: in call mode a gain waits off air until the operator names it or its hold runs out.
- **Score to Break.** Basketball's scene with the dual score and `wrestling.statusLine` (`After 149`,
  `157 2nd`, `Final`).
- **Bout matchup.** Both wrestlers at a weight with rank (blank when unranked), record, class year and school,
  and the dual score before that bout. It spans the action-safe width, so it takes the scorebug off air.
- **Wrestler lower third.** One wrestler: weight class, rank, class year and the season line built from
  `WRESTLER_SEASON_STATS` (`13-2 · 4 FALLS · 2 TECH FALLS · 3 MAJORS`, only the stats that hold).
- **Wrestler bio.** A column on the left, the bout scorebug's width, standing 16 above it while the bout goes on:
  the name over the school, class year and weight; the photo panel with the crest, the headshot and the national
  rank (gone when unranked); the season record large with the bonus wins one to a line; then the hometown and up
  to three lines the operator writes in the cue (each wraps onto two lines, then shrinks). The notes panel fits the
  notes written and the column drops to keep standing on the scorebug. A light along the top wipes it open
  downward; the outro folds it back up.
- **Bout pop.** Two lines of dark glass that slide out of the bout scorebug's right edge, as tall as its rows
  and as wide as the text: a kicker (a team's acronym, or a category) and a title, a tag, then the detail. A pop about
  one side carries that team's secondary colour as a marker on the seam, as the scorebug's rows do. The kinds:
  `wrestler` (class, national rank, record, bonus wins), `hometown`, `rankedMatchup`, `onDeck` (the next bout),
  `dualMath` (where a team stands and what a decision, major, tech fall or fall on the mat does for it, or that it
  has clinched or can no longer win), `ridingTime` (the advantage and how far it is from a point), `stalling` (what
  the call cost and what the next one costs), `timeout` (injury, blood or recovery time and the NCAA allowance),
  `challenge` and `custom`. A challenge picks one of the usual calls a coach may challenge (NCAA Rule 3.13.4: any
  wrestling-related call or no-call except a fall and coach behavior): a takedown, escape, reversal or near fall for
  the challenging side, none for the opponent, in or out of bounds, before or after time expired, an illegal hold or
  not, stalling or not. Each names the wrestlers on the mat by surname. `custom` takes the coach's own words. The
  ruling adds `Call overturned · <team> keeps its challenge` or `Call stands · <team> loses its challenge`, as a team
  has one challenge per dual and is charged it only when the call stands (3.13.9). A kind that has nothing to say (no stall call,
  nobody ranked) refuses to bind, so its cue shows why.
- **Bout result.** The winner, the result split into its type and detail (`DEC`, `8-5`), the team points, the
  loser, and the dual score after that bout. It refuses to bind until an operator confirms the result.
- **Probable lineups and dual scorecard.** Two graphics on one scene, because a sponsor presents a graphic and
  each has its own: Independence Blue Cross the lineups, Drexel Physical Therapy the scorecard. Both show ten
  rows in weight order with the start weight marked. The lineups show each wrestler's record. The scorecard's
  `auto` shows the results so far and the bout on the mat, and the final once the dual is over.
- **Tale of the tape and featured bout.** Two graphics on one scene, for the same reason: Belfor presents Featured
  Bout, and Tale of the Tape has no sponsor. Both set one bout's wrestlers side by side, headshot and name in each
  team panel, and compare them in six rows: record, rank (`NR` when unranked), class (`JR`, `RS SO`), falls, tech
  falls and majors. A row the data has nothing for shows `-`. With no sponsor the foot strip names the dual
  (`#14 RUTGERS AT DREXEL`).
- **Sponsor strip.** A sponsor's wordmark for dark glass (`logoOnDark`) draws on the strip itself. A full-colour
  logo (`logoOnLight`) draws on a white chip. With no sponsor the strip is bare.

The basketball entries that read no basketball state (the slates, talent, staff and team lower thirds, the
matchup locators, Burning Question, Coming Up Next) have `sport: null`, so a dual's show offers
them too.

## Building and shipping

```sh
bun graphics/wrestling-v2/generate_bout_scorebug.ts    # rewrite one scene from its generator
rive . --verify
bun run codegen                                         # scenes.gen.ts for both packages
bun test graphics/wrestling-v2                          # the golden test
bun run riv:build                                       # signed build/riv/<scene>.riv for every package
```
