/**
 * Generates the Out of Town card:
 *
 *   bun graphics/basketball-v2/generate_out_of_town_card.ts
 *
 * writes out_of_town_card.rml beside this file. Edit this file, not the output.
 *
 * Every other game of the conference that day, a row to a game, each side of the row its team's colour. Up to six
 * games stand in one column and more in two (out_of_town_layout.ts). Each row is drawn once at 1200 wide, and
 * `gameNX`, `gameNY` and `gameNScale` place it from the card's top centre; a scale of 0 is a row with no game. The
 * card's own size is bound too, and one rounded window the size of the card clips everything in it.
 */

import { join } from 'node:path';
import { DEFAULT_TITLE, DEMO_OUT_OF_TOWN } from './graphics/out-of-town';
import { CARD_INTRO, CARD_OUTRO, cardPlaces, MAX_GAMES, ROW, TITLE_HEIGHT } from './out_of_town_layout';
import { clockRuns, gameProperties, logoShade, type Side, type TeamProperties, teamCell, wordmark } from './out_of_town_kit';
import { createScene, EASE, from, h, moving, scaled, to } from './rml';
import { clip, line, node, rect, solid, WHITE } from './slider_kit';

const CLOCK_WIDTH = 204;
const TEAM_WIDTH = (ROW.width - CLOCK_WIDTH) / 2;
const LOGO = 1024;
const RADIUS = 24;
const FIRST = 20;
const STAGGER = 3;

const scene = createScene({
  namespace: 76,
  name: 'Out of Town Card',
  artboardY: 57800,
  generator: 'generate_out_of_town_card.ts',
  about: "The conference's other games that day, a row to each, on a card in the middle of the frame.",
  introFrames: CARD_INTRO,
  outroFrames: CARD_OUTRO,
});

const card = cardPlaces(DEMO_OUT_OF_TOWN.length);
const title = scene.string('title', DEFAULT_TITLE.toUpperCase());
const sport = scene.string('sport', "MEN'S BASKETBALL");
const width = scene.number('cardWidth', card.width);
const height = scene.number('cardHeight', card.height);
const top = scene.number('cardY', card.y);

const row = (index: number) => {
  const name = `Game ${index + 1}`;
  const game = gameProperties(scene, index);
  const at = card.rows[index] ?? { x: 0, y: 0, scale: 0 };
  const scale = scene.number(`${game.prefix}Scale`, at.scale);
  const start = FIRST + index * STAGGER;
  const shows = moving(1, { enter: from(0, start + 6, start + 24), exit: to(0, 0, 10) });
  const opens = () => moving(1, { enter: from(0, start, start + 28) });

  const team = (side: Side, { name: full, logo, color, score, opacity, record }: TeamProperties) => {
    const away = side === 'away';
    const part = `${name} ${away ? 'Away' : 'Home'}`;
    const size = 108 / LOGO;
    const settle = moving(size, { enter: from(size * 1.3, start + 4, start + 38) });
    const align = away ? ('left' as const) : ('right' as const);
    const other = away ? ('right' as const) : ('left' as const);
    const placed = (inset: number, room: number) => ({ x: away ? inset : ROW.width - inset - room, width: room });
    return {
      content: [
        h('Image', { name: `${part} Logo`, x: away ? 70 : ROW.width - 70, y: ROW.height / 2, assetId: logo, scaleX: settle, scaleY: settle }),
        logoShade(`${part} Logo`, away ? 70 : ROW.width - 70, ROW.height / 2, ROW.height),
        line(scene, `${part} Name`, { ...placed(138, 256), y: 64, align, rise: [start + 8, start + 32] }, [full, { size: 52 }]),
        node(`${part} Points`, { opacity }, line(scene, `${part} Score`, { ...placed(TEAM_WIDTH - 108, 92), y: 69, align: other, rise: [start + 10, start + 34] }, [score, { size: 68 }])),
        line(scene, `${part} Record`, { ...placed(TEAM_WIDTH - 108, 92), y: 61, align: other, rise: [start + 10, start + 34] }, [record, { size: 44, color: WHITE.faint }]),
      ],
      cell: node(
        `${part} Glass`,
        { x: ROW.width / 2, scaleX: opens() },
        teamCell(`${part} Cell`, color, { x: away ? -ROW.width / 2 : CLOCK_WIDTH / 2, width: TEAM_WIDTH, height: ROW.height }),
      ),
    };
  };
  const [away, home] = [team('away', game.away), team('home', game.home)];

  return node(
    name,
    { x: scene.number(`${game.prefix}X`, at.x), y: scene.number(`${game.prefix}Y`, at.y), scaleX: scale, scaleY: scale },
    node(
      `${name} Content`,
      { opacity: shows },
      line(scene, `${name} Clock`, { x: TEAM_WIDTH + 8, y: 61, width: CLOCK_WIDTH - 16, align: 'center' }, ...clockRuns(game, 46)),
      away.content,
      home.content,
    ),
    away.cell,
    home.cell,
  );
};

const root = node(
  'Card Place',
  { x: 960, y: top, opacity: moving(1, { hidden: 0, enter: () => [{ frame: 0, value: 1 }] }) },
  rect(
    'Seam Light',
    { width: 4, height, originX: 0.5, scaleY: moving(1, { enter: from(0, 0, 10) }), opacity: moving(0, { enter: () => [{ frame: 0, value: 1 }, { frame: 10, value: 1, ease: EASE.out }, { frame: 30, value: 0 }] }) },
    solid('E6FFFFFF'),
  ),
  node(
    'Card',
    {},
    clip(scene, 'Card Window'),
    node(
      'Title Panel',
      { opacity: moving(1, { exit: to(0, 0, 10) }) },
      node(
        'Title Left',
        { x: scaled(width, [0, 1920], [0, -960]) },
        node('Wordmark', { opacity: moving(1, { enter: from(0, 18, 34) }) }, wordmark(scene, 36, 30, TITLE_HEIGHT / 2)),
        line(scene, 'Title', { x: 162, y: 53, width: 600, align: 'left', rise: [20, 44] }, [title, { size: 52 }]),
      ),
      node('Title Right', { x: scaled(width, [0, 1920], [0, 960]) }, line(scene, 'Sport', { x: -430, y: 47, width: 400, align: 'right', rise: [20, 44] }, [sport, { size: 34, color: WHITE.faint }])),
    ),
    Array.from({ length: MAX_GAMES }, (_, index) => row(index)),
    rect('Card Glass', { width, height, originX: 0.5 }, solid('F008090C')),
    rect('Card Window', { width, height, originX: 0.5, scaleX: moving(1, { enter: from(0, 6, 38, EASE.split), exit: to(0, 6, CARD_OUTRO) }) }, null, { tl: RADIUS, tr: RADIUS, br: RADIUS, bl: RADIUS }),
  ),
);

const file = join(import.meta.dir, 'out_of_town_card.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
