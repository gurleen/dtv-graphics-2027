import { basketball } from '@dtv/domain';
import { defineGraphic } from '@dtv/playout';
import { z } from 'zod';
import { SCENES } from '../scenes.gen';
import { brandValues, compared, fail, figureColors, requireBasketball, requireBasketballGame } from './shared';

const { formatSpan, gameFlow } = basketball;

/** The points on the scene's chart. */
const MOMENTS = 61;
/** The periods it can mark after the first. */
const MARKS = 5;
/** The smallest lead that reaches the edge of the chart, so a close game looks close. */
const MIN_REACH = 10;

const thousandths = (share: number) => Math.round(share * 1000) / 1000;

export const scorebugGameFlow = defineGraphic({
  id: 'basketball-v2/scorebug-game-flow',
  scene: SCENES.scorebug_game_flow,
  params: z.object({}),
})({
  name: 'Scorebug Game Flow',
  sport: 'basketball',
  layer: 'lower',
  demo: {},
  site: 'with-scorebug',
  label: () => 'Slider · Game flow',
  bind(_params, context) {
    const game = requireBasketballGame(context);
    const flow = gameFlow(game.program, requireBasketball(context), context.now, MOMENTS) ?? fail('The game has no play by play yet');
    const reach = Math.max(MIN_REACH, flow.largestLead.away, flow.largestLead.home);
    return {
      ...brandValues(game),
      flow: flow.leads.map((lead) => ({ lead: thousandths(lead / reach) })),
      mark: flow.periods.slice(0, MARKS).map((start) => ({ start: thousandths(start) })),
      stat: [compared('Largest lead', flow.largestLead), compared('Time leading', flow.leadingMs, formatSpan)].map((each) => ({
        ...each,
        ...figureColors(each, game.sides.away.brand, game.sides.home.brand),
      })),
      leadChanges: String(flow.leadChanges),
      ties: String(flow.ties),
    };
  },
});
