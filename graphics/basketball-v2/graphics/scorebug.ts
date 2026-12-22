import { basketball } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { rankOf, requireBasketball, requireBasketballGame, scoreColor } from './shared';

const { bugPeriod, formatGameClock, formatShotClock, remainingAt, shotClockAt } = basketball;

export const scorebug = defineGraphic({
  id: 'basketball-v2/scorebug',
  scene: SCENES.basketball_scorebug,
  params: z.object({}),
})({
  name: 'Scorebug',
  sport: 'basketball',
  layer: 'bug',
  demo: {},
  site: 'scorebug',
  free: () => ({}),
  label: () => 'Scorebug',
  bind(_params, context) {
    const { sides, program } = requireBasketballGame(context);
    const live = requireBasketball(context);
    const shot = shotClockAt(live, context.now);
    const { away, home } = sides;
    return {
      awayAcronym: away.brand.abbreviation,
      homeAcronym: home.brand.abbreviation,
      awayRank: rankOf(away) && `#${rankOf(away)}`,
      homeRank: rankOf(home) && `#${rankOf(home)}`,
      awayScore: live.score.away,
      homeScore: live.score.home,
      awayLogo: away.brand.logo,
      homeLogo: home.brand.logo,
      awayPrimaryColor: away.brand.primaryColor,
      homePrimaryColor: home.brand.primaryColor,
      awayAccentColor: scoreColor(away.brand),
      homeAccentColor: scoreColor(home.brand),
      awayTimeouts: live.timeouts.away,
      homeTimeouts: live.timeouts.home,
      awayBonus: live.bonus.away,
      homeBonus: live.bonus.home,
      awayPossession: live.possession === 'away',
      homePossession: live.possession === 'home',
      period: bugPeriod(program, live),
      clock: formatGameClock(remainingAt(live.clock, context.now)),
      shotClock: shot === null ? '' : formatShotClock(shot),
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
});
