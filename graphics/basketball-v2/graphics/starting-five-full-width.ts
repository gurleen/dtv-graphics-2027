import { defineGraphic } from '@dtv/playout';
import { SCENES } from '../scenes.gen';
import { fivesLabel, FivesParams, fivesSteps, fivesValues } from './starting-fives';

/**
 * The Scorebug Starting Five slider across the full width, for when the scorebug is off air: a take clears the
 * scorebug, which it would cover. Its steps are the slider's.
 */
export const startingFiveFullWidth = defineGraphic({
  id: 'basketball-v2/starting-five-full-width',
  scene: SCENES.starting_five_full_width,
  params: FivesParams,
})({
  name: 'Starting Five Full Width',
  sport: 'basketball',
  layer: 'lower',
  clears: ['bug'],
  sponsoredWith: 'basketball-v2/starting-five',
  demo: { figure: 'position' },
  site: 'full-frame',
  label: (params, context) => `${fivesLabel(params, context)}, full width`,
  bind: fivesValues,
  steps: fivesSteps,
});
