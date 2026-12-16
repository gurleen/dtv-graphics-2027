# Wrestling v2 design system

The wrestling scenes use basketball's design system as it stands:
[`graphics/basketball-v2/DESIGN_SYSTEM.md`](../basketball-v2/DESIGN_SYSTEM.md) holds the glass panel stack,
the block backing, Zuume, the geometry, the motion recipe, the identifiers and the property keys. Each wrestling
scene's generator names the basketball scene it was built from. This file lists only what wrestling adds.

## Namespaces

The `.rml` files of both packages compile as one document, so the wrestling scenes take their namespaces from
basketball's registry ([Identifiers](../basketball-v2/DESIGN_SYSTEM.md#identifiers)): 58 to 65, artboards at y
36200 to 44600. Take the next one there.

| Thing | Pattern | Example |
|---|---|---|
| Artboard | `Wrestling <Name> v2` | `Wrestling Bout Result v2` |
| View model | `Wrestling<Name>V2` | `WrestlingBoutResultV2` |
| Registry entry id | `wrestling-v2/<name>` | `wrestling-v2/bout-result` |

## Band colours

One wrestler wears a red ankle band and the other green. The operator can swap them (`redSide` in the live state;
away is red by default). The colours are `BAND_COLORS` in `packages/domain/src/sports/wrestling.ts`, and the bind
writes them, so no scene hardcodes the side.

| Token | Value | Use |
|---|---|---|
| Red band | `FFD42E2E` | The red wrestler's score cell; the riding-time cell when red leads |
| Green band | `FF1E9E4A` | The same for green |

A band colour is never a team colour. Team tint and the secondary marker stay where basketball puts them.

## The score cell

The bout scorebug's rows (234 × 64) end in a 62-wide cell filled with the wrestler's band colour, with the glaze
over it and a 1-wide `59FFFFFF` rule at its left edge. The bout score sits on it in Zuume Bold 54, centred. The
cell is a string property (`awayScore`), so a bout not yet started shows an empty cell rather than `0`.

The weak case is a red cell beside a red or maroon team tint, as with Lehigh. The cell's rule and the glaze keep
the two apart; do not outline the cell.

## The dual strip

Every graphic that shows the dual score shows it the same way: a label, then for each team an 8-wide colour chip
in the team's primary colour, the team's name and the score. The chips are layout boxes in a row, so each sits
against its name whatever the name's width. The name is the acronym, except on the matchup, which has room for
the school in full.

| Scene | Where | Label |
|---|---|---|
| Bout scorebug | the right end of the 40-high strip | none: the weight class holds the corner |
| Bout matchup | the strip under the band, before the sponsor | `DUAL SCORE` |
| Bout result | the right end of the strip | none: the score after this bout |

The scorebug's dual scores are numbers; the lower thirds' are strings, the dual score before (matchup) or after
(result) the bout they show.

## Smallest type

Basketball's roles hold, and 16 is the floor: no text in a wrestling scene is set below Regular 16 at letter
spacing 2. The two tags under a scorecard weight (`START`, `ON THE MAT`) and the riding-time label (`RT`,
`RT +1`) sit at that floor. Viewers watch on phones, where a 1080 frame shrinks to about a third of its height, so a
14 drops below what reads.

## The scorecard card

Probable Lineups and the Dual Scorecard share one scene, and its three panels read as one block: they meet
with square corners (only the card's outer corners are round), and the 4-unit gaps stay.

- **Team panel type.** The school (with a national rank, `#14 RUTGERS`) in Bold 46 at 60% white, the mascot in
  Bold 62 under it. No tracked Regular caption.
- **Crest.** The team's logo is the panel's texture, not a centred badge: about 580 across at 24% opacity,
  pushed 70 toward the outer edge and cropped by the panel. There is no glow behind it.
- **Big number shadow.** The season record (lineups) and the dual score (scorecard) carry a drop shadow so they
  stand off the crest: a feathered copy of the glyphs under the white fill, `CC000000`, strength 28, offset 12
  down. A feathered fill needs `fillRule="clockwise"` or it draws nothing.
- **Record chip.** The line under the big number sits on a dark-glass chip (224 × 50, `D10E1116`) in Bold: the
  conference record under the season record (lineups, Bold 42), both records under the dual score (scorecard,
  Bold 30).
- **Rank column.** In each row a wrestler's rank has its own column on the inner side of the surname, so every
  surname starts at one edge, ranked or not. The sides mirror on the weight column: `KNOX #12 | 125 | #23 QUEEN`.

## The bout matchup

The matchup carries the scorecard card's treatment: square corners where its three panels meet, a crest in
each team panel (about 500 across at 18%, centred 172 from the seam so it sits behind the rank and fills the
inner end when a wrestler is unranked), the number shadow on the rank and the weight, and no tracked Regular
caption: the class and school, `NATIONAL RANK`, `POUNDS` and the dual strip's label and acronyms are Bold at 60%
white. The rest of the text on team colour (the names, the record and detail, `NATIONAL RANK`) carries a lighter
shadow, `99000000` at strength 10, offset 4 down, so it holds over the crest. The dual strip names each school in
full (`#14 RUTGERS 0`), since the matchup has the room; the scorebug and the result keep the acronym. The sponsor
strip's `PRESENTED BY` stays as it is on the scorecard.

## The bout result

The result follows the matchup: square corners where its panels meet; the winner's crest in the name panel
(about 360 across at 18%, centred 470 in, behind the result), and no glow behind the logo in the logo tile; the
matchup's light shadow under the winner's name and the result; and `DEF.`, the loser's school and the dual strip's
acronyms in Bold at 60% white. The `+3` cell is dark glass and takes no shadow.

## The wrestler lower third

The lower third follows the matchup: square corners where its panels meet; the crest in the name panel (about 400
across at 18%, centred 520 in, behind the rank and class year, cropped by the panel); the strong shadow under the
weight and the light one under the name, `LBS`, the rank and the class year; and `LBS`, the class year and the
stat strip's `SEASON` label in Bold at 60% white. The name's capitals share their vertical midpoint with the
weight's, so `157 LBS` and the name read as one line.

## The bout scorebug

The scorebug takes the same treatment, and no longer matches basketball's (which is expected to follow): square
corners where its strip, rows and clock panel meet; each row's crest (the team logo about 215 across at 18%,
centred 110 in, under the score cell's band); no shadow under the bout scores, which sit on their band colour; the
light shadow under the names, ranks and calls; and `RT` in Bold.

- **Period.** In regulation the line over the clock is three bars (30 × 6, 6 apart): the current period white, the
  ones done at 45%, the ones to come a faint track. `SUDDEN VICTORY`, `TIEBREAKER 1`, `TIEBREAKER 2`, `UP NEXT` and
  `FINAL` are words on that line instead (Bold 24 at 80%), spelled out where other graphics say `SV` and `TB1`.

- **Strip.** The weight class holds the left corner (`157` Bold 26, `LBS` Bold 18 at 60%), and the dual strip
  (colour chip, acronym in Bold at 60%, score) stays at the right.
- **Riding time.** With no riding time for either wrestler the riding cell is gone and the clock is centred in the
  panel. When riding time starts the cell slides in 44 from the right edge as it fades up, and the clock eases left
  to make room, over 0.5 s (cubic in-out, driven by `_ridingShown` from the controller). A wrestler's rank follows the surname (`KESSLER #4`), so every surname starts at one edge.
- **Riding point.** When a wrestler's riding time reaches a point (`ridingPoint` turns on), a layer of its own in the
  state machine plays once, over 0.8 s: the riding cell flashes white, a `+1` (Bold 40) pops out of it and rises past
  its top edge, an outline draws round the cell, and the label comes back as `RT +1` with the cell outlined. If the
  point goes away the layer resets, ready to play again.
- **Riding point secured.** When the point can no longer be lost (`ridingSecured`: the leader's advantage would still be
  a minute if the other wrestler rode every second of regulation left, so it is always true once regulation ends with
  the point), a third layer plays once over 0.8 s: a white shine crosses the riding cell, a ring starts on its edge and
  closes toward its centre as it fades, under the label and time, and the label changes from `RT +1` to `SECURED`.
  Everything stays inside the cell, because the clock panel clips past its foot.

## The wrestler bio

A sidebar column at (96, y), 430 wide, standing 16 above the bout scorebug: its height follows `noteCount`
(a range mapper sets the notes panel's height and the column's y, so it always ends at 830). Name panel 96 and
photo panel 220 in team tint, season panel 112 and notes panel 112 + 56 per note in dark glass, square seams and
12 outer corners. The crest is the logo at 0.75 and 18% at x 130 behind the rank; the rank (`#` Regular 50,
number Bold 104) takes the strong shadow, the name, detail and rank label the light one. Captions (`SEASON`,
`HOMETOWN`, `NATIONAL RANK`, the detail line) are Bold 20–22 at 60% white. Each note has a 4-wide marker in the
team's secondary colour.

## The bout pop

Basketball's Scorebug Slider, two lines tall: at (530, 890), 132 high (the bout scorebug's rows), as wide as its
text up to the action-safe edge. Square at the seam, 12 at the outer corners. Line one is the kicker (Bold 26 at
60%), the title (Bold 44) and the tag (Bold 26 at 60%); line two the detail (Bold 32 at 85%). An 8-wide marker on
the seam edge takes the team's secondary colour when the pop is about one side.

## The tale of the tape

The dual scorecard's card (1600 × 764 at (160, 158), 24 outer corners, square seams, 4-unit gaps), its team
panels widened to 520 for the wrestlers and the column narrowed to 552. Each team panel carries a 6-high stripe in
the team's secondary colour along its top, the crest (the logo at 0.9 and 18%, pushed 120 toward the outer edge
and cropped by the panel), and the headshot filling the panel from 28 down, cropped from its top. A shade
(transparent to 95% black from y 360) holds the name block over the jersey: the first name Bold 44 at 85%, the
surname Bold 92 with the strong shadow, the school Bold 26 at 60%.

The column's header is the title (Bold 34 at 70%) over the weight (`157` Bold 116 with the strong shadow, `LBS`
Bold 56 at 60%). Six rows of 84 follow, the value Bold 60 on either side of a Bold 26 label at 60% on a faint
centre band, hairlines between. The 60-high foot strip presents the sponsor as the scorecard does, or names the
dual in Bold 26 at 60% when there is none.

The column opens from its centre over 0.43 s, the team panels unfold outward from its edges, the wrestlers rise 40
into their panels, the rows fill top to bottom with each side a beat apart, and one sheen crosses the glass; 1.5 s
in all. The outro folds the panels into the column and closes it on its centre, and its last frame is empty.

