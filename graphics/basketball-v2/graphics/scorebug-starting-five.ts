import { basketball, Side } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { fail, glassColor, headshotOf, NO_STARTER_NUMBERS, requireGame, seasonStatsOf, StarterNumbers, startersOf, statKey } from './shared';

const { PLAYER_SEASON_STATS, positionName } = basketball;

/** What stands beside each headshot: a season average, or the player's position. */
const FIGURES = { ...PLAYER_SEASON_STATS, position: { label: 'Position' } } as const;
type Figure = keyof typeof FIGURES;

export const scorebugStartingFive = defineGraphic({
  id: 'basketball-v2/scorebug-starting-five',
  scene: SCENES.scorebug_starting_five,
  params: z.object({
    side: Side,
    figure: statKey(FIGURES).default('ppg'),
    numbers: StarterNumbers.default([...NO_STARTER_NUMBERS]),
  }),
})({
  name: 'Scorebug Starting Five',
  sport: 'basketball',
  layer: 'lower',
  demo: { side: 'home', figure: 'position' },
  site: 'with-scorebug',
  label: (params, context) => `Slider · ${requireGame(context).sides[params.side].school.shortName} starting five`,
  bind(params, context) {
    const { brand, school } = requireGame(context).sides[params.side];
    const five = startersOf(context, params.side, params.numbers);
    if (five.length === 0) fail(`${school.shortName}'s starters are not set`);
    const figure = params.figure as Figure;
    return {
      teamLogo: brand.logo,
      teamPrimaryColor: brand.primaryColor,
      figureColor: glassColor(brand),
      player: five.map(({ player, team }) => {
        const shown = (() => {
          if (figure === 'position') return { figure: player.position, label: positionName(player.position) };
          // A player the data has no season for shows nothing, not a false nought.
          const season = seasonStatsOf(context.world, player.id);
          const stat = PLAYER_SEASON_STATS[figure];
          return season ? { figure: stat.value(season), label: stat.label } : { figure: '', label: '' };
        })();
        return { headshot: headshotOf(player, team), jersey: player.jersey, name: player.lastName, ...shown };
      }),
    };
  },
});
