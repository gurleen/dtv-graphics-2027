import { type Side, wrestling } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { conferenceRecord, overallRecord, rankOf, requireDual, requireWrestling, wrestlerAt, wrestlerRecord } from './shared';

type View = 'lineup' | 'live' | 'final';

/** The card each phase of the dual shows when the cue leaves it to the dual. */
const VIEW_OF_PHASE = { pregame: 'lineup', live: 'live', final: 'final' } as const satisfies Record<wrestling.Phase, View>;

const TITLES = { lineup: 'Probable lineups', live: 'Dual scorecard', final: 'Final' } as const satisfies Record<View, string>;

export const dualScorecard = defineGraphic({
  id: 'wrestling-v2/dual-scorecard',
  scene: SCENES.dual_scorecard,
  params: z.object({
    view: z
      .enum(['auto', 'lineup', 'live', 'final'])
      .meta({ labels: { auto: 'Follow the dual', lineup: 'Probable lineups', live: 'Live', final: 'Final' } })
      .default('auto'),
  }),
})({
  name: 'Dual Scorecard',
  sport: 'wrestling',
  layer: 'card',
  clears: ['bug', 'lower'],
  demo: {},
  site: 'full-frame',
  label: (params) => `Dual scorecard${params.view === 'auto' ? '' : ` · ${params.view}`}`,
  bind(params, context) {
    const { sides } = requireDual(context);
    const live = requireWrestling(context);
    const view = params.view === 'auto' ? VIEW_OF_PHASE[live.phase] : params.view;
    const dual = wrestling.dualScore(live);
    const row = (weight: wrestling.Weight) => {
      const bout = live.bouts[weight];
      // The lineup card shows the records alone, whatever has been wrestled.
      const result = view === 'lineup' ? null : bout.result;
      const side = (key: Side) => {
        const wrestler = wrestlerAt(context, bout, key)?.player;
        const won = result?.winner === key;
        return {
          name: wrestler?.lastName ?? '',
          rank: rankOf(wrestler),
          // A finished bout shows its result by the winner; the loser's detail hides.
          detail: result ? (won ? wrestling.resultCode(result) : '') : wrestler ? wrestlerRecord(context.world, wrestler) : '',
          points: result && won ? String(wrestling.teamPoints(result)) : '',
          won,
        };
      };
      const away = side('away');
      const home = side('home');
      return {
        weight,
        awayName: away.name,
        awayRank: away.rank,
        awayDetail: away.detail,
        awayPoints: away.points,
        awayWon: away.won,
        homeName: home.name,
        homeRank: home.rank,
        homeDetail: home.detail,
        homePoints: home.points,
        homeWon: home.won,
        onMat: view === 'live' && weight === live.current && bout.result === null,
        start: weight === live.startWeight,
      };
    };
    return {
      title: TITLES[view],
      showScore: view !== 'lineup',
      awaySchool: sides.away.school.name,
      homeSchool: sides.home.school.name,
      awayMascot: sides.away.school.mascot,
      homeMascot: sides.home.school.mascot,
      awayScore: String(dual.away),
      homeScore: String(dual.home),
      awayRecord: overallRecord(sides.away),
      homeRecord: overallRecord(sides.home),
      awayConferenceRecord: conferenceRecord(sides.away),
      homeConferenceRecord: conferenceRecord(sides.home),
      awayLogo: sides.away.brand.logo,
      homeLogo: sides.home.brand.logo,
      awayPrimaryColor: sides.away.brand.primaryColor,
      homePrimaryColor: sides.home.brand.primaryColor,
      awaySecondaryColor: sides.away.brand.secondaryColor,
      homeSecondaryColor: sides.home.brand.secondaryColor,
      row: wrestling.WEIGHTS.map(row),
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
});
