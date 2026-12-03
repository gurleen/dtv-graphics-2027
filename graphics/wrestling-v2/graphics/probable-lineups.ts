import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { scorecardValues } from './dual-scorecard';

export const probableLineups = defineGraphic({
  id: 'wrestling-v2/probable-lineups',
  scene: SCENES.dual_scorecard,
  params: z.object({}),
})({
  name: 'Probable Lineups',
  sport: 'wrestling',
  layer: 'card',
  clears: ['bug', 'lower'],
  demo: {},
  site: 'full-frame',
  label: () => 'Probable lineups',
  bind: (_params, context) => scorecardValues('lineup', context),
});
