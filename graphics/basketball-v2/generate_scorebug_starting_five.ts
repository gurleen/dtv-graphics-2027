/**
 * Generates the Scorebug Starting Five slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_starting_five.ts
 *
 * writes scorebug_starting_five.rml beside this file. Edit this file, not the output. The slab and how
 * it opens are in slider_kit.ts.
 *
 * One team's starting lineup as the scorebug opens to the right, the slider's answer to the Starting Five
 * lower third: each starter's headshot stands above the slab's top edge over their jersey and name on the
 * team's colour, beside one figure of their own (a season average, or the position).
 */

import { join } from 'node:path';
import { createScene, from, moving } from './rml';
import { MAX_WIDTH } from './slider_fit';
import { bust, clip, HEIGHT, INTRO, line, logoCell, node, OUTRO, rect, rule, slab, tint, TITLE_HOLD, uncovered, WHITE } from './slider_kit';

/** The demo game's home starters, with their positions: the seed has a season line for Reed alone. */
const PLAYERS = [
  { jersey: '5', name: 'REED', figure: 'G', label: 'GUARD' },
  { jersey: '0', name: 'HIPPS', figure: 'G', label: 'GUARD' },
  { jersey: '23', name: 'TINGLER', figure: 'G', label: 'GUARD' },
  { jersey: '6', name: 'EDOMWONYIN', figure: 'F', label: 'FORWARD' },
  { jersey: '11', name: 'DE LAPORTERIE', figure: 'F', label: 'FORWARD' },
] as const;

const WIDTH = MAX_WIDTH;
const LOGO_WIDTH = 133;
const CELL_WIDTH = (WIDTH - LOGO_WIDTH) / PLAYERS.length;
/** The name's strip along the foot. The headshot ends at its top edge. */
const STRIP_Y = 86;
const STRIP_HEIGHT = HEIGHT - STRIP_Y;
const BUST_X = 4;
const BUST_WIDTH = 146;
/** The figure stands between the headshot and the next cell. */
const FIGURE_X = BUST_X + BUST_WIDTH;
const FIGURE_WIDTH = CELL_WIDTH - FIGURE_X - 4;

const scene = createScene({
  namespace: 72,
  name: 'Scorebug Starting Five',
  artboardY: 53000,
  generator: 'generate_scorebug_starting_five.ts',
  about: "The scorebug opened to the right: one team's starting five, with headshots.",
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
});

const logo = scene.picture('teamLogo', 'Drexel', 'assets/images/scorebug/drexel.png');
const team = { primary: scene.color('teamPrimaryColor', 'FF07294D') };
const figureColor = scene.color('figureColor', 'FFFFC600');
const players = PLAYERS.map(({ jersey, name, figure, label }, index) => ({
  headshot: scene.picture(`player${index + 1}Headshot`, 'Headshot', 'assets/images/headshots/placeholder.png'),
  jersey: scene.string(`player${index + 1}Jersey`, jersey),
  name: scene.string(`player${index + 1}Name`, name),
  figure: scene.string(`player${index + 1}Figure`, figure),
  // Each player's own: a position names itself (`GUARD`); a season average labels all five alike (`PPG`).
  label: scene.string(`player${index + 1}Label`, label),
}));

const cellX = (index: number) => LOGO_WIDTH + index * CELL_WIDTH;
const startOf = (index: number) => uncovered(cellX(index) + 60, WIDTH) + TITLE_HOLD;

const cells = players.map(({ jersey, name, figure, label }, index) => {
  const start = startOf(index);
  const title = `Player ${index + 1}`;
  return node(
    title,
    { x: cellX(index) },
    node(
      `${title} Figure`,
      { x: FIGURE_X },
      clip(scene, 'Figures Window'),
      node(
        `${title} Figure Roll`,
        { y: moving(0, { enter: from(STRIP_Y, start + 6, start + 34) }) },
        line(scene, `${title} Figure Value`, { y: 47, width: FIGURE_WIDTH, align: 'center' }, [figure, { size: 48, color: figureColor }]),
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
    rule(`${title} Rule`, { height: HEIGHT, color: '33FFFFFF', start }),
  );
});

const busts = players.map(({ headshot }, index) =>
  bust(scene, `Player ${index + 1} Bust`, { headshot, x: cellX(index) + BUST_X, width: BUST_WIDTH, above: 72, foot: STRIP_Y, start: startOf(index) + 2, exit: players.length - index }),
);

const root = slab(scene, {
  width: WIDTH,
  rows: { upper: team, lower: team },
  title: { upper: 'STARTING', lower: 'FIVE' },
  front: busts,
  content: [
    logoCell(scene, 'Team Logo', { logo, color: team.primary, width: LOGO_WIDTH, height: HEIGHT, start: uncovered(0, WIDTH, 'upper') + TITLE_HOLD }),
    cells,
    tint('Names', team.primary, { x: LOGO_WIDTH, y: STRIP_Y, width: WIDTH - LOGO_WIDTH, height: STRIP_HEIGHT }),
    rect('Figures Window', { x: LOGO_WIDTH, width: WIDTH - LOGO_WIDTH, height: STRIP_Y }, null),
  ],
});

const file = join(import.meta.dir, 'scorebug_starting_five.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
