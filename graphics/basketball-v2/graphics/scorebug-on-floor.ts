import { basketball, type Side } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { brandValues, floorOf, requireGame, scoreColor } from './shared';

const { inFoulTrouble, positionName } = basketball;

export const scorebugOnFloor = defineGraphic({
  id: 'basketball-v2/scorebug-on-floor',
  scene: SCENES.scorebug_on_floor,
  params: z.object({}),
})({
  name: 'Scorebug On the Floor',
  sport: 'basketball',
  layer: 'lower',
  demo: {},
  site: 'with-scorebug',
  label: () => 'Slider · On the floor',
  bind(_params, context) {
    const five = (side: Side) =>
      floorOf(context, side).map(({ player, line }) => ({
        jersey: player.jersey,
        name: player.lastName,
        line: line ? `${line.pts} PTS` : positionName(player.position),
        fouls: line ? `${line.pf} PF` : '',
        foulTrouble: line !== undefined && inFoulTrouble(line),
      }));
    const game = requireGame(context);
    return { ...brandValues(game), awayJerseyColor: scoreColor(game.sides.away.brand), homeJerseyColor: scoreColor(game.sides.home.brand), awayPlayer: five('away'), homePlayer: five('home') };
  },
});
