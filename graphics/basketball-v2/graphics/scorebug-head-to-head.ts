import { basketball, PlayerId } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { fail, fullName, headshotOf, lineTonight, playerOf, requireBasketball, seasonStatsOf, statKey } from './shared';

const { PLAYER_GAME_STATS, PLAYER_SEASON_STATS, positionName } = basketball;

const FIGURES = 4;

const Line = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('game'), stats: z.array(statKey(PLAYER_GAME_STATS)).length(FIGURES).default(['pts', 'reb', 'ast', 'threes']) }),
  z.object({ kind: z.literal('season'), stats: z.array(statKey(PLAYER_SEASON_STATS)).length(FIGURES).default(['ppg', 'rpg', 'apg', 'fgPct']) }),
]);
type Line = z.output<typeof Line>;

interface Figure {
  readonly label: string;
  readonly value: string;
  readonly rank: number;
}

function figuresOf(id: PlayerId, line: Line, context: BindContext): Figure[] {
  if (line.kind === 'game') {
    const tonight = lineTonight(requireBasketball(context), id) ?? fail('The game has no box score yet');
    return line.stats.map((key) => ({ label: PLAYER_GAME_STATS[key].name, value: PLAYER_GAME_STATS[key].value(tonight), rank: PLAYER_GAME_STATS[key].rank(tonight) }));
  }
  const season = seasonStatsOf(context.world, id) ?? fail(`${fullName(playerOf(context.world, id).player)} has no season stats`);
  return line.stats.map((key) => ({ label: PLAYER_SEASON_STATS[key].label, value: PLAYER_SEASON_STATS[key].value(season), rank: PLAYER_SEASON_STATS[key].rank(season) }));
}

export const scorebugHeadToHead = defineGraphic({
  id: 'basketball-v2/scorebug-head-to-head',
  scene: SCENES.scorebug_head_to_head,
  params: z.object({ away: PlayerId, home: PlayerId, line: Line.default({ kind: 'game', stats: ['pts', 'reb', 'ast', 'threes'] }) }),
})({
  name: 'Scorebug Head to Head',
  sport: 'basketball',
  layer: 'lower',
  demo: { away: 'saint-josephs-mbb@2026-27/carey', home: 'drexel-mbb@2026-27/reed-josh' },
  site: 'with-scorebug',
  label: (params, context) => `Slider · ${playerOf(context.world, params.away).player.lastName} vs ${playerOf(context.world, params.home).player.lastName}`,
  bind(params, context) {
    const [away, home] = [playerOf(context.world, params.away), playerOf(context.world, params.home)];
    const [awayFigures, homeFigures] = [figuresOf(params.away, params.line, context), figuresOf(params.home, params.line, context)];
    return {
      awayLogo: away.team.brand.logo,
      homeLogo: home.team.brand.logo,
      awayPrimaryColor: away.team.brand.primaryColor,
      homePrimaryColor: home.team.brand.primaryColor,
      awaySecondaryColor: away.team.brand.secondaryColor,
      homeSecondaryColor: home.team.brand.secondaryColor,
      awayHeadshot: headshotOf(away.player, away.team),
      homeHeadshot: headshotOf(home.player, home.team),
      awayJersey: away.player.jersey,
      homeJersey: home.player.jersey,
      awayDetail: positionName(away.player.position),
      homeDetail: positionName(home.player.position),
      awayLastName: away.player.lastName,
      homeLastName: home.player.lastName,
      stat: awayFigures.map((figure, index) => {
        const other = homeFigures[index]!;
        return { label: figure.label, awayValue: figure.value, homeValue: other.value, awayLeads: figure.rank > other.rank, homeLeads: figure.rank < other.rank };
      }),
    };
  },
});
