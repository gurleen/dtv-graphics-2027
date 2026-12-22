/**
 * Generates the full-width Starting Five:
 *
 *   bun graphics/basketball-v2/generate_starting_five_full_width.ts
 *
 * writes starting_five_full_width.rml beside this file. Edit this file, not the output. The starters
 * and the team change are in starting_fives.ts, shared with the Scorebug Starting Five slider.
 *
 * The slider for when the scorebug is off air: the same block a third larger, centred, from one
 * action-safe margin to the other. With no scorebug to open from, it opens from its own centre. A light
 * ignites there and splits, and two bands run out behind it: STARTING FIVE on the first team's colour to
 * the left and the second's to the right, over the sponsor. They clear from the centre outward.
 */

import { join } from 'node:path';
import { createScene, EASE, from, moving, through, to } from './rml';
import { clip, glazePaint, HEIGHT, INTRO, line, LOWER_Y, node, OUTRO, PULL, ramp, rect, ROW, ROW_LAG, RUN, SHEEN_REACH, sheenBar, solid, TITLE_HOLD, TRAIL, TRAIL_RUN, uncovered } from './slider_kit';
import { cellX, CELL_WIDTH, CHANGE, LOGO_WIDTH, SPONSOR_GLASS, SPONSOR_TITLE_WIDTH, sponsorTitle, startingFives, WIDTH } from './starting_fives';

/** Between the action-safe margins, on the package's lower-third baseline. */
const FRAME_WIDTH = 1728;
const BASELINE = 1022;
const SCALE = FRAME_WIDTH / WIDTH;
const HALF = WIDTH / 2;
/** 12 on air, the package's outer corner. */
const CORNER = 12 / SCALE;
const ROUND = { tl: CORNER, tr: CORNER, br: CORNER, bl: CORNER };
/** Room above the glass for the heads. */
const FRONT_ROOM = 120;
const BAND_LIGHT = 260;

/** The glass closes to the centre in the Outro, once the heads are down. */
const CLOSE = 9;
const CLOSED = 26;

const scene = createScene({
  namespace: 73,
  name: 'Starting Five Full Width',
  artboardY: 54200,
  generator: 'generate_starting_five_full_width.ts',
  about: "Both teams' starting fives, one at a time, across the full width: for when the scorebug is off air.",
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
  steps: { changeFrames: CHANGE },
});

/** How far from the centre the middle of a part is. */
const reach = (x: number, width: number) => Math.abs(x + width / 2 - HALF);
const clearOf = (distance: number) => uncovered(distance, HALF) + TITLE_HOLD;

const { teams, sponsorLogo, busts, content } = startingFives(scene, {
  logoStart: clearOf(reach(0, LOGO_WIDTH)),
  startOf: (index) => clearOf(reach(cellX(index), CELL_WIDTH)),
  // The ends of the block close first.
  headsExit: (index) => Math.round((HALF - reach(cellX(index), CELL_WIDTH)) / 160),
});

/** Centred on the block's middle and as wide as the light has run. */
const opened = moving(WIDTH, { enter: from(0, PULL, PULL + RUN, EASE.split), exit: to(0, CLOSE, CLOSED) });
/** What the bands have cleared. */
const cleared = moving(WIDTH, { enter: from(0, PULL + TRAIL + TITLE_HOLD, PULL + TRAIL + TITLE_HOLD + TRAIL_RUN, EASE.split), exit: to(0, CLOSE, CLOSED) });

const ROWS = [
  { name: 'Upper', y: 0, lag: 0, colors: { Left: teams[0]!.primary, Right: teams[1]!.primary } },
  { name: 'Lower', y: LOWER_Y, lag: ROW_LAG, colors: { Left: SPONSOR_GLASS, Right: SPONSOR_GLASS } },
] as const;
const SIDES = [
  { name: 'Left', sign: -1 },
  { name: 'Right', sign: 1 },
] as const;

/** Half a row's band. Its inner end leaves the centre when the title has been read, and it wipes away what is on it. */
const bands = ROWS.flatMap(({ name: row, y, lag, colors }) =>
  SIDES.map(({ name: side, sign }) => {
    const name = `${row} ${side}`;
    // The rows open together, so nothing shows past them, and clear one after the other.
    const clear = PULL + lag + TRAIL + TITLE_HOLD;
    const far = sign * (HALF + 2);
    return node(
      `${name} Band`,
      { opacity: moving(0, { enter: through([0, 1], [clear + TRAIL_RUN, 0]) }) },
      clip(scene, 'Glass Mask'),
      clip(scene, `${name} Rest`),
      y
        ? node(`${name} Word`, { x: -SPONSOR_TITLE_WIDTH / 2 }, sponsorTitle(scene, `${name} Sponsor`, sponsorLogo))
        : line(scene, `${name} Word`, { x: -HALF, y: 52, width: WIDTH, align: 'center', rise: [PULL + 4, PULL + 30] }, ['STARTING FIVE', { size: 60, spacing: 2 }]),
      rect(`${name} Band Light`, { x: sign < 0 ? -HALF : HALF - BAND_LIGHT, y, width: BAND_LIGHT, height: ROW }, sign < 0 ? ramp([0, 0, BAND_LIGHT, 0], [0, '33FFFFFF'], [1, '00FFFFFF']) : ramp([0, 0, BAND_LIGHT, 0], [0, '00FFFFFF'], [1, '33FFFFFF'])),
      rect(`${name} Band Fill`, { x: sign < 0 ? -HALF : 0, y, width: HALF, height: y ? ROW : LOWER_Y }, [solid(colors[side]), ramp([0, 0, 0, ROW], [0, '1AFFFFFF'], [0.5, '00FFFFFF'], [1, '33000000'])]),
      rect(`${name} Rest`, { x: moving(far, { enter: from(0, clear, clear + TRAIL_RUN, EASE.split) }), y, width: WIDTH, height: y ? ROW : LOWER_Y, originX: sign < 0 ? 1 : 0 }, null),
    );
  }),
);

/** The light on each leading edge, out with the band and back with the glass. */
const edges = SIDES.map(({ name, sign }) =>
  rect(
    `${name} Edge`,
    {
      x: moving(sign * (HALF - 2), { enter: from(0, PULL, PULL + RUN, EASE.split), exit: to(0, CLOSE, CLOSED) }),
      y: HEIGHT / 2,
      width: 4,
      height: HEIGHT,
      originX: 0.5,
      originY: 0.5,
      scaleY: moving(1, { enter: from(0, 0, PULL + 4), exit: to(0, CLOSED - 2, OUTRO - 1) }),
      opacity: moving(0, { enter: through([0, 1], [PULL + RUN - 8, 1, EASE.out], [PULL + RUN + 2, 0]), exit: through([0, 0], [CLOSE, 0, 'linear'], [CLOSE + 6, 1]) }),
    },
    solid('F2FFFFFF'),
    { tl: 2, tr: 2, br: 2, bl: 2 },
  ),
);

const [sheenFrom, end] = [PULL + TRAIL + TITLE_HOLD + 30, INTRO + TITLE_HOLD];
const OFF = HALF + SHEEN_REACH;
const sheen = node(
  'Sheen',
  { y: HEIGHT / 2, x: moving(OFF, { enter: from(-OFF, sheenFrom, end, EASE.sweep) }) },
  sheenBar('Sheen'),
);

const root = node(
  'Block',
  { x: 960, y: BASELINE - HEIGHT * SCALE, scaleX: SCALE, scaleY: SCALE, opacity: moving(1, { exit: through([0, 1], [OUTRO, 0]), hidden: 0 }) },
  edges,
  node('Heads', { x: -HALF }, busts),
  rect('Front Window', { y: -FRONT_ROOM, width: cleared, height: FRONT_ROOM + HEIGHT, originX: 0.5 }, null),
  node('Bands', {}, bands),
  node(
    'Glass',
    { opacity: moving(1, { enter: through([0, 0], [PULL, 1]), exit: through([0, 1], [CLOSED, 0]) }) },
    clip(scene, 'Glass Mask'),
    sheen,
    node('Content', { x: -HALF }, content()),
    rect('Glass Body', { x: -HALF, width: WIDTH, height: HEIGHT }, [
      solid('D10E1116'),
      ...glazePaint(HEIGHT, '40000000', '59FFFFFF'),
    ], ROUND),
  ),
  rect('Glass Mask', { width: opened, height: HEIGHT, originX: 0.5 }, null, ROUND),
);

const file = join(import.meta.dir, 'starting_five_full_width.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
