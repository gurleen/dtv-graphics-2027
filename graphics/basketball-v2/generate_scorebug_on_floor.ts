/**
 * Generates the Scorebug On the Floor slider:
 *
 *   bun graphics/basketball-v2/generate_scorebug_on_floor.ts
 *
 * writes scorebug_on_floor.rml beside this file. Edit this file, not the output. The slab and how it
 * opens are in slider_kit.ts.
 *
 * The ten players on the floor. Each row of the scorebug carries on in its team's colour with the
 * team's logo and its five: jersey, last name, and what they have done tonight. A player in foul
 * trouble has their fouls in amber, over an amber bar along the foot of the cell.
 */

import { join } from 'node:path';
import { createScene, from, moving, not } from './rml';
import { CAP } from './slider_fit';
import { clip, INTRO, line, logoCell, LOWER_Y, node, OUTRO, rect, ROW, rule, slab, solid, tint, TITLE_HOLD, uncovered, WHITE } from './slider_kit';

const PLAYERS = {
  away: [
    { jersey: '0', name: 'CAREY', points: 16, fouls: 2 },
    { jersey: '1', name: 'JOHNSON', points: 12, fouls: 3 },
    { jersey: '11', name: 'GLOVER-TOSCANO', points: 11, fouls: 1 },
    { jersey: '15', name: 'LOGAN', points: 9, fouls: 2 },
    { jersey: '23', name: 'MARRS', points: 8, fouls: 3 },
  ],
  home: [
    { jersey: '0', name: 'HIPPS', points: 14, fouls: 1 },
    { jersey: '5', name: 'REED', points: 18, fouls: 2 },
    { jersey: '23', name: 'TINGLER', points: 11, fouls: 3 },
    { jersey: '6', name: 'EDOMWONYIN', points: 12, fouls: 4 },
    { jersey: '11', name: 'DE LAPORTERIE', points: 8, fouls: 2 },
  ],
} as const;
const FIVE = 5;

const LOGO_WIDTH = 96;
const CELL_WIDTH = 236;
const WIDTH = LOGO_WIDTH + FIVE * CELL_WIDTH + CAP;
const JERSEY_WIDTH = 58;
const NAME_X = 66;
const AMBER = 'FFFFB020';

const scene = createScene({
  namespace: 68,
  name: 'Scorebug On the Floor',
  artboardY: 48200,
  generator: 'generate_scorebug_on_floor.ts',
  about: 'The scorebug opened to the right: the ten players on the floor, away over home.',
  introFrames: INTRO + TITLE_HOLD,
  outroFrames: OUTRO,
});

const player = (side: 'away' | 'home', index: number) => {
  const { jersey, name, points, fouls } = PLAYERS[side][index]!;
  const property = (field: string) => `${side}Player${index + 1}${field}`;
  return {
    jersey: scene.string(property('Jersey'), jersey),
    name: scene.string(property('Name'), name),
    line: scene.string(property('Line'), `${points} PTS`),
    fouls: scene.string(property('Fouls'), `${fouls} PF`),
    foulTrouble: scene.boolean(property('FoulTrouble'), fouls === 4),
  };
};
const five = (side: 'away' | 'home') => Array.from({ length: FIVE }, (_, index) => player(side, index));

const teams = {
  away: {
    title: 'Away',
    row: 'upper',
    y: 0,
    logo: scene.picture('awayLogo', "Saint Joseph's", 'assets/images/scorebug/saint-josephs.png'),
    primary: scene.color('awayPrimaryColor', 'FFC2071B'),
    secondary: scene.color('awaySecondaryColor', 'FF101010'),
    players: five('away'),
  },
  home: {
    title: 'Home',
    row: 'lower',
    y: LOWER_Y,
    logo: scene.picture('homeLogo', 'Drexel', 'assets/images/scorebug/drexel.png'),
    primary: scene.color('homePrimaryColor', 'FF07294D'),
    secondary: scene.color('homeSecondaryColor', 'FFFFC600'),
    players: five('home'),
  },
} as const;

/** One team's five on its colour. They roll out from the seam between the rows. */
const row = (side: 'away' | 'home') => {
  const { title, row, y, logo, primary, players } = teams[side];
  return [
    logoCell(scene, `${title} Logo`, { logo, color: primary, y, width: LOGO_WIDTH, height: ROW, start: uncovered(0, WIDTH, row) + TITLE_HOLD }),
    node(
      `${title} Five`,
      { x: LOGO_WIDTH, y },
      clip(scene, `${title} Five Window`),
      players.map((each, index) => {
        const start = uncovered(LOGO_WIDTH + index * CELL_WIDTH + 40, WIDTH, row) + TITLE_HOLD;
        const name = `${title} Player ${index + 1}`;
        const tonight = (state: string, fouls: string) =>
          line(
            scene,
            `${name} ${state}`,
            { x: NAME_X, y: 55, width: CELL_WIDTH - NAME_X - 12, align: 'left' },
            [each.line, { size: 23, color: WHITE.label }],
            ['  ', { size: 23 }],
            [each.fouls, { size: 23, color: fouls }],
          );
        return node(
          name,
          { x: index * CELL_WIDTH },
          node(
            `${name} Roll`,
            { y: moving(0, { enter: from(side === 'away' ? ROW : -ROW, start, start + 26) }) },
            line(scene, `${name} Jersey`, { y: 46, width: JERSEY_WIDTH, align: 'right' }, [each.jersey, { size: 44, regular: true, color: WHITE.first }]),
            line(scene, `${name} Name`, { x: NAME_X, y: 31, width: CELL_WIDTH - NAME_X - 12, align: 'left' }, [each.name, { size: 34 }]),
            node(`${name} Clear`, { opacity: not(each.foulTrouble) }, tonight('Line', WHITE.label)),
            node(`${name} In Trouble`, { opacity: each.foulTrouble }, tonight('Line In Trouble', AMBER)),
          ),
          node(
            `${name} Trouble`,
            { opacity: each.foulTrouble },
            rect(`${name} Trouble Bar`, { x: 1, y: ROW - 5, width: CELL_WIDTH - 1, height: 5, scaleX: moving(1, { enter: from(0, start + 20, start + 44) }) }, solid(AMBER)),
          ),
          rule(`${name} Rule`, { middle: ROW / 2, height: ROW - 12, color: '33FFFFFF', start }),
        );
      }),
      tint(`${title} Five`, primary, { width: FIVE * CELL_WIDTH, height: ROW }),
      rect(`${title} Five Window`, { width: FIVE * CELL_WIDTH, height: ROW }, null),
    ),
  ];
};

const root = slab(scene, {
  width: WIDTH,
  rows: { upper: teams.away, lower: teams.home },
  title: { upper: 'ON THE', lower: 'FLOOR' },
  content: [row('away'), row('home')],
});

const file = join(import.meta.dir, 'scorebug_on_floor.rml');
await Bun.write(file, scene.document(root));
console.log(`wrote ${file}`);
