# Wrestling v2 design system

The wrestling scenes use basketball's design system as it stands:
[`graphics/basketball-v2/DESIGN_SYSTEM.md`](../basketball-v2/DESIGN_SYSTEM.md) holds the glass panel stack,
the block backing, Zuume, the geometry, the motion recipe, the identifiers and the property keys. Each wrestling
scene's generator names the basketball scene it was built from. This file lists only what wrestling adds.

## Namespaces

The `.rml` files of both packages compile as one document, so the wrestling scenes take their namespaces from
basketball's registry ([Identifiers](../basketball-v2/DESIGN_SYSTEM.md#identifiers)): 58 to 62, artboards at y
36200 to 41000. Take the next one there.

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
| Bout scorebug | the 40-high strip across the top of the block | `DUAL` |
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
