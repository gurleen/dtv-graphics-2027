/**
 * Generates the Stat Ranking slab:
 *
 *   bun graphics/basketball-v2/generate_stat_ranking.ts
 *
 * writes stat_ranking.rml beside this file. Edit this file, not the output.
 *
 * A one-off for a lower corner: three teams' figures for one percentage, each as a bar out of 100, the
 * first on its team's colour. It fades on and the bars run out. `blockX` stands it on either action-safe
 * margin; nothing in it mirrors.
 */

import { join } from 'node:path';
import { createScene, EASE, from, moving, scaled, to } from './rml';
import { glazePaint, line, logoCell, node, rect, solid, tint, WHITE } from './slider_kit';

const WIDTH = 600;
const BASELINE = 1022;
/** Against the right action-safe margin, clear of the scorebug. The entry's bind sends 96 for the left one. */
const RIGHT_X = 1824 - WIDTH;
const GAP = 4;
const HEADER = 88;
const LEAD = 124;
const ROW = 92;
const FOOTER = 36;
const LEAD_Y = HEADER + GAP;
const ROW_Y = [LEAD_Y, LEAD_Y + LEAD + GAP, LEAD_Y + LEAD + ROW + 2 * GAP] as const;
const FOOTER_Y = ROW_Y[2] + ROW;
const HEIGHT = FOOTER_Y + FOOTER;
const CORNER = 12;
const PAD = 24;
/** The logos' column, then the text and its bar, then the figures' column. */
const LOGO = 124;
const TEXT_X = LOGO + 20;
const FIGURE = 148;
const FIGURE_X = WIDTH - FIGURE - 16;
const TEXT_WIDTH = FIGURE_X - TEXT_X - 16;
const FADE = 18;
const INTRO = 60;

const scene = createScene({
  namespace: 75,
  name: 'Stat Ranking',
  artboardY: 56600,
  generator: 'generate_stat_ranking.ts',
  about: 'Three teams ranked by one percentage, in either lower corner. Fades on and off.',
  introFrames: INTRO,
  outroFrames: FADE,
});

const blockX = scene.number('blockX', RIGHT_X);
const title = scene.string('title', 'ASSISTED SHOT RATE');
const subtitle = scene.string('subtitle', 'SHARE OF MADE SHOTS THAT WERE ASSISTED');
const source = scene.string('source', 'HER HOOP STATS, THROUGH DEC. 31');
const leadColor = scene.color('leadColor', 'FFFFC600');

const TEAMS = [
  { headline: '4TH IN THE NATION', detail: '1ST IN CAA', value: 71.4, logo: 'drexel', color: 'FF07294D' },
  { headline: 'WILLIAM & MARY', detail: '70TH IN NATION, 2ND IN CAA', value: 60.8, logo: 'william-mary', color: 'FF103217' },
  { headline: 'ELON', detail: '270TH IN NATION, 8TH IN CAA', value: 51.3, logo: 'elon', color: 'FF020303' },
] as const;

/** One team: its logo, two lines over a bar, and the figure. The first is taller, on its colour. */
const row = (index: 0 | 1 | 2) => {
  const team = TEAMS[index];
  const number = index + 1;
  const leads = index === 0;
  const name = `Row ${number}`;
  const height = leads ? LEAD : ROW;
  const logo = scene.picture(`row${number}Logo`, `${name} Logo`, `assets/images/scorebug/${team.logo}.png`);
  const color = scene.color(`row${number}Color`, team.color);
  const headline = scene.string(`row${number}Headline`, team.headline);
  const detail = scene.string(`row${number}Detail`, team.detail);
  const figure = scene.string(`row${number}Figure`, `${team.value.toFixed(1)}%`);
  const value = scene.number(`row${number}Value`, team.value);

  const bar = { width: TEXT_WIDTH, height: leads ? 12 : 8 };
  const start = 10 + index * 6;
  const grown = moving(1, { enter: from(0, start, start + 36, EASE.out) });
  return node(
    name,
    { y: ROW_Y[index] },
    line(scene, `${name} Headline`, { x: TEXT_X, y: leads ? 52 : 36, width: TEXT_WIDTH, align: 'left' }, [headline, { size: leads ? 50 : 36 }]),
    line(scene, `${name} Detail`, { x: TEXT_X, y: leads ? 82 : 61, width: TEXT_WIDTH, align: 'left' }, [detail, { size: 24, color: leads ? WHITE.first : WHITE.label }]),
    line(scene, `${name} Figure`, { x: FIGURE_X, y: leads ? 85 : 64, width: FIGURE, align: 'right' }, [figure, leads ? { size: 76, color: leadColor } : { size: 56 }]),
    node(
      `${name} Bar`,
      { x: TEXT_X, y: leads ? 96 : 72 },
      node(`${name} Bar Run`, { scaleX: grown }, rect(`${name} Bar Fill`, { ...bar, scaleX: scaled(value, [0, 100], [0, 1]) }, solid(leads ? leadColor : WHITE.label))),
      rect(`${name} Bar Track`, bar, solid('33FFFFFF')),
    ),
    logoCell(scene, `${name} Logo`, { logo, color, width: LOGO, height, start: 0, fill: leads ? 1.05 : 1.1 }),
    leads && tint(name, color, { width: WIDTH, height }),
  );
};

const root = node(
  'Block',
  { x: blockX, y: BASELINE - HEIGHT, opacity: moving(1, { enter: from(0, 0, FADE, 'linear'), exit: to(0, 0, FADE, 'linear'), hidden: 0 }) },
  line(scene, 'Title', { x: PAD, y: 46, width: WIDTH - 2 * PAD, align: 'left' }, [title, { size: 46 }]),
  line(scene, 'Subtitle', { x: PAD, y: 74, width: WIDTH - 2 * PAD, align: 'left' }, [subtitle, { size: 24, color: WHITE.label }]),
  row(0),
  row(1),
  row(2),
  line(scene, 'Source', { x: PAD, y: FOOTER_Y + 25, width: WIDTH - 2 * PAD, align: 'left' }, [source, { size: 20, color: WHITE.faint }]),
  rect('Backing', { width: WIDTH, height: HEIGHT }, [solid('D10E1116'), ...glazePaint(HEIGHT, '4D000000', '73FFFFFF')], { tl: CORNER, tr: CORNER, br: CORNER, bl: CORNER }),
);

const file = join(import.meta.dir, 'stat_ranking.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
