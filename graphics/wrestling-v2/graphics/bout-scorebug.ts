import { type Side, wrestling } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { ranked, rankOf, requireDual, requireWrestling, wrestlerAt } from './shared';

const { airedLabel, airedScore, BAND_COLORS, bandOf, boutStage, bugWeight, dualScore, formatBoutClock, remainingAt, resultCode, ridingAt, ridingPointAt, ridingSecuredAt, showingAired } =
  wrestling;

/** Overtime spelled out: the line over the clock has the room the short forms (SV, TB1) are for elsewhere. */
const OVERTIME_LABELS = { sv: 'Sudden victory', tb1: 'Tiebreaker 1', tb2: 'Tiebreaker 2' } as const;

/** A finished period's bar, half lit. */
const PIP_PAST = 0.45;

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
    // Each regulation period's bar: 1 for the current one, PIP_PAST for those done, 0 for those to come.
    const period = live.period;
    const pips = stage !== 'upNext' && stage !== 'final' && typeof period === 'number' ? ([1, 2, 3] as const).map((n) => (n === period ? 1 : n < period ? PIP_PAST : 0)) : null;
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
      ridingSecured: stage === 'live' && ridingSecuredAt(live, weight, now) !== null,
      weightClass: weight,
      // In regulation the period is three bars over the clock; otherwise the line is words (UP NEXT, FINAL, SUDDEN VICTORY).
      label: stage === 'upNext' ? 'Up next' : stage === 'final' ? 'Final' : typeof live.period === 'number' ? '' : OVERTIME_LABELS[live.period],
      periodPips: pips !== null,
      period1: pips?.[0] ?? 0,
      period2: pips?.[1] ?? 0,
      period3: pips?.[2] ?? 0,
      clock: formatBoutClock(remainingAt(live.clock, now)),
      centerText: stage === 'upNext' ? `${weight} lbs` : bout.result ? resultCode(bout.result) : '',
      awayLogo: sides.away.brand.logo,
      homeLogo: sides.home.brand.logo,
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
});
