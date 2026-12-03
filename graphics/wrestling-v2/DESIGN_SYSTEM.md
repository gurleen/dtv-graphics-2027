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
in the team's primary colour, the acronym and the score. The chips are layout boxes in a row, so each sits
against its acronym whatever the acronym's width.

| Scene | Where | Label |
|---|---|---|
| Bout scorebug | the 40-high strip across the top of the block | `DUAL` |
| Bout matchup | the strip under the band, before the sponsor | `DUAL SCORE` |
| Bout result | the right end of the strip | none: the score after this bout |

The scorebug's dual scores are numbers; the lower thirds' are strings, the dual score before (matchup) or after
(result) the bout they show.
