/**
 * Generates the full-screen Out of Town scoreboard:
 *
 *   bun graphics/basketball-v2/generate_out_of_town_board.ts
 *
 * writes out_of_town_board.rml beside this file. Edit this file, not the output.
 *
 * Every other game of the conference that day, a box to a game: 16:9 video over a score bar. The renderer lays the
 * video over the box; this scene draws what the box shows without it, both teams' colours, logos and scores. Each
 * box is drawn once at 800 wide, and `gameNX`, `gameNY` and `gameNScale` place it (out_of_town_layout.ts). A scale
 * of 0 is a box with no game.
 *
 * `_gameNVideo` follows the video, 0 without it and 1 with it. The bar changes over as it moves: the full names give
 * way to the logos, abbreviations and scores the video has covered.
 */

import { join } from 'node:path';
import { DEFAULT_TITLE, DEMO_OUT_OF_TOWN } from './graphics/out-of-town';
import { BOARD_BOXES, BOARD_INTRO, BOARD_OUTRO, boardPlaces, BOX, MAX_GAMES } from './out_of_town_layout';
import { clockRuns, gameProperties, logoShade, type Side, type TeamProperties, teamCell, wordmark } from './out_of_town_kit';
import { createScene, EASE, from, h, moving, scaled, to } from './rml';
import { line, node, ramp, rect, solid, WHITE } from './slider_kit';

const HALF = BOX.width / 2;
const HEIGHT = BOX.video + BOX.bar;
const CLOCK_WIDTH = 164;
const TEAM_WIDTH = (BOX.width - CLOCK_WIDTH) / 2;
const LOGO = 1024;

const scene = createScene({
  namespace: 76,
  name: 'Out of Town Board',
  artboardY: 57800,
  generator: 'generate_out_of_town_board.ts',
  about: "The conference's other games that day, a box of video and a score bar to each.",
  introFrames: BOARD_INTRO,
  outroFrames: BOARD_OUTRO,
});

const title = scene.string('title', DEFAULT_TITLE.toUpperCase());
const sport = scene.string('sport', "MEN'S BASKETBALL");
const places = boardPlaces(DEMO_OUT_OF_TOWN.length);
const fades = (start: number, end: number) => moving(1, { enter: from(0, start, end), exit: to(0, 0, 10) });

const box = (index: number) => {
  const number = index + 1;
  const name = `Game ${number}`;
  const game = gameProperties(scene, index);
  const at = places[index] ?? { x: 0, y: 0, scale: 0 };
  const x = scene.number(`${game.prefix}X`, at.x);
  const y = scene.number(`${game.prefix}Y`, at.y);
  const scale = scene.number(`${game.prefix}Scale`, at.scale);
  const video = scene.number(`_${game.prefix}Video`, 0);
  const start = BOARD_BOXES.start + index * BOARD_BOXES.stagger;
  /** Out from the middle of the box, and back to it. */
  const opens = (delay: number) => moving(1, { enter: from(0, start + delay, start + delay + 26), exit: to(0, 6, 20) });
  const without = scaled(video, [0, 0.5], [1, 0]);
  const covered = scaled(video, [0.5, 1], [0, 1]);

  const team = (side: Side, { name: full, logo, color, score, opacity, record }: TeamProperties) => {
    const away = side === 'away';
    const part = `${name} ${away ? 'Away' : 'Home'}`;
    const abbreviation = scene.string(`${game.prefix}${away ? 'Away' : 'Home'}Abbreviation`, game.shows[`${side}Abbreviation`].toUpperCase());
    const middle = away ? HALF / 2 : HALF + HALF / 2;
    const big = 300 / LOGO;
    const small = 84 / LOGO;
    const settle = moving(big, { enter: from(big * 1.25, start + 8, start + 44) });
    const align = away ? ('left' as const) : ('right' as const);
    const bar = (inset: number, width: number) => (away ? inset : BOX.width - inset - width);
    return {
      content: [
        node(
          `${part} Body`,
          { opacity: fades(start + 8, start + 24) },
          h('Image', { name: `${part} Logo`, x: middle, y: 150, assetId: logo, scaleX: settle, scaleY: settle }),
          logoShade(`${part} Logo`, middle, 150, 380),
          node(`${part} Score`, { opacity }, line(scene, `${part} Score Text`, { x: middle - 180, y: 412, width: 360, align: 'center', rise: [start + 14, start + 36] }, [score, { size: 168 }])),
          line(scene, `${part} Record`, { x: middle - 180, y: 376, width: 360, align: 'center', rise: [start + 14, start + 36] }, [record, { size: 76, color: WHITE.faint }]),
        ),
        node(
          `${part} Bar`,
          { opacity: fades(start + 12, start + 30) },
          node(`${part} Full`, { opacity: without }, line(scene, `${part} Full Name`, { x: bar(24, TEAM_WIDTH - 40), y: BOX.video + 55, width: TEAM_WIDTH - 40, align }, [full, { size: 48 }])),
          node(
            `${part} Short`,
            { opacity: covered },
            h('Image', { name: `${part} Bar Logo`, x: away ? 54 : BOX.width - 54, y: BOX.video + BOX.bar / 2, assetId: logo, scaleX: small, scaleY: small }),
            line(scene, `${part} Abbreviation`, { x: bar(104, 110), y: BOX.video + 55, width: 110, align }, [abbreviation, { size: 48 }]),
            node(`${part} Bar Points`, { opacity }, line(scene, `${part} Bar Score`, { x: bar(TEAM_WIDTH - 108, 92), y: BOX.video + 60, width: 92, align: away ? 'right' : 'left' }, [score, { size: 62 }])),
            line(scene, `${part} Bar Record`, { x: bar(TEAM_WIDTH - 108, 92), y: BOX.video + 52, width: 92, align: away ? 'right' : 'left' }, [record, { size: 38, color: WHITE.faint }]),
          ),
        ),
      ],
      glass: node(
        `${part} Glass`,
        { x: HALF, scaleX: opens(0) },
        teamCell(`${part} Half`, color, { x: away ? -HALF : 0, width: HALF, height: BOX.video }),
        teamCell(`${part} Cell`, color, { x: away ? -HALF : CLOCK_WIDTH / 2, y: BOX.video, width: TEAM_WIDTH, height: BOX.bar }),
      ),
    };
  };
  const [away, home] = [team('away', game.away), team('home', game.home)];

  return node(
    name,
    { x, y, scaleX: scale, scaleY: scale },
    rect(
      `${name} Light`,
      { x: HALF, y: HEIGHT / 2, width: 4, height: HEIGHT, originX: 0.5, originY: 0.5, scaleY: moving(1, { enter: from(0, start - 8, start + 2), exit: to(1, 0, 1) }), opacity: moving(0, { enter: () => [{ frame: 0, value: 0 }, { frame: start - 8, value: 1 }, { frame: start + 12, value: 1, ease: EASE.out }, { frame: start + 30, value: 0 }] }) },
      solid('E6FFFFFF'),
    ),
    node(
      `${name} Clock`,
      { opacity: fades(start + 12, start + 30) },
      line(scene, `${name} Clock Text`, { x: HALF - CLOCK_WIDTH / 2 + 8, y: BOX.video + 52, width: CLOCK_WIDTH - 16, align: 'center' }, ...clockRuns(game, 40)),
    ),
    away.content,
    home.content,
    rect(`${name} Clock Cell`, { x: HALF, y: BOX.video, width: CLOCK_WIDTH, height: BOX.bar, originX: 0.5, scaleX: opens(0) }, solid('FF0E1116')),
    away.glass,
    home.glass,
  );
};

/** Two halves of the background open from the middle of the frame. */
const ground = (side: 'Left' | 'Right') =>
  rect(
    `Ground ${side}`,
    { x: 960, width: 960, height: 1080, originX: side === 'Left' ? 1 : 0, scaleX: moving(1, { enter: from(0, 0, 24, EASE.split), exit: to(0, 12, BOARD_OUTRO) }) },
    ramp([0, 0, 0, 1080], [0, 'FF0B2A4A'], [0.5, 'FF071627'], [1, 'FF04090F']),
  );

const root = node(
  'Board',
  { opacity: moving(1, { hidden: 0, enter: () => [{ frame: 0, value: 1 }] }) },
  node(
    'Header',
    { opacity: moving(1, { exit: to(0, 0, 10) }) },
    node('Wordmark', { opacity: moving(1, { enter: from(0, 16, 32) }), x: moving(0, { enter: from(-24, 16, 44) }) }, wordmark(scene, 40, 48, 58)),
    line(scene, 'Title', { x: 192, y: 79, width: 1000, align: 'left', rise: [20, 46] }, [title, { size: 60 }]),
    line(scene, 'Sport', { x: 1372, y: 72, width: 500, align: 'right', rise: [20, 46] }, [sport, { size: 36, color: WHITE.faint }]),
  ),
  Array.from({ length: MAX_GAMES }, (_, index) => box(index)),
  ground('Left'),
  ground('Right'),
);

const file = join(import.meta.dir, 'out_of_town_board.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
