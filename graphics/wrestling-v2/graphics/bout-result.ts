import { wrestling } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { BoutWeight, dualStrip, fail, fullName, ranked, rankOf, requireDual, requireWrestler, requireWrestling, weightOf, wrestlerAt } from './shared';

export const boutResult = defineGraphic({
  id: 'wrestling-v2/bout-result',
  scene: SCENES.bout_result,
  params: z.object({ weight: BoutWeight }),
})({
  name: 'Bout Result',
  sport: 'wrestling',
  layer: 'lower',
  demo: { weight: '157' },
  site: 'with-scorebug',
  label: (params, context) => `Bout result · ${context.live?.sport === 'wrestling' ? weightOf(context.live, params.weight) : params.weight}`,
  bind(params, context) {
    const game = requireDual(context);
    const live = requireWrestling(context);
    const weight = weightOf(live, params.weight);
    const bout = live.bouts[weight];
    const result = bout.result ?? fail(`The ${weight} bout has no confirmed result`);
    const winner = requireWrestler(context, game, weight, bout, result.winner);
    // A forfeit can have nobody on the losing side.
    const loser = wrestlerAt(context, bout, result.winner === 'away' ? 'home' : 'away');
    const { code, detail } = wrestling.resultParts(result);
    return {
      firstName: winner.player.firstName,
      lastName: winner.player.lastName,
      resultType: code,
      resultDetail: detail,
      teamPoints: `+${wrestling.teamPoints(result)}`,
      loserRank: rankOf(loser?.player),
      loserName: loser ? fullName(loser.player) : '',
      loserSchool: loser ? ranked(loser.team, loser.team.school.name) : '',
      ...dualStrip(game, wrestling.dualScoreAround(live, weight, 'after')),
      teamLogo: winner.team.brand.logo,
      teamPrimaryColor: winner.team.brand.primaryColor,
      teamSecondaryColor: winner.team.brand.secondaryColor,
    };
  },
});
