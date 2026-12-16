import { basketball, SIDES } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { teamStatsWidth } from '../slider_fit';
import { brandValues, compared, fail, figureColors, HALFTIME_STATS, leaderOf, requireBasketball, requireBasketballGame, statKey, teamFigures, teamLinesTonight } from './shared';

const { aheadOn, periodLabel, PLAYER_GAME_STATS, pointsByPeriod, StatLine, TEAM_GAME_STATS } = basketball;

const COLUMNS = 6;

const Comparison = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('stats'), stats: z.array(statKey(TEAM_GAME_STATS)).min(1).max(COLUMNS).default([...HALFTIME_STATS]) }),
  /** Each team's points in every period so far. */
  z.object({ kind: z.literal('periods') }),
  /** Each team's best tonight in every stat. */
  z.object({ kind: z.literal('leaders'), stats: z.array(statKey(PLAYER_GAME_STATS)).min(1).max(COLUMNS).default(['pts', 'reb', 'ast']) }),
]);
type Comparison = z.output<typeof Comparison>;

function columnsOf(comparison: Comparison, context: BindContext): ReturnType<typeof compared>[] {
  const live = requireBasketball(context);
  const { program, sides } = requireBasketballGame(context);
  switch (comparison.kind) {
    case 'stats': {
      if (SIDES.every((side) => Object.values(live.team[side]).every((count) => count === 0))) fail('The game has no team stats yet');
      return comparison.stats.map((key) => {
        const ahead = aheadOn(live, key);
        return { label: TEAM_GAME_STATS[key].name, ...teamFigures(live, key, 0), awayLeads: ahead === 'away', homeLeads: ahead === 'home' };
      });
    }
    case 'periods': {
      if (live.shots.length === 0) fail('The game has no play by play yet');
      const { away, home } = pointsByPeriod(live);
      return away.map((points, index) => compared(periodLabel(program, index + 1), { away: points, home: home[index]! })).slice(-COLUMNS);
    }
    case 'leaders': {
      const [awayLines, homeLines] = [teamLinesTonight(context.world, live, sides.away.team.id), teamLinesTonight(context.world, live, sides.home.team.id)];
      if (awayLines.length + homeLines.length === 0) fail('The game has no box score yet');
      return comparison.stats.map((key) => {
        const { name, value, rank } = PLAYER_GAME_STATS[key];
        const [away, home] = [leaderOf(awayLines, key), leaderOf(homeLines, key)];
        const [awayLine, homeLine] = [away?.line ?? StatLine.parse({}), home?.line ?? StatLine.parse({})];
        return {
          label: name,
          awayValue: value(awayLine),
          awayDetail: away?.player.lastName ?? '',
          homeValue: value(homeLine),
          homeDetail: home?.player.lastName ?? '',
          awayLeads: rank(awayLine) > rank(homeLine),
          homeLeads: rank(awayLine) < rank(homeLine),
        };
      });
    }
  }
}

const LABELS = { stats: 'Team stats', periods: 'Scoring by period', leaders: 'Leaders' } as const satisfies Record<Comparison['kind'], string>;

export const scorebugTeamStats = defineGraphic({
  id: 'basketball-v2/scorebug-team-stats',
  scene: SCENES.scorebug_team_stats,
  params: Comparison,
})({
  name: 'Scorebug Team Stats',
  sport: 'basketball',
  layer: 'lower',
  demo: { kind: 'stats' },
  site: 'with-scorebug',
  label: (params) => `Slider · ${LABELS[params.kind]}`,
  bind(params, context) {
    const game = requireBasketballGame(context);
    const { away, home } = game.sides;
    const stat = columnsOf(params, context).map((each) => ({ ...each, ...figureColors(each, away.brand, home.brand) }));
    return { ...brandValues(game), slabWidth: teamStatsWidth(stat.length), stat };
  },
});
