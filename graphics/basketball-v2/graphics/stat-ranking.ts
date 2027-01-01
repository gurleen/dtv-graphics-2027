import { TeamId } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { scoreColor, teamOf } from './shared';

/** The block's left edge: on the left action-safe margin, or 600 short of the right one. */
const BLOCK_X = { left: 96, right: 1224 } as const;

/** Text, because the generic form edits no numbers. */
const percentage = z.string().regex(/^(100(\.0)?|\d{1,2}(\.\d)?)$/, 'A percentage from 0 to 100, such as 71.4');

/** A one-off slab. On the left it covers the scorebug, which the operator clears first: `clears` cannot follow a param. */
export const statRanking = defineGraphic({
  id: 'basketball-v2/stat-ranking',
  scene: SCENES.stat_ranking,
  params: z.object({
    side: z.enum(['right', 'left']).default('right'),
    title: z.string().min(1).default('Assisted shot rate'),
    subtitle: z.string().default('Share of made shots that were assisted'),
    source: z.string().default('Her Hoop Stats, through Dec. 31'),
    team1: TeamId.default(TeamId.parse('drexel-wbb')),
    headline1: z.string().default('4th in the nation'),
    detail1: z.string().default('1st in CAA'),
    percent1: percentage.default('71.4'),
    team2: TeamId.default(TeamId.parse('william-mary-wbb')),
    headline2: z.string().default('William & Mary'),
    detail2: z.string().default('70th in nation, 2nd in CAA'),
    percent2: percentage.default('60.8'),
    team3: TeamId.default(TeamId.parse('elon-wbb')),
    headline3: z.string().default('Elon'),
    detail3: z.string().default('270th in nation, 8th in CAA'),
    percent3: percentage.default('51.3'),
  }),
})({
  name: 'Stat Ranking',
  sport: 'basketball',
  layer: 'lower',
  demo: {},
  site: 'with-scorebug',
  label: (params) => `${params.title} · ${params.side}`,
  bind(params, context) {
    const row = (team: TeamId, headline: string, detail: string, percent: string) => {
      const { brand } = teamOf(context, team);
      return { logo: brand.logo, color: brand.primaryColor, headline, detail, figure: `${percent}%`, value: Number(percent) };
    };
    return {
      title: params.title,
      subtitle: params.subtitle,
      source: params.source,
      blockX: BLOCK_X[params.side],
      leadColor: scoreColor(teamOf(context, params.team1).brand),
      row: [
        row(params.team1, params.headline1, params.detail1, params.percent1),
        row(params.team2, params.headline2, params.detail2, params.percent2),
        row(params.team3, params.headline3, params.detail3, params.percent3),
      ],
    };
  },
  frozenOnAir: ['blockX'],
});
