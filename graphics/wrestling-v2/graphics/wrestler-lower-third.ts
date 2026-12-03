import { PlayerId, wrestling } from '@dtv/domain';
import { defineGraphic, FALLBACK_IMAGES } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { classYearName, fullName, playerOf, rankOf, SEPARATOR, seasonStatsOf } from './shared';

export const wrestlerLowerThird = defineGraphic({
  id: 'wrestling-v2/wrestler-lower-third',
  scene: SCENES.wrestler_lower_third,
  params: z.object({ player: PlayerId, line: z.enum(['season', 'none']).meta({ labels: { season: 'Season line', none: 'No line' } }).default('season') }),
})({
  name: 'Wrestler Lower Third',
  sport: 'wrestling',
  layer: 'lower',
  demo: { player: 'drexel-wr@2026-27/brooks-devin' },
  site: 'with-scorebug',
  label: (params, context) => {
    const { player } = playerOf(context.world, params.player);
    return `${fullName(player)}${player.weightClass ? ` · ${player.weightClass}` : ''} · ${params.line}`;
  },
  bind(params, context) {
    const { player, team } = playerOf(context.world, params.player);
    const season = params.line === 'season' ? seasonStatsOf(context.world, player.id) : undefined;
    const statLine = season ? wrestling.seasonLine(season).join(SEPARATOR) : '';
    return {
      firstName: player.firstName,
      lastName: player.lastName,
      weightClass: player.weightClass ?? '',
      rank: rankOf(player),
      classYear: classYearName(player),
      statLabel: statLine ? 'Season' : '',
      statLine,
      headshot: player.headshot ?? FALLBACK_IMAGES.headshot,
      teamLogo: team.brand.logo,
      teamPrimaryColor: team.brand.primaryColor,
      teamSecondaryColor: team.brand.secondaryColor,
    };
  },
});
