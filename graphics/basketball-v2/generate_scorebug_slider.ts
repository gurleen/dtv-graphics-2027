/**
 * Generates the Scorebug Slider, the one that carries words:
 *
 *   bun graphics/basketball-v2/generate_scorebug_slider.ts
 *
 * writes scorebug_slider.rml beside this file. Edit this file, not the output. The slab and how
 * it opens are in slider_kit.ts.
 *
 * One to three columns, each a headline over a detail: the venue over its city, a commentator over
 * their role, a run over the time it took. A line about one team starts with that team's logo, as
 * tall as the scorebug. The slab is as wide as its text. In a column that counts on air, such as a
 * drought, the words that stay are wider than the figure that ticks, so the edge stands still.
 */

import { join } from 'node:path';
import { createScene, from, h, moving, not } from './rml';
import { CAP, INFO, infoColumnWidth, MAX_WIDTH } from './slider_fit';
import { box, clip, HEIGHT, INTRO, line, logoCell, node, OUTRO, rect, rule, slab, solid, WHITE } from './slider_kit';

const COLUMNS = 3;
const VENUE = { headline: 'DASKALAKIS ATHLETIC CENTER', detail: 'PHILADELPHIA, PA' };
/** The detail stands in a strip along the foot. */
const STRIP_Y = 86;
const STRIP_HEIGHT = HEIGHT - STRIP_Y;

const scene = createScene({
  namespace: 47,
  name: 'Scorebug Slider',
  artboardY: 23000,
  generator: 'generate_scorebug_slider.ts',
  about: 'The scorebug opened to the right: one to three columns, each a headline over a detail.',
  introFrames: INTRO,
  outroFrames: OUTRO,
});

const showsLogo = scene.boolean('showsLogo', false);
const logo = scene.picture('logo', 'Drexel', 'assets/images/scorebug/drexel.png');
const rows = {
  upper: { primary: scene.color('upperPrimaryColor', 'FFC2071B'), secondary: scene.color('upperSecondaryColor', 'FF101010') },
  lower: { primary: scene.color('lowerPrimaryColor', 'FF07294D'), secondary: scene.color('lowerSecondaryColor', 'FFFFC600') },
};
/** A longer line shrinks to this. graphics/scorebug-slider.ts shares the slab among the columns it shows. */
const columnMaxWidth = scene.number('columnMaxWidth', infoColumnWidth([VENUE], false));
const columns = Array.from({ length: COLUMNS }, (_, index) => ({
  headline: scene.string(`column${index + 1}Headline`, index === 0 ? VENUE.headline : ''),
  detail: scene.string(`column${index + 1}Detail`, index === 0 ? VENUE.detail : ''),
  shows: scene.boolean(`column${index + 1}Shows`, index === 0),
}));

/** Text as wide as it is, up to the column's share of the slab. */
const hugging = () =>
  h('LayoutParticipant', { layoutWidthScaleType: 'hug', layoutHeightScaleType: 'hug', maxWidth: columnMaxWidth, maxWidthUnitsValue: 'points' });

const column = (index: number) => {
  const { headline, detail, shows } = columns[index]!;
  const name = `Column ${index + 1}`;
  const start = 18 + index * 5;
  return box(
    scene,
    name,
    {
      height: HEIGHT,
      pad: { left: INFO.padding, right: INFO.padding },
      style: { layoutWidthScaleType: 'hug', flexDirectionValue: 'column', displayValue: not(shows) },
    },
    index > 0 &&
      box(
        scene,
        `${name} Edge`,
        { height: HEIGHT, pin: { left: 0, top: 0 } },
        node(`${name} Rule Place`, {}, rule(`${name} Rule`, { start })),
      ),
    box(
      scene,
      `${name} Headline Box`,
      { height: STRIP_Y, style: { layoutWidthScaleType: 'hug', layoutAlignmentType: 'centerLeft' } },
      node(
        `${name} Headline Roll`,
        { y: moving(0, { enter: from(STRIP_Y, start, start + 30) }) },
        clip(scene, 'Headline Window'),
        line(scene, `${name} Headline`, { participant: hugging() }, [headline, { size: INFO.headlineSize }]),
      ),
    ),
    box(
      scene,
      `${name} Detail Box`,
      { height: STRIP_HEIGHT, style: { layoutWidthScaleType: 'hug', layoutAlignmentType: 'centerLeft' } },
      line(scene, `${name} Detail`, { rise: [start + 6, start + 34], participant: hugging() }, [detail, { size: INFO.detailSize, color: WHITE.first }]),
    ),
  );
};

const root = slab(scene, {
  width: 'hug',
  rows,
  content: [
    box(
      scene,
      'Logo Box',
      { width: INFO.logoWidth, height: HEIGHT, style: { displayValue: not(showsLogo) } },
      node('Logo Place', {}, logoCell(scene, 'Logo', { logo, color: rows.upper.primary, width: INFO.logoWidth, height: HEIGHT, start: 14 })),
    ),
    box(scene, 'Columns', { height: HEIGHT, pad: { right: CAP }, style: { layoutWidthScaleType: 'hug', flexDirectionValue: 'row' } }, columns.map((_, index) => column(index))),
    node(
      'Strip',
      {},
      rect('Strip Shade', { y: STRIP_Y, width: MAX_WIDTH, height: STRIP_HEIGHT }, solid('14FFFFFF')),
      rect('Headline Window', { width: MAX_WIDTH, height: STRIP_Y }, null),
    ),
  ],
});

const file = join(import.meta.dir, 'scorebug_slider.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
