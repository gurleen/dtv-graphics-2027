import { type Side, wrestling } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { ranked, rankOf, requireDual, requireWrestling, wrestlerAt } from './shared';

const { airedLabel, airedScore, BAND_COLORS, bandOf, boutStage, bugWeight, dualScore, formatBoutClock, periodLabel, remainingAt, resultCode, ridingAt, ridingPointAt, showingAired } =
  wrestling;

export const boutScorebug = defineGraphic({
  id: 'wrestling-v2/bout-scorebug',
  scene: SCENES.bout_scorebug,
  params: z.object({}),
})({
  name: 'Bout Scorebug',
  sport: 'wrestling',
  layer: 'bug',
  demo: {},
  site: 'scorebug',
  free: () => ({}),
  label: () => 'Bout scorebug',
  bind(_params, context) {
    const { sides } = requireDual(context);
    const live = requireWrestling(context);
    const { now } = context;
    const weight = bugWeight(live);
    const bout = live.bouts[weight];
    const stage = boutStage(bout);
    const score = airedScore(live, weight, now);
    const aired = stage === 'live' ? showingAired(live, now) : null;
    const riding = stage === 'live' ? ridingAt(live, weight, now) : { leader: null, ms: 0 };
    const dual = dualScore(live);
    const side = (key: Side) => {
      const wrestler = wrestlerAt(context, bout, key)?.player;
      return {
        rank: rankOf(wrestler),
        name: wrestler?.lastName ?? '',
        score: stage === 'upNext' ? '' : String(score[key]),
        call: aired?.weight === weight && aired.side === key ? (airedLabel(aired) ?? '') : '',
        stalls: stage === 'live' ? bout.stalls[key] : 0,
        dimmed: bout.result !== null && bout.result.winner !== key,
        band: BAND_COLORS[bandOf(live, key)],
      };
    };
    const away = side('away');
    const home = side('home');
    return {
      awayAcronym: ranked(sides.away, sides.away.brand.abbreviation),
      homeAcronym: ranked(sides.home, sides.home.brand.abbreviation),
      awayDualScore: dual.away,
      homeDualScore: dual.home,
      awayRank: away.rank,
      homeRank: home.rank,
      awayName: away.name,
      homeName: home.name,
      awayScore: away.score,
      homeScore: home.score,
      awayCall: away.call,
      homeCall: home.call,
      awayStalls: away.stalls,
      homeStalls: home.stalls,
      awayDimmed: away.dimmed,
      homeDimmed: home.dimmed,
      awayBandColor: away.band,
      homeBandColor: home.band,
      awayPrimaryColor: sides.away.brand.primaryColor,
      homePrimaryColor: sides.home.brand.primaryColor,
      awaySecondaryColor: sides.away.brand.secondaryColor,
      homeSecondaryColor: sides.home.brand.secondaryColor,
      awayRiding: riding.leader === 'away',
      homeRiding: riding.leader === 'home',
      ridingTime: riding.leader ? formatBoutClock(riding.ms) : '',
      ridingPoint: stage === 'live' && ridingPointAt(live, weight, now) !== null,
      label: stage === 'upNext' ? 'Up next' : `${weight} lbs · ${stage === 'final' ? 'Final' : periodLabel(live.period)}`,
      clock: formatBoutClock(remainingAt(live.clock, now)),
      centerText: stage === 'upNext' ? `${weight} lbs` : bout.result ? resultCode(bout.result) : '',
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
});
