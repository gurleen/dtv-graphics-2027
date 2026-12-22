import { basketball, type Player, Side, sides as perSide, type TeamView } from '@dtv/domain';
import type { BindContext } from '@dtv/playout';
import { z } from 'zod';
import { fail, glassColor, headshotOf, NO_STARTER_NUMBERS, requireGame, seasonStatsOf, StarterNumbers, startersOf, statKey } from './shared';

/** What the Scorebug Starting Five slider and the full-width Starting Five share: their params and their values. */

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

export const FivesParams = z.object({
  first: Side.default('away'),
  figure: statKey(FIGURES).default('ppg'),
  numbers: perSide(StarterNumbers).default({ away: [...NO_STARTER_NUMBERS], home: [...NO_STARTER_NUMBERS] }),
});
type FivesParams = z.output<typeof FivesParams>;

export const fivesLabel = (params: FivesParams, context: BindContext) => `Starting fives, ${requireGame(context).sides[params.first].school.shortName} first`;

/** Both teams' starters. The scenes know only a first and a second team; `first` decides which side leads. */
export function fivesValues(params: FivesParams, context: BindContext) {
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
    sponsorLogo: context.sponsor?.logoOnDark ?? null,
    firstLogo: one.Logo,
    firstPrimaryColor: one.PrimaryColor,
    firstFigureColor: one.FigureColor,
    firstPlayer: one.Player,
    secondLogo: two.Logo,
    secondPrimaryColor: two.PrimaryColor,
    secondFigureColor: two.FigureColor,
    secondPlayer: two.Player,
  };
}

export const fivesSteps = { count: 2, values: (step: number) => ({ step }), transition: 'First To Second' } as const;
