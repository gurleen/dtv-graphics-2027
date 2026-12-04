import type { Player, Side } from '@dtv/domain';
import { type BindContext, defineGraphic, FALLBACK_IMAGES } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { BoutWeight, ranked, requireDual, requireWrestler, requireWrestling, seasonStatsOf, sponsorValues, weightOf } from './shared';

/** What a row shows when the data has nothing for it. */
const NONE = '-';

/** `JR`, `RS SO`; the tape has a cell, not a line, so the class year is short. */
const classShort = (player: Player) => (player.classYear ? `${player.redshirt ? 'RS ' : ''}${player.classYear}` : NONE);

/**
 * One bout's two wrestlers side by side. Tale of the Tape and Featured Bout are separate graphics on this one scene,
 * because a sponsor presents a graphic and Featured Bout has its own.
 */
function tapeValues(title: string, weightParam: z.output<typeof BoutWeight>, context: BindContext) {
  const game = requireDual(context);
  const live = requireWrestling(context);
  const weight = weightOf(live, weightParam);
  const bout = live.bouts[weight];
  const side = (key: Side) => {
    const { player, team } = requireWrestler(context, game, weight, bout, key);
    const season = seasonStatsOf(context.world, player.id);
    const stat = (value: number | undefined) => (season ? String(value) : NONE);
    return {
      firstName: player.firstName,
      lastName: player.lastName,
      detail: ranked(team, team.school.name),
      record: season ? `${season.wins}-${season.losses}` : NONE,
      rank: player.rank ? `#${player.rank}` : 'NR',
      classYear: classShort(player),
      falls: stat(season?.falls),
      techFalls: stat(season?.techFalls),
      majors: stat(season?.majors),
      headshot: player.headshot ?? FALLBACK_IMAGES.headshot,
      logo: team.brand.logo,
      primaryColor: team.brand.primaryColor,
      secondaryColor: team.brand.secondaryColor,
    };
  };
  const away = side('away');
  const home = side('home');
  const sponsor = sponsorValues(context);
  return {
    title,
    weightClass: weight,
    // With no sponsor the foot strip names the dual.
    footer: `${ranked(game.sides.away, game.sides.away.school.name)} at ${ranked(game.sides.home, game.sides.home.school.name)}`,
    ...sponsor,
    showFooter: !sponsor.showSponsor,
    awayFirstName: away.firstName,
    awayLastName: away.lastName,
    awayDetail: away.detail,
    awayRecord: away.record,
    awayRank: away.rank,
    awayClassYear: away.classYear,
    awayFalls: away.falls,
    awayTechFalls: away.techFalls,
    awayMajors: away.majors,
    awayHeadshot: away.headshot,
    awayLogo: away.logo,
    awayPrimaryColor: away.primaryColor,
    awaySecondaryColor: away.secondaryColor,
    homeFirstName: home.firstName,
    homeLastName: home.lastName,
    homeDetail: home.detail,
    homeRecord: home.record,
    homeRank: home.rank,
    homeClassYear: home.classYear,
    homeFalls: home.falls,
    homeTechFalls: home.techFalls,
    homeMajors: home.majors,
    homeHeadshot: home.headshot,
    homeLogo: home.logo,
    homePrimaryColor: home.primaryColor,
    homeSecondaryColor: home.secondaryColor,
  };
}

const params = z.object({ weight: BoutWeight });

export const taleOfTheTape = defineGraphic({
  id: 'wrestling-v2/tale-of-the-tape',
  scene: SCENES.tale_of_the_tape,
  params,
})({
  name: 'Tale of the Tape',
  sport: 'wrestling',
  layer: 'card',
  clears: ['bug', 'lower'],
  demo: { weight: '157' },
  site: 'full-frame',
  label: (params) => `Tale of the tape · ${params.weight === 'current' ? 'on the mat' : params.weight}`,
  bind: (params, context) => tapeValues('Tale of the tape', params.weight, context),
});

export const featuredBout = defineGraphic({
  id: 'wrestling-v2/featured-bout',
  scene: SCENES.tale_of_the_tape,
  params,
})({
  name: 'Featured Bout',
  sport: 'wrestling',
  layer: 'card',
  clears: ['bug', 'lower'],
  demo: { weight: '157' },
  site: 'full-frame',
  label: (params) => `Featured bout · ${params.weight === 'current' ? 'on the mat' : params.weight}`,
  bind: (params, context) => tapeValues('Featured bout', params.weight, context),
});
