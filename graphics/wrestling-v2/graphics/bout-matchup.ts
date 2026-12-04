import { type Side, wrestling } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { BoutWeight, classYearName, dualScores, ranked, rankOf, requireDual, requireWrestler, requireWrestling, SEPARATOR, weightOf, wrestlerRecord } from './shared';

export const boutMatchup = defineGraphic({
  id: 'wrestling-v2/bout-matchup',
  scene: SCENES.bout_matchup,
  params: z.object({ weight: BoutWeight, title: z.string().default('Up next') }),
})({
  name: 'Bout Matchup',
  sport: 'wrestling',
  layer: 'lower',
  // It spans the action-safe width on the bug's baseline, so it covers the bout scorebug.
  clears: ['bug'],
  demo: { weight: '157' },
  site: 'full-frame',
  label: (params, context) => `Bout matchup · ${context.live?.sport === 'wrestling' ? weightOf(context.live, params.weight) : params.weight}`,
  bind(params, context) {
    const game = requireDual(context);
    const live = requireWrestling(context);
    const weight = weightOf(live, params.weight);
    const bout = live.bouts[weight];
    const side = (key: Side) => {
      const { player, team } = requireWrestler(context, game, weight, bout, key);
      // The detail reads outward from the weight cell: class year then school on the left, the reverse on the right.
      const detail = [classYearName(player), ranked(team, team.school.name)].filter(Boolean);
      return {
        firstName: player.firstName,
        lastName: player.lastName,
        rank: rankOf(player),
        record: wrestlerRecord(context.world, player),
        detail: (key === 'away' ? detail : detail.reverse()).join(SEPARATOR),
        headshot: player.headshot,
        logo: team.brand.logo,
        primaryColor: team.brand.primaryColor,
        secondaryColor: team.brand.secondaryColor,
      };
    };
    const away = side('away');
    const home = side('home');
    return {
      title: params.title,
      weightClass: weight,
      // The strip names each school in full (#14 Rutgers): the matchup has the room the others give to an acronym.
      ...dualScores(game, wrestling.dualScoreAround(live, weight, 'before')),
      awaySchool: ranked(game.sides.away, game.sides.away.school.name),
      homeSchool: ranked(game.sides.home, game.sides.home.school.name),
      awayFirstName: away.firstName,
      awayLastName: away.lastName,
      awayRank: away.rank,
      awayRecord: away.record,
      awayDetail: away.detail,
      awayHeadshot: away.headshot,
      awayLogo: away.logo,
      awaySecondaryColor: away.secondaryColor,
      homeFirstName: home.firstName,
      homeLastName: home.lastName,
      homeRank: home.rank,
      homeRecord: home.record,
      homeDetail: home.detail,
      homeHeadshot: home.headshot,
      homeLogo: home.logo,
      homeSecondaryColor: home.secondaryColor,
      sponsorLogo: context.sponsor?.logoOnDark ?? null,
    };
  },
});
