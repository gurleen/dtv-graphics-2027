import { type Side, wrestling } from '@dtv/domain';
import { type BindContext, defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { conferenceRecord, overallRecord, ranked, rankOf, requireDual, requireWrestling, wrestlerAt, wrestlerRecord } from './shared';

type View = 'lineup' | 'live' | 'final';

const TITLES = { lineup: 'Probable lineups', live: 'Dual scorecard', final: 'Final' } as const satisfies Record<View, string>;

/**
 * The card's values for one view. Probable Lineups and the Dual Scorecard are separate graphics
 * on this one scene, because a sponsor presents a graphic and each has its own.
 */
export function scorecardValues(view: View, context: BindContext) {
  const { sides } = requireDual(context);
  const live = requireWrestling(context);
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
    awaySchool: ranked(sides.away, sides.away.school.name),
    homeSchool: ranked(sides.home, sides.home.school.name),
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
    ...sponsorValues(context),
  };
}

/** A wordmark for dark glass sits on the strip itself; a full-colour logo needs the white chip under it. */
function sponsorValues({ sponsor }: BindContext) {
  const onDark = sponsor?.logoOnDark ?? null;
  const onLight = sponsor?.logoOnLight ?? null;
  return { sponsorLogo: onDark ?? onLight, showSponsor: (onDark ?? onLight) !== null, sponsorChip: onDark === null && onLight !== null };
}

export const dualScorecard = defineGraphic({
  id: 'wrestling-v2/dual-scorecard',
  scene: SCENES.dual_scorecard,
  params: z.object({
    view: z
      .enum(['auto', 'live', 'final'])
      .meta({ labels: { auto: 'Follow the dual', live: 'Live', final: 'Final' } })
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
    const phase = requireWrestling(context).phase;
    return scorecardValues(params.view === 'auto' ? (phase === 'final' ? 'final' : 'live') : params.view, context);
  },
});
