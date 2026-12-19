/**
 * Generates the Scorebug Starting Five slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_starting_five.ts
 *
 * writes scorebug_starting_five.rml beside this file. Edit this file, not the output. The slab and how
 * it opens are in slider_kit.ts.
 *
 * Both teams' starting lineups, one at a time, as the scorebug opens to the right: the slider's answer
 * to the Starting Five lower third. Each starter's headshot stands above the slab's top edge over their
 * jersey and name on the team's colour, beside one figure of their own (a season average, or the
 * position).
 *
 * Two layers, as on the lower third. Display opens and closes the slab. Team shows team 1 at step 0 and
 * team 2 at step 1, and on air changes between them without closing the glass: cell by cell, the old
 * content sinks and fades, the heads drop behind the strip, the colours cross and the new five rise in,
 * under one sweep of light. The bind decides which side is team 1, so the order is the operator's.
 */

import { join } from 'node:path';
import { createScene, EASE, from, moving, shift, stepped, through } from './rml';
import { MAX_WIDTH } from './slider_fit';
import { bust, clip, HEIGHT, INTRO, line, logoCell, node, OUTRO, ramp, rect, rule, slab, tint, TITLE_HOLD, uncovered, WHITE } from './slider_kit';

/** The demo game's starters with their positions, the visitors first: the seed has a season line for Reed alone. */
const TEAMS = [
  {
    logo: ["Saint Joseph's", 'assets/images/scorebug/saint-josephs.png'],
    primary: 'FFC2071B',
    figure: 'FFFFFFFF',
    players: [
      { jersey: '0', name: 'CAREY', figure: 'G', label: 'GUARD' },
      { jersey: '1', name: 'JOHNSON', figure: 'G', label: 'GUARD' },
      { jersey: '11', name: 'GLOVER-TOSCANO', figure: 'G', label: 'GUARD' },
      { jersey: '15', name: 'LOGAN', figure: 'F', label: 'FORWARD' },
      { jersey: '23', name: 'MARRS', figure: 'F', label: 'FORWARD' },
    ],
  },
  {
    logo: ['Drexel', 'assets/images/scorebug/drexel.png'],
    primary: 'FF07294D',
    figure: 'FFFFC600',
    players: [
      { jersey: '5', name: 'REED', figure: 'G', label: 'GUARD' },
      { jersey: '0', name: 'HIPPS', figure: 'G', label: 'GUARD' },
      { jersey: '23', name: 'TINGLER', figure: 'G', label: 'GUARD' },
      { jersey: '6', name: 'EDOMWONYIN', figure: 'F', label: 'FORWARD' },
      { jersey: '11', name: 'DE LAPORTERIE', figure: 'F', label: 'FORWARD' },
    ],
  },
] as const;

const PLAYERS = 5;
const WIDTH = MAX_WIDTH;
const LOGO_WIDTH = 133;
const CELL_WIDTH = (WIDTH - LOGO_WIDTH) / PLAYERS;
/** The name's strip along the foot. The headshot ends at its top edge. */
const STRIP_Y = 86;
const STRIP_HEIGHT = HEIGHT - STRIP_Y;
const BUST_X = 4;
const BUST_WIDTH = 146;
const BUST_ABOVE = 72;
/** The figure stands between the headshot and the next cell. */
const FIGURE_X = BUST_X + BUST_WIDTH;
const FIGURE_WIDTH = CELL_WIDTH - FIGURE_X - 4;

// --- the team change -----------------------------------------------------------------------

/** 1 s, as on the lower third. */
const CHANGE = 60;
/** Each cell starts this many frames after the one to its left; the logo cell first. */
const STAGGER = 4;
/** How far content sinks as it goes, and rises from as it comes. */
const SINK = 14;
/** How far a head drops behind the strip: past the shoulders, so nothing shows. */
const DROP = BUST_ABOVE + STRIP_Y;
const SWEEP_WIDTH = 160;

/** The frame a part's change starts: the logo cell is 0, player cells 1 to 5. */
const at = (part: number) => part * STAGGER;

/** A value that is `shown` on its team and `hidden` on the other, and goes out then comes in. */
const swapping = (team: 0 | 1, part: number, shown: number, hidden: number, { out, into }: { out: readonly [number, number]; into: readonly [number, number] }) => {
  const s = at(part);
  const leave = shift(shown, hidden, s + out[0], s + out[1], EASE.in);
  const arrive = shift(hidden, shown, s + into[0], s + into[1], EASE.out);
  return team === 0 ? stepped([shown, hidden], { forward: leave, back: arrive }) : stepped([hidden, shown], { forward: arrive, back: leave });
};
/** Content: sinks and fades, then the other team's rises in. */
const contentOpacity = (team: 0 | 1, part: number) => swapping(team, part, 1, 0, { out: [0, 12], into: [10, 22] });
const contentY = (team: 0 | 1, part: number) => swapping(team, part, 0, SINK, { out: [0, 14], into: [10, 34] });
/** Colour: the incoming tint is up before the outgoing one goes, so the glass never shows through. */
const tintOpacity = (team: 0 | 1, part: number) => swapping(team, part, 1, 0, { out: [6, 18], into: [0, 12] });
/** A head drops behind the strip, and the other rises from behind it. */
const headY = (team: 0 | 1, part: number) => swapping(team, part, 0, DROP, { out: [0, 16], into: [12, 38] });
/** A head shows only while it is in its window: the outgoing one goes once it is down, the incoming one appears as it starts up. */
const headOpacity = (team: 0 | 1, part: number) => {
  const [gone, back] = [through([0, 1], [at(part) + 16, 0]), through([0, 0], [at(part) + 12, 1])];
  return team === 0 ? stepped([1, 0], { forward: gone, back }) : stepped([0, 1], { forward: back, back: gone });
};

// --- the scene ------------------------------------------------------------------------------

const scene = createScene({
  namespace: 72,
  name: 'Scorebug Starting Five',
  artboardY: 53000,
  generator: 'generate_scorebug_starting_five.ts',
  about: "The scorebug opened to the right: both teams' starting fives, one at a time, with headshots.",
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
  steps: { changeFrames: CHANGE },
});

const teams = TEAMS.map((team, index) => {
  // `first` and `second`, not `team1`: a digit after a word reads as a row number to codegen.
  const key = index === 0 ? 'first' : 'second';
  return {
    logo: scene.picture(`${key}Logo`, team.logo[0], team.logo[1]),
    primary: scene.color(`${key}PrimaryColor`, team.primary),
    figureColor: scene.color(`${key}FigureColor`, team.figure),
    players: team.players.map(({ jersey, name, figure, label }, player) => ({
      headshot: scene.picture(`${key}Player${player + 1}Headshot`, 'Headshot', 'assets/images/headshots/placeholder.png'),
      jersey: scene.string(`${key}Player${player + 1}Jersey`, jersey),
      name: scene.string(`${key}Player${player + 1}Name`, name),
      figure: scene.string(`${key}Player${player + 1}Figure`, figure),
      // Each player's own: a position names itself (`GUARD`); a season average labels all five alike (`PPG`).
      label: scene.string(`${key}Player${player + 1}Label`, label),
    })),
  };
});

const cellX = (index: number) => LOGO_WIDTH + index * CELL_WIDTH;
const startOf = (index: number) => uncovered(cellX(index) + 60, WIDTH) + TITLE_HOLD;

/** One team's figure, name and jersey in one cell. The Team layer moves this node; the Display layer what is in it. */
const cell = (team: 0 | 1, index: number) => {
  const { jersey, name, figure, label } = teams[team]!.players[index]!;
  const start = startOf(index);
  const title = `Team ${team + 1} Player ${index + 1}`;
  return node(
    title,
    { opacity: contentOpacity(team, index + 1), y: contentY(team, index + 1) },
    node(
      `${title} Figure`,
      { x: FIGURE_X },
      clip(scene, 'Figures Window'),
      node(
        `${title} Figure Roll`,
        { y: moving(0, { enter: from(STRIP_Y, start + 6, start + 34) }) },
        line(scene, `${title} Figure Value`, { y: 47, width: FIGURE_WIDTH, align: 'center' }, [figure, { size: 48, color: teams[team]!.figureColor }]),
        line(scene, `${title} Figure Label`, { y: 72, width: FIGURE_WIDTH, align: 'center' }, [label, { size: 23, color: WHITE.label }]),
      ),
    ),
    line(
      scene,
      `${title} Name`,
      { x: 14, y: STRIP_Y + 33, width: CELL_WIDTH - 24, align: 'left', rise: [start + 2, start + 28] },
      [jersey, { size: 36, regular: true, color: WHITE.first }],
      ['  ', { size: 30 }],
      [name, { size: 36 }],
    ),
  );
};

const cells = Array.from({ length: PLAYERS }, (_, index) =>
  node(
    `Player ${index + 1}`,
    { x: cellX(index) },
    cell(0, index),
    cell(1, index),
    rule(`Player ${index + 1} Rule`, { height: HEIGHT, color: '33FFFFFF', start: startOf(index) }),
    // Each cell's strip changes colour with its own content, so a name never stands on the other team's colour.
    ([0, 1] as const).map((team) =>
      node(
        `Team ${team + 1} Player ${index + 1} Strip`,
        { opacity: tintOpacity(team, index + 1) },
        tint(`Team ${team + 1} Player ${index + 1} Strip Tint`, teams[team]!.primary, { y: STRIP_Y, width: CELL_WIDTH, height: STRIP_HEIGHT }),
      ),
    ),
  ),
);

const busts = ([0, 1] as const).flatMap((team) =>
  teams[team]!.players.map(({ headshot }, index) =>
    node(
      `Team ${team + 1} Player ${index + 1} Head`,
      { opacity: headOpacity(team, index + 1) },
      bust(scene, `Team ${team + 1} Player ${index + 1} Bust`, {
        headshot,
        x: cellX(index) + BUST_X,
        width: BUST_WIDTH,
        above: BUST_ABOVE,
        foot: STRIP_Y,
        start: startOf(index) + 2,
        exit: PLAYERS - index,
        swap: headY(team, index + 1),
      }),
    ),
  ),
);

/** Across the slab, then back to rest off its left end in one frame, where nobody sees it. */
const crossing = through([0, -SWEEP_WIDTH, EASE.sweep], [54, WIDTH + SWEEP_WIDTH], [55, -SWEEP_WIDTH]);

/** One light across the glass while the teams change. It rests off the slab's left end, unseen. */
const sweep = node(
  'Change Sweep',
  {
    x: stepped([-SWEEP_WIDTH, -SWEEP_WIDTH], { forward: crossing, back: crossing }),
  },
  rect(
    'Change Sweep Bar',
    { width: SWEEP_WIDTH, height: HEIGHT * 2, y: HEIGHT / 2, originX: 0.5, originY: 0.5, rotation: 0.3490659 },
    ramp([-SWEEP_WIDTH / 2, 0, SWEEP_WIDTH / 2, 0], [0, '00FFFFFF'], [0.5, '33FFFFFF'], [1, '00FFFFFF']),
  ),
);

const root = slab(scene, {
  width: WIDTH,
  // The bands carry both teams' colours, team 1 above: the title opens on the order the teams will come in.
  rows: { upper: { primary: teams[0]!.primary }, lower: { primary: teams[1]!.primary } },
  title: { upper: 'STARTING', lower: 'FIVE' },
  front: busts,
  content: [
    sweep,
    ([0, 1] as const).map((team) =>
      node(
        `Team ${team + 1} Logo`,
        { opacity: tintOpacity(team, 0) },
        logoCell(scene, `Team ${team + 1} Crest`, { logo: teams[team]!.logo, color: teams[team]!.primary, width: LOGO_WIDTH, height: HEIGHT, start: uncovered(0, WIDTH, 'upper') + TITLE_HOLD }),
      ),
    ),
    cells,
    rect('Figures Window', { x: LOGO_WIDTH, width: WIDTH - LOGO_WIDTH, height: STRIP_Y }, null),
  ],
});

const file = join(import.meta.dir, 'scorebug_starting_five.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
