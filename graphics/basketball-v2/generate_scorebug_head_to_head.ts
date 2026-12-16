/**
 * Generates the Scorebug Head to Head slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_head_to_head.ts
 *
 * writes scorebug_head_to_head.rml beside this file. Edit this file, not the output. The slab and how
 * it opens are in slider_kit.ts.
 *
 * Two players, one from each team, at the two ends of the slab with their headshots to the outside.
 * Between them stand four figures, two to a row: a figure belongs to the player on its side of the
 * label, and the leader's side fills with their team's colour.
 */

import { join } from 'node:path';
import { createScene, from, h, moving } from './rml';
import { CAP, MAX_WIDTH } from './slider_fit';
import { bust, clip, HEIGHT, INTRO, line, LOWER_Y, node, OUTRO, rect, ROW, slab, solid, tint, TITLE_HOLD, uncovered, WHITE } from './slider_kit';

const STATS = [
  { label: 'POINTS', away: '16', home: '18' },
  { label: 'REBOUNDS', away: '3', home: '7' },
  { label: 'ASSISTS', away: '3', home: '4' },
  { label: '3-POINTERS', away: '2-6', home: '3-5' },
] as const;
const PER_ROW = 2;

const WIDTH = MAX_WIDTH;
const PLATE_WIDTH = 344;
const BUST_WIDTH = 150;
const NAME_X = BUST_WIDTH + 16;
const NAME_WIDTH = PLATE_WIDTH - NAME_X - 16;
const DUELS_X = PLATE_WIDTH;
/** Without it, one stat's home figure would read with the next one's away figure. */
const GAP = 20;
const DUEL_WIDTH = (WIDTH - CAP - 2 * PLATE_WIDTH - GAP) / PER_ROW;
const LABEL_WIDTH = 108;
const FIGURE_WIDTH = (DUEL_WIDTH - LABEL_WIDTH) / 2;

const scene = createScene({
  namespace: 71,
  name: 'Scorebug Head to Head',
  artboardY: 51800,
  generator: 'generate_scorebug_head_to_head.ts',
  about: 'The scorebug opened to the right: two players and four figures between them.',
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
});

type Team = 'away' | 'home';
const team = (side: Team, shows: { logo: [string, string]; primary: string; secondary: string; jersey: string; detail: string; lastName: string }) => ({
  logo: scene.picture(`${side}Logo`, ...shows.logo),
  primary: scene.color(`${side}PrimaryColor`, shows.primary),
  secondary: scene.color(`${side}SecondaryColor`, shows.secondary),
  headshot: scene.picture(`${side}Headshot`, 'Headshot', 'assets/images/headshots/placeholder.png'),
  jersey: scene.string(`${side}Jersey`, shows.jersey),
  detail: scene.string(`${side}Detail`, shows.detail),
  lastName: scene.string(`${side}LastName`, shows.lastName),
});
const teams = {
  away: team('away', { logo: ["Saint Joseph's", 'assets/images/scorebug/saint-josephs.png'], primary: 'FFC2071B', secondary: 'FF101010', jersey: '0', detail: 'GUARD', lastName: 'CAREY' }),
  home: team('home', { logo: ['Drexel', 'assets/images/scorebug/drexel.png'], primary: 'FF07294D', secondary: 'FFFFC600', jersey: '5', detail: 'GUARD', lastName: 'REED' }),
};
const contender = (stat: number, side: Team, value: string, leads: boolean) => {
  const name = `stat${stat + 1}${side === 'away' ? 'Away' : 'Home'}`;
  return { value: scene.string(`${name}Value`, value), leads: scene.boolean(`${name}Leads`, leads) };
};
const stats = STATS.map(({ label, away, home }, index) => ({
  label: scene.string(`stat${index + 1}Label`, label),
  away: contender(index, 'away', away, false),
  home: contender(index, 'home', home, true),
}));

const opens = (x: number, row?: 'upper' | 'lower') => uncovered(x, WIDTH, row) + TITLE_HOLD;

/** A player's end of the slab: the headshot to the outside, the name beside it on the team's colour. */
const plate = (side: Team) => {
  const away = side === 'away';
  const x = away ? 0 : WIDTH - CAP - PLATE_WIDTH;
  const start = opens(x + 40);
  const { logo, primary, jersey, detail, lastName, headshot } = teams[side];
  const title = away ? 'Away' : 'Home';
  const text = { x: away ? NAME_X : PLATE_WIDTH - NAME_X - NAME_WIDTH, width: NAME_WIDTH, align: away ? ('left' as const) : ('right' as const) };
  const crest = moving(0.36, { enter: from(0.46, start, start + 44) });
  return {
    front: bust(scene, `${title} Bust`, { headshot, x: x + (away ? 4 : PLATE_WIDTH - BUST_WIDTH - 4), width: BUST_WIDTH, above: 76, start: start + 2, exit: away ? 6 : 0 }),
    content: node(
      `${title} Plate`,
      { x },
      clip(scene, `${title} Plate Window`),
      line(
        scene,
        `${title} Detail`,
        { ...text, y: 46, rise: [start + 10, start + 36] },
        ['#', { size: 30, regular: true, color: WHITE.first }],
        [jersey, { size: 30 }],
        ['  ', { size: 30 }],
        [detail, { size: 30, color: WHITE.label }],
      ),
      node(
        `${title} Name Roll`,
        { x: moving(0, { enter: from(away ? -NAME_WIDTH : NAME_WIDTH, start + 4, start + 40) }) },
        line(scene, `${title} Name`, { ...text, y: 104 }, [lastName, { size: 64 }]),
      ),
      node(`${title} Crest`, { x: away ? PLATE_WIDTH - 70 : 70, y: HEIGHT / 2, opacity: 0.12 }, h('Image', { name: `${title} Crest Image`, assetId: logo, scaleX: crest, scaleY: crest })),
      tint(`${title} Plate`, primary, { width: PLATE_WIDTH, height: HEIGHT }),
      rect(`${title} Plate Window`, { width: PLATE_WIDTH, height: HEIGHT }, null),
    ),
  };
};

/** One figure each way out from its label. They slide out from behind it, and then the leader's side fills. */
const duel = (index: number) => {
  const row = index < PER_ROW ? 'upper' : 'lower';
  const x = DUELS_X + (index % PER_ROW) * (DUEL_WIDTH + GAP);
  const start = opens(x + DUEL_WIDTH / 2, row);
  const name = `Stat ${index + 1}`;
  const { label, ...figures } = stats[index]!;
  const cell = (side: Team) => {
    const away = side === 'away';
    const title = `${name} ${away ? 'Away' : 'Home'}`;
    const { value, leads } = figures[side];
    return node(
      title,
      { x: away ? 0 : FIGURE_WIDTH + LABEL_WIDTH },
      clip(scene, `${title} Window`),
      node(
        `${title} Slide`,
        { x: moving(0, { enter: from(away ? FIGURE_WIDTH : -FIGURE_WIDTH, start, start + 26) }) },
        line(scene, `${title} Figure`, { y: 48, width: FIGURE_WIDTH, align: 'center' }, [value, { size: 46 }]),
      ),
      node(
        `${title} Lead`,
        { x: away ? FIGURE_WIDTH : 0, opacity: leads },
        node(
          `${title} Lead Fill`,
          { scaleX: moving(1, { enter: from(0, start + 16, start + 38) }) },
          node(`${title} Lead Place`, { x: away ? -FIGURE_WIDTH : 0 }, tint(`${title} Lead`, teams[side].primary, { width: FIGURE_WIDTH, height: ROW })),
        ),
      ),
      rect(`${title} Window`, { width: FIGURE_WIDTH, height: ROW }, null),
    );
  };
  return node(
    name,
    { x, y: row === 'upper' ? 0 : LOWER_Y },
    line(scene, `${name} Label`, { x: FIGURE_WIDTH + 4, y: 40, width: LABEL_WIDTH - 8, align: 'center', rise: [start, start + 26] }, [label, { size: 23, color: WHITE.label }]),
    cell('away'),
    cell('home'),
    rect(`${name} Rail`, { x: FIGURE_WIDTH, width: LABEL_WIDTH, height: ROW }, solid('14FFFFFF')),
  );
};

const [away, home] = [plate('away'), plate('home')];
const ruleStart = opens(WIDTH / 2);
const gapRule = rect(
  'Gap Rule',
  { x: WIDTH / 2 - CAP / 2, y: HEIGHT / 2, width: 2, height: HEIGHT - 24, originX: 0.5, originY: 0.5, scaleY: moving(1, { enter: from(0, ruleStart, ruleStart + 24) }) },
  solid('33FFFFFF'),
);
const root = slab(scene, {
  width: WIDTH,
  rows: { upper: teams.away, lower: teams.home },
  title: { upper: 'HEAD TO', lower: 'HEAD' },
  front: [away.front, home.front],
  content: [
    away.content,
    home.content,
    stats.map((_, index) => duel(index)),
    gapRule,
  ],
});

const file = join(import.meta.dir, 'scorebug_head_to_head.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
