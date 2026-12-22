import { defineGraphic } from '@dtv/playout';
import { SCENES } from '../scenes.gen';
import { fivesLabel, FivesParams, fivesSteps, fivesValues } from './starting-fives';

/**
 * Both teams' starting fives, one at a time: step 0 shows `first`, Next changes to the other team without closing
 * the slab, and the Next after that takes it off air.
 */
export const scorebugStartingFive = defineGraphic({
  id: 'basketball-v2/scorebug-starting-five',
  scene: SCENES.scorebug_starting_five,
  params: FivesParams,
})({
  name: 'Scorebug Starting Five',
  sport: 'basketball',
  layer: 'lower',
  sponsoredWith: 'basketball-v2/starting-five',
  demo: { figure: 'position' },
  site: 'with-scorebug',
  label: (params, context) => `Slider · ${fivesLabel(params, context)}`,
  bind: fivesValues,
  steps: fivesSteps,
});
