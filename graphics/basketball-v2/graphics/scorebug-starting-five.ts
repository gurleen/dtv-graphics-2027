import { basketball, type Player, Side, sides as perSide, type TeamView } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { fail, glassColor, headshotOf, NO_STARTER_NUMBERS, requireGame, seasonStatsOf, StarterNumbers, startersOf, statKey } from './shared';

const { PLAYER_SEASON_STATS, positionName } = basketball;

/** What stands beside each headshot: a season average, or the player's position. */
const FIGURES = { ...PLAYER_SEASON_STATS, position: { label: 'Position' } } as const;
type Figure = keyof typeof FIGURES;

const other = (side: Side): Side => (side === 'away' ? 'home' : 'away');

function figureOf(player: Player, figure: Figure, context: BindContext) {
  if (figure === 'position') return { figure: player.position, label: positionName(player.position) };
  // A player the data has no season for shows nothing, not a false nought.
  const season = seasonStatsOf(context.world, player.id);
  const stat = PLAYER_SEASON_STATS[figure];
  return season ? { figure: stat.value(season), label: stat.label } : { figure: '', label: '' };
}

/**
 * Both teams' starting fives, one at a time: step 0 shows `first`, Next changes to the other team without closing
 * the slab, and the Next after that takes it off air. The scene knows only a first and a second team; `first` decides
 * which side leads.
 */
export const scorebugStartingFive = defineGraphic({
  id: 'basketball-v2/scorebug-starting-five',
  scene: SCENES.scorebug_starting_five,
  params: z.object({
    first: Side.default('away'),
    figure: statKey(FIGURES).default('ppg'),
    numbers: perSide(StarterNumbers).default({ away: [...NO_STARTER_NUMBERS], home: [...NO_STARTER_NUMBERS] }),
  }),
})({
  name: 'Scorebug Starting Five',
  sport: 'basketball',
  layer: 'lower',
  demo: { figure: 'position' },
  site: 'with-scorebug',
  label: (params, context) => {
    const { sides } = requireGame(context);
    return `Slider · Starting fives, ${sides[params.first].school.shortName} first`;
  },
  bind(params, context) {
    const { sides } = requireGame(context);
    const team = (side: Side) => {
      const { brand, school } = sides[side];
      const five = startersOf(context, side, params.numbers[side]);
      if (five.length === 0) fail(`${school.shortName}'s starters are not set`);
      return {
        Logo: brand.logo,
        PrimaryColor: brand.primaryColor,
        FigureColor: glassColor(brand),
        Player: five.map(({ player, team: view }: { player: Player; team: TeamView }) => ({
          headshot: headshotOf(player, view),
          jersey: player.jersey,
          name: player.lastName,
          ...figureOf(player, params.figure as Figure, context),
        })),
      };
    };
    const [one, two] = [team(params.first), team(other(params.first))];
    return {
      step: 0,
      firstLogo: one.Logo,
      firstPrimaryColor: one.PrimaryColor,
      firstFigureColor: one.FigureColor,
      firstPlayer: one.Player,
      secondLogo: two.Logo,
      secondPrimaryColor: two.PrimaryColor,
      secondFigureColor: two.FigureColor,
      secondPlayer: two.Player,
    };
  },
  steps: { count: 2, values: (step) => ({ step }), transition: 'First To Second' },
});
