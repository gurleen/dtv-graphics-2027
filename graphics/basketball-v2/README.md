# Basketball v2

Broadcast graphics for basketball, version 2. Every graphic in this package
follows the design language below. The earlier ports (`graphics/10_*`,
`graphics/11_*`, `graphics/legacy/`) were removed; their source is in the
`pre-restructure` git tag, for data only, not layout.

**Building a new graphic?** Read [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) first:
exact colour and type values, the layout grid, the intro/outro frame recipe,
the id namespace registry, naming, and a five-step checklist
from scene to registry entry. This README describes the finished graphics.
Intro and outro lengths are not kept by hand: `bun run codegen` reads every
timeline's length from the scene into `scenes.gen.ts`, and the renderer waits
that long.

## Design language

A summary; `DESIGN_SYSTEM.md` has the values.

- **Material: tinted frosted glass.** Team panels use the team's primary colour
  at about 78% opacity over a dark underlay. A glaze shades each panel from
  clear at the top to about 30% black at the foot, and a hairline edge is lit
  from above (white at about 45% along the top, fading to a trace by 60% of
  the height). No white wash over the colour. Neutral panels use dark glass
  (`#0E1116` at about 82%). There is no drop shadow or outer ring round the
  block.
- **Typeface: Zuume.** `assets/fonts/Zuume-Bold.ttf` for acronyms, scores and
  the game clock; `assets/fonts/Zuume-Regular.ttf` for labels (period, `SHOT`,
  `BONUS`) and the shot clock digits.
- **Corners:** 12 on the outer corners of a block, 3 on inner seams. Panels are
  separated by 4-unit gaps, not by rules.
- **Motion:** decisive and short, no overshoot. Intros run about 1.2 s but
  read by about 0.77 s: a light ignites at a seam, splits into leading edges
  that wipe the glass open, and text rises in letter by letter, with a strong
  ease-out (`0.16, 1, 0.3, 1`). Outros are 0.4 s with an ease-in
  (`0.7, 0, 0.84, 0`).
- **Alert colour:** `#E5322D`.

## Scorebug (`basketball_scorebug.rml`)

A stacked corner block at the bottom left of the 1920 x 1080 frame, inside the
action-safe margin (block origin 96, 890; size 432 x 132).

- **Team rows (234 x 64 each):** away on top, home below. Each row, left to
  right: the acronym over a large faded team
  logo cropped by the row, up to four timeout pips beneath the acronym, the `BONUS` tag, the possession chevron, and the
  score, always white and right-aligned. A national rank sits over the `BONUS` tag.
- **Clock panel (194 x 132, dark glass):** the period centred across the top,
  then the game clock beside the shot clock digits (no label; Regular 41 against the game clock's Bold 62) in their
  own sub-cell at the right, and a sponsor strip along the bottom.
- **Sponsor:** Independence Blue Cross, white wordmark directly on the dark
  glass. `assets/images/sponsors/independence_blue_cross.svg` is the source (the
  IBX "Live Fearless" lockup with the tagline removed); the `.png` beside it is
  the 1600-wide export the scene uses. Re-export with
  `rsvg-convert -w 1600 <svg> -o <png>` after editing the SVG.
- **Timeouts:** one pip per remaining timeout; a used pip fades to a faint ghost.
- **Shot clock:** the sub-cell turns red and pulses at 5 seconds or fewer.
- **Score change:** the row brightens briefly and the new score rolls up from
  below. Driven by `scorebug_controller.luau`, which also runs the shot-clock alert.
- **3-pointer (1.4 s):** a score that rises by exactly 3 plays an animation instead,
  inside its team's row and in the team's accent colour. A ball arcs over the row into
  the score (frames 0 to 22), bursts into a `+3` plate that covers the score (28) and
  sends two rings out along the row, and the plate slides into the seam beside the
  clock (64 to 84), uncovering the new score. The white content is cut away around the
  ball and the plate, so a white accent (Saint Joseph's) reads against it. It plays
  only once the bug has been on air for 1.5 s, so a score bound before a take or during
  the intro never sets it off. A change that arrives while it plays waits for the end,
  then rolls as usual, or plays its own if it is another 3. Driven by
  `scorebug_controller.luau`.
- **Intro (1.1 s, no overshoot):** a light ignites between the team rows and
  clock panel, then splits into leading edges that wipe the block open outward.
  Content drifts behind the edges, the faded logos settle from 112%, and scores,
  acronyms and clock text rise in letter by letter from the seam outward. A light traces the shot-clock cell, the
  sponsor rises into place, and one specular sweep finishes the glass. Everything
  reads by about 0.67 s.
- **Outro (0.4 s):** text sinks away while illuminated
  edges close both sides of the glass toward the seam. The logos gently enlarge
  and fade, and the sponsor lowers away.
  The joined seam light contracts to the centre and extinguishes last.
- **Motion maintenance:** Hold keys every animated property at its resting
  value. Intro and Outro explicitly key the same properties so replay resets
  the exit pose; Hidden also turns off the edge lights and sweep.
- **On air:** `isPlaying` true plays Intro then Hold; false plays Outro then
  Hidden. It defaults to false.

View model `BasketballScorebugV2`, public properties: `isPlaying`,
`awayAcronym`/`homeAcronym`, `awayRank`/`homeRank`, `awayScore`/`homeScore`,
`awayLogo`/`homeLogo`, `awayPrimaryColor`/`homePrimaryColor`,
`awayAccentColor`/`homeAccentColor` (the team's secondary, or white where that would
not read on the row),
`awayTimeouts`/`homeTimeouts` (0 to 4), `awayBonus`/`homeBonus`,
`awayPossession`/`homePossession`, `period`, `clock`, `shotClock` (string; blank
hides nothing, a number at 5 or less raises the alert), `sponsorLogo`.
Properties prefixed `_` are internal and written by the script.

## Player lower third (`player_lower_third.rml`)

A tinted-glass block centred at the bottom of the 1920 x 1080 frame, on the
scorebug's baseline and height so the two can be on air together (block origin
550, 890; size 820 x 132; 24 units clear of the scorebug).

- **Headshot panel (140 x 132, team tint):** a secondary-colour marker strip on
  the left edge and the headshot, cropped by the panel. The image covers the
  panel at any size and aligns to its top, so any head-and-shoulders crop
  works; a transparent background lets the team tint show through.
  `assets/images/headshots/placeholder.png` is the neutral silhouette used until
  a real headshot is bound (re-export from the `.svg` beside it with
  `rsvg-convert -w 600 <svg> -o <png>`).
- **Name panel (676 x 84, team tint):** `#` and the jersey number, first and
  last name on one line at 54 (first name in Zuume Regular, slightly muted;
  last name in Zuume Bold, as on the staff lower third), and position over
  class, right-aligned, over a large faded team logo cropped by the panel. The
  name line is centred in the panel and shrinks to fit a 430-unit column.
- **Stat strip (676 x 44, dark glass):** a muted label (`TONIGHT`, `SEASON`)
  followed by the stat line; the whole line shrinks to fit.
- **Intro (1.2 s):** a light ignites at the headshot/name seam and splits into
  outward wipes. The headshot and name content drift behind the edges, the
  faded logo settles from 112%, and text rises in letter by letter. The stat
  strip slides down from under the name panel; one sheen finishes the glass.
  Everything reads by about 0.77 s. The 0.4 s outro retracts the stat strip
  and closes the panels toward the seam with a brief edge light.
- **Motion maintenance:** Hold and Outro key every intro property at its
  resting value. Hidden turns off the panels, edge lights and sheen.
- **On air:** `isPlaying`, as on the scorebug.

Text is shown as entered; Rive has no case transform, so send names in capitals.

View model `BasketballPlayerLowerThirdV2`, public properties: `isPlaying`,
`firstName`, `lastName`, `jerseyNumber` (string), `position`, `classYear`,
`statLabel`, `statLine`, `headshot`, `teamLogo`, `teamPrimaryColor`,
`teamSecondaryColor`.

## Staff lower third (`staff_lower_third.rml`)

The player lower third's counterpart for non-players: coaching staff,
administrators and other team personnel. A tinted-glass block centred at the
bottom of the 1920 x 1080 frame, on the scorebug's baseline and height (block
origin 610, 890; size 700 x 132; 84 units clear of the scorebug).

- **Logo panel (132 x 132, team tint):** a secondary-colour marker strip on the
  left edge and the full-colour team logo, as on the
  matchup locator. The logo box is 118 units square (the 1024 source at 0.115),
  so a logo draws at about 84.
- **Name panel (564 x 84, team tint):** first and last name on one line at 54,
  the first name in Zuume Regular (slightly muted) and the last name in Zuume
  Bold. The line shrinks to fit a 516-unit column.
- **Title strip (564 x 44, dark glass):** the title (`HEAD COACH`, Zuume Bold,
  white) followed by a muted detail (`11TH SEASON`, Zuume Regular); the whole
  line shrinks to fit. A blank detail leaves the title alone.
- **Intro (1.2 s):** the player lower third's build. A light ignites at the
  logo/name seam and splits into outward wipes; the logo settles from 112%, the name drifts behind the edge, the marker draws down, the
  title strip slides down from under the name panel, text rises in letter by
  letter, and one sheen finishes the glass. Everything reads by about 0.77 s.
  The 0.4 s outro retracts the strip and marker, enlarges and fades the logo,
  and closes the panels toward the seam with a brief edge light.
- **Motion maintenance:** Hold and Outro key every intro property at its
  resting value. Hidden turns off the panels, edge lights and sheen.
- **On air:** `isPlaying`, as on the scorebug.

View model `BasketballStaffLowerThirdV2`, public properties: `isPlaying`,
`firstName`, `lastName`, `title`, `detail`, `teamLogo`, `teamPrimaryColor`,
`teamSecondaryColor`. Send text in capitals.

## Team lower third (`team_lower_third.rml`)

The staff lower third's build for a team as a whole: a school and mascot over
either up to four stats or one line of copy (for example a record, scoring
averages or a preseason poll position). Block origin 550, 890; size 820 x 132,
centred at the bottom of the frame on the scorebug's baseline and height, and
wide enough to clear it. No sponsor.

- **Generated.** `generate_team_lower_third.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_team_lower_third.ts`;
  never edit the `.rml` output by hand.
- **Logo panel (132 x 132, team tint):** the staff lower third's, with the
  secondary-colour marker and the team logo.
- **Name panel (684 x 84, team tint):** `school` in Zuume Bold at 60% followed by
  `mascot` in Bold white, on one line that shrinks to fit.
- **Body strip (684 x 44, dark glass):** `bodyMode` `STATS` shows up to four
  cells, each a Bold value, then a muted Bold label (`14-3 OVERALL`),
  centred, with a hairline divider between cells. A blank value hides its
  cell; the rest share the strip evenly. A blank label drops the gap. `TEXT`
  shows `bodyText` on one line (Bold 28, shrinks to fit; the strip is too short
  for two lines). Changing any of it on air re-spaces or crossfades smoothly.
- **Controller script.** `team_lower_third_controller.luau` counts the shown
  cells and writes each cell's x, width, opacity, divider and label gap, and the
  two body opacities, into `_`-prefixed view model properties the scene binds.
  Those properties are internal; never send them.
- **Intro (1.2 s) and outro (0.4 s):** the staff lower third's build. The strip
  slides down from under the name panel, and the stat cells rise in 3 frames
  apart. Hold and Outro key every intro property at its resting value.
- **On air:** `isPlaying`, as on the scorebug.

View model `BasketballTeamLowerThirdV2`, public properties: `isPlaying`,
`bodyMode` (`STATS` or `TEXT`), `school`, `mascot`, `bodyText`, `statNValue`
and `statNLabel` for N = 1 to 4, `teamLogo`, `teamPrimaryColor`,
`teamSecondaryColor`. Send text in capitals.

## Matchup locator (`matchup_locator.rml`)

A card centred on the 1920 x 1080 frame (card origin 360, 260; size
1200 x 560), for mid-screen use such as a wide shot before tip-off. It is a
standalone graphic and is not designed to share the screen with the scorebug.
The card departs from the package corners: 24 on the outer corners, 6 on inner
seams.

- **Team halves (598 x 466 each, team tint):** away on the left, home on the
  right, 4 units apart. Each has a 6-unit secondary-colour stripe along its top
  edge (clipped by the half, so it follows the rounded corner) with a 1-unit
  white hairline under it so a near-black secondary still reads, then a centred
  stack: the full-colour logo, the school name
  (Zuume Bold 84, shrinks to fit a 518-unit column) and the record line. The
  logo box is 340 units square (the 1024 source at 0.332); logos fill about 70%
  of their padded source, so they draw at about 240.
- **Record line:** the overall record (Zuume Bold) then ` · ` and the conference
  record (Zuume Bold, muted). A blank conference record also hides the
  separator; `record_separator.luau` is the converter that does this.
- **VS medallion (124 round, dark glass)** on the seam, level with the logos,
  with a feathered shadow ring.
- **Venue strip (1200 x 90, dark glass):** venue name, ` · `, and the location on
  the left; `PRESENTED BY` and the sponsor logo (the scorebug's Independence
  Blue Cross export) on the right.
- **Intro (1.43 s, no overshoot):** a light ignites on the seam and splits into
  two leading edges that wipe the halves open outward, each team stripe drawing
  just ahead of its edge. The content drifts outward behind the edges, the logos
  settle from 112%, and the names and records rise in
  letter by letter from the seam out (text modifier ranges). The medallion
  settles from 72% while a ring draws round it from twelve o'clock and fades,
  the venue strip slides down from under the halves, and one specular sweep
  crosses the glass to finish. Everything reads by about 0.77 s. The outro is
  unchanged and reverses the build in 0.4 s.
- **Intro maintenance:** the reveal masks, edge lights, ring and sweep are
  invisible at rest. Hold and Outro key every property the intro animates at its
  resting value, so a new intro key needs a matching Hold and Outro key.
- **On air:** `isPlaying`, as on the scorebug.

View model `BasketballMatchupLocatorV2`, public properties: `isPlaying`,
`awaySchool`/`homeSchool`, `awayOverallRecord`/`homeOverallRecord`,
`awayConferenceRecord`/`homeConferenceRecord` (e.g. `6-3 CAA`; blank hides it),
`awayLogo`/`homeLogo`, `awayPrimaryColor`/`homePrimaryColor`,
`awaySecondaryColor`/`homeSecondaryColor`, `venueName` (default
`DASKALAKIS ATHLETIC CENTER`), `venueLocation` (default `PHILADELPHIA, PA`),
`sponsorLogo`.

## Matchup locator lower third (`matchup_locator_lower_third.rml`)

The matchup locator recast as a wide pre-game banner, presented by Independence
Blue Cross. Block origin 96, 782; size 1728 x 240, spanning the action-safe
width and standing on the scorebug's baseline (y 1022). **It overlaps the
scorebug, so it is for pre-game only; never put the two on air together.**

- **Generated.** `generate_matchup_locator_lower_third.ts` writes the `.rml`.
  Edit the generator, then run
  `bun graphics/basketball-v2/generate_matchup_locator_lower_third.ts`; never
  edit the `.rml` output by hand.
- **Band (136 high):** the two team panels (792 wide, team tint) either side of
  the VS panel (136 wide, dark glass at 88%) on the block's centre. The away
  panel runs from the block's left end, the home panel to its right end.
- **Logos:** each sits at its panel's outer end, larger than the band: the 1024
  source at 0.44 (a mark of about 264 x 189), centred 62 units in from the
  outer edge. The panel's tint shape clips it, so the panel crops the logo at
  the outer edge, top and bottom. A
  secondary-colour marker (8 wide) runs down the panel's outer edge over it.
- **Team text:** the school (Zuume Bold 60, 60% white) and the mascot
  (Bold 60) on one line, over the overall record (Bold 34) and the conference
  record (Bold 28, muted). The column starts 240 units in from the outer
  edge, clear of the logo. The away side is left-aligned and the home side
  right-aligned, so each team's text stands beside its logo. Both lines shrink
  to fit the 528-unit column.
- **Event title tab (440 x 44, dark glass):** centred above the VS panel, 4
  units clear of the band, with `eventTitle` in Bold 28 (shrinks to fit). A
  blank title fades the tab out; a title sent on air fades it back in.
- **Strip (1728 x 52, dark glass):** the venue name (Bold 30), ` · ` and the
  location (Bold 24, muted) at the left; `PRESENTED BY` and the sponsor logo
  (the scorebug's Independence Blue Cross export at 0.13, 26.5 high) at the
  right.
- **Blank values.** A blank mascot, conference record or venue location also
  removes its gap or dot. `matchup_locator_lower_third_controller.luau` writes
  those separators and the tab's opacity into `_`-prefixed view model
  properties the scene binds; those are internal, never send them. To clear a
  value on air, send an empty string: omitting the key leaves it unchanged.
- **Intro (1.4 s, 84 frames):** a light ignites at the VS panel and splits into
  two leading edges that wipe the band open outward (frames 6–40). Each side's
  text drifts in behind its edge and rises in letter by letter from the seam
  outward, so the away lines build from their last glyph. The strip slides down
  from under the band. As each edge reaches its outer end, the logo settles
  from 112% while drifting 24 units outward, and the marker draws upward; the
  tab rises from behind the band. One specular sweep crosses the block and the
  tab to finish. Everything reads by about frame 60 (1.0 s).
- **Outro (0.4 s):** the logos fade as they swell to 106%, the markers
  retract, the strip and tab withdraw behind the band, and the edges close the
  glass toward the seam with a brief edge light.
- **Motion maintenance:** Hold and Outro key every property the intro animates
  at its resting value; Hidden turns off the panel groups, edge lights
  and sweeps.
- **On air:** `isPlaying`, as on the scorebug.

View model `BasketballMatchupLocatorLowerThirdV2`, public properties:
`isPlaying`, `eventTitle` (default `COLLEGE BASKETBALL`; blank hides the tab),
`awaySchool`/`homeSchool`, `awayMascot`/`homeMascot` (blank shows the school
alone), `awayOverallRecord`/`homeOverallRecord`,
`awayConferenceRecord`/`homeConferenceRecord` (blank hides it),
`awayLogo`/`homeLogo`, `awayPrimaryColor`/`homePrimaryColor`,
`awaySecondaryColor`/`homeSecondaryColor`, `venueName`, `venueLocation` (blank
hides it), `sponsorLogo`. Send text in capitals.

## Talent lower thirds (`talent_lower_third_{single,double,triple}.rml`)

Name and role identification for one, two or three on-air talents. Neutral
throughout: dark glass only, a white accent, no team colour, logo or sponsor.
One dark glass block per talent, 24 units apart, centred as a group at the bottom of the 1920 x 1080 frame, on the
scorebug's baseline and height (origin y 890; 132 high).

| Variant | Column width | Block | Origin x |
|---|---|---|---|
| Single | 560 | 560 | 680 |
| Double | 460 | 944 | 488 |
| Triple | 400 | 1248 | 336 |

Only the single variant clears the scorebug; the double and triple overlap it
and are meant for shots without it (pregame, halftime, the desk).

- **Generated.** The three `.rml` files are written by
  `generate_talent_lower_thirds.ts` from one description, so they cannot drift
  apart. Edit the generator, then run
  `bun graphics/basketball-v2/generate_talent_lower_thirds.ts`; never edit the
  `.rml` output by hand.
- **Blocks (one per talent, 24 units apart):** a name panel (84 high, dark glass
  at 82%) with a 6-unit white marker strip on its left edge and the name in
  Zuume Bold 52, over a role strip (44 high, dark glass at 88%) with the role in
  muted Zuume Bold 24. Both lines shrink to fit the column less a 26-unit
  inset each side. Each block takes the outer corners (12); the name/role seam is square.
- **Intro (1.2 s):** a light ignites at the centre of the block and splits into
  two leading edges that wipe all the blocks open outward. Each block's name
  drifts outward behind the edges, the markers draw in, the role strip slides
  down from under the name panels, and text rises in letter by letter from the
  centre column out. One sheen finishes the glass. Everything reads by about 0.87 s.
- **Outro (0.4 s):** the role strip retracts, the markers retract, and the edges
  close the blocks toward the centre with a brief edge light.
- **Motion maintenance:** the generator keys Hold and Outro from the same
  property list as the Intro; Hidden turns off both panel groups, the edge
  lights and sheen.
- **On air:** `isPlaying`, as on the scorebug.

View models `BasketballTalentLowerThirdSingleV2`, `…DoubleV2` and
`…TripleV2`; public properties `isPlaying` and `talentNName`/`talentNRole` for
N = 1 up to the talent count, numbered left to right. Send text in capitals.

## Starting five lower third (`starting_five_lower_third.rml`)

One team's starting lineup, presented by Independence Blue Cross, on the
scorebug's baseline and height so the two can be on air together (block origin
550, 890; size 1274 x 132; 24 units clear of the scorebug, as the player lower
third). A two-step graphic (`steps` in its registry entry): step 0 shows the away team, step 1 the home
team, and advancing on air changes team without taking the glass down.

- **Generated.** `generate_starting_five_lower_third.ts` writes the `.rml` from
  one description of the header, five columns and both teams. Edit the
  generator, then run
  `bun graphics/basketball-v2/generate_starting_five_lower_third.ts`; never edit
  the `.rml` output by hand.
- **Header (304 wide, team tint):** a secondary-colour marker on the left edge,
  the team logo, the school (Zuume Bold 40, shrinks to
  fit) over `STARTING FIVE` (muted Bold 24). Below it, a dark glass strip
  carries `PRESENTED BY` and the sponsor logo.
- **Player columns (five, 190 wide, 4 apart):** a team-tinted panel with the
  jersey number (Bold 60, a small Regular `#`) on the left and the headshot
  cropped to the right 106 units, over a dark glass strip with the last name
  (Bold 28, shrinks to fit) and the short position (Bold 24, `G`/`F`/`C`).
  A missing headshot shows the embedded placeholder.
- **Intro (1.4 s) and outro (0.4 s):** the player lower third's build. A light
  ignites at the header/players seam and splits into outward wipes, the strips
  slide down from under the panels, text rises in letter by letter column by
  column, and one sheen finishes the glass. The outro retracts the strips and
  closes the panels toward the seam.
- **Team change (1.0 s):** the glass stays up. Column by column, 4 frames
  apart, the outgoing content sinks and fades, the tints crossfade to the other
  team's primary colour, the incoming number, headshot, name and position rise
  in, the marker and logo swap, and one sweep crosses the block. Off air, a
  step change snaps with no animation, so the intro always builds the team
  being played.
- **State machine:** two layers. Display (Hidden → Intro → Hold → Outro) follows
  `isPlaying`; Team (Away Shown, Home Shown and the two changes) follows `step`
  and only animates while `isPlaying` is true.

View model `BasketballStartingFiveLowerThirdV2`, public properties:
`isPlaying`, `step` (0 away, 1 home), `sponsorLogo`, and for each of `away` and
`home`: `{team}School`, `{team}Logo`, `{team}PrimaryColor`,
`{team}SecondaryColor`, and `{team}PlayerNNumber`, `{team}PlayerNLastName`,
`{team}PlayerNPosition`, `{team}PlayerNHeadshot` for N = 1 to 5, numbered left
to right. Send text in capitals. To review a team change frame by frame:
`bun scripts/render_frames.ts graphics/basketball-v2/starting_five_lower_third.rml --on-air --data=step=1 --frames=0-60:4 --out=build/frames/starting_five/change --sheet=5`.

## Starting Five Full Width (`starting_five_full_width.rml`)

The [Scorebug Starting Five](#scorebug-starting-five-scorebug_starting_fiverml) slider for when
the scorebug is off air. It is the same block a third larger: 1728 x 176, centred between the
action-safe margins with its foot on y 1022, heads standing 96 above it. A take clears the
scorebug, which it would cover.

- **Generated.** `generate_starting_five_full_width.ts` writes the `.rml`. The cells, the heads and
  the team change are in `starting_fives.ts`, which the slider's generator uses too, so a change
  there changes both.
- **Intro (1.83 s).** A light ignites at the centre and splits. `STARTING FIVE`
  opens behind it, on the first team's colour to the left and the second's to the right, over
  `PRESENTED BY` and the sponsor on dark glass. The bands clear from the centre
  outward and each cell builds as they pass it.
- **Team change (1.0 s).** The slider's.
- **Outro (0.5 s).** The heads drop behind the strip and the glass closes to the centre.

View model `BasketballStartingFiveFullWidthV2` has the slider's properties, and the entry takes the
slider's params: `first`, `figure` and `numbers` (`graphics/starting-fives.ts` binds both). The
operator adds it to the rundown from the Show page.

## Player to Watch lower third (`player_to_watch_lower_third.rml`)

A pre-game feature for one player, presented by Belfor: either up to four
stats or a line or two of copy. Block origin 260, 802; size 1400 x 220,
standing on the scorebug's baseline (y 1022). **It overlaps the scorebug, so it
is for pre-game only; never put the two on air together.**

- **Generated.** `generate_player_feature_lower_thirds.ts` writes this `.rml`
  and the Player of the Game one below from one description. Edit the
  generator, then run
  `bun graphics/basketball-v2/generate_player_feature_lower_thirds.ts`; never
  edit the `.rml` output by hand.
- **Headshot (220 wide, team tint):** a transparent cutout in a 212 x 304 frame
  whose top 84 units rise above the block, so the head breaks out over the
  header. A secondary-colour marker runs down the left edge.
- **Header (44 high, dark glass):** `PLAYER TO WATCH`, then the optional
  context tag (for example `2026-27 SEASON`) after a secondary-colour `/`; a
  blank tag hides the separator. `PRESENTED BY` sits at the right, centred over
  the sponsor chip.
- **Name row (972 x 84, team tint):** the jersey number, first and last name on
  one line as on the staff lower third (shrinks to fit), and position over class year at the right, over a
  faded team logo.
- **Body row (972 x 84, dark glass):** `bodyMode` `STATS` shows up to four stat
  cells (240 wide), value then label on one line (Bold 52, then Bold 30,
  centred and shrunk to fit); a blank value hides its cell and the rest share
  the row evenly. `TEXT` shows `bodyText` (Bold 32, two lines, longer copy
  shrinks to fit). Changing either on air crossfades or re-spaces smoothly.
- **Sponsor chip (200 x 172, white):** right of the name and body rows, from
  the header down to the foot of the block, taking the block's bottom-right
  corner. The full-colour sponsor logo (160 wide) sits at its centre.
- **Controller script.** `player_to_watch_controller.luau` counts the shown
  stats and writes each cell's x, width and opacity, the two body opacities and
  the context separator into `_`-prefixed view model properties the scene
  binds. Those properties are internal; never send them.
- **Intro (1.4 s) and outro (0.4 s):** the player lower third's build, with the
  light igniting at the headshot/column seam. The headshot rises 16 units and
  fades in as its wipe opens; the stat cells slide down from under the name row
  4 frames apart.

View model `BasketballPlayerToWatchLowerThirdV2`, public properties:
`isPlaying`, `bodyMode` (`STATS` or `TEXT`), `firstName`, `lastName`,
`jerseyNumber`, `position`, `classYear`, `contextLabel`, `statNValue` and
`statNLabel` for N = 1 to 4, `bodyText`, `headshot`, `teamLogo`,
`teamPrimaryColor`, `teamSecondaryColor`, `sponsorLogo`. Send text in capitals.

**Motion headshot.** When the player has a `motionHeadshot` URL (an MP4, WebM or
animated GIF), the registry entry's `overlay` plays it muted and looping in
place of the still. The Rive runtime draws no video, so the renderer lays a web
element over the canvas, exactly on the headshot frame, animates it in step with
the intro and outro, and hides the still (`_headshotOpacity`) while it plays.
Media that fails to load within 5 s falls back to the still. Rive screenshots
and `render_frames.ts` never show it; check it on `/renderer`. Crop motion media
to 212:304 (portrait); it is scaled to cover the frame and anchored at the top.

**Sponsor asset.** `assets/images/sponsors/belfor.png` is the source;
`belfor_trimmed.png` beside it is the 1600-wide export the scene uses, with the
transparent margin cropped. Re-export with
`ffmpeg -i belfor.png -vf "crop=7501:2508:251:246,scale=1600:-1:flags=lanczos" -pix_fmt rgba belfor_trimmed.png`.

## Player of the Game lower third (`player_of_the_game_lower_third.rml`)

The Player to Watch lower third with the title `PLAYER OF THE GAME`, presented
by Steamfitters Local 420, for after the game. Same block, rows, modes, motion,
fields and controller script (`player_to_watch_controller.luau`, shared); only
the title, sponsor, names and test data differ. It overlaps the scorebug in the
same way, so take the scorebug off air first.

- **Generated** by `generate_player_feature_lower_thirds.ts`, as its second
  variant; change the shared layout there once and both scenes follow.
- **Sponsor chip:** `assets/images/sponsors/steamfitters_local_420_logo.png`, the
  1187 x 1325 crest, drawn 132 high on the 200 x 172 white chip.
- **Test data:** game stats (`24 PTS`, `8 REB`, `5 AST`, `9-14 FG`) and the
  context tag `VS ST. JOHN'S`.

View model `BasketballPlayerOfTheGameLowerThirdV2`, with the same public
properties as Player to Watch. Its registry entry shares Player to Watch's
params and motion headshot overlay (`player-feature.ts`).

## Halftime statistics card (`halftime_statistics.rml`)

A card comparing the two teams' first halves, presented by Drexel Physical
Therapy. Card origin 282, 222; size 1356 x 636, centred on the frame. It ends
at y 858, 32 units above the scorebug (y 890), so the two can be on air
together. Like the matchup locator, it takes 24 on the outer corners and 6 on
inner seams.

- **Generated.** `generate_halftime_statistics.ts` writes the `.rml`. Edit the
  generator, then run
  `bun graphics/basketball-v2/generate_halftime_statistics.ts`; never edit the
  `.rml` output by hand.
- **Team panels (340 x 636, team tint):** away at the left, home at the right,
  each with the locator's secondary-colour stripe and white hairline along the
  top. The school (Bold 46, muted) sits over the mascot (Bold 84, on the
  scores' baseline), then the logo as a crest about 580 across at 24%, pushed 70 toward the outer edge.
- **Column (668 wide):** one panel of dark glass; the cells have no glass of
  their own. They line up in three columns, away value (240), label (180) and
  home value (240). From the top: the title strip (60 high, `title`); the score
  row (100 high), the scores in Bold 84 either side of `SCORE`; six statistic
  rows (60 high); and the sponsor strip (84 high), `PRESENTED BY` and the
  full-colour sponsor logo on a 216 x 64 white chip, centred as a group. A
  one-unit hairline in each 4-unit gap divides the rows, and a lighter band
  behind the labels sets the three columns apart.
- **Statistic text:** the value (Bold 44), then an optional muted detail
  (Regular 30), for example `12-28  42.9%`. A blank detail also removes the gap,
  so the value stays centred; `detail_separator.luau` is the converter that
  does this.
- **Leader mark.** In the score row and each statistic row, the leading team's
  cell fills with that team's tint, out to the hairlines, which draw over it.
  The tint darkens toward its foot as the glass does, so two marked cells in a
  column still read as two. `halftime_statistics_controller.luau` compares
  the details when both hold a number, and the values otherwise; the figure in
  a text is its first number, so `12-28` compares as 12. `rowNLeadingValue` says
  which figure leads: `HIGHER` (the default), `LOWER` (turnovers) or `NONE`,
  which marks neither team. A tie, or a figure that does not parse, also marks
  neither. The score row always compares the scores, the higher leading. A
  change on air crossfades the mark. The controller writes the `_`-prefixed
  lead opacities the scene binds; those are internal, never send them.
- **Intro (1.43 s) and outro (0.4 s):** the locator's build. A light ignites at
  the centre of the card and splits into two leading edges that wipe the glass
  open outward. The title, labels and values rise in letter by letter, row by
  row from the top, and each row's leader lights as the row settles. The
  sponsor strip slides down from under the last row, and one specular sweep
  crosses the card to finish. Hold and Outro key every property the intro
  animates at its resting value.

View model `BasketballHalftimeStatisticsV2`, public properties: `isPlaying`,
`title` (default `HALFTIME STATS`), `awaySchool`/`homeSchool`,
`awayMascot`/`homeMascot`, `awayScore`/`homeScore`, `rowNLabel`,
`rowNAwayValue`, `rowNAwayDetail`, `rowNHomeValue`, `rowNHomeDetail` and
`rowNLeadingValue` for N = 1 to 6, `awayLogo`/`homeLogo`,
`awayPrimaryColor`/`homePrimaryColor`, `awaySecondaryColor`/`homeSecondaryColor`,
`sponsorLogo`. The rows default to FG, 3PT, FT, REB, AST and TO, with TO
leading `LOWER`. The feed sends every figure formatted (`12-28`, `42.9%`) and
text in capitals. To clear a detail on air, send an empty string: omitting the
key leaves the detail unchanged.

**Sponsor asset.** `assets/images/sponsors/drexel_physical_therapy.png` is the
source, downloaded from `https://images.dragonstv.io/sponsors/DrexelPT.png`
(1920 x 1080, the logo on white). `drexel_physical_therapy_trimmed.png` beside
it is the 1600 x 447 export the scene uses: cropped to the logo, with the white
background made transparent and the colours recovered from white so the edges
stay clean. Re-export from `assets/images/sponsors/` with

```bash
D='max(max(255-r(X,Y),255-g(X,Y)),255-b(X,Y))' && ffmpeg -y -i drexel_physical_therapy.png -vf "crop=659:184:524:784,scale=1600:-1:flags=lanczos,format=rgba,geq=r='st(0,$D);if(gt(ld(0),0),clip(255-(255-r(X,Y))*255/ld(0),0,255),0)':g='st(0,$D);if(gt(ld(0),0),clip(255-(255-g(X,Y))*255/ld(0),0,255),0)':b='st(0,$D);if(gt(ld(0),0),clip(255-(255-b(X,Y))*255/ld(0),0,255),0)':a='st(0,$D);if(gt(ld(0),4),ld(0),0)'" -pix_fmt rgba drexel_physical_therapy_trimmed.png
```

## Conference standings card (`conference_standings.rml`)

The CAA standings: the conference's thirteen teams in order, one row per
place. Card origin 410, 70; size 1100 x 788, centred across the frame. Like
the halftime card it ends at y 858, clear of the scorebug (y 890), and it
takes 24 on the outer corners and 6 on inner seams.

- **Generated.** `generate_conference_standings.ts` writes the `.rml`. Edit
  the generator, then run
  `bun graphics/basketball-v2/generate_conference_standings.ts`; never edit
  the `.rml` output by hand.
- **Title panel (1100 x 70):** the white CAA wordmark
  (`assets/images/CAAWhite.png`, 35 high) and `STANDINGS` (Bold 50) at the
  left, the sport (Bold 32, muted) at the right.
- **Table panel (1100 x 714):** one panel of dark glass; the rows have no
  glass of their own. A header row (38 high) labels the columns `TEAM`,
  `CONF`, `OVERALL` and `STREAK` (Bold 24, muted). Under it, one row per
  place (48 high): the rank (Bold 35, muted) in an 80-wide column set off by
  a lighter band, the logo in a 55 x 37.5 box, the school (Bold 38), then the
  conference record, overall record and streak (Bold 38), each centred in a
  155-wide column. A one-unit hairline in each 4-unit gap divides the rows.
- **Rows are entered by place.** `rowNTeam` names the team in place N, one of
  the members in `conference_teams.ts`, and the row takes that team's logo.
  The rank is the row number, so ties are not marked. The records and streak
  are text, sent formatted (`15-3`, `L1`).
  `conference_standings_controller.luau` finds each row's team, matching
  without regard to case or surrounding spaces; a row naming no member
  (blank, say) shows no logo. The controller writes the `_`-prefixed row
  properties the scene binds; those are internal, never send them.
- **Game night.** The rows of `awayTeam` and `homeTeam` take those teams'
  tints, and a tinted row's logo stands in a soft dark shade, so a logo on its
  own colour (Campbell's orange camel on Campbell orange) still reads. `NONE`
  is a team outside the conference: no row is tinted for it. On air, a tint
  fades in or out; a new team's logo and text change at once.
- **Intro (1.5 s) and outro (0.4 s):** the halftime card's build. A light
  ignites at the centre of the card and splits into two leading edges that
  wipe the glass open outward. The title rises in letter by letter and the
  wordmark settles from 112%. The rows then rise in rank order, two frames
  apart, each logo settling from 112%, and the rows of the night's teams
  light last. One specular sweep crosses the card to finish. Hold and Outro
  key every property the intro animates at its resting value.

View model `BasketballConferenceStandingsV2`, public properties: `isPlaying`,
`sport` (`MEN'S BASKETBALL` or `WOMEN'S BASKETBALL`), `awayTeam`/`homeTeam`
(default `CAMPBELL`/`DREXEL`), and `rowNTeam`, `rowNConferenceRecord`,
`rowNOverallRecord` and `rowNStreak` for N = 1 to 13. The defaults are the
2025-26 final regular-season standings. The registry entry's only param is the
season. It fills the sport, the tinted teams and every row from the show's game
and the standings data, so an operator cannot misspell a team.

**Logos.** `assets/images/caa/` holds one full-colour mark per member, from
`https://images.dragonstv.io/logos/<NAME>.PNG` (for example `CAMPBELL`,
`COLLEGE_OF_CHARLESTON`, `NORTH_CAROLINA_AT`, `UNC_WILMINGTON`,
`WILLIAM_MARY`). Each is cropped to its visible pixels, then fitted and
centred with a 4 margin in a 176 x 120 transparent canvas, so wide and tall
marks carry the same weight. Northeastern's keeps only the husky head (source
rows 340 down): its arched black wordmark vanishes on dark glass.

**Adding a member.** Fairfield joins in 2027-28. Add its entry to
`conference_teams.ts` and its logo to `assets/images/caa/`, then regenerate.
Each row adds 52 to the card's height, and the card is anchored at the
bottom, so a fourteenth row would lift its top to y 18, outside the safe
area: reduce `ROW_HEIGHT` as well. The generator refuses to write a scene
whose last row lights after the intro ends; lengthen `INTRO_FRAMES` to match.

## Halftime adjustments (`halftime_adjustments.rml`)

Each team's two halftime adjustments, presented by Rothman Orthopaedics. It
takes the Burning Question's form, mirrored: the text is left-aligned, and the
sponsor chip and the marker sit on the outer (left) edge. It takes the
scorebug's corner and is never on air with it: left on the action-safe margin,
foot on the lower thirds' foot (block origin 96, 762; size 760 x 260). A
two-step graphic, as the starting five: step 0 shows the away team, step
1 the home team, and advancing on air changes team without taking the glass
down.

- **Generated.** `generate_halftime_adjustments.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_halftime_adjustments.ts`;
  never edit the `.rml` output by hand.
- **Title row (84 high):** the sponsor on a 112 x 84 white chip at the outer
  end, contained within its padding, then `HALFTIME ADJUSTMENTS` in Zuume Bold
  54 on dark glass (644 wide), left-aligned against the chip. There is no
  `PRESENTED BY`.
- **Team panel (760 x 172, team tint):** a secondary-colour marker on the outer
  edge, then the school (Bold 32, the team's secondary colour) and the mascot
  (muted Bold 26) on one line, over two lines (Bold 40), each
  after a right-pointing bullet in the team's secondary colour. Every text
  shrinks to fit its column; the 33-character test line holds full size. The
  team logo sits as a large faded mark (1024 source at 0.55, opacity 0.18) at
  the inner end, cropped by the panel, as on the Burning Question.
- **Intro (1.2 s) and outro (0.4 s):** the Burning Question's build, mirrored.
  A white light ignites at the chip/title seam and splits into outward wipes,
  text rises in letter by letter from the seam outward, the chip logo and team
  logo settle from 112%, and one sheen crosses left to right. The outro closes
  the panels toward the seam.
- **Team change (0.8 s):** the glass stays up. The team name, then each line, 6
  frames apart, sinks and fades; the tint crossfades to the other team's
  primary colour; the incoming name and lines rise in; the marker and logo
  swap; and one sweep crosses the block. Off air, a step change snaps.
- **State machine:** the starting five's two layers, Display (`isPlaying`) and
  Team (`step`).

View model `BasketballHalftimeAdjustmentsV2`, public properties: `isPlaying`,
`step` (0 away, 1 home), `sponsorLogo`, and for each of `away` and `home`:
`{team}School`, `{team}Mascot`, `{team}Line1`, `{team}Line2`, `{team}Logo`, `{team}PrimaryColor`, `{team}SecondaryColor`. Send text
in capitals. A blank line leaves its bullet showing. To review a team change:
`bun scripts/render_frames.ts graphics/basketball-v2/halftime_adjustments.rml --on-air --data=step=1 --frames=0-48:4 --out=build/frames/halftime/change --sheet=4`.

## Halftime Comeback (`halftime_comeback.rml`)

A one-off slab for either lower corner: Drexel's comeback from 15 down at the half against UAlbany
(December 19, 2026), over the 27-point one against Delaware in 2018. It is 600 x 272 with its foot on
y 1022, from x 1224 on the right or x 96 on the left. On the left it covers the scorebug, so clear the
bug first; a take does not.

- **Generated.** `generate_halftime_comeback.ts` writes the `.rml`. Copy it for the next one-off.
- **Panels.** A title on dark glass, the comeback on the team's colour with its crest, and the older
  comeback on dark glass.
- **Intro and outro (0.3 s each).** A fade.

View model `BasketballHalftimeComebackV2`: `title`, `leadFigure`, `leadResult`, `leadDetail`,
`pastFigure`, `pastResult`, `pastDetail`, the team's logo and colours, and `blockX`. The entry takes
`side`, `team` and all of the text, with this comeback as the defaults. The side is fixed while it is on air.

The 27 is a halftime deficit. The Division I record from that game is the 34-point rally (53-19 down), so
do not call the 27 the record.

## Stat Ranking (`stat_ranking.rml`)

A one-off slab for either lower corner: Drexel's women fourth in the country in assisted shot rate, over
the next CAA team and that day's opponent, Elon (January 1, 2027). It is 600 x 444 with its foot on y 1022, from
x 1224 on the right or x 96 on the left. On the left it covers the scorebug, so clear the bug first.

- **Generated.** `generate_stat_ranking.ts` writes the `.rml`.
- **Panels.** A title and what the figure measures; the first team on its colour with its figure in the
  secondary; two more teams on dark glass; and the source. Each team has a bar out of 100.
- **Intro and outro.** A 0.3 s fade each way. On the way in the bars run out by 1 s.

View model `BasketballStatRankingV2`: `title`, `subtitle`, `source`, `leadColor`, `blockX`, and for each of
`row1` to `row3`: `Logo`, `Color`, `Headline`, `Detail`, `Figure`, `Value`. The entry takes `side`, the text,
and a team and percentage per row, and prints the figure from the percentage. It works for any percentage.

The ranks move daily. The defaults are Her Hoop Stats through December 31, 2026, when Drexel's 237 assists on
332 field goals were fourth behind Drake, Utah and Manhattan. Check the page again before a later game, and
change `source` with the figures.

## Burning Question (`burning_question.rml`)

A trivia question presented by Steamfitters Local 420, with an answer the operator
reveals on air. It stands in the bottom-right corner: right edge on the action-safe
margin (x 1824), foot on the scorebug's baseline (y 1022), 760 wide from x 1064. It
clears the scorebug, so the two can be on air together. The block is 248 high with the
answer hidden (origin 1064, 774) and 308 with it shown. It mirrors the other lower
thirds: the text is right-aligned, and the sponsor chip and the marker sit on the outer
(right) edge.

- **Generated.** `generate_burning_question.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_burning_question.ts`;
  never edit the `.rml` output by hand.
- **Title row (84 high):** the fixed title on dark glass (644 wide),
  `THE BURNING QUESTION` in Zuume Bold 54, right-aligned against the chip. The sponsor sits on a 112 x 84 white chip at the outer end, contained within
  its padding; the Steamfitters crest by default. There is no `PRESENTED BY`.
- **Question panel (760 x 160, team tint):** the question in Bold 40, right-aligned
  and centred in the panel, on up to three lines (about 150 characters) at full size.
  Longer copy shrinks to fit, and a word is never broken. The team logo is a large
  faded mark at the inner end, cropped by the panel. A secondary-colour marker (8 wide)
  runs down the outer edge; the tint clips it, so it follows the panel's corners.
- **Answer strip (760 x 56, dark glass):** a muted `ANSWER` (Bold 24), then the
  answer in Bold 38 in the team's secondary colour, right-aligned with the question.
  One line; it shrinks to fit.
- **Showing the answer.** `showAnswer` opens the strip. The strip never moves: it
  stands at the block's foot, behind the question, and showing the answer lifts the
  title and question by 60, so the block grows upward and its foot stays on the
  baseline. The question's lower corners turn from outer (12) to seam (3). On air,
  the reveal (0.6 s) lifts the glass with the intro's ease-out, the answer rises in
  from its last glyph and one sweep crosses the glass. The conceal (0.4 s) fades the
  answer and settles the glass back with the same ease-out, since it stays on screen.
  Off air the change snaps, so playing with the answer shown builds it in the intro.
  Leaving air does not reset it: untick it before the next question.
- **Intro (1.2 s):** the lower thirds' build, mirrored. A light ignites at the
  title/chip seam and splits: the left edge wipes the title, question and answer open
  toward the inner end, the right edge opens the chip and the panel's outer end. The
  ignition and edge lights burn ember orange (`F2FFB066` line, `4DFF7A1F` glow), a nod
  to the title and the one departure from the white lights elsewhere. Content drifts
  in behind the edge; the title and answer rise from their last glyph, so text builds
  from the seam outward, and the question rises line by line. The crest and the faded
  logo settle from 112%, the marker draws down, and one sheen crosses the glass right
  to left. Everything reads by about 0.8 s.
- **Outro (0.4 s):** the edges close the glass toward the seam with a brief ember edge
  light, the content drifts toward the seam, the marker retracts and the faded logo
  swells and fades. The crest holds until the right edge closes over its chip.
- **State machine:** two layers. Display (Hidden → Intro → Hold → Outro) follows
  `isPlaying`. Answer (Answer Hidden, Answer Shown, the reveal and the conceal)
  follows `showAnswer` and animates only while `isPlaying` is true. It keys the lift
  and everything that follows it (the question's lower corners,
  the sweeps' silhouette and the edge-light spans), the answer's fade and its own
  sweep. The layers share only the answer's reveal range, which the Answer layer, the
  later one, wins during the reveal. Hold and Outro key every property the intro
  animates at its resting value.
- **Going on air.** The renderer waits two frames before setting
  `isPlaying`, so a `showAnswer` sent in the same tick snaps first and the intro builds
  the strip. Without the wait the scene sees both flags at once and plays the reveal
  over the intro.

View model `BasketballBurningQuestionV2`, public properties: `isPlaying`,
`showAnswer`, `question`, `answer`, `teamLogo`, `teamPrimaryColor`,
`teamSecondaryColor`, `sponsorLogo`. Send text in capitals. The test data is a Drexel
question (`TAYLOR WOOTTON` scored her 1000th point in the 2013 WNIT championship game).
To review the reveal:
`bun scripts/render_frames.ts graphics/basketball-v2/burning_question.rml --on-air --data=showAnswer=true --frames=0-36:3 --out=build/frames/burning_question/reveal --sheet=4`.

## Score to Break (`score_to_break.rml`)

The score going into a commercial break, presented by Independence Blue Cross. It
takes the scorebug's corner and is never on air with it. It stands bottom-left (left
edge on the action-safe margin, x 96) or, mirrored, bottom-right (right edge on x
1824). Either way the foot is on the lower thirds' foot, y 1022. The block is 432 x
228: origin (96, 794) on the left, (1392, 794) on the right.

- **Generated.** `generate_score_to_break.ts` writes the `.rml`. Edit the generator,
  then run `bun graphics/basketball-v2/generate_score_to_break.ts`. Never edit the
  `.rml` output by hand.
- **Team rows (432 x 84 each, team tint):** away on top, home below, 4 apart. Each
  row has the secondary-colour marker (8 wide) on the outer edge, the logo at the
  outer end, and the score in Zuume Bold 68 at the inner end, 24 in from the edge. The
  score box holds three digits at full size. There is no acronym, school name or title.
- **Logos:** the matchup locator lower third's treatment, scaled to the row. The
  1024 source is drawn at 0.21 (a mark of about 143 x 108), centred 56 units in from
  the outer edge. The row's tint clips it, so the row crops
  the logo at the outer edge, top and bottom, and the marker runs over it. The scale
  is fixed, so send 1024 square logos, as the team logo host serves them.
- **Strip (432 x 52, dark glass):** 4 under the home row. The status (Zuume Bold 30,
  `8:42 2ND HALF`, `HALFTIME`) is at the outer end, on the logos' side, and shrinks
  to fit its 172-unit box. The sponsor wordmark is at the inner end, contained in a
  192 x 26 box (the Independence Blue Cross export sets at 192 x 24.5). There is no
  `PRESENTED BY`.
- **Corners:** 12 on the block's four outer corners (the away row's top, the strip's
  foot), 3 on every seam.
- **Intro (1.2 s):** a light ignites at the rows' inner end, and one leading edge
  wipes the rows open toward the logos (frames 6 to 40). The scores drift in behind
  it and rise in letter by letter from the inner end. As the edge reaches the outer
  end, each logo settles from 112% while drifting 16 units outward, and the markers
  draw away from the gap between the rows. The strip slides down from under the home
  row, the status rises in, and the sponsor fades up. One
  sheen crosses the glass. Everything reads by about 0.9 s (frame 52). The edge light is clipped
  to the block, so it never burns outside the glass.
- **Outro (0.4 s):** the logos fade as they swell to 106%, the markers retract, the
  strip withdraws behind the rows, and the edge closes the rows toward the inner end
  with a brief edge light. The last frame is empty.
- **Updates:** scores and status change at once (a snap), on air or off.
- **Side.** `alignRight` mirrors the whole block. The block is laid out for the left
  inside a `Side` node at x 960, the midpoint of the two margins. The Side layer scales
  that node by -1, which puts the block's outer edge on x 1824. Each logo, score, the
  status and the sponsor sits in a flip node at its own centre, which the Side layer
  scales by -1 with it, so they still read the right way round. Away stays on top.
  Wipes, drifts and the sheen mirror with the block, so they still run outward from
  the inner end.
- **Text alignment on either side.** The flip keeps a text's alignment as written,
  so a left-aligned status would sit away from the outer end on the right. Text
  alignment cannot be keyed (`rive schema Text --animatable` has no `alignValue`), and
  binding it to `alignRight` does nothing. So each score and the status is a pair of
  twins in one flip node: the left side's twin and the right side's twin, aligned
  toward the same end of the block. The Side layer keys which twin shows by opacity.
  The scores' twins also build from the inner end: the left twin from its last glyph,
  the right twin from its first.
- **State machine:** two layers that never key the same property. Display (Hidden →
  Intro → Hold → Outro) follows `isPlaying`. Side (Left, Right, one-frame poses)
  follows `alignRight` and keys only the Side node, the flip nodes and the twins'
  opacity. Hold and Outro key every property the Intro animates at its resting value.
  A `Presence` node fades with the glass, and its opacity is written out to
  `_onScreen` (1 from the intro until the outro's last frame, then 0).

View model `BasketballScoreToBreakV2`, public properties: `isPlaying`, `alignRight`
(false is bottom-left), `awayScore`/`homeScore` (numbers, as on the scorebug),
`awayLogo`/`homeLogo`, `awayPrimaryColor`/`homePrimaryColor`,
`awaySecondaryColor`/`homeSecondaryColor`, `status`, `sponsorLogo`. `_onScreen` is
internal: the scene writes it. Send the status in capitals. The test data is Campbell
at Drexel. To review the right side, add `--data=alignRight=true` to the screenshot or
`render_frames.ts` commands.

The registry entry exposes the side as `side`, `left` or `right`, and lists
`alignRight` in `frozenOnAir`. A side sent off air applies at once. A side sent
on air is held until the scene reports through `_onScreen` (its `exitSignal`)
that the outro has ended. If the graphic is taken again before then, the side
waits for the following outro.

## Scorebug Sliders

Eight scenes that make the scorebug longer. Its right edge is pulled out like a drawer:
the glass that opens is as tall as the scorebug, its two rows run on in the teams'
colours, and one sheen crosses both blocks. The scorebug scene itself does not change.
All eight take the lower-third layer, so a slider replaces a lower third on air and a
lower third replaces a slider.

| Slider | Scene | Shows |
|---|---|---|
| Scorebug Slider | `scorebug_slider.rml` | One to three columns of words: the venue, the commentators, who is reporting, the officials, a team's runs and droughts, its fouls, its next home game, or typed text |
| Scorebug Team Stats | `scorebug_team_stats.rml` | One to six team stats, the scoring by period, or each team's leaders |
| Scorebug Player | `scorebug_player.rml` | One player's bio, line tonight or season averages |
| Scorebug On the Floor | `scorebug_on_floor.rml` | The ten players on the floor, away over home |
| Scorebug Team Five | `scorebug_team_five.rml` | One team's five on the floor, with headshots |
| Scorebug Starting Five | `scorebug_starting_five.rml` | Both teams' starting lineups, one after the other, with headshots |
| Scorebug Head to Head | `scorebug_head_to_head.rml` | Two players and four figures between them |
| Scorebug Game Flow | `scorebug_game_flow.rml` | How the lead has moved from the tip to now |

### What they share (`slider_kit.ts`)

- **Generated.** Each `generate_scorebug_<name>.ts` writes its `.rml` from the slab in
  `slider_kit.ts` and the markup writer in `rml.ts`. After a change to the kit, write all
  eight: `for f in graphics/basketball-v2/generate_scorebug_*.ts; do bun $f; done`. Never
  edit an `.rml` output by hand.
- **Slab.** Origin 528, 890, the scorebug's right edge and top. It is 132 high, and at
  most 1296 wide, which reaches the action-safe margin (x 1824). It is the neutral dark
  glass with the glaze and the hairline. Its rows are the scorebug's: 64 high, 4 apart.
- **Colours.** The upper row takes the away team's colours and the lower row the home
  team's. A slider about one team gives both rows that team's.
- **Figures in the secondary colour.** Unlike the scorebug's scores, the numbers that matter take the
  team's secondary: the leader's figure in a comparison, a player's facts, the jerseys on the
  floor and the headline of a line about one team. A secondary that would not read on what is
  behind it gives white (`scoreColor` on the team's row, `glassColor` on the dark glass, both in
  `graphics/shared.ts`), and so does a figure that does not lead.
- **Joint.** The scorebug's right corners are rounded. While a slab is open, two pieces of
  dark glass square them off, so no court shows between the blocks. They assume the
  scorebug: a slider on air without it shows them as two dark nubs at the slab's left.
- **Intro (84 frames, 1.4 s).** Two edges of white light ignite on the joint while the
  scorebug's right edge glows (0 to 12). Each runs to the far end and goes out there, with a band of its team's primary
  colour behind it (away 8 to 38, home 11 to 41). The band's trailing edge follows 6 frames
  later (14 to 46, 17 to 49) and uncovers the glass. Nothing moves before that edge has
  passed it. Then figures roll out from behind their label or strip, labels rise letter by
  letter, logos settle and headshots rise. The leaders' cells fill last. The sheen crosses
  the scorebug and the slab at one speed (46 to 84).
- **Title.** On the Floor, Team Five, Starting Five, Head to Head and Game Flow open with their name in
  two parts, one on each band (`ON THE` over `FLOOR`, Bold 58). The bands stay closed 26
  frames longer to hold it, so these Intros are 110 frames (1.8 s).
- **Outro (30 frames, 0.5 s).** The bands flood back over the glass from the far end (0 to
  17), the edges return (8 to 25) and fold into the scorebug's edge, which glows as they
  dock. The last frame is empty.
- **Headshots** stand above the slab's top edge. They rise from behind its foot, and the
  bands pass in front of them, so in the Outro each head ducks behind the edge.
- **On air** a figure changes at once, with no animation.
- **Text that fits.** A slab stops at the safe margin, and Rive cuts what does not fit
  there. So the binds measure their lines (`zuume.ts` holds the font's advance widths),
  share the room out (`slider_fit.ts`) and send the width a line may take. A longer line
  shrinks to it.
- **State machine:** one layer (two on Starting Five), Display (Hidden → Intro → Hold → Outro), gated on
  `isPlaying`. `rml.ts` keys every animated value in Intro, Hold and Outro, so a second
  take matches the first.

Send text in capitals. The Scorebug page in the controller airs every slider and shows what
each would say. To review one, render the hold pose and both animations:

```sh
rive . --artboard="Basketball Scorebug Player v2" --data=isPlaying=true --advance=130 --screenshot=build/scorebug_player.png
bun scripts/render_frames.ts graphics/basketball-v2/scorebug_player.rml --frames=0-84:6 --out=build/frames/scorebug_player/intro --sheet=5
bun scripts/render_frames.ts graphics/basketball-v2/scorebug_player.rml --frames=0-30:3 --out=build/frames/scorebug_player/outro --outro --sheet=6
```

### Scorebug Slider (`scorebug_slider.rml`)

- **Columns.** One to three, each a headline (Bold 62, in the upper 86) over a detail (Bold
  32, 85% white, in a strip along the foot). Each has 30 of padding on both sides, with a
  hairline between columns. The slab is as wide as its text.
- **Team.** A line about one team starts with that team's logo on its primary colour, 132
  wide, and both rows take its colours.

View model `BasketballScorebugSliderV2`: `isPlaying`, `showsLogo`, `logo`,
`upperPrimaryColor`, `lowerPrimaryColor`, `headlineColor`, `columnMaxWidth`, and `columnNHeadline`, `columnNDetail` and `columnNShows` for N = 1 to 3.
The test data is the venue. The registry entry's params are a union on `kind`:

| `kind` | Headline over detail | The cue's error |
|---|---|---|
| `venue` | The venue over its city and state | `The game has no venue` |
| `commentators` | One to three talents, each name over the role | |
| `reporting` | The sideline reporter, `TESSA PELOSO` over `REPORTING`, for while they talk | |
| `officials` | Up to three officials, each name over `OFFICIAL`: the ones typed on the Scorebug page, else StatCrew's | `The officials are not known yet` |
| `insights` | What the play by play says about `side`, below | `The game has no play by play yet`, or `Nothing stands out about Drexel right now` |
| `fouls` | Up to three of `side`'s players with two fouls or more, most first: `EDOMWONYIN` over `4 FOULS` | `Nobody on Drexel has 2 fouls yet` |
| `nextHomeGame` | `VS PENN` over `NEXT HOME GAME · SATURDAY, DECEMBER 19`. No time, because an unconfirmed one is stored as 7:00 | `The data has no later home game for Drexel` |
| `custom` | `title` over `subtitle` | |

`insights` takes a side and, optionally, the kinds to show. Each insight that holds is a
column. They come from `basketball.insights` in `@dtv/domain`, which reads the live game's
`shots` (written by the StatCrew feed) against the game clock, in game time, so a drought
pauses at halftime:

| Kind | Holds when | Reads |
|---|---|---|
| Run | From one of the team's baskets to now, within 8:00, the team has 7 or more and the opponent a third of that or less; the widest margin wins. Not while the team is in a scoring drought | `11-2 RUN` over `OVER 2:31` |
| Scoring drought | 2:00 or more since the team last scored | `3:00` over `SCORING DROUGHT` |
| Field goal drought | 3:00 or more since the team's last field goal, and at least 0:30 longer than its scoring drought (free throws broke it) | `5:11` over `WITHOUT A FIELD GOAL` |
| Field goal streak | 5 or more made or missed in a row, or 6 to 12 attempts with one or none made, or all but one made | `0 OF LAST 8` or `7 OF LAST 8` over `FIELD GOALS` |

Times count up with the game clock: the server re-projects program as the clock's display
changes, so on air a time ticks every second while the clock runs and holds while it is
stopped. The words in that column are wider than the time, so the slab's edge stands still.
When the cue is cued (or aired, or refreshed), its `pin` fixes two things in the slot: the
kinds that held, and `asOf`, the number of shots there were. On air the line therefore
never gains or loses an insight, and each time runs on until a later shot ends it, then
holds: the team's next basket ends a scoring drought, its next field goal a field goal
drought, the opponent's next basket a run (the team's own baskets meanwhile join the run).
The streak stays as it was cued. The rundown cue keeps its params as written, so the next
take reads the game afresh.

### Scorebug Team Stats (`scorebug_team_stats.rml`)

- **Rows.** Each starts with its team's logo on the team's colour, 96 wide. Then come one
  to six columns, 196 wide, so the slab is 292 to 1272 wide.
- **Column.** The label (Bold 23, 70% white) stands in a 32-high rail between the rows, the
  away figure over it and the home figure under it: the value in Bold 44, then a detail in
  Regular 28 (`12-28  43%`).
- **Leader.** The cell of the team that is ahead fills with its colour, from the label
  outward. What the column prints decides. Shooting goes by whole percentages, so two teams
  that both show 43% are level, and fewer turnovers or fouls is ahead. When the teams are
  level, neither cell fills.

View model `BasketballScorebugTeamStatsV2`: `isPlaying`, `slabWidth`, both teams' logos and
colours (`awayLogo`, `awayPrimaryColor` and the home team's), and `statNLabel`,
`statNAwayValue`, `statNAwayDetail`, `statNAwayLeads`, `statNAwayColor` and the home team's for
N = 1 to 6. The bind sends `slabWidth` for the columns it shows. The params are a union on
`kind`:

| `kind` | Shows | The cue's error |
|---|---|---|
| `stats` | One to six of `TEAM_GAME_STATS`, in the order picked; the halftime card's six by default | `The game has no team stats yet`, or `No feed has counted bench points yet` |
| `periods` | Each team's points in every period so far, at most the last six | `The game has no play by play yet` |
| `leaders` | Each team's best tonight in one to six player stats, the last name beside the figure; points, rebounds and assists by default | `The game has no box score yet` |

Points in the paint, off turnovers, on second chances, on the fast break and from the bench
come only from a StatCrew file that counts them (`pointsFrom` in the live game).

### Scorebug Player (`scorebug_player.rml`)

- **Headshot.** 156 wide, standing 76 above the slab. It is the player's own, else the one
  in the image bucket for their school, program and jersey.
- **Name plate, on the team's colour.** The first name in Regular 62 and the last name in
  Bold 62, at most 460 wide, over `#5 · GUARD · JUNIOR` (32) and a faint crest.
- **Facts.** One to four columns, each a value (Bold 62) over its label (Bold 30, 70%
  white). The slab is as wide as its text.

View model `BasketballScorebugPlayerV2`: `isPlaying`, `firstName`, `lastName`,
`jerseyNumber`, `detail`, `headshot`, `teamLogo`, `teamPrimaryColor`, `factColor`,
`factMaxWidth`, and `factNValue`, `factNLabel` and `factNShows` for N = 1 to 4. The params
are `player` and `line`, a union on `kind`:

| `kind` | Facts | The cue's error |
|---|---|---|
| `bio` | Height, weight and hometown, whichever the roster has | `The roster has no height, weight or hometown for Josh Reed` |
| `game` | One to four of tonight's stats | `The game has no box score yet` |
| `season` | One to four season averages | `Josh Reed has no season stats` |

A sportsdataverse load writes height, weight and hometown. They can also be typed on the
Data page or imported from a roster CSV.

### Scorebug On the Floor (`scorebug_on_floor.rml`)

Both teams' fives, 1276 wide. Each row is its team's logo (96) and five cells (236): the
jersey (Regular 44), the last name (Bold 34) and tonight's points and fouls (Bold 23). At
four fouls, one from fouling out, the foul count turns amber and an amber bar runs along the
foot of the cell. Guards come first and centers last, then the order is by jersey.

The five come from the live game's `onCourt`. The StatCrew feed writes it while it runs.
Without that feed, the operator picks the five with the dots beside the players on the
Scorebug page. On air, a substitution changes the cell at once. Without a box score a cell
shows the position in place of points and fouls.

View model `BasketballScorebugOnTheFloorV2`: `isPlaying`, both teams' logos and colours,
`awayJerseyColor`, `homeJerseyColor`, and
`awayPlayerNJersey`, `awayPlayerNName`, `awayPlayerNLine`, `awayPlayerNFouls`,
`awayPlayerNFoulTrouble` and the home team's for N = 1 to 5. It takes no params. The cue's
error is `Drexel's five on the floor are not set`.

### Scorebug Team Five (`scorebug_team_five.rml`)

One team's five from `onCourt`, 1296 wide, in the same order. The logo (133) comes first,
then five cells (233). In each, a headshot (146 wide, standing 72 above the slab) ends at a
46-high strip with the jersey and last name (36) on the team's colour. One figure from
tonight's line stands beside it (Bold 48 over its label).

View model `BasketballScorebugTeamFiveV2`: `isPlaying`, `teamLogo`, `teamPrimaryColor`,
`figureColor`, `figureLabel`, and `playerNHeadshot`, `playerNJersey`, `playerNName`
and `playerNFigure` for N = 1 to 5. The params are `side` and `stat` (points by default).
Without a box score the figures are blank.

### Scorebug Starting Five (`scorebug_starting_five.rml`)

The slider's take on the [Starting Five lower third](#starting-five-lower-third-starting_five_lower_thirdrml),
and like it a two-step graphic: both teams' starters, one team at a time. It opens with
`STARTING FIVE` on the first team's colour, over `PRESENTED BY` and the sponsor on a dark band.
It is laid out as Team Five, 1296 wide: the logo over the sponsor (176), then five cells (224),
each a headshot (146 wide, standing 72 above the slab) over a 46-high strip with the jersey
and last name (36) on the team's colour. Beside the headshot stands one figure of the
player's own (Bold 48 over its label, in the team's secondary): a season average (`18.4`
over `PPG`) or the position (`G` over `GUARD`). A player the data has no season line for
shows no figure. The five stand in the order the game lists its starters, as on the lower
third.

- **Sponsor.** `PRESENTED BY` and the logo stand on dark glass under the team's logo for as long
  as the slider is up; the team change passes them by. The sponsor is the Starting Five's
  (`sponsoredWith` in the entry), so one sponsorship row covers every starting five; a row of
  the graphic's own would win.
- **Order.** The scene knows only a first and a second team. `first` in the params says
  which side is first, the visitors by default; Next changes to the other, and the Next
  after that takes the slider off air.
- **Team change (1.0 s).** The slab stays open. Cell by cell from the logo, 4 frames apart,
  the cell's colour crosses to the other team's, its figure and name sink and fade, its head
  drops behind the strip, and the other team's rise in. One light sweeps the glass. Off air
  a step change snaps, so an Intro always builds the team the step shows.
- **State machine:** two layers. Display (Hidden → Intro → Hold → Outro) follows
  `isPlaying`. Team (`First Shown`, `Second Shown`, `First To Second` and `Second To
  First`) follows `step` and animates only while `isPlaying` is true. `rml.ts` writes it for
  a scene created with `steps`, from values declared `stepped`: Team keys those, and
  Display never does.

View model `BasketballScorebugStartingFiveV2`: `isPlaying`, `step` (0 the first team, 1 the
second), `sponsorLogo`, and for each of `first` and `second`: `{team}Logo`, `{team}PrimaryColor`,
`{team}FigureColor`, and `{team}PlayerNHeadshot`, `{team}PlayerNJersey`, `{team}PlayerNName`,
`{team}PlayerNFigure` and `{team}PlayerNLabel` for N = 1 to 5. The params are `first`
(`away` or `home`), `figure` (a season average, PPG by default, or `position`) and
`numbers`: five jerseys for each side, one a slot, as the lower third takes them, where a
blank slot keeps the game's starter. The cue's errors are `Drexel's starters are not set`
and `Drexel has no #99 on its 2026-27 roster`. The Scorebug page lists it under Game day,
with a choice of which team goes first. To review a team change frame by frame:
`bun scripts/render_frames.ts graphics/basketball-v2/scorebug_starting_five.rml --on-air --data=step=1 --frames=0-60:6 --out=build/frames/scorebug_starting_five/change --sheet=3`.

### Scorebug Head to Head (`scorebug_head_to_head.rml`)

Two players, 1296 wide. Each has a plate in their team's colour at their end of the slab
(344 wide): a headshot to the outside (150 wide, standing 76 above), the jersey and position
(30), and the last name (Bold 64). Four figures stand between them, two to a row. A figure
belongs to the player on its side of the label, and the leader's side fills with their
team's colour.

View model `BasketballScorebugHeadToHeadV2`: `isPlaying`, `awayLogo`, `awayPrimaryColor`,
`awayHeadshot`, `awayJersey`, `awayDetail`, `awayLastName` and the
home player's, and `statNLabel`, `statNAwayValue`, `statNAwayLeads`, `statNAwayColor`, `statNHomeValue`,
`statNHomeLeads` and `statNHomeColor` for N = 1 to 4. The params are `away` and `home` (players) and `line`:
exactly four of tonight's stats (`game`, the default) or of the season's (`season`). Its
errors are the Player slider's.

### Scorebug Game Flow (`scorebug_game_flow.rml`)

How the lead has moved, 1296 wide. The line between the scorebug's rows is a tied game: the
lead rises into the away team's row and sinks into the home team's, in their colours. The
line draws from the tip to now and ends in a dot. Beside the chart stand each team's largest
lead and time in front, as Team Stats columns, then the lead changes and the ties.

- **Chart.** 61 moments, evenly spaced over the time played, each the widest lead since the
  moment before. The widest lead of the night reaches the chart's edge, but a lead under 10
  never does, so a close game looks close. A mark shows where each later period began.
- **Data.** `basketball.gameFlow` reads the live game's `shots` against the clock, so it
  needs the StatCrew feed. Without shots the cue's error is `The game has no play by play
  yet`.

View model `BasketballScorebugGameFlowV2`: `isPlaying`, both teams' logos and colours,
`flowNLead` for N = 1 to 61 (the away team's lead as a share of the chart's half height),
`markNStart` for N = 1 to 5 (a share of the chart; 0 draws none), `statNLabel`,
`statNAwayValue`, `statNAwayDetail`, `statNAwayLeads`, `statNAwayColor` and the home team's for N = 1 to 2,
`leadChanges` and `ties`. It takes no params.

## Press Conference (`press_conference.rml`)

A full-frame wrapper for the live press-conference video, on the card layer. It is
a one-off design that departs from the package language (marble, coloured borders,
a fade and nothing else); do not copy it for look. Only its window cut-out is
reusable, as the Halftime Slate reuses it. It
clears the scorebug (`clears: ['bug']`), so a coach's staff lower third can still
go over the video. A 1424 x 801 window (16:9, origin 24, 140) is transparent: the
video shows through it. Everything else is marble, with a team-coloured sidebar
(origin 1482, 134; 372 x 813) on the right.

- **Generated.** `generate_press_conference.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_press_conference.ts`;
  never edit the `.rml` output by hand.
- **Marble and the window.** `assets/images/press_conference/marble.jpg` is a
  1920 x 1080 colour grade of ambientCG Marble012 (CC0, no attribution required).
  A `ClippingShape` with `fillRule="evenOdd"` clips it by one shape holding two
  rectangles, the full frame and the window, so the marble is absent inside the
  window. The marble is an embedded asset, not bound.
- **Borders.** A 6-unit stroke in the team's secondary colour rings the window
  (outer 1436 x 813) and the sidebar, with the same top and bottom. The sidebar
  fills with the team's primary colour. Both bind to `primaryColor` and
  `secondaryColor`.
- **Sidebar, top to bottom.** The date (Zuume Bold 44, centred). A white band for
  the home team, then one for the away team, each 75 high with the logo larger
  than the band on its left and the score (Bold 84, black) right-aligned. Up to
  three player lines (Bold 30, left, white). A white 6-unit divider. Then
  `Next Game` in the secondary colour (Bold 44), the opponent (`at Penn`,
  `vs Penn`) and the date (`11/6/26`) in white (Bold 36). Home is always on
  top. Every text takes a fixed width and `fitFontSize`, so a long line shrinks.
  Zuume sets lower case as capitals, and the projector uppercases strings.
- **Motion.** A fade and nothing else: only the root node's opacity is keyed.
  The intro is 20 frames with the ease-out, the outro 24 frames with the
  ease-in, and the last outro frame is empty. Hold keys opacity 1 and Hidden 0.
- **On air:** `isPlaying`, as on the scorebug.

View model `BasketballPressConferenceV2`, public properties: `isPlaying`, `date`,
`homeLogo`/`awayLogo`, `homeScore`/`awayScore`, `playerLine1` to `playerLine3`
(blank hides a line), `nextGameLabel`, `nextGameOpponent`, `nextGameDate` (all
three blank when there is no next game), `primaryColor`, `secondaryColor`.

The registry entry takes `side` (`home` by default), the team holding the
press conference. It picks the colours, whose players are listed, and whose next game
shows. `players` (up to three) names the player lines; without it the lines are
the side's top two scorers in the live game (ties by field goals made, then
name). The next game is the earliest game after this one with the team in it.
The date is the game's calendar date as written in `startsAt`, so the offset's
own day wins. The test data shows a sample next game the seed lacks, so the
golden test lists those three properties in `KNOWN_DRIFT`. To review the hold
pose: `rive . --artboard="Basketball Press Conference v2" --data=isPlaying=true --advance=120 --screenshot=build/press_conference.png`.
`rive --screenshot` composites over a dark backdrop (29, 29, 29), so the window
reads as that colour, the same as an empty scene.

## Halftime slate (`halftime_slate.rml`)

A full-frame slate for halftime, on the card layer. It clears the scorebug and the
lower third (`clears: ['bug', 'lower']`). It shows the score and the game clock,
pages through the team stats and each team's leaders on its own, and can open a
transparent window onto highlights: an OBS source under the browser source shows
through it. A ticker along the foot of the frame repeats one line, `WE'LL BE RIGHT
BACK!` by default. It is built in the package's glass language, not the press
conference's.

- **Generated.** `generate_halftime_slate.ts` writes the `.rml`. Edit the generator,
  then run `bun graphics/basketball-v2/generate_halftime_slate.ts`. Never edit the
  `.rml` output by hand. One property table (`PROPS`) drives the view model's
  declarations and its Default instance.
- **Backdrop.** Opaque `#0A0D12` over the whole frame, with a wash of each team's
  primary colour from its side (away from the left, home from the right, at about a
  third opacity). The press conference's even-odd `ClippingShape` cuts a 16:9 hole
  out of it at the window, so the backdrop is never drawn there.
- **Header (origin 48, 40; 1824 x 216).** The away panel (700 wide, team tint, the
  secondary-colour stripe and hairline along the top), the centre cell (416 wide,
  dark glass) and the home panel, mirrored, 4 apart. Each team panel has the
  full-colour logo at its outer end, the school (Bold 32, muted) over
  the mascot (Bold 80), and the score (Bold 150) at the inner end. The centre cell has
  `title` (Bold 38) over the clock (Bold, about 108). Corners are 24 outside and square
  on the seams.
- **Clock.** Zuume has no tabular figures, so the clock is the scorebug's: five runs,
  each digit padded to the widest digit, laid out by `scorebug_controller.luau` (the
  scene declares it as its own script asset). The text is set at the scorebug's 62
  and scaled up in its node, so the controller's padding holds at any size. `0.0` and
  `20:00` both centre.
- **Window (origin 48, 280; 1280 x 720, exactly 16:9).** A `Stage` node fills the
  hole: two team-tint halves (away left, home right, 4 apart) with each team's logo, on an opaque base so the seam between them shows the slate. With
  `showWindow` true the Stage is at opacity 0, the hole is transparent, and a
  one-unit hairline, lit from above, rings the window just outside it.
- **Column (origin 1352, 280; 520 x 720).** One dark glass panel, divided by
  hairlines per the design system's Tables rules. A title strip (64 high) names the
  page. Three pages share the column:
  1. `TEAM STATS`. A cap row holds each team's small logo on its tint over its value
     column, on a logo shade. Six rows follow (FG, 3PT, FT, REB, AST, TO): the away
     value, the label on a lighter band, the home value. Values in Bold 56.
  2. Away leaders. The strip reads the school and `LEADERS` on the away tint. Three
     rows (points, rebounds, assists), each a muted label over the name (Bold 68),
     with the value (Bold 140) at the right.
  3. Home leaders, the same on the home tint.
  Every text shrinks to fit, so a long name or school stays inside its box.
- **Ticker (origin 0, 1024; 1920 x 56).** A strip of dark glass from edge to edge,
  flush with the foot of the frame, 24 under the window and the column. It holds six
  copies of `ticker` (Bold 30), each centred in a unit 384 wide with a small diamond
  on the unit's left edge. The track travels one unit to the left in 6 s and loops,
  so the line never jumps, whatever its width. A line wider than 320 shrinks to fit
  its unit.
- **Intro (1.4 s):** the backdrop fades up (frames 0 to 12). A light ignites at the
  header's two seams and at the window/column seam (frames 8 to 22), and six leading
  edges wipe the panels open from them (frames 14 to 50). Content drifts in behind
  the edges, logos settle from 112%, the stripes draw from the seams, text rises in
  letter by letter, the ticker slides up from under the frame (frames 22 to 46), and
  one sheen crosses the header, the column and the ticker (never the window). Everything reads by about 0.9 s.
- **Outro (0.4 s):** logos swell and fade, the stripes retract, the edges close the
  glass toward the seams by frame 20 with a brief edge light, the ticker slides back
  down, and the backdrop and
  what is left fade out. The last frame is empty.
- **State machine:** four layers that never key the same property.
  - Display (Hidden, Intro, Hold, Outro) follows `isPlaying` and keys only the shell.
  - Pages runs Idle, then Page 1, 2 and 3 in a loop. Each page is an 8 s oneShot
    whose exit time moves to the next; its parts rise and fade in a few frames apart
    at its start and sink and fade at its end. Idle goes to Page 1 when `isPlaying` is
    true, and every page goes back to Idle when it is false, so each take starts on
    the team stats. Idle keys nothing, so the page on screen closes with the glass.
  - Window (Closed, Open) follows `showWindow` and keys only the Stage's and the
    frame's opacity. On air the change is a 20-frame crossfade; off air it snaps, so a
    take with the window open builds it open.
  - Ticker is one looping state that keys only the track's x. It runs on air and off;
    off air the root's opacity hides it.

View model `BasketballHalftimeSlateV2`, public properties: `isPlaying`, `showWindow`
(false by default), `title` (default `HALFTIME`), `clock`, `ticker` (default `WE'LL BE RIGHT BACK!`), `awaySchool`/`homeSchool`,
`awayMascot`/`homeMascot`, `awayScore`/`homeScore` (strings), `awayLogo`/`homeLogo`,
`awayPrimaryColor`/`homePrimaryColor`, `awaySecondaryColor`/`homeSecondaryColor`,
`rowNLabel`, `rowNAwayValue`, `rowNHomeValue` for N = 1 to 6, and
`awayLeaderNLabel`, `awayLeaderNName`, `awayLeaderNValue` and the `homeLeader` set
for N = 1 to 3. The `_clock` properties are internal: the controller writes them.

The registry entry takes `title` (`Halftime` by default), `ticker` (`We'll be right
back!` by default) and `window` (`closed`, No
window, or `open`, Highlights window), which it binds as `showWindow`. The clock is
bound as the scorebug binds it, so it re-projects as it ticks. The team rows come from
the live team lines. Each leader row is the team's player with the highest points,
rebounds or assists tonight, ties by name; a figure of 0, or no players, blanks the
whole row. The test data shows full leader rows for both teams; the seed has a line
only for Josh Reed, so the golden test lists the difference in `KNOWN_DRIFT`. To
review: `rive . --artboard="Basketball Halftime Slate v2" --data=isPlaying=true
--advance=120 --screenshot=build/halftime_slate.png`, with `--data=showWindow=true`
for the window, and `--advance=700` or `--advance=1180` for the leader pages.

## Bars slate (`bars_slate.rml`)

The test pattern a broadcast feeds before and after the show: SMPTE colour bars
across the whole frame with a time-of-day clock and a line of copy over them. It
is on the card layer and clears the scorebug and the lower third (`clears: ['bug',
'lower']`). It needs no game: the bind reads only the time.

- **Generated.** `generate_bars_slate.ts` writes the `.rml`; edit the generator,
  then run `bun graphics/basketball-v2/generate_bars_slate.ts`. The bars are rows
  of rectangles built from tables of colour and width.
- **Pattern.** Top 720 (2/3): seven 75% bars (grey `C0C0C0`, yellow `C0C000`, cyan
  `00C0C0`, green `00C000`, magenta `C000C0`, red `C00000`, blue `0000C0`). Next
  88: the castellations (blue, black, magenta, black, cyan, black, grey) under
  their bars. Bottom 272: -I `00214C`, 100% white, +Q `32006A`, black, then the
  PLUGE (sub-black `090909`, black, super-black `1D1D1D`) and black. Each row's
  widths are counted in twelfths of a top bar (a wide bottom cell is 15, a PLUGE
  stripe 4) and edges are rounded from the running total, so every row tiles 1920
  exactly and the edges agree row to row. The "black" cells and the PLUGE's centre
  stripe are `131313`, so the sub-black and super-black stripes read as darker and
  lighter than their surround.
- **Box.** Dark glass (`D10E1116`, glaze, hairline, radius 24 all round), 1100 x
  300, centred on the top bars. The clock is Bold 120 (drawn at 62 and scaled,
  because the controller `bars_slate_clock.luau` pads each digit to the widest at
  that size, so the seconds do not shift the line) with `PM ET` beside it in Bold
  56, over the message in Regular 44, letter spacing 2. The message is fixed width
  and `fitFontSize`.
- **Motion.** It cuts in: Intro is a 12-frame fade of the whole frame (ease-out)
  and Outro a 12-frame fade (ease-in), the last frame empty. Hold keys the
  frame's opacity at 1 and Hidden at 0. One state machine layer, on `isPlaying`.
- **View model `BasketballBarsSlateV2`.** `isPlaying`, `clock` (`04:00:00`, a
  zero-padded 12-hour `hh:mm:ss`), `period` (`PM ET`) and `message` (`GOOD
  AFTERNOON FROM PHILADELPHIA`). The `_clock` properties are internal.
- **Registry entry** (`graphics/bars-slate.ts`) takes `show`, `pre` (Pre-show) or
  `post` (Post-show). `slateTime(now, show)` formats `context.now` in
  `America/New_York`, DST included. Pre-show says GOOD AFTERNOON before 17:00 Eastern
  and GOOD EVENING from 17:00; post-show says GOOD NIGHT. The entry declares
  `ticks: 'second'`, so the server wakes at every whole second while the slate is
  on program or in a preview; see `docs/ARCHITECTURE.md` section 4, The clock. The
  demo shows 4 PM at the golden test's `now`, so the Default instance matches it.
  To review: `rive . --artboard="Basketball Bars Slate v2" --data=isPlaying=true
  --advance=120 --screenshot=build/bars_slate.png`.

## Big 5 Format card (`big5_format.rml`)

How the Big 5 Classic works, then the two pods' standings, on one card the operator
advances with Next. Card origin 216, 150; size 1488 x 696. It ends at y 846, clear of
the scorebug (y 890). Like the halftime card, it takes 24 on the outer corners and 6 on
inner seams, and one piece of dark glass backs the whole card, so the shell never moves.

- **Generated.** `generate_big5_format.ts` writes the `.rml`. Edit the generator, then
  run `bun graphics/basketball-v2/generate_big5_format.ts`; never edit the `.rml`
  output by hand.
- **Title bar (1488 x 104):** a Drexel gold marker (8 wide) on the left edge, `BIG 5
  CLASSIC` (Bold 68), and the step's label at the right (Bold 34, muted):
  `HOW IT WORKS` or `POD STANDINGS`. There is no Big 5 logo.
- **Step 0, how it works (three columns, 494 / 492 / 494 x 520):** each column opens
  with a gold numeral (Bold 84) and its heading (Bold 44) over a hairline, then a lead
  line (Bold 40). Pod play adds two muted lines and the six logos in a 3 x 2 grid, pod 1
  over pod 2 in standings order, on lifted cells. Pod standings adds a wrapped line and a
  lifted box with the tiebreak. Classic Saturday gives the date (Bold 40) and venue
  (Bold 32), then the three games (time, name, pairing) divided by hairlines, the
  championship lifted to the column's edges with its time in gold.
- **Step 1, pod standings (two panels, 742 x 520):** a header (`POD 1` Bold 48,
  `POD RECORD` muted) over three rows 140 high, divided by hairlines in the 4-unit gaps:
  the rank (Bold 40, muted), the logo (128), the school (Bold 60, shrinks to fit) and
  the pod record (Bold 64, right-aligned). A row whose `rowNTonight` is true takes its
  team's tint out to the hairlines, with the standings card's logo shade, so a logo
  reads on its own colour. Teams level on wins and losses share a rank.
- **Footer (1488 x 64):** `POD WINNERS PLAY FOR THE BIG 5 TITLE` on step 0; on step 1 a
  muted `TONIGHT`, then `tonightGame` (Bold 30).
- **Intro (1.5 s) and outro (0.4 s):** the standings card's build. A light ignites at
  the centre of the card and splits into two edges that wipe the glass open. The title
  rises in, the marker draws down, then the body rises column by column (or pod by pod,
  row by row) as the logos settle from 112%; tonight's rows light last and one sheen
  crosses the card.
- **Step change (0.6 s):** the shell holds. The outgoing body sinks 12 and fades as the
  incoming one rises 18 and fades in; the title's label and the footer cross-fade with
  it. Off air the change snaps, so a take with `showPods` set builds the pods in the
  intro.
- **State machine:** two layers. Display (Hidden, Intro, Hold, Outro) follows
  `isPlaying` and keys the shell and every text and logo reveal. Step (Format, Pods,
  `Show Pods`, `Show Format`) follows `showPods`, animating only on air, and keys only
  the two bodies and the label and footer twins.

View model `BasketballBig5FormatV2`, public properties: `isPlaying`, `showPods`,
`classicDate`, `classicVenue`, `gameNTime`, `gameNName`, `gameNPairing` for N = 1 to 3,
`rowNRank`, `rowNTeam`, `rowNRecord`, `rowNLogo`, `rowNPrimaryColor` and `rowNTonight`
for N = 1 to 6 (rows 1 to 3 are pod 1, 4 to 6 pod 2; the grid's logos are the rows'),
and `tonightGame`. The registry entry (`basketball-v2/big5-format`) takes no params: it
binds `CLASSIC`, each pod's `podStandings` and the show's game from `big5.ts`, so a
result entered there moves the table. To review the step change:
`bun scripts/render_frames.ts graphics/basketball-v2/big5_format.rml --on-air --data=showPods=true --frames=0-40:4 --out=build/frames/big5_format/step --sheet=4`.
## Big 5 Pod Schedule (`big5_pod_schedule.rml`)

The Big 5 Classic's six campus pod games, results and games to come, with the
show's own game lit. Card origin 216, 150; size 1488 x 704, so it ends at y 854,
clear of the scorebug (y 890). Outer corners 24, inner seams 6. Namespace 52,
artboard y 29000.

- **Generated.** `generate_big5_pod_schedule.ts` writes the `.rml` and takes
  its defaults from `graphics/big5.ts`. Edit the generator, then run
  `bun graphics/basketball-v2/generate_big5_pod_schedule.ts`.
- **Title panel (1488 x 92):** `BIG 5 CLASSIC` (Bold 62) at the left,
  `POD PLAY · CAMPUS GAMES` (Bold 32) at the right, and an 8-wide marker on
  the left edge in `markerColor`. No logo: there is no Big 5 asset.
- **Table panel (1488 x 548):** the conference standings card's table. One
  panel of dark glass, a hairline in each 4-unit gap, a lighter 44-high band
  naming each pod (`pod1Name`, `pod2Name`), and three game rows under each.
  A row reads the date, the away team (logo, school, score), a muted `AT`,
  the home team, and a right-aligned status.
- **Footer panel (1488 x 56):** `classicLine` (Bold 30) at the left and
  `classicTimes` (Bold 28) at the right.
- **Row states.** Two numbers per row draw them, with no script:
  - `gameNWinner` is 0 for no result, 1 when the away team won and 2 when the
    home team won. A final dims its loser's logo, name and score to 55%.
  - `gameNTonight` is 1 on the show's own game while it has no score. That row
    grows from 66 to 102, takes `homePrimaryColor` as its tint with a shade
    behind each logo, shows `TONIGHT` in `markerColor` in place of the date,
    and shows `gameNAwayRecord`/`gameNHomeRecord` (the pod records) where the
    scores go. A tonight game with a score is a final row.

  The table's height is fixed. The tonight row takes its 36 from the other
  rows. With no tonight row, every row is 72. Each row's top and centre are
  `DataConverterFormula`s of the six tonight flags, so any row can be the
  tonight row.
- **Intro (1.5 s) and outro (0.4 s):** the standings card's build. A seam
  ignites at the centre and wipes the glass open both ways. The title rises
  and the marker draws. The bands and rows then rise in order, three frames
  apart, with each logo settling from 112%. The tonight row's tint lights
  last, then the footer rises and one sheen crosses the card.

View model `BasketballBig5PodScheduleV2`, public properties: `isPlaying`,
`pod1Name`, `pod2Name`, `classicLine`, `classicTimes`, `homePrimaryColor`,
`markerColor`, and for N = 1 to 6 (games 1 to 3 are pod 1, 4 to 6 pod 2, in
`PODS` order) `gameNDate`, `gameNAwayName`, `gameNAwayScore`,
`gameNAwayRecord`, `gameNAwayLogo`, `gameNHomeName`, `gameNHomeScore`,
`gameNHomeRecord`, `gameNHomeLogo`, `gameNStatus`, `gameNWinner` and
`gameNTonight`. The entry `basketball-v2/big5-pod-schedule` takes no params.
It binds every row from `PODS` and `CLASSIC`, and marks tonight's row with
`isTonight`. The marker is the home team's secondary colour for Drexel and
white for any other host, because Saint Joseph's near-black does not read on
glass. The scene embeds the six logos from `assets/images/big5/`. On air, the
bind's logo URLs replace them.
## Series History (`series_history.rml`)

A small card with the all-time series between tonight's two teams, on the lower layer.
It stands where the Burning Question stands: right edge on the action-safe margin (x
1824), foot on the scorebug's baseline (y 1022), 430 x 180 from (1394, 842). It clears
the scorebug, so the two can be on air together. Like the Burning Question, it puts its
marker on the outer (right) edge and sets its header and facts against it.

- **Generated.** `generate_series_history.ts` writes the `.rml`; edit the generator, then
  run `bun graphics/basketball-v2/generate_series_history.ts`. It reads the default
  wins, year and facts from `SERIES` in `graphics/big5.ts`, so the Default instance
  matches the entry's demo. One property table (`PROPS`) drives the view model's
  declarations and its Default instance.
- **Header (430 x 44, dark glass).** `SERIES HISTORY` (Bold 28) right-aligned against a
  white marker (6 wide) on the outer edge, and a muted `SINCE 1919` (Bold 22) at the
  inner end.
- **Team cells (two 213 x 84, 4 apart, team tint).** The series leader first. Each has
  the abbreviation (Bold 36) over a muted `WINS` (Bold 20) at its left, the win count
  (Bold 66) at its right, and the team's logo as a faded mark (18%) behind the count,
  cropped by the cell.
- **Foot strip (430 x 44, dark glass).** One fact at a time, right-aligned with the
  title: a muted label (Bold 22) then the value (Bold 28). Four pips at the inner end
  show which fact is up. Every line shrinks to fit.
- **Paging.** A Pages layer, as on the halftime slate: Idle, then Fact 1 to 4 in a loop,
  each a 6 s oneShot. A fact rises 18 and fades in over frames 4 to 28, and sinks 12 and
  fades over its last 12 frames; its pip lights as it rises. A window the size of the
  strip clips the facts, so a rising fact never shows below the block. Idle keys
  nothing, so the fact on screen closes with the glass, and each take starts on Fact 1.
- **Intro (1.2 s):** a white light ignites in the gap between the team cells and splits;
  the two edges wipe the block open outward (frames 6 to 36). Content drifts in behind
  the edges, text rises from the seam outward (from its last glyph left of the seam),
  the logos settle from 112%, the marker draws down and one sheen crosses the glass right
  to left.
- **Outro (0.4 s):** the edges close the glass toward the seam with a brief edge light,
  the content drifts toward the seam, the marker retracts and the logos swell and fade.
  The last frame is empty.
- **State machine:** Display (Hidden, Intro, Hold, Outro) on `isPlaying` keys only the
  shell; Pages keys only the facts and the pips.

View model `BasketballSeriesHistoryV2`, public properties: `isPlaying`, `since`,
`team1Abbreviation`, `team1Wins`, `team1PrimaryColor`, `team1Logo` and the same for
`team2`, and `fact1Label`, `fact1Value` to `fact4Label`, `fact4Value`. The registry entry
(`graphics/series-history.ts`) takes no params: it binds `SERIES` (the leader as team 1)
and each team's abbreviation, colour and logo from `teamOf`. To review: `rive .
--artboard="Basketball Series History v2" --data=isPlaying=true --advance=120
--screenshot=build/series_history.png`, and for a page change `bun
scripts/render_frames.ts graphics/basketball-v2/series_history.rml --frames=342-396:4
--out=build/frames/series_history/page --sheet=5 --crop=500:220:1364:822`.
## Series history carousel (`series_history_carousel.rml`)

A mid-screen card on the last five Drexel and Saint Joseph's meetings, for the Big 5
Classic. It pages through the meetings on its own, 8 s each, and loops. Card origin
216, 154; size 1488 x 704. It ends at y 858, as the halftime and standings cards do,
so it clears the scorebug (y 890). It takes 24 on the outer corners and 6 on the seams.
Namespace 54, artboard y 31400.

- **Generated.** `generate_series_history_carousel.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_series_history_carousel.ts`.
  Never edit the `.rml` by hand. One property table (`PROPS`) drives the view model's
  declarations and its Default instance.
- **Title panel (1488 x 92).** `SERIES HISTORY` (Bold 68) at the left. At the right, the
  leader (Bold 34, muted) and the series record (Bold 68), on one line.
- **Feature panel (880 x 540).** One page per meeting. The winner's tint fills the panel
  and the winner's logo, about 310 across, sits in its upper half on a soft dark shade.
  The year (Bold 36), the winner and score (Bold 84) and the caption with the date
  (Bold 28) sit at the foot on a dark gradient. A photo, when given, covers the tint
  and the logo (fit cover), and the gradient keeps the text legible over it. The visual
  pushes in 4% across the page's 8 s.
- **List panel (604 x 540).** One dark glass panel with five rows, 108 high, divided by
  hairlines: the year (Bold 40) over the site (Bold 22, muted), the winner's school
  (Bold 44) and the score (Bold 50). The row of the meeting on show takes the winner's
  tint. All five tints sit under one mask a row high, and the mask slides to the next
  row on a page change, so the highlight takes each row's colour as it arrives.
- **Footer (1488 x 64).** `footer` (Bold 30) at the left, a pip per page at the right.
- **Intro (1.43 s) and outro (0.4 s).** The halftime card's build. A light ignites at the
  seam between the feature and the list and splits into two leading edges that wipe the
  glass open both ways. The title, the rows and the footer rise in letter by letter, the
  highlight lights and one sheen crosses the card. The outro closes the glass to the seam.
- **State machine.** Two layers that never key the same property.
  - Display (Hidden, Intro, Hold, Outro) follows `isPlaying` and keys only the shell.
  - Pages runs Idle, Page 1, Page 2 to Page 5, then Page 1 Again, which cross-fades
    from Page 5, and on round. A page cross-fades its visual over the last page's,
    slides the highlight and moves the lit pip in its first 30 frames. Its text then
    rises in a line at a time and sinks out at its end. Idle keys nothing, so the page
    on show closes with the glass, and each take starts on the first meeting.

View model `BasketballSeriesHistoryCarouselV2`, public properties: `isPlaying`,
`seriesLeader` (`SAINT JOSEPH'S LEADS`), `seriesRecord` (`48-11`), `footer`, and for N =
1 to 5 `meetingNYear`, `meetingNSite`, `meetingNWinner`, `meetingNScore`,
`meetingNCaption`, `meetingNLogo`, `meetingNPrimaryColor` and `meetingNPhoto`. Every
photo defaults to `assets/images/blank.png`.

The registry entry (`graphics/series-history-carousel.ts`) binds everything from
`SERIES` in `graphics/big5.ts`, in its order. The site is `at` and the host's short name,
or its abbreviation when the short name is more than one word (`AT DREXEL`, `AT SJU`).
The caption is the date, ` · `, and the meeting's caption. It takes `footer` (`First
meeting 1919 · Drexel has won 2 of the last 4` by default) and `photos`, up to five URLs
in meeting order. A blank photo or a missing one binds `null`, so the tint and the logo
show. To review: `rive . --artboard="Basketball Series History Carousel v2"
--data=isPlaying=true --advance=120 --screenshot=build/series_history_carousel.png`,
and `--advance=600` for the second page.
## Big 5 Stakes lower third (`big5_stakes.rml`)

A pre-game lower third for a Big 5 Classic pod game: what a win tonight means for
each team. It is the matchup locator lower third's build split into two halves.
Block origin 96, 842; size 1728 x 180, spanning the action-safe width and
standing on the scorebug's baseline (y 1022). It covers the scorebug, so its
entry clears the `bug` layer.

- **Generated.** `generate_big5_stakes.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_big5_stakes.ts`.
  Never edit the `.rml` output by hand.
- **Title tab (44 high, dark glass):** centred above the block, 4 units clear
  of it, with `title` in Bold 28. The tab hugs its text plus 28 each side, as
  the Scorebug Slider's glass does: a hug layout box whose glaze and backing
  are absolute boxes at 100% of its width. A title wider than 944 scales down
  to fit, so the tab never passes 1000.
- **Halves (862 wide, 4 apart):** home at the left, away at the right. Each is
  an 84 team-tint panel over a 44 dark-glass strip. Outer corners 12, seams 3.
- **Panels:** the team logo at the outer end (the 1024 source at 0.18, centred
  66 units in from the outer edge and clipped by the
  tint), then `<SCHOOL> WIN` (Bold 30, 60% white) and the
  headline (Bold 50) on one line, on baseline 60, starting 150 units in from
  the outer edge. The away half mirrors the home half: its text is
  right-aligned and reads headline then label, so the label sits beside the
  logo on both sides. An 8-wide marker runs down the outer edge: home's in
  `homeSecondaryColor`, away's white.
- **Strips:** one line of detail (Bold 26, 85% white), 26 in from the outer
  edge, aligned like the panel above it.
- **Live text:** the headline line and each detail are fixed width, no wrap,
  `fitFontSize`, so a long value shrinks. The school label and its headline
  share one line and shrink together.
- **Intro (1.4 s, 84 frames):** as the matchup locator lower third. A light
  ignites at the centre seam and two edges wipe the panels open outward (frames
  6 to 40). Each side's line rises in from the seam outward, so the home lines
  build from their last glyph. The strips slide down from under the panels, the
  logos settle from 112% drifting outward, the markers draw upward, and the tab
  fades up as it rises 12. Box fills ignore an ancestor's clip, so the hugging
  tab cannot rise from behind the panels as the locator's tab does. One sheen
  crosses the halves.
- **Outro (0.4 s):** the logos swell and fade, the markers retract, the strips
  withdraw, the tab sinks and fades, and the edges close toward the seam. The
  last frame is empty.

View model `BasketballBig5StakesV2`, public properties: `isPlaying`, `title`,
`homeSchool`/`awaySchool` (the label reads `<SCHOOL> WIN`),
`homeHeadline`/`awayHeadline`, `homeDetail`/`awayDetail`,
`homeLogo`/`awayLogo`, `homePrimaryColor`/`awayPrimaryColor`,
`homeSecondaryColor`. Send text in capitals.

The registry entry (`graphics/big5-stakes.ts`) takes five strings with
tonight's defaults (`title`, `homeHeadline`, `homeDetail`, `awayHeadline`,
`awayDetail`); the title may not be blank. The bind adds each side's school
name, logo and colours from the game's sides. To review:
`rive . --artboard="Basketball Big 5 Stakes v2" --data=isPlaying=true
--advance=120 --screenshot=build/big5_stakes.png`.
## Big 5 Champions lower third (`big5_champions.rml`)

The Big 5 Classic's past champions, oldest first, in three cells beside the
scorebug. Block origin 550, 842; size 1274 x 180, so it keeps 22 clear of the
scorebug's right edge (x 528), ends on the right action-safe margin and shares
the scorebug's foot (y 1022). Namespace 56, artboard y 33800.

- **Generated.** `generate_big5_champions.ts` writes the `.rml`; edit the
  generator, then run `bun graphics/basketball-v2/generate_big5_champions.ts`.
- **Title strip (1274 x 44, dark glass, radii 12 12 3 3):** a white 6-wide
  marker at the left end, `BIG 5 CLASSIC CHAMPIONS` in Bold 28, and `subtitle`
  (`FOURTH YEAR OF THE FORMAT`) right-aligned in muted Bold 22.
- **Cells (three, 422 wide, 4 apart):** an 84 panel in the champion's tint with
  the year (Bold 30, 60% white), the school (Bold 50, shrinks to fit) and the
  logo at the right end in the standings card's logo shade, over a 44 dark-glass
  strip with the title game (Bold 28, shrinks to fit). The strips take the
  block's 12 corners at the foot; every seam is 3.
- **Intro (1.4 s) and outro (0.4 s):** the light ignites at the left end. The
  title strip and then each cell, 6 frames apart, wipe open left to right, each
  behind its own edge light. Each cell's content drifts in, the logo settles
  from 112%, the strip slides down and the type rises; one sheen finishes the
  glass. The outro retracts the strips and closes every part toward its left
  edge; the last frame is empty.
- **On air:** `isPlaying`, as on the scorebug.

View model `BasketballBig5ChampionsV2`, public properties: `isPlaying`,
`subtitle`, and `championNYear`, `championNName`, `championNResult`,
`championNLogo`, `championNPrimaryColor` for N = 1 to 3 (group `champion`). The
registry entry (`graphics/big5-champions.ts`, id `basketball-v2/big5-champions`)
takes no params and binds `CHAMPIONS` from `graphics/big5.ts`: each school's
short name (`PENN`, not `PENNSYLVANIA`), `<score> over <runner-up>` and the
champion's logo and primary colour. Send text in capitals.

## Coming Up Next lower third (`coming_up_next.rml`)

The lower third the operator takes going to a break before the game: tonight's
matchup, with less on it than the matchup locator lower third. It is the Big 5
Stakes build with team names and records, narrower. Block origin 360, 842; size 1200 x
180, centred in the frame and standing on the scorebug's baseline (y 1022). It overlaps the scorebug, so
its entry clears the `bug` layer. Namespace 57, artboard y 35000.

- **Generated.** `generate_coming_up_next.ts` writes the `.rml`. Edit the
  generator, then run `bun graphics/basketball-v2/generate_coming_up_next.ts`.
- **Title tab (44 high, dark glass):** as on the Big 5 Stakes: `title` (default
  `COMING UP NEXT`) in Bold 28, centred above the block, hugging its text.
- **Halves (862 wide, 4 apart):** away at the left and home at the right, as a
  matchup reads (`SAINT JOSEPH'S` at `DREXEL`). The home half mirrors the away
  half: logo and marker on the outer edge, text right-aligned.
- **Panels (84, team tint):** the logo at the outer end (0.18, centred 66 in, cropped by the tint), then the school (Bold 54) and the
  mascot (Bold 32, 60% white) on baseline 60, starting 150
  in from the outer edge. The line shrinks to fit 688. Home's 8-wide marker is
  `homeSecondaryColor`; away's is white, since Saint Joseph's secondary is near
  black.
- **Strips (44, dark glass):** the record (Bold 28, 85% white) in the same
  column as the school. A blank record leaves an empty strip.
- **No `AT`.** A chip at the centre seam would cover the 4-unit gap, so the
  halves stand alone.
- **Intro (1.4 s) and outro (0.4 s):** the Big 5 Stakes motion unchanged. The
  light ignites at the centre seam and the glass wipes outward; the outro
  closes it back into the seam and ends empty.

View model `BasketballComingUpNextV2`, public properties: `isPlaying`, `title`,
`awaySchool`/`homeSchool`, `awayMascot`/`homeMascot`, `awayRecord`/`homeRecord`,
`awayLogo`/`homeLogo`, `awayPrimaryColor`/`homePrimaryColor`,
`homeSecondaryColor`. Send text in capitals.

The registry entry (`graphics/coming-up-next.ts`, id
`basketball-v2/coming-up-next`) takes one param, `title` (default `Coming up
next`, never blank). The bind reads the game's sides: school name, mascot, logo,
colours, and the record line, `overallRecord` and `conferenceRecord` joined with
` · `, blank when the team has no season row. To review:
`rive . --artboard="Basketball Coming Up Next v2" --data=isPlaying=true
--advance=120 --screenshot=build/coming_up_next.png`.

## Out of Town (`out_of_town_board.rml`, `out_of_town_card.rml`)

The conference's other games that day, two ways. The full screen has a box per game, 16:9 video over a score bar. The
card has a row per game, each side in its team colour. Both are on the `card` layer. Namespaces 76 and 77, artboard y
57800 and 59000.

- **Generated.** `generate_out_of_town_board.ts` and `generate_out_of_town_card.ts` write the `.rml` from
  `out_of_town_kit.ts`. Edit those, then run both generators and `bun run codegen`.
- **Places.** `out_of_town_layout.ts` says where each game stands for 1 to 12 games (`boardPlaces`, `cardPlaces`,
  and `featuredPlaces` with a large first box). The
  binds send those numbers, so a scene draws one box or row at a fixed size and never counts. Games keep the order they
  start in until one is featured, and hiding one moves nothing. The renderer moves the boxes when the featured game
  changes, so the scene has no animation for it.
- **Video.** The scene draws no video. The board's entry has `videos`, and the renderer lays each stream over its box
  once the game is shown and the stream has a picture. It tells the scene through the box's internal `_gameNVideo`.
  Under the video, always, are both logos and the score, so a hidden game or a dead stream leaves a finished box. A
  new length or stagger in `BOARD_BOXES` moves the videos too.
- **Values.** `graphics/out-of-town.ts` reads `context.outOfTown`. A team takes its name, logo and colour from the
  show's data when a school has the same `espnId`, and ESPN's otherwise. Before a game its teams' records stand where
  the scores will. The side that is behind is at 60%.
- **Intro and outro:** 98 and 30 frames on the board, 92 and 26 on the card.
- **Logos.** ESPN's are 500 pixels. The bind asks its resizer for 1024, because an `Image` draws at its source's size.

Each entry takes one param, `title` (default `Around the CAA`). With no games the bind fails and the cue says so. To
review: `bun scripts/render_frames.ts graphics/basketball-v2/out_of_town_board.rml --frames=100-100:1
--out=build/frames/out-of-town`.

## Test data

When testing any graphic in this package, always use the **Drexel Dragons as
the home team**. The away team can vary as needed for the design and test case.

## Reuse existing team data and logos

Use the existing basketball team data and logo conventions instead of creating
a parallel team catalog:

- `data/seed/teams.json` is the vendored team dataset. `espnEdits` in
  `packages/domain/src/imports/espn.ts` turns it into schools, teams and
  conferences, and defines the logo URL convention
  (`https://images.dragonstv.io/logos/<logo_name>`). Teams without a
  `logo_name` have no logo URL. Drexel's ESPN id is `2182`.
- `assets/images/scorebug/` contains local scorebug logo assets, including
  `drexel.png`.
- The scenes in this package show how local team logos are declared as
  `ImageAsset`s. See `basketball_scorebug.rml` and `matchup_locator.rml`.

For local Rive graphics, prefer the existing local logo assets and follow the
asset declaration pattern in the relevant existing graphic. For data-driven
team selection in a companion UI, read the teams from the database that
`bun run db:seed` fills, through `@dtv/domain` and `@dtv/db`.
