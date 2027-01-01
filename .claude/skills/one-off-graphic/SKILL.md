---
name: one-off-graphic
description: Build a one-off DTV basketball graphic for a single moment or game (a record, a comeback, a milestone, an announcement) from the text someone supplies, and carry it from generator to signed scene to rundown cue. Use for "make a one-off graphic for <moment>", "I need a graphic that says <text>", "a slab like the Halftime Comeback for <stat>". Not for filling in a graphic that already exists, which is a rundown change (game-prep).
---

# One-off graphic

The model is the Halftime Comeback slab: `graphics/basketball-v2/generate_halftime_comeback.ts`, its entry
`graphics/basketball-v2/graphics/halftime-comeback.ts`, and the commit that added it (`git show f306e95`),
which touches every file a new graphic needs. `graphics/basketball-v2/DESIGN_SYSTEM.md` has the design
values, and `AGENTS.md` the rules for the Rive CLI. Run every command from the repo root.

## 0. Before building

1. **Does a graphic already take this text?** Then it is a cue, not a scene, and nothing needs signing:
   - a question and its answer: `burning-question`
   - lines about one player: `player-to-watch`
   - three teams ranked by one percentage: `stat-ranking`
   - the same layout as a comeback (a figure, a result and a detail, twice): `halftime-comeback`, whose text,
     team and side are all params

   Say so and offer the cue instead. Read the entry in `graphics/basketball-v2/graphics/` for its params.
2. **What the request must settle:** the text, and the team whose colour it wears. Default the rest and say
   what you chose: lower right, a fade, Drexel, no sponsor. Ask only when the text itself is missing.
3. **Check the facts.** Scores, dates, streaks and "first since" claims go on air. Confirm each against the
   school's site or ESPN, and report any you could not. Don't turn a claim into a bigger one: the README notes
   that the 27 in the Halftime Comeback is a deficit, not the record.
4. **Can this machine finish?** `rive whoami` must name an account. Without the CLI you can write the
   generator, the entry and the tests, but cannot compile, look at or sign the scene. Say that up front, and
   do not call the graphic done.
   On a Linux container the CLI installs with `curl -fsSL https://releases.rive.app/cli/install.sh | sh` and needs
   `libegl1`, `libgl1`, `libgles2` and `rsync`. It then compiles and renders without a login; only signing needs one.

## 1. The scene

Copy the generator to `generate_<name>.ts` and change:

- `namespace` and `artboardY`: the **Next free** row of the table in `DESIGN_SYSTEM.md` ("Identifiers").
  Ids are global across all packages, so a reused namespace breaks another scene. Take the row now and move
  Next free on by 1 and 1200.
- `name` (`createScene` derives the artboard, state machine and view model from it), `about`, `generator`, the
  header comment, and the output filename at the foot.
- The panels. Sizes are constants at the top; `HEIGHT` adds them up and `BASELINE` (1022) holds the foot.

Keep these:

- Every line of text is a `scene.string`, with the real copy in capitals as its default. Wording changes on
  game day, and a fixed string costs another signing.
- Build from `slider_kit.ts` (`line`, `rect`, `tint`, `glazePaint`, `clip`, `node`) and its `WHITE` alphas. The
  last child is at the back. Take a team's colour and logo from properties, never a literal.
- Only fade, 18 frames each way, unless asked for more. For real motion start from another row of the "Copy"
  table in `DESIGN_SYSTEM.md`; anything that opens out of the scorebug is a `slider_kit.ts` slab, not this.
- Stay inside x 96 to 1824. At x 1224 a 600-wide slab clears the scorebug; on the left it covers it. If you
  change the width, change `RIGHT_X` here and `BLOCK_X` in the entry together.

```sh
bun graphics/basketball-v2/generate_<name>.ts
rive . --verify && rive inspect . --summary
rive . --artboard="Basketball <Name> v2" --data=isPlaying=true --advance=120 --screenshot=build/<name>.png
```

Look at the screenshot. Then repeat it with the longest text each line might get, and with optional lines blank
(`--data=key=value`). Never edit the `.rml`; edit the generator and run it again.

## 2. The entry

Run `bun run codegen`, then copy `graphics/halftime-comeback.ts` to `graphics/<name>.ts`. Change the id, the
scene, the params with their defaults, the name and the label. `bind` returns every property of the scene.
Write the param defaults in normal case, because the projector uppercases them.
Take a number as text with a `regex` check, as `stat-ranking` does: the form shows a `z.number()` as fixed, so nobody
could edit it.

A new graphic also has to be listed in four places. `bun run check` catches a miss in the first three:

| File | Add |
|---|---|
| `graphics/basketball-v2/index.ts` | the import, and the entry in `ENTRIES` |
| `data/seed/fixtures.json` | a cue in the demo show's rundown: `{ "id": "<name>", "graphic": "basketball-v2/<name>", "params": {} }` |
| `packages/graphics/src/index.test.ts` | its picker params in the form test, such as `['team: team']`, or `[]` |
| `graphics/basketball-v2/README.md` | a section: what it is for, size and position, panels, view model, and any fact not to overstate |

The golden test compares the entry's `demo` with the scene's defaults, so the two must say the same thing.
Fix a difference; don't add it to `KNOWN_DRIFT`.

```sh
bun run check        # needs build/riv: run `bun run riv:pull` first on a fresh checkout
```

`riv:pull` exits 1 naming the new scene until it has been signed. That is expected; it still pulls the others.

## 3. Sign it and look at it moving

```sh
bun run riv:build --dry-run      # must list only the new scene
bun run riv:build <name_with_underscores>
bun run gif <name>               # build/gifs/<name>.gif
```

Each publish spends one of the workspace's monthly allowance, so settle the look from screenshots first.
If the dry run lists other scenes, stop and find out why. When the allowance is spent, use
`bun run riv:build:app <stem>`. Show the user the GIF in your reply, and check that its last frames are empty.
If it takes a `side`, make a GIF of each.

To prove it in the running app, copy `.claude/skills/verify/journeys/halftime-comeback.ts` and follow the
`verify` skill. Add the new journey to the list in that skill's `SKILL.md`.

## 4. Ship it

1. `bun run check` and `rive . --verify` both clean, then commit: generator, `.rml`, `scenes.gen.ts`, entry,
   index, seed, tests and docs together. Push or merge only as the user has asked.
2. **Get it to the show machine before cueing it.** A server without the new entry refuses the cue. A checkout
   needs the new code and `bun run riv:pull`; the installed app needs a release, which you run only when the
   user asks for one.
3. **Cue it**, if the user names a game: add `{ "id": "<name>-<6 hex>", "graphic": "basketball-v2/<name>",
   "params": {}, "overrides": {}, "note": "" }` to that show's rundown, following `game-prep` sections 0, 5, 6 and
   7 (server stopped, R2 not ahead, prove the cues, push the DB). If it goes on the left, put "clear the
   scorebug first" in the note.

## Report

Show the GIF. Then say: the text as it will air, which facts you checked and against what, where it sits, whether
it is signed, and what the show machine still needs before it can play.
