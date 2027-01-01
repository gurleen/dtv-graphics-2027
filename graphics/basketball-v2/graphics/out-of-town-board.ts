import { defineGraphic, groupPropName, type ShowContext } from '@dtv/playout';
import { z } from 'zod';
import { BOARD_BOXES, boardPlaces, BOX, featuredPlaces, MAX_GAMES } from '../out_of_town_layout';
import { SCENES } from '../scenes.gen';
import { DEFAULT_TITLE, gamesOf } from './out-of-town';

const SCENE = SCENES.out_of_town_board;
type Showing = keyof typeof SCENE.internal;

/** The games by box, and where each box stands: even, or around the featured game. */
const boxesOf = (context: ShowContext) => {
  const { sport, games, values } = gamesOf(context);
  const placed = games.map((game, index) => ({ game, values: values[index]! })).sort((a, b) => a.game.box - b.game.box);
  const places = placed[0]!.game.featured ? featuredPlaces(placed.length) : boardPlaces(placed.length);
  return { sport, boxes: placed.map((each, index) => ({ ...each, place: places[index]! })) };
};

export const outOfTownBoard = defineGraphic({
  id: 'basketball-v2/out-of-town-board',
  scene: SCENE,
  params: z.object({ title: z.string().min(1).default(DEFAULT_TITLE) }),
})({
  name: 'Out of Town Full Screen',
  sport: 'basketball',
  layer: 'card',
  clears: ['bug', 'lower'],
  demo: {},
  site: 'full-frame',
  label: (params) => `${params.title} · full screen`,
  bind(params, context) {
    const { sport, boxes } = boxesOf(context);
    return { title: params.title, sport, game: boxes.map(({ values, place }) => ({ ...values, ...place })) };
  },
  videos: {
    // A box is built 38 frames after it starts to open; its video follows.
    intro: [BOARD_BOXES.start + 38, BOARD_BOXES.start + 62],
    stagger: BOARD_BOXES.stagger,
    outro: [0, 10],
    showing: Array.from({ length: MAX_GAMES }, (_, index) => `_${groupPropName('game', index + 1, 'video')}` as Showing),
    box: { width: BOX.width, height: BOX.video + BOX.bar, video: BOX.video },
    place: Array.from({ length: MAX_GAMES }, (_, index) => {
      const name = (field: string) => groupPropName('game', index + 1, field);
      return { x: name('x'), y: name('y'), scale: name('scale') };
    }),
    tiles: (_params, context) => boxesOf(context).boxes.map(({ game, place }) => ({ key: game.id, ...place, url: game.video?.url ?? null, shown: game.video?.shown ?? false })),
  },
});
