/** What the two Out of Town scenes draw the same way: a game's properties, its team colours and its clock. */

import type { OutOfTownGame } from '@dtv/domain';
import { DEMO_OUT_OF_TOWN, gameValues, type GameValues } from './graphics/out-of-town';
import { h, type Property, type Scene } from './rml';
import { type Run, rect, ramp, solid, WHITE } from './slider_kit';

/** The sample games' logos, by ESPN id. A box past the sample previews the CAA's own. */
const LOGOS: Readonly<Record<string, readonly [name: string, file: string]>> = {
  '2097': ['Campbell', 'campbell'],
  '2729': ['William & Mary', 'william-mary'],
  '2275': ['Hofstra', 'hofstra'],
  '111': ['Northeastern', 'northeastern'],
  '2261': ['Hampton', 'hampton'],
  '2448': ['N.C. A&T', 'nc-at'],
  '119': ['Towson', 'towson'],
  '2619': ['Stony Brook', 'stony-brook'],
  '2405': ['Monmouth', 'monmouth'],
  '350': ['UNCW', 'uncw'],
};
const BLANK: GameValues = {
  awayName: '', homeName: '', awayAbbreviation: '', homeAbbreviation: '', awayLogo: null, homeLogo: null, awayColor: '#000000' as GameValues['awayColor'], homeColor: '#000000' as GameValues['homeColor'],
  awayScore: '', homeScore: '', awayOpacity: 0, homeOpacity: 0, awayRecord: '', homeRecord: '', period: '', clock: '',
};

export type Side = 'away' | 'home';
export interface TeamProperties {
  readonly name: Property<'string'>;
  readonly logo: Property<'image'>;
  readonly color: Property<'color'>;
  readonly score: Property<'string'>;
  readonly opacity: Property<'number'>;
  readonly record: Property<'string'>;
}

/** One game's properties, previewing the sample day's game of that number, or nothing. */
export const gameProperties = (scene: Scene, index: number) => {
  const game: OutOfTownGame | undefined = DEMO_OUT_OF_TOWN[index];
  const shows = game ? gameValues(game, () => undefined) : BLANK;
  const prefix = `game${index + 1}`;
  const upper = (text: string) => text.toUpperCase();
  const side = (key: Side): TeamProperties => {
    const named = `${prefix}${key === 'away' ? 'Away' : 'Home'}`;
    const [logo, file] = (game && LOGOS[game.teams[key].espnId]) ?? LOGOS['2097']!;
    return {
      name: scene.string(`${named}Name`, upper(shows[`${key}Name`])),
      logo: scene.picture(`${named}Logo`, logo, `assets/images/out-of-town/${file}.png`),
      color: scene.color(`${named}Color`, `FF${shows[`${key}Color`].slice(1).toUpperCase()}`),
      score: scene.string(`${named}Score`, shows[`${key}Score`]),
      opacity: scene.number(`${named}Opacity`, shows[`${key}Opacity`]),
      record: scene.string(`${named}Record`, shows[`${key}Record`]),
    };
  };
  return { shows, prefix, away: side('away'), home: side('home'), period: scene.string(`${prefix}Period`, upper(shows.period)), clock: scene.string(`${prefix}Clock`, upper(shows.clock)) };
};

/** The period quiet and the clock bright, as one line: `2ND 4:12`. A game between periods has the clock alone. */
export const clockRuns = ({ period, clock }: { readonly period: Property<'string'>; readonly clock: Property<'string'> }, size: number): Run[] => [
  [period, { size, color: WHITE.faint }],
  [' ', { size, spacing: 0 }],
  [clock, { size }],
];

/** A cell of a team's colour, darker to the foot. Opaque underneath, so nothing behind it tints the colour. */
export const teamCell = (name: string, color: Property<'color'>, area: { readonly x?: number; readonly y?: number; readonly width: number; readonly height: number }) => [
  rect(`${name} Shade`, area, ramp([0, 0, 0, area.height], [0, '00000000'], [1, '59000000'])),
  rect(`${name} Color`, { ...area, opacity: 0.78 }, solid(color)),
  rect(`${name} Under`, area, solid('FF0A0C10')),
];

/** A soft dark disc behind a logo, so one on its own colour still reads: Campbell's orange camel on Campbell orange. */
export const logoShade = (name: string, x: number, y: number, size: number) =>
  h(
    'Shape',
    { name: `${name} Shade`, x, y },
    h('Ellipse', { width: size, height: size }),
    h(
      'Fill',
      {},
      h(
        'RadialGradient',
        { startX: 0, startY: 0, endX: size / 2, endY: 0 },
        ([[0, '66000000'], [0.45, '2E000000'], [1, '00000000']] as const).map(([position, colorValue]) => h('GradientStop', { colorValue, position })),
      ),
    ),
  );

export const wordmark = (scene: Scene, height: number, x: number, y: number) => {
  // CAAWhite.png is 768 x 246.
  const scale = height / 246;
  return h('Image', { name: 'CAA Wordmark', x: x + 384 * scale, y, assetId: scene.image('CAA Wordmark', 'assets/images/CAAWhite.png'), scaleX: scale, scaleY: scale });
};
