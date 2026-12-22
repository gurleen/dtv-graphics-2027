import { basketball } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { HALFTIME_STATS, initialedName, leaderOf, ranked, requireBasketball, requireGame, teamFigures, teamLinesTonight } from './shared';

const { formatGameClock, remainingAt, TEAM_GAME_STATS } = basketball;

/** The leader rows, in order: the figure each ranks by. */
const LEADS = [
  { label: 'Points', stat: 'pts' },
  { label: 'Rebounds', stat: 'reb' },
  { label: 'Assists', stat: 'ast' },
] as const;

const BLANK = { label: '', name: '', value: '' };

/** The team's leader in each figure tonight; a row is blank when nobody has one. */
const leaders = (lines: ReturnType<typeof teamLinesTonight>) =>
  LEADS.map(({ label, stat }) => {
    const top = leaderOf(lines, stat);
    return top ? { label, name: initialedName(top.player), value: String(top.line[stat]) } : BLANK;
  });

export const halftimeSlate = defineGraphic({
  id: 'basketball-v2/halftime-slate',
  scene: SCENES.halftime_slate,
  params: z.object({
    title: z.string().min(1).default('Halftime'),
    ticker: z.string().min(1).default("We'll be right back!"),
    window: z.enum(['closed', 'open']).meta({ labels: { closed: 'No window', open: 'Highlights window' } }).default('closed'),
  }),
})({
  name: 'Halftime Slate',
  sport: 'basketball',
  layer: 'card',
  clears: ['bug', 'lower'],
  demo: {},
  site: 'full-frame',
  label: (params) => `${params.title} slate${params.window === 'open' ? ' · highlights' : ''}`,
  bind(params, context) {
    const { sides } = requireGame(context);
    const live = requireBasketball(context);
    const { away, home } = sides;
    return {
      showWindow: params.window === 'open',
      title: params.title,
      ticker: params.ticker,
      clock: formatGameClock(remainingAt(live.clock, context.now)),
      awaySchool: ranked(away),
      homeSchool: ranked(home),
      awayMascot: away.school.mascot,
      homeMascot: home.school.mascot,
      awayScore: String(live.score.away),
      homeScore: String(live.score.home),
      awayLogo: away.brand.logo,
      homeLogo: home.brand.logo,
      awayPrimaryColor: away.brand.primaryColor,
      homePrimaryColor: home.brand.primaryColor,
      awaySecondaryColor: away.brand.secondaryColor,
      homeSecondaryColor: home.brand.secondaryColor,
      row: HALFTIME_STATS.map((key) => {
        const { awayValue, homeValue } = teamFigures(live, key);
        return { label: TEAM_GAME_STATS[key].label, awayValue, homeValue };
      }),
      awayLeader: leaders(teamLinesTonight(context.world, live, away.team.id)),
      homeLeader: leaders(teamLinesTonight(context.world, live, home.team.id)),
    };
  },
});
