/**
 * The basketball-v2 graphics: a scene here (its .rml, and its generator if it has one) plus
 * one entry in graphics/. Run `bun run codegen` after editing a scene.
 */

import type { Registry } from '@dtv/playout';
import { barsSlate } from './graphics/bars-slate';
import { big5Format } from './graphics/big5-format';
import { big5PodSchedule } from './graphics/big5-pod-schedule';
import { seriesHistory } from './graphics/series-history';
import { seriesHistoryCarousel } from './graphics/series-history-carousel';
import { big5Stakes } from './graphics/big5-stakes';
import { big5Champions } from './graphics/big5-champions';
import { comingUpNext } from './graphics/coming-up-next';
import { burningQuestion } from './graphics/burning-question';
import { conferenceStandings } from './graphics/conference-standings';
import { halftimeAdjustments } from './graphics/halftime-adjustments';
import { halftimeComeback } from './graphics/halftime-comeback';
import { statRanking } from './graphics/stat-ranking';
import { halftimeSlate } from './graphics/halftime-slate';
import { halftimeStatistics } from './graphics/halftime-statistics';
import { matchupLocator } from './graphics/matchup-locator';
import { matchupLocatorLowerThird } from './graphics/matchup-locator-lower-third';
import { playerLowerThird } from './graphics/player-lower-third';
import { scorebug } from './graphics/scorebug';
import { outOfTownBoard } from './graphics/out-of-town-board';
import { outOfTownCard } from './graphics/out-of-town-card';
import { pressConference } from './graphics/press-conference';
import { playerOfTheGame } from './graphics/player-of-the-game';
import { playerToWatch } from './graphics/player-to-watch';
import { scoreToBreak } from './graphics/score-to-break';
import { scorebugGameFlow } from './graphics/scorebug-game-flow';
import { scorebugHeadToHead } from './graphics/scorebug-head-to-head';
import { scorebugOnFloor } from './graphics/scorebug-on-floor';
import { scorebugPlayer } from './graphics/scorebug-player';
import { scorebugSlider } from './graphics/scorebug-slider';
import { scorebugStartingFive } from './graphics/scorebug-starting-five';
import { scorebugTeamFive } from './graphics/scorebug-team-five';
import { scorebugTeamStats } from './graphics/scorebug-team-stats';
import { startingFive } from './graphics/starting-five';
import { startingFiveFullWidth } from './graphics/starting-five-full-width';
import { staffLowerThird } from './graphics/staff-lower-third';
import { talentLowerThirdDouble } from './graphics/talent-lower-third-double';
import { talentLowerThirdSingle } from './graphics/talent-lower-third-single';
import { talentLowerThirdTriple } from './graphics/talent-lower-third-triple';
import { teamLowerThird } from './graphics/team-lower-third';

const ENTRIES = [scorebug, playerLowerThird, staffLowerThird, teamLowerThird, matchupLocator, matchupLocatorLowerThird, talentLowerThirdSingle, talentLowerThirdDouble, talentLowerThirdTriple, scoreToBreak, scorebugSlider, scorebugTeamStats, scorebugPlayer, scorebugOnFloor, scorebugTeamFive, scorebugStartingFive, scorebugHeadToHead, scorebugGameFlow, burningQuestion, startingFive, startingFiveFullWidth, halftimeAdjustments, halftimeComeback, statRanking, halftimeStatistics, playerToWatch, playerOfTheGame, conferenceStandings, pressConference, halftimeSlate, barsSlate, big5Format, big5PodSchedule, seriesHistory, seriesHistoryCarousel, big5Stakes, big5Champions, comingUpNext, outOfTownBoard, outOfTownCard] as const;

type Entry = (typeof ENTRIES)[number];

// Object.fromEntries loses the literal ids; the mapped type restores them.
export const BASKETBALL_V2 = Object.fromEntries(ENTRIES.map((entry) => [entry.id, entry])) as { readonly [E in Entry as E['id']]: E };

if (Object.keys(BASKETBALL_V2).length !== ENTRIES.length) throw new Error('Two basketball-v2 graphics share an id');
BASKETBALL_V2 satisfies Registry;

export { DEMO_OUT_OF_TOWN } from './graphics/out-of-town';
export { SCENES, type SceneKey } from './scenes.gen';
