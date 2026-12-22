/**
 * Generates the Halftime Comeback slab:
 *
 *   bun graphics/basketball-v2/generate_halftime_comeback.ts
 *
 * writes halftime_comeback.rml beside this file. Edit this file, not the output.
 *
 * A one-off for a lower corner: the comeback on the team's colour, over the older one it is measured
 * against. It only fades. `blockX` stands it on either action-safe margin; nothing in it mirrors.
 */

import { join } from 'node:path';
import { createScene, from, h, moving, to } from './rml';
import { clip, glazePaint, line, node, rect, solid, tint, WHITE } from './slider_kit';

const WIDTH = 600;
const BASELINE = 1022;
/** Against the right action-safe margin, clear of the scorebug. The entry's bind sends 96 for the left one. */
const RIGHT_X = 1824 - WIDTH;
const GAP = 4;
const TITLE = 48;
const LEAD = 132;
const PAST = 84;
const LEAD_Y = TITLE + GAP;
const PAST_Y = LEAD_Y + LEAD + GAP;
const HEIGHT = PAST_Y + PAST;
const CORNER = 12;
/** The column the two figures share, and the lines beside it. */
const FIGURE = 168;
const TEXT_WIDTH = WIDTH - FIGURE - 24;
const FADE = 18;

const scene = createScene({
  namespace: 74,
  name: 'Halftime Comeback',
  artboardY: 55400,
  generator: 'generate_halftime_comeback.ts',
  about: "A halftime comeback and the one it is measured against, in either lower corner. Fades on and off.",
  introFrames: FADE,
  outroFrames: FADE,
});

const blockX = scene.number('blockX', RIGHT_X);
const logo = scene.picture('teamLogo', 'Team Logo', 'assets/images/scorebug/drexel.png');
const primary = scene.color('teamPrimaryColor', 'FF07294D');
const secondary = scene.color('teamSecondaryColor', 'FFFFC600');
const title = scene.string('title', 'BIGGEST HALFTIME COMEBACK SINCE 2018');
const lead = {
  figure: scene.string('leadFigure', '15'),
  result: scene.string('leadResult', 'DREXEL 74, UALBANY 69'),
  detail: scene.string('leadDetail', 'SATURDAY, DECEMBER 19'),
};
const past = {
  figure: scene.string('pastFigure', '27'),
  result: scene.string('pastResult', 'DREXEL 85, DELAWARE 83 IN 2018'),
  detail: scene.string('pastDetail', '34-POINT RALLY, D-I RECORD'),
};

const caption = { size: 24, color: WHITE.faint };
const crest = 330 / 1024;

const root = node(
  'Block',
  { x: blockX, y: BASELINE - HEIGHT, opacity: moving(1, { enter: from(0, 0, FADE, 'linear'), exit: to(0, 0, FADE, 'linear'), hidden: 0 }) },
  line(scene, 'Title', { x: 24, y: 35, width: WIDTH - 48, align: 'left' }, [title, { size: 32 }]),
  node(
    'Lead',
    { y: LEAD_Y },
    line(scene, 'Lead Figure', { y: 112, width: FIGURE, align: 'center' }, [lead.figure, { size: 132, color: secondary }]),
    line(scene, 'Lead Result', { x: FIGURE, y: 70, width: TEXT_WIDTH, align: 'left' }, [lead.result, { size: 52 }]),
    line(scene, 'Lead Detail', { x: FIGURE, y: 104, width: TEXT_WIDTH, align: 'left' }, [lead.detail, caption]),
    node('Crest', { opacity: 0.18 }, clip(scene, 'Lead Window'), h('Image', { name: 'Crest Image', x: WIDTH - 120, y: LEAD / 2, scaleX: crest, scaleY: crest, assetId: logo })),
    tint('Lead', primary, { width: WIDTH, height: LEAD }),
    rect('Lead Window', { width: WIDTH, height: LEAD }, null),
  ),
  node(
    'Past',
    { y: PAST_Y },
    line(scene, 'Past Figure', { y: 66, width: FIGURE, align: 'center' }, [past.figure, { size: 72 }]),
    line(scene, 'Past Result', { x: FIGURE, y: 40, width: TEXT_WIDTH, align: 'left' }, [past.result, { size: 34 }]),
    line(scene, 'Past Detail', { x: FIGURE, y: 68, width: TEXT_WIDTH, align: 'left' }, [past.detail, caption]),
  ),
  rect('Backing', { width: WIDTH, height: HEIGHT }, [solid('D10E1116'), ...glazePaint(HEIGHT, '4D000000', '73FFFFFF')], { tl: CORNER, tr: CORNER, br: CORNER, bl: CORNER }),
);

const file = join(import.meta.dir, 'halftime_comeback.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
