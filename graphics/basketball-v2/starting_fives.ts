/**
 * Both teams' starting fives on one block of glass, one team at a time: what the Scorebug Starting Five
 * slider and the full-width Starting Five share. The generators decide how the glass opens.
 *
 * Coordinates are the slab's own, 1296 by 132: the logo cell, then five cells, each a headshot that
 * stands above the top edge over a strip with the jersey and name, beside one figure of the player's.
 *
 * The Team layer shows team 1 at step 0 and team 2 at step 1, and on air changes between them without
 * closing the glass: cell by cell, the old content sinks and fades, the heads drop behind the strip, the
 * colours cross and the new five rise in, under one sweep of light. The bind decides which side is team 1.
 */

import { EASE, from, h, moving, type Property, type Scene, shift, stepped, through } from './rml';
import { MAX_WIDTH } from './slider_fit';
import { bust, clip, HEIGHT, line, logoCell, LOWER_Y, node, ramp, rect, rule, solid, tint, WHITE } from './slider_kit';

/** The demo game's starters with their positions, the visitors first: the seed has a season line for Reed alone. */
const TEAMS = [
  {
    logo: ["Saint Joseph's", 'assets/images/scorebug/saint-josephs.png'],
    primary: 'FFC2071B',
    figure: 'FFFFFFFF',
    players: [
      { jersey: '0', name: 'CAREY', figure: 'G', label: 'GUARD' },
      { jersey: '1', name: 'JOHNSON', figure: 'G', label: 'GUARD' },
      { jersey: '11', name: 'GLOVER-TOSCANO', figure: 'G', label: 'GUARD' },
      { jersey: '15', name: 'LOGAN', figure: 'F', label: 'FORWARD' },
      { jersey: '23', name: 'MARRS', figure: 'F', label: 'FORWARD' },
    ],
  },
  {
    logo: ['Drexel', 'assets/images/scorebug/drexel.png'],
    primary: 'FF07294D',
    figure: 'FFFFC600',
    players: [
      { jersey: '5', name: 'REED', figure: 'G', label: 'GUARD' },
      { jersey: '0', name: 'HIPPS', figure: 'G', label: 'GUARD' },
      { jersey: '23', name: 'TINGLER', figure: 'G', label: 'GUARD' },
      { jersey: '6', name: 'EDOMWONYIN', figure: 'F', label: 'FORWARD' },
      { jersey: '11', name: 'DE LAPORTERIE', figure: 'F', label: 'FORWARD' },
    ],
  },
] as const;

export const PLAYERS = 5;
export const WIDTH = MAX_WIDTH;
/** The team's logo over the sponsor. */
export const LOGO_WIDTH = 176;
export const CELL_WIDTH = (WIDTH - LOGO_WIDTH) / PLAYERS;
/** The name's strip along the foot. The headshot ends at its top edge. */
const STRIP_Y = 86;
const STRIP_HEIGHT = HEIGHT - STRIP_Y;
const BUST_X = 4;
const BUST_WIDTH = 146;
const BUST_ABOVE = 72;
/** The figure stands between the headshot and the next cell. */
const FIGURE_X = BUST_X + BUST_WIDTH;
const FIGURE_WIDTH = CELL_WIDTH - FIGURE_X - 4;

// --- the team change -----------------------------------------------------------------------

/** 1 s, as on the lower third. */
export const CHANGE = 60;
/** Each cell starts this many frames after the one to its left; the logo cell first. */
const STAGGER = 4;
/** How far content sinks as it goes, and rises from as it comes. */
const SINK = 14;
/** How far a head drops behind the strip: past the shoulders, so nothing shows. */
const DROP = BUST_ABOVE + STRIP_Y;
const SWEEP_WIDTH = 160;

/** The frame a part's change starts: the logo cell is 0, player cells 1 to 5. */
const at = (part: number) => part * STAGGER;

/** A value that is `shown` on its team and `hidden` on the other, and goes out then comes in. */
const swapping = (team: 0 | 1, part: number, shown: number, hidden: number, { out, into }: { out: readonly [number, number]; into: readonly [number, number] }) => {
  const s = at(part);
  const leave = shift(shown, hidden, s + out[0], s + out[1], EASE.in);
  const arrive = shift(hidden, shown, s + into[0], s + into[1], EASE.out);
  return team === 0 ? stepped([shown, hidden], { forward: leave, back: arrive }) : stepped([hidden, shown], { forward: arrive, back: leave });
};
/** Content: sinks and fades, then the other team's rises in. */
const contentOpacity = (team: 0 | 1, part: number) => swapping(team, part, 1, 0, { out: [0, 12], into: [10, 22] });
const contentY = (team: 0 | 1, part: number) => swapping(team, part, 0, SINK, { out: [0, 14], into: [10, 34] });
/** Colour: the incoming tint is up before the outgoing one goes, so the glass never shows through. */
const tintOpacity = (team: 0 | 1, part: number) => swapping(team, part, 1, 0, { out: [6, 18], into: [0, 12] });
/** A head drops behind the strip, and the other rises from behind it. */
const headY = (team: 0 | 1, part: number) => swapping(team, part, 0, DROP, { out: [0, 16], into: [12, 38] });
/** A head shows only while it is in its window: the outgoing one goes once it is down, the incoming one appears as it starts up. */
const headOpacity = (team: 0 | 1, part: number) => {
  const [gone, back] = [through([0, 1], [at(part) + 16, 0]), through([0, 0], [at(part) + 12, 1])];
  return team === 0 ? stepped([1, 0], { forward: gone, back }) : stepped([0, 1], { forward: back, back: gone });
};

// --- the sponsor ----------------------------------------------------------------------------

/** The dark of the sponsor's band and strip: its wordmark is white with a blue mark, and stands on neither team's colour. */
export const SPONSOR_GLASS = 'FF0E1116';
const SPONSOR_IMAGE_WIDTH = 1600;
const PRESENTED_BY = 'PRESENTED BY';

const sponsorMark = (name: string, logo: Property<'image'>, { x, y, width }: { x: number; y: number; width: number }) =>
  h('Image', { name, x: x + width / 2, y, scaleX: width / SPONSOR_IMAGE_WIDTH, scaleY: width / SPONSOR_IMAGE_WIDTH, assetId: logo });

const TITLE_LABEL_WIDTH = 132;
const TITLE_MARK_WIDTH = 270;
export const SPONSOR_TITLE_WIDTH = TITLE_LABEL_WIDTH + 16 + TITLE_MARK_WIDTH;
/** `PRESENTED BY` and the logo on the title's lower band, from x 0. */
export const sponsorTitle = (scene: Scene, name: string, logo: Property<'image'>) =>
  node(
    name,
    { y: LOWER_Y },
    line(scene, `${name} Label`, { y: 41, width: TITLE_LABEL_WIDTH, align: 'left' }, [PRESENTED_BY, { size: 26, regular: true, color: WHITE.first, spacing: 2 }]),
    sponsorMark(`${name} Logo`, logo, { x: TITLE_LABEL_WIDTH + 16, y: 32, width: TITLE_MARK_WIDTH }),
  );

export const cellX = (index: number) => LOGO_WIDTH + index * CELL_WIDTH;

interface Opening {
  /** The frame the logo starts to settle. */
  readonly logoStart: number;
  /** The frame a player cell starts to build. */
  readonly startOf: (index: number) => number;
  /** The frame of the Outro a player's head starts to drop: before the glass closes over it. */
  readonly headsExit: (index: number) => number;
}

/** The view model's teams, the content of the glass and the heads that stand in front of it (they need a `Front Window`). */
export function startingFives(scene: Scene, { logoStart, startOf, headsExit }: Opening) {
  const teams = TEAMS.map((team, index) => {
    // `first` and `second`, not `team1`: a digit after a word reads as a row number to codegen.
    const key = index === 0 ? 'first' : 'second';
    return {
      logo: scene.picture(`${key}Logo`, team.logo[0], team.logo[1]),
      primary: scene.color(`${key}PrimaryColor`, team.primary),
      figureColor: scene.color(`${key}FigureColor`, team.figure),
      players: team.players.map(({ jersey, name, figure, label }, player) => ({
        headshot: scene.picture(`${key}Player${player + 1}Headshot`, 'Headshot', 'assets/images/headshots/placeholder.png'),
        jersey: scene.string(`${key}Player${player + 1}Jersey`, jersey),
        name: scene.string(`${key}Player${player + 1}Name`, name),
        figure: scene.string(`${key}Player${player + 1}Figure`, figure),
        // Each player's own: a position names itself (`GUARD`); a season average labels all five alike (`PPG`).
        label: scene.string(`${key}Player${player + 1}Label`, label),
      })),
    };
  });


  /** One team's figure, name and jersey in one cell. The Team layer moves this node; the Display layer what is in it. */
  const cell = (team: 0 | 1, index: number) => {
    const { jersey, name, figure, label } = teams[team]!.players[index]!;
    const start = startOf(index);
    const title = `Team ${team + 1} Player ${index + 1}`;
    return node(
      title,
      { opacity: contentOpacity(team, index + 1), y: contentY(team, index + 1) },
      node(
        `${title} Figure`,
        { x: FIGURE_X },
        clip(scene, 'Figures Window'),
        node(
          `${title} Figure Roll`,
          { y: moving(0, { enter: from(STRIP_Y, start + 6, start + 34) }) },
          line(scene, `${title} Figure Value`, { y: 47, width: FIGURE_WIDTH, align: 'center' }, [figure, { size: 48, color: teams[team]!.figureColor }]),
          line(scene, `${title} Figure Label`, { y: 72, width: FIGURE_WIDTH, align: 'center' }, [label, { size: 23, color: WHITE.label }]),
        ),
      ),
      line(
        scene,
        `${title} Name`,
        { x: 14, y: STRIP_Y + 33, width: CELL_WIDTH - 24, align: 'left', rise: [start + 2, start + 28] },
        [jersey, { size: 36, regular: true, color: WHITE.first }],
        ['  ', { size: 30 }],
        [name, { size: 36 }],
      ),
    );
  };

  const cells = Array.from({ length: PLAYERS }, (_, index) =>
    node(
      `Player ${index + 1}`,
      { x: cellX(index) },
      cell(0, index),
      cell(1, index),
      rule(`Player ${index + 1} Rule`, { height: HEIGHT, color: '33FFFFFF', start: startOf(index) }),
      // Each cell's strip changes colour with its own content, so a name never stands on the other team's colour.
      ([0, 1] as const).map((team) =>
        node(
          `Team ${team + 1} Player ${index + 1} Strip`,
          { opacity: tintOpacity(team, index + 1) },
          tint(`Team ${team + 1} Player ${index + 1} Strip Tint`, teams[team]!.primary, { y: STRIP_Y, width: CELL_WIDTH, height: STRIP_HEIGHT }),
        ),
      ),
    ),
  );

  const busts = ([0, 1] as const).flatMap((team) =>
    teams[team]!.players.map(({ headshot }, index) =>
      node(
        `Team ${team + 1} Player ${index + 1} Head`,
        { opacity: headOpacity(team, index + 1) },
        bust(scene, `Team ${team + 1} Player ${index + 1} Bust`, {
          headshot,
          x: cellX(index) + BUST_X,
          width: BUST_WIDTH,
          above: BUST_ABOVE,
          foot: STRIP_Y,
          start: startOf(index) + 2,
          exit: headsExit(index),
          swap: headY(team, index + 1),
        }),
      ),
    ),
  );

  /** Across the slab, then back to rest off its left end in one frame, where nobody sees it. */
  const crossing = through([0, -SWEEP_WIDTH, EASE.sweep], [54, WIDTH + SWEEP_WIDTH], [55, -SWEEP_WIDTH]);

  /** One light across the glass while the teams change. It rests off the slab's left end, unseen. */
  const sweep = node(
    'Change Sweep',
    {
      x: stepped([-SWEEP_WIDTH, -SWEEP_WIDTH], { forward: crossing, back: crossing }),
    },
    rect(
      'Change Sweep Bar',
      { width: SWEEP_WIDTH, height: HEIGHT * 2, y: HEIGHT / 2, originX: 0.5, originY: 0.5, rotation: 0.3490659 },
      ramp([-SWEEP_WIDTH / 2, 0, SWEEP_WIDTH / 2, 0], [0, '00FFFFFF'], [0.5, '33FFFFFF'], [1, '00FFFFFF']),
    ),
  );

  const sponsorLogo = scene.picture('sponsorLogo', 'Independence Blue Cross', 'assets/images/sponsors/independence_blue_cross.png');
  /** Under the team's logo, on air the whole time: the team change passes it by. */
  const sponsorStrip = node(
    'Sponsor',
    { y: STRIP_Y },
    clip(scene, 'Sponsor Window'),
    node(
      'Sponsor Roll',
      { y: moving(0, { enter: from(STRIP_HEIGHT, logoStart + 4, logoStart + 32) }) },
      line(scene, 'Sponsor Label', { y: 17, width: LOGO_WIDTH, align: 'center' }, [PRESENTED_BY, { size: 16, regular: true, color: WHITE.label, spacing: 2 }]),
      sponsorMark('Sponsor Logo', sponsorLogo, { x: 12, y: 32, width: LOGO_WIDTH - 24 }),
    ),
    rect('Sponsor Window', { width: LOGO_WIDTH, height: STRIP_HEIGHT }, solid('8C000000')),
  );

  const content = () => [
    sweep,
    sponsorStrip,
    ([0, 1] as const).map((team) =>
      node(
        `Team ${team + 1} Logo`,
        { opacity: tintOpacity(team, 0) },
        logoCell(scene, `Team ${team + 1} Crest`, { logo: teams[team]!.logo, color: teams[team]!.primary, width: LOGO_WIDTH, height: STRIP_Y, start: logoStart, fill: 1.35 }),
      ),
    ),
    cells,
    rect('Figures Window', { x: LOGO_WIDTH, width: WIDTH - LOGO_WIDTH, height: STRIP_Y }, null),
  ];
  return { teams, sponsorLogo, busts, content };
}
