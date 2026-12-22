/**
 * Generates the Scorebug Starting Five slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_starting_five.ts
 *
 * writes scorebug_starting_five.rml beside this file. Edit this file, not the output. The slab and how
 * it opens are in slider_kit.ts; the starters and the team change are in starting_fives.ts.
 *
 * Both teams' starting lineups, one at a time, as the scorebug opens to the right: the slider's answer
 * to the Starting Five lower third.
 */

import { join } from 'node:path';
import { createScene } from './rml';
import { INTRO, OUTRO, slab, TITLE_HOLD, uncovered } from './slider_kit';
import { cellX, CHANGE, PLAYERS, SPONSOR_GLASS, sponsorTitle, startingFives, WIDTH } from './starting_fives';

const scene = createScene({
  namespace: 72,
  name: 'Scorebug Starting Five',
  artboardY: 53000,
  generator: 'generate_scorebug_starting_five.ts',
  about: "The scorebug opened to the right: both teams' starting fives, one at a time, with headshots.",
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
  steps: { changeFrames: CHANGE },
});

const { teams, sponsorLogo, busts, content } = startingFives(scene, {
  logoStart: uncovered(0, WIDTH, 'upper') + TITLE_HOLD,
  startOf: (index) => uncovered(cellX(index) + 60, WIDTH) + TITLE_HOLD,
  headsExit: (index) => PLAYERS - index,
});

const root = slab(scene, {
  width: WIDTH,
  // The title is on the first team's colour, over the sponsor on a band of its own.
  rows: { upper: { primary: teams[0]!.primary }, lower: { primary: SPONSOR_GLASS } },
  title: { upper: 'STARTING FIVE', lower: sponsorTitle(scene, 'Title Sponsor', sponsorLogo) },
  front: busts,
  content: content(),
});

const file = join(import.meta.dir, 'scorebug_starting_five.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
