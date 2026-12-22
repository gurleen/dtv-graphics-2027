import { TeamId } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { scoreColor, teamOf } from './shared';

/** The block's left edge: on the left action-safe margin, or 600 short of the right one. */
const BLOCK_X = { left: 96, right: 1224 } as const;

/** A one-off slab. On the left it covers the scorebug, which the operator clears first: `clears` cannot follow a param. */
export const halftimeComeback = defineGraphic({
  id: 'basketball-v2/halftime-comeback',
  scene: SCENES.halftime_comeback,
  params: z.object({
    side: z.enum(['right', 'left']).default('right'),
    team: TeamId.default(TeamId.parse('drexel-mbb')),
    title: z.string().min(1).default('Biggest halftime comeback since 2018'),
    leadFigure: z.string().default('15'),
    leadResult: z.string().default('Drexel 74, UAlbany 69'),
    leadDetail: z.string().default('Saturday, December 19'),
    pastFigure: z.string().default('27'),
    pastResult: z.string().default('Drexel 85, Delaware 83 in 2018'),
    pastDetail: z.string().default('34-point rally, D-I record'),
  }),
})({
  name: 'Halftime Comeback',
  sport: 'basketball',
  layer: 'lower',
  demo: {},
  site: 'with-scorebug',
  label: (params) => `Halftime comeback · ${params.side}`,
  bind({ side, team, ...text }, context) {
    const { brand } = teamOf(context, team);
    return {
      ...text,
      blockX: BLOCK_X[side],
      teamLogo: brand.logo,
      teamPrimaryColor: brand.primaryColor,
      teamSecondaryColor: scoreColor(brand),
    };
  },
  frozenOnAir: ['blockX'],
});
