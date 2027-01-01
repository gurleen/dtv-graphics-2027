import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { cardPlaces } from '../out_of_town_layout';
import { SCENES } from '../scenes.gen';
import { DEFAULT_TITLE, type GameValues, gamesOf } from './out-of-town';

/** A row has room for the whole name, so the scene has no abbreviations. */
const rowValues = ({ awayAbbreviation: _away, homeAbbreviation: _home, ...values }: GameValues) => values;

export const outOfTownCard = defineGraphic({
  id: 'basketball-v2/out-of-town-card',
  scene: SCENES.out_of_town_card,
  params: z.object({ title: z.string().min(1).default(DEFAULT_TITLE) }),
})({
  name: 'Out of Town Card',
  sport: 'basketball',
  layer: 'card',
  demo: {},
  site: 'full-frame',
  label: (params) => `${params.title} · card`,
  bind(params, context) {
    const { sport, games, values } = gamesOf(context);
    const card = cardPlaces(games.length);
    return {
      title: params.title,
      sport,
      cardWidth: card.width,
      cardHeight: card.height,
      cardY: card.y,
      game: values.map((game, index) => ({ ...rowValues(game), ...card.rows[index]! })),
    };
  },
});
