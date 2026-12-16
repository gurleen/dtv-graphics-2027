import { basketball, Side } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { floorOf, glassColor, headshotOf, requireGame, statKey } from './shared';

const { PLAYER_GAME_STATS } = basketball;

export const scorebugTeamFive = defineGraphic({
  id: 'basketball-v2/scorebug-team-five',
  scene: SCENES.scorebug_team_five,
  params: z.object({ side: Side, stat: statKey(PLAYER_GAME_STATS).default('pts') }),
})({
  name: 'Scorebug Team Five',
  sport: 'basketball',
  layer: 'lower',
  demo: { side: 'home' },
  site: 'with-scorebug',
  label: (params, context) => `Slider · ${requireGame(context).sides[params.side].school.shortName} on the floor`,
  bind(params, context) {
    const { brand } = requireGame(context).sides[params.side];
    const { label, value } = PLAYER_GAME_STATS[params.stat];
    const five = floorOf(context, params.side);
    return {
      teamLogo: brand.logo,
      teamPrimaryColor: brand.primaryColor,
      figureColor: glassColor(brand),
      figureLabel: five.some(({ line }) => line) ? label : '',
      player: five.map(({ player, team, line }) => ({
        headshot: headshotOf(player, team),
        jersey: player.jersey,
        name: player.lastName,
        figure: line ? value(line) : '',
      })),
    };
  },
});
