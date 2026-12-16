/**
 * Generates the Scorebug Game Flow slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_game_flow.ts
 *
 * writes scorebug_game_flow.rml beside this file. Edit this file, not the output. The slab and how it
 * opens are in slider_kit.ts.
 *
 * How the lead has moved from the tip to now. The line between the scorebug's rows is a tied game:
 * the lead rises into the away team's row and sinks into the home team's, in their colours. Beside
 * it stand each team's largest lead and time in front, then the lead changes and the ties.
 */

import { join } from 'node:path';
import { createScene, type Ease, EASE, from, h, moving, scaled, through } from './rml';
import { CAP, MAX_WIDTH } from './slider_fit';
import { clip, comparison, HEIGHT, INTRO, line, logoCell, LOWER_Y, node, OUTRO, ramp, rect, ROW, rule, slab, solid, TITLE_HOLD, uncovered, versus, WHITE } from './slider_kit';

/** The away team's lead at each moment, as a share of the chart's half height. graphics/scorebug-game-flow.ts sends as many. */
const LEADS = [
  0, 2, 2, 4, 5, 5, 7, 8, 8, 8, 8, 10, 10, 10, 8, 5, 3, 5, 5, 3, 5, 3, 1, 2, 2, -2, -3, -8, -8, -11, -11,
  -10, -12, -12, -8, -11, -11, -8, -7, -6, -1, -3, -3, 4, 4, 2, 4, 6, 6, 3, 3, 4, 5, 6, 6, 6, 1, -2, -2, -4, -4,
];
const REACH = 12;
const PERIOD_MARKS = 5;

const WIDTH = MAX_WIDTH;
const LOGO_WIDTH = 96;
const FIGURE_WIDTH = 176;
const TALLY_WIDTH = 196;
const CHART_WIDTH = WIDTH - CAP - LOGO_WIDTH - 2 * FIGURE_WIDTH - TALLY_WIDTH;
const CHART_INSET = 16;
const PLOT_WIDTH = CHART_WIDTH - 2 * CHART_INSET - 10;
const MIDDLE = HEIGHT / 2;
/** How far the widest lead reaches from the middle. */
const SWING = 52;

const scene = createScene({
  namespace: 70,
  name: 'Scorebug Game Flow',
  artboardY: 50600,
  generator: 'generate_scorebug_game_flow.ts',
  about: 'The scorebug opened to the right: how the lead has moved, from the tip to now.',
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
});

const teams = {
  away: {
    logo: scene.picture('awayLogo', "Saint Joseph's", 'assets/images/scorebug/saint-josephs.png'),
    primary: scene.color('awayPrimaryColor', 'FFC2071B'),
    secondary: scene.color('awaySecondaryColor', 'FF101010'),
  },
  home: {
    logo: scene.picture('homeLogo', 'Drexel', 'assets/images/scorebug/drexel.png'),
    primary: scene.color('homePrimaryColor', 'FF07294D'),
    secondary: scene.color('homeSecondaryColor', 'FFFFC600'),
  },
};
const figures = [
  comparison(scene, 'stat1', { label: 'LARGEST LEAD', away: ['10'], home: ['12'], lead: 'home' }),
  comparison(scene, 'stat2', { label: 'TIME LEADING', away: ['15:00'], home: ['9:53'], lead: 'away' }),
];
const tallies = {
  upper: { count: scene.string('leadChanges', '6'), label: 'LEAD CHANGES' },
  lower: { count: scene.string('ties', '3'), label: 'TIES' },
};
const leads = LEADS.map((lead, index) => scene.number(`flow${index + 1}Lead`, Math.round((lead / REACH) * 1000) / 1000));
/** Where each period after the first began, as a share of the chart; 0 draws none. */
const marks = Array.from({ length: PERIOD_MARKS }, (_, index) => scene.number(`mark${index + 1}Start`, index === 0 ? 0.769 : 0));

const START = uncovered(LOGO_WIDTH, WIDTH) + TITLE_HOLD;
const DRAWN = START + 36;
const DRAW: Ease = EASE.sweep;

const pointX = (index: number) => (index / (LEADS.length - 1)) * PLOT_WIDTH;
const points = leads.map((lead, index) => h('StraightVertex', { x: pointX(index), y: scaled(lead, [-1, 1], [SWING, -SWING]) }));

const pop = moving(1, { enter: from(0, DRAWN - 6, DRAWN + 14) });
const ring = moving(1, { enter: from(0.4, DRAWN, DRAWN + 20) });
const ringFade = moving(0.35, { enter: through([0, 1], [DRAWN, 1, EASE.out], [DRAWN + 20, 0.35]) });

const chart = node(
  'Chart',
  { x: LOGO_WIDTH + CHART_INSET, y: MIDDLE },
  node(
    'Now',
    { x: PLOT_WIDTH, y: scaled(leads.at(-1)!, [-1, 1], [SWING, -SWING]) },
    node(
      'Now Pop',
      { scaleX: pop, scaleY: pop },
      h('Shape', { name: 'Now Dot' }, h('Ellipse', { width: 14, height: 14 }), solid('FFFFFFFF')),
      h('Shape', { name: 'Now Ring', scaleX: ring, scaleY: ring, opacity: ringFade }, h('Ellipse', { width: 26, height: 26 }), solid('66FFFFFF')),
    ),
  ),
  h(
    'Shape',
    { name: 'Lead Line' },
    h('PointsPath', { name: 'Lead Line Path', isClosed: false }, points),
    h(
      'Stroke',
      { thickness: 4, cap: 'round', join: 'round' },
      h('SolidColor', { colorValue: 'FFFFFFFF' }),
      h('TrimPath', { name: 'Lead Line Trim', modeValue: 'sequential', start: 0, end: moving(1, { enter: from(0, START, DRAWN, DRAW) }) }),
    ),
  ),
  node(
    'Lead Fill Window',
    {},
    clip(scene, 'Lead Fill Reveal'),
    node(
      'Lead Fill Rise',
      { scaleY: moving(1, { enter: from(0, START, DRAWN + 8) }) },
      h(
        'Shape',
        { name: 'Lead Fill' },
        h('PointsPath', { name: 'Lead Fill Path', isClosed: true }, h('StraightVertex', { x: 0, y: 0 }), points, h('StraightVertex', { x: PLOT_WIDTH, y: 0 })),
        // One fill in two colours, changing at the tie.
        ramp([0, -SWING, 0, SWING], [0, teams.away.primary], [0.5, teams.away.primary], [0.5, teams.home.primary], [1, teams.home.primary]),
        // Lighter away from the tie, so a dark team colour still stands off the glass.
        ramp([0, -SWING, 0, SWING], [0, '59FFFFFF'], [0.5, '1AFFFFFF'], [1, '59FFFFFF']),
      ),
    ),
    rect('Lead Fill Reveal', { y: -SWING, width: PLOT_WIDTH, height: 2 * SWING, scaleX: moving(1, { enter: from(0, START, DRAWN, DRAW) }) }, null),
  ),
  rect('Tie Line', { width: PLOT_WIDTH, height: 2, originY: 0.5, scaleX: moving(1, { enter: from(0, START, START + 30) }) }, solid('59FFFFFF')),
  marks.map((mark, index) =>
    node(
      `Mark ${index + 1}`,
      { x: scaled(mark, [0, 1], [0, PLOT_WIDTH]), opacity: scaled(mark, [0, 0.001], [0, 1]) },
      rect(`Mark ${index + 1} Line`, { width: 2, height: 2 * SWING + 8, originX: 0.5, originY: 0.5, scaleY: moving(1, { enter: from(0, START + 16, START + 44) }) }, solid('40FFFFFF')),
    ),
  ),
);

const FIGURES_X = LOGO_WIDTH + CHART_WIDTH;
const figureColumns = figures.map((figure, index) => {
  const x = FIGURES_X + index * FIGURE_WIDTH;
  return versus(scene, `Figure ${index + 1}`, figure, {
    x,
    width: FIGURE_WIDTH,
    start: { upper: uncovered(x + 30, WIDTH, 'upper') + TITLE_HOLD, lower: uncovered(x + 30, WIDTH) + TITLE_HOLD },
    colors: { away: teams.away.primary, home: teams.home.primary },
  });
});

const TALLY_X = FIGURES_X + 2 * FIGURE_WIDTH;
const tally = (side: 'upper' | 'lower') => {
  const { count, label } = tallies[side];
  const start = uncovered(TALLY_X + 30, WIDTH, side) + TITLE_HOLD;
  const name = side === 'upper' ? 'Lead Changes' : 'Ties';
  const top = side === 'upper' ? 0 : LOWER_Y;
  return node(
    `${name} Window`,
    {},
    clip(scene, `${name} Row`),
    node(
      name,
      { x: TALLY_X, y: moving(top, { enter: from(top + (side === 'upper' ? ROW : -ROW), start, start + 26) }) },
      line(scene, `${name} Count`, { y: 48, width: 58, align: 'right' }, [count, { size: 46 }]),
      line(scene, `${name} Label`, { x: 70, y: 44, width: TALLY_WIDTH - 76, align: 'left' }, [label, { size: 23, color: WHITE.label }]),
    ),
    rect(`${name} Row`, { x: TALLY_X, y: top, width: TALLY_WIDTH, height: ROW }, null),
  );
};

const root = slab(scene, {
  width: WIDTH,
  rows: { upper: teams.away, lower: teams.home },
  title: { upper: 'GAME', lower: 'FLOW' },
  content: [
    logoCell(scene, 'Away Logo', { logo: teams.away.logo, color: teams.away.primary, width: LOGO_WIDTH, height: ROW, start: uncovered(0, WIDTH, 'upper') + TITLE_HOLD }),
    logoCell(scene, 'Home Logo', { logo: teams.home.logo, color: teams.home.primary, y: LOWER_Y, width: LOGO_WIDTH, height: ROW, start: uncovered(0, WIDTH) + TITLE_HOLD }),
    chart,
    figureColumns,
    tally('upper'),
    tally('lower'),
    rule('Tally Rule', { x: TALLY_X, start: uncovered(TALLY_X, WIDTH) + TITLE_HOLD }),
  ],
});

const file = join(import.meta.dir, 'scorebug_game_flow.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
