/**
 * Generates the Scorebug Team Stats slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_team_stats.ts
 *
 * writes scorebug_team_stats.rml beside this file. Edit this file, not the output. The slab and
 * how it opens are in slider_kit.ts.
 *
 * Each row of the scorebug carries on past the clock: the team's logo on its colour, then one to
 * six figures. The labels run between the rows, so each figure is read against the one above or
 * below it, and the leader's cell fills with the team's colour. The bind sends the slab's width, so
 * three figures make a short slab. It also shows scoring by period and the game's leaders.
 */

import { join } from 'node:path';
import { createScene } from './rml';
import { TEAM_STATS, teamStatsWidth } from './slider_fit';
import { comparison, INTRO, logoCell, LOWER_Y, OUTRO, ROW, slab, uncovered, versus } from './slider_kit';

const STATS = [
  { label: 'FIELD GOALS', away: ['12-28', '43%'], home: ['13-27', '48%'], lead: 'home' },
  { label: '3-POINTERS', away: ['4-11', '36%'], home: ['5-12', '42%'], lead: 'home' },
  { label: 'FREE THROWS', away: ['3-4', '75%'], home: ['3-5', '60%'], lead: 'away' },
  { label: 'REBOUNDS', away: ['17'], home: ['15'], lead: 'away' },
  { label: 'ASSISTS', away: ['8'], home: ['10'], lead: 'home' },
  { label: 'TURNOVERS', away: ['5'], home: ['7'], lead: 'away' },
] as const;

const { logoWidth: LOGO_WIDTH, columnWidth: COLUMN_WIDTH } = TEAM_STATS;
const WIDTH = teamStatsWidth(STATS.length);

const scene = createScene({
  namespace: 66,
  name: 'Scorebug Team Stats',
  artboardY: 45800,
  generator: 'generate_scorebug_team_stats.ts',
  about: 'The scorebug opened to the right: one to six team statistics, away over home.',
  introFrames: INTRO,
  outroFrames: OUTRO,
});

/** graphics/scorebug-team-stats.ts sends the width for the columns it shows. */
const slabWidth = scene.number('slabWidth', WIDTH);
const teams = {
  away: {
    logo: scene.picture('awayLogo', "Saint Joseph's", 'assets/images/scorebug/saint-josephs.png'),
    primary: scene.color('awayPrimaryColor', 'FFC2071B'),
    secondary: scene.color('awaySecondaryColor', 'FF101010'),
  },
  home: {
    logo: scene.picture('homeLogo', 'Drexel', 'assets/images/scorebug/drexel.png'),
    primary: scene.color('homePrimaryColor', 'FF07294D'),
    secondary: scene.color('homeSecondaryColor', 'FFFFC600'),
  },
};

const columns = STATS.map((stat, index) => {
  const x = LOGO_WIDTH + index * COLUMN_WIDTH;
  return versus(scene, `Stat ${index + 1}`, comparison(scene, `stat${index + 1}`, stat), {
    x,
    width: COLUMN_WIDTH,
    start: { upper: uncovered(x + 30, WIDTH, 'upper'), lower: uncovered(x + 30, WIDTH) },
    colors: { away: teams.away.primary, home: teams.home.primary },
  });
});

const root = slab(scene, {
  width: slabWidth,
  rows: { upper: teams.away, lower: teams.home },
  content: [
    logoCell(scene, 'Away Logo', { logo: teams.away.logo, color: teams.away.primary, width: LOGO_WIDTH, height: ROW, start: uncovered(0, WIDTH, 'upper') }),
    logoCell(scene, 'Home Logo', { logo: teams.home.logo, color: teams.home.primary, y: LOWER_Y, width: LOGO_WIDTH, height: ROW, start: uncovered(0, WIDTH) }),
    columns,
  ],
});

const file = join(import.meta.dir, 'scorebug_team_stats.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
