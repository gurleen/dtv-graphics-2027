import { SCENES as BASKETBALL_SCENES } from '@dtv/basketball-v2';
import { wrestling } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { requireDual, requireWrestling } from './shared';

/** Basketball's Score to Break scene, bound to the dual: its score and where the dual stands. */
export const scoreToBreak = defineGraphic({
  id: 'wrestling-v2/score-to-break',
  scene: BASKETBALL_SCENES.score_to_break,
  params: z.object({ side: z.enum(['left', 'right']).default('left') }),
})({
  name: 'Score to Break',
  sport: 'wrestling',
  layer: 'bug',
  demo: { side: 'left' },
  site: 'full-frame',
  free: () => ({ side: 'left' }),
  label: (params) => `Score to break · ${params.side}`,
  bind(params, context) {
    const { sides } = requireDual(context);
    const live = requireWrestling(context);
    const dual = wrestling.dualScore(live);
    const { away, home } = sides;
    return {
      alignRight: params.side === 'right',
      awayScore: dual.away,
      homeScore: dual.home,
      status: wrestling.statusLine(live),
      awayLogo: away.brand.logo,
      homeLogo: home.brand.logo,
      awayPrimaryColor: away.brand.primaryColor,
      homePrimaryColor: home.brand.primaryColor,
      awaySecondaryColor: away.brand.secondaryColor,
      homeSecondaryColor: home.brand.secondaryColor,
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
  frozenOnAir: ['alignRight'],
  exitSignal: '_onScreen',
});
