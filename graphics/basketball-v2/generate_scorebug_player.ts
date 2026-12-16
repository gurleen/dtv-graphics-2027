/**
 * Generates the Scorebug Player slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_player.ts
 *
 * writes scorebug_player.rml beside this file. Edit this file, not the output. The slab and how it
 * opens are in slider_kit.ts.
 *
 * One player: a headshot that stands above the slab's top edge, their name on their team's colour,
 * then one to four figures, each over what it is. The figures are a bio (height, class, hometown),
 * tonight's line or the season's averages.
 */

import { join } from 'node:path';
import { createScene, from, h, moving, not } from './rml';
import { CAP, MAX_WIDTH, NUMBER_GAP, PLAYER, playerFactWidth } from './slider_fit';
import { box, bust, clip, filled, HEIGHT, INTRO, line, node, OUTRO, ramp, rect, rule, slab, solid, WHITE } from './slider_kit';

const FACTS = [
  { value: '18', label: 'PTS' },
  { value: '7', label: 'REB' },
  { value: '4', label: 'AST' },
  { value: '3-5', label: '3PT' },
];

const REED = { firstName: 'JOSH', lastName: 'REED', jerseyNumber: '5', detail: 'GUARD  ·  JUNIOR' };

const STRIP_Y = 86;
const BUST_ABOVE = 76;

const scene = createScene({
  namespace: 67,
  name: 'Scorebug Player',
  artboardY: 47000,
  generator: 'generate_scorebug_player.ts',
  about: 'The scorebug opened to the right: one player with one to four figures.',
  introFrames: INTRO,
  outroFrames: OUTRO,
});

const firstName = scene.string('firstName', REED.firstName);
const lastName = scene.string('lastName', REED.lastName);
const jerseyNumber = scene.string('jerseyNumber', REED.jerseyNumber);
const detail = scene.string('detail', REED.detail);
const headshot = scene.picture('headshot', 'Headshot', 'assets/images/headshots/placeholder.png');
const teamLogo = scene.picture('teamLogo', 'Drexel', 'assets/images/scorebug/drexel.png');
const team = { primary: scene.color('teamPrimaryColor', 'FF07294D'), secondary: scene.color('teamSecondaryColor', 'FFFFC600') };
/** A longer value shrinks to this. graphics/scorebug-player.ts shares what the name leaves among the facts it shows. */
const factMaxWidth = scene.number('factMaxWidth', playerFactWidth(REED, FACTS));
const facts = FACTS.map((fact, index) => ({
  value: scene.string(`fact${index + 1}Value`, fact.value),
  label: scene.string(`fact${index + 1}Label`, fact.label),
  shows: scene.boolean(`fact${index + 1}Shows`, true),
}));

const hugging = (maxWidth: number | typeof factMaxWidth) =>
  h('LayoutParticipant', { layoutWidthScaleType: 'hug', layoutHeightScaleType: 'hug', maxWidth, maxWidthUnitsValue: 'points' });

const PLATE_START = 16;
const crest = moving(0.34, { enter: from(0.44, PLATE_START, 60) });
const NAME = { size: PLAYER.nameSize };
const DETAIL = { size: PLAYER.detailSize };
const plate = box(
  scene,
  'Plate',
  { height: HEIGHT, pad: { left: PLAYER.bustWidth + PLAYER.nameGap, right: PLAYER.nameEnd }, style: { layoutWidthScaleType: 'hug', flexDirectionValue: 'column' } },
  box(
    scene,
    'Name Box',
    { height: STRIP_Y, style: { layoutWidthScaleType: 'hug', layoutAlignmentType: 'centerLeft' } },
    node(
      'Name Roll',
      { y: moving(0, { enter: from(STRIP_Y, PLATE_START, PLATE_START + 30) }) },
      clip(scene, 'Headline Window'),
      line(
        scene,
        'Name',
        { participant: hugging(PLAYER.nameMaxWidth) },
        [firstName, { ...NAME, regular: true, color: WHITE.first }],
        [' ', { ...NAME, regular: true, color: WHITE.first }],
        [lastName, NAME],
      ),
    ),
  ),
  box(
    scene,
    'Detail Box',
    { height: HEIGHT - STRIP_Y, style: { layoutWidthScaleType: 'hug', layoutAlignmentType: 'centerLeft' } },
    line(
      scene,
      'Detail',
      { rise: [PLATE_START + 6, PLATE_START + 34], participant: hugging(PLAYER.nameMaxWidth) },
      ['#', { ...DETAIL, regular: true, color: WHITE.first }],
      [jerseyNumber, DETAIL],
      [NUMBER_GAP, { ...DETAIL, color: WHITE.faint }],
      [detail, { ...DETAIL, color: WHITE.first }],
    ),
  ),
  box(
    scene,
    'Crest Anchor',
    { height: HEIGHT, pin: { right: 0, top: 0 } },
    node('Crest', { x: -96, y: HEIGHT / 2, opacity: 0.12 }, clip(scene, 'Plate Underlay'), h('Image', { name: 'Crest Image', assetId: teamLogo, scaleX: crest, scaleY: crest })),
  ),
  box(
    scene,
    'Plate Paint',
    { height: HEIGHT, pin: { left: 0, right: 0, top: 0 }, style: { layoutTypeValue: 'stack' } },
    filled('Plate Glaze', {}, ramp([0, 0, 0, HEIGHT], [0, '00000000'], [1, '4D000000'])),
    filled('Plate Tint', { opacity: 0.78 }, solid(team.primary)),
    filled('Plate Underlay', {}, solid('59000000')),
  ),
);

const fact = (index: number) => {
  const { value, label, shows } = facts[index]!;
  const name = `Fact ${index + 1}`;
  const start = 26 + index * 4;
  return box(
    scene,
    name,
    {
      height: HEIGHT,
      pad: { left: PLAYER.factPadding, right: PLAYER.factPadding },
      style: {
        layoutWidthScaleType: 'hug',
        minWidth: PLAYER.factMinWidth,
        minWidthUnitsValue: 'points',
        flexDirectionValue: 'column',
        layoutAlignmentType: 'topCenter',
        displayValue: not(shows),
      },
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
      `${name} Value Box`,
      { height: STRIP_Y, style: { layoutWidthScaleType: 'hug', layoutAlignmentType: 'center' } },
      node(
        `${name} Value Roll`,
        { y: moving(0, { enter: from(STRIP_Y, start, start + 30) }) },
        clip(scene, 'Headline Window'),
        line(scene, `${name} Value`, { participant: hugging(factMaxWidth) }, [value, { size: PLAYER.valueSize }]),
      ),
    ),
    box(
      scene,
      `${name} Label Box`,
      { height: HEIGHT - STRIP_Y, style: { layoutWidthScaleType: 'hug', layoutAlignmentType: 'center' } },
      line(scene, `${name} Label`, { rise: [start + 6, start + 30], participant: hugging(factMaxWidth) }, [label, { size: PLAYER.labelSize, color: WHITE.label }]),
    ),
  );
};

const root = slab(scene, {
  width: 'hug',
  rows: { upper: team, lower: team },
  front: bust(scene, 'Bust', { headshot, width: PLAYER.bustWidth, above: BUST_ABOVE, start: 22, exit: 6 }),
  content: [
    plate,
    box(scene, 'Facts', { height: HEIGHT, pad: { right: CAP }, style: { layoutWidthScaleType: 'hug', flexDirectionValue: 'row' } }, facts.map((_, index) => fact(index))),
    node(
      'Strip',
      {},
      rect('Strip Shade', { y: STRIP_Y, width: MAX_WIDTH, height: HEIGHT - STRIP_Y }, solid('14FFFFFF')),
      rect('Headline Window', { width: MAX_WIDTH, height: STRIP_Y }, null),
    ),
  ],
});

const file = join(import.meta.dir, 'scorebug_player.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
