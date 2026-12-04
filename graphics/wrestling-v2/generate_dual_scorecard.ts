/**
 * Generates the Dual Scorecard card scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_dual_scorecard.ts
 *
 * writes dual_scorecard.rml beside this file. Edit this file, not the output.
 *
 * A full-frame card for a wrestling dual, from the basketball halftime card family.
 *
 *   Team panels  full height at either end, tinted in the team colour: the school over
 *                the mascot, the logo, then a big figure and a line under it.
 *   Table        between them, one dark glass panel: the title, ten bout rows in weight
 *                order and the sponsor strip, divided by hairlines, with the weight
 *                column set off in a lighter tone. Each row has the away wrestler left of
 *                the weight and the home wrestler right of it: rank, surname, and a
 *                detail at the outer edge.
 *
 * One scene, three states, all driven by data:
 *
 *   Lineup  `showScore` false: the panels show the season record big and the
 *           conference record under it. No row is won or on the mat.
 *   Live    `showScore` true: the panels show the dual score, with the records on one
 *           line under it. A row whose `awayWon` or `homeWon` is set is finished: the
 *           winner's cell takes the winner's tint, the winner's detail (the result) and
 *           team points show, the loser's name dims and the loser's detail hides. The row
 *           whose `onMat` is set is outlined, with its weight cell lit and `ON THE MAT`
 *           under the weight.
 *   Final   as live, with every row finished and none on the mat.
 *
 * The row whose `start` is set shows `START` under its weight, unless it is on the mat.
 *
 * The state machine has one layer, Display (Hidden -> Intro -> Hold -> Outro, gated on
 * `isPlaying`).
 */

import { join } from 'node:path';

const PREFIX = 62;
const ARTBOARD_Y = 41000;

// Test data: Lehigh at Drexel, starting at 133, four bouts done and 165 on the mat.
const AWAY = {
  school: 'LEHIGH', mascot: 'MOUNTAIN HAWKS', record: '6-1', conferenceRecord: '2-0 EIWA',
  logoFile: 'assets/images/scorebug/lehigh.png', primary: 'FF6C2B2A', secondary: 'FFB69E70',
};
const HOME = {
  school: 'DREXEL', mascot: 'DRAGONS', record: '4-3', conferenceRecord: '1-1 EIWA',
  logoFile: 'assets/images/scorebug/drexel.png', primary: 'FF07294D', secondary: 'FFFFC600',
};

type Side = 'away' | 'home';
type Wrestler = { rank: string; name: string; record: string };
type Bout = { weight: string; away: Wrestler; home: Wrestler; winner: Side; result: string; points: number };
const w = (rank: string, name: string, record: string): Wrestler => ({ rank, name, record });
const BOUTS: Bout[] = [
  { weight: '125', away: w('', 'DELA CRUZ', '9-4'), home: w('18', 'OKAFOR', '12-3'), winner: 'home', result: 'DEC 6-2', points: 3 },
  { weight: '133', away: w('9', 'BRANDT', '14-2'), home: w('', 'WHITLOCK', '8-6'), winner: 'away', result: 'MD 12-3', points: 4 },
  { weight: '141', away: w('', 'MADDOX', '10-5'), home: w('22', 'RIVERA', '11-4'), winner: 'home', result: 'DEC 4-1', points: 3 },
  { weight: '149', away: w('', 'PRUITT', '7-7'), home: w('', 'HARTMAN', '9-5'), winner: 'away', result: 'FALL 4:12', points: 6 },
  { weight: '157', away: w('4', 'KESSLER', '16-1'), home: w('11', 'BROOKS', '13-2'), winner: 'home', result: 'DEC 8-5', points: 3 },
  { weight: '165', away: w('', 'VOSS', '8-5'), home: w('', 'SANTORO', '10-4'), winner: 'home', result: 'DEC 7-4', points: 3 },
  { weight: '174', away: w('14', 'HALLORAN', '12-3'), home: w('', 'ADEYEMI', '9-6'), winner: 'away', result: 'MD 11-2', points: 4 },
  { weight: '184', away: w('', 'LINDQVIST', '6-8'), home: w('7', 'GRANT', '15-1'), winner: 'home', result: 'TF 19-4', points: 5 },
  { weight: '197', away: w('', 'COLBURN', '9-5'), home: w('', 'FELD', '7-6'), winner: 'away', result: 'DEC 5-3', points: 3 },
  { weight: '285', away: w('20', 'DOMBROWSKI', '11-3'), home: w('', 'MARSH', '10-5'), winner: 'home', result: 'DEC 3-2', points: 3 },
];
const START_INDEX = 1;
const BOUTS_DONE = 4;

/** What each row shows in the default (live) state. */
type RowState = {
  weight: string; onMat: boolean; start: boolean;
  away: { name: string; rank: string; detail: string; points: string; won: boolean };
  home: { name: string; rank: string; detail: string; points: string; won: boolean };
};
const order = (index: number) => (index - START_INDEX + BOUTS.length) % BOUTS.length;
const rowState = (bout: Bout, index: number): RowState => {
  const done = order(index) < BOUTS_DONE;
  const side = (s: Side) => {
    const won = done && bout.winner === s;
    const lost = done && !won;
    return {
      name: bout[s].name, rank: bout[s].rank, won,
      detail: won ? bout.result : lost ? '' : bout[s].record,
      points: won ? String(bout.points) : '',
    };
  };
  return { weight: bout.weight, onMat: order(index) === BOUTS_DONE, start: index === START_INDEX, away: side('away'), home: side('home') };
};
const STATES = BOUTS.map(rowState);
const dualScore = (s: Side) => String(BOUTS.reduce((sum, b, i) => sum + (STATES[i]![s].won ? b.points : 0), 0));
const TITLE = 'DUAL SCORECARD';

// Geometry, in card coordinates. The card is 1600 x 764 at (160, 158).
const GAP = 4;
const CARD_X = 160;
const CARD_Y = 158;
const CARD_WIDTH = 1600;
const CARD_HEIGHT = 764;
const TEAM_WIDTH = 300;
const COLUMN_X = TEAM_WIDTH + GAP;
const COLUMN_WIDTH = 992;
const HOME_X = COLUMN_X + COLUMN_WIDTH + GAP;
const TITLE_HEIGHT = 60;
const ROWS_Y = TITLE_HEIGHT + GAP;
const ROW_HEIGHT = 60;
const ROW_PITCH = ROW_HEIGHT + GAP;
const rowY = (index: number) => ROWS_Y + index * ROW_PITCH;
const STRIP_Y = rowY(BOUTS.length);
const STRIP_HEIGHT = CARD_HEIGHT - STRIP_Y;
const SEAM_X = CARD_WIDTH / 2;
const OUTER_RADIUS = 24;
// Square where the panels meet, so the card reads as one block cut in three.
const INNER_RADIUS = 0;
// The table's three columns: away cell, weight, home cell.
const WEIGHT_X = 426;
const WEIGHT_WIDTH = 140;
const HOME_CELL_X = WEIGHT_X + WEIGHT_WIDTH;
const CELL_WIDTH = COLUMN_WIDTH - HOME_CELL_X;
const WEIGHT_CENTRE = WEIGHT_X + WEIGHT_WIDTH / 2;
// Text in a cell: the detail at the outer edge, the name (rank and surname) toward the
// weight, at most NAME_WIDTH wide, and the team points beside the weight.
const DETAIL_INSET = 24;
const DETAIL_WIDTH = 112;
const NAME_WIDTH = 180;
const AWAY_NAME_RIGHT = 304;
const HOME_NAME_LEFT = COLUMN_WIDTH - AWAY_NAME_RIGHT;
// The rank stands in its own column between the name and the team points, so every surname
// starts at the same edge whether or not its wrestler is ranked. The sides mirror on the weight.
const RANK_WIDTH = 44;
const AWAY_RANK_X = AWAY_NAME_RIGHT + 10;
const HOME_RANK_X = COLUMN_WIDTH - AWAY_RANK_X - RANK_WIDTH;
const AWAY_POINTS_CENTRE = 391;
const HOME_POINTS_CENTRE = 601;
const POINTS_WIDTH = 60;
const DIVIDER_YS = [TITLE_HEIGHT, ...BOUTS.map((_, index) => rowY(index) + ROW_HEIGHT)].map((y) => y + GAP / 2);
const HAIRLINE_COLOR = '1FFFFFFF';
const LABEL_BAND_Y = DIVIDER_YS[0]!;
const LABEL_BAND_HEIGHT = DIVIDER_YS[DIVIDER_YS.length - 1]! + 1 - LABEL_BAND_Y;
const LABEL_BAND_COLOR = '0AFFFFFF';
const MAT_CELL_COLOR = '29FFFFFF';
const MAT_OUTLINE_COLOR = 'BFFFFFFF';
const STRIPE_HEIGHT = 6;
const CONTENT_DRIFT = 40;
const PANEL_CENTRE = TEAM_WIDTH / 2;
// Each team's logo is a crest: about 580 across (the 1024 sources are padded, the logo fills
// about 70%), faint, pushed toward the panel's outer edge and cropped by it.
const CREST_X_OFFSET = 70;
const CREST_Y = 330;
const CREST_SCALE = 0.8;
const CREST_OPACITY = 0.24;
// A record chip: dark glass behind the conference record (lineup) or both records (live).
const RECORD_CHIP_WIDTH = 224;
const RECORD_CHIP_HEIGHT = 50;
const RECORD_CHIP_COLOR = 'D10E1116';
const CHIP_INSET = 6;
const CHIP_WIDTH = 200;
const CHIP_HEIGHT = STRIP_HEIGHT - 2 * CHIP_INSET;
// The label and chip are centred as a group on the strip.
const CHIP_X = 476;
const SPONSOR_LABEL_WIDTH = 200;
const SPONSOR_LABEL_X = CHIP_X - 20 - SPONSOR_LABEL_WIDTH;
// A sponsor logo is contained in this box, centred on the chip. Sponsor exports are 1600 wide:
// Drexel Physical Therapy (1600 x 447) draws 136 x 38, tall enough for its lockup's small type to read,
// and Independence Blue Cross (1600 x 204) 180 x 23.
const SPONSOR_BOX_WIDTH = 180;
const SPONSOR_BOX_HEIGHT = 38;
const SPONSOR_SLIDE = STRIP_HEIGHT + GAP;
const MASK_WIDTH = CARD_WIDTH + 16;
const SWEEP_START = -150;
const SWEEP_END = CARD_WIDTH + 150;

// Timeline lengths in frames at 60 fps.
const INTRO_FRAMES = 86;
const OUTRO_FRAMES = 24;
const WIPE_START = 8;
const WIPE_END = 46;

const EASE_OUT = '<CubicEaseInterpolator x1="0.16" y1="1" x2="0.3" y2="1"/>';
const EASE_WIPE = '<CubicEaseInterpolator x1="0.6" y1="0" x2="0.1" y2="1"/>';
const EASE_IN = '<CubicEaseInterpolator x1="0.7" y1="0" x2="0.84" y2="0"/>';
const EASE_SWEEP = '<CubicEaseInterpolator x1="0.4" y1="0" x2="0.6" y2="1"/>';

// Property keys used by the timelines and binds.
const X = 13;
const Y = 14;
const SCALE_X = 16;
const SCALE_Y = 17;
const OPACITY = 18;
const PATH_WIDTH = 20;
const COLOR = 37;
const IMAGE = 206;
const TEXT = 268;
const MODIFY_FROM = 327;
const FALLOFF_FROM = 317;

const TINT_OPACITY = 0.78;

const id = (local: number) => `${PREFIX}:${local}`;
const pathTo = (property: number) => `${id(1000)}-${id(property)}`;

// --- identifiers ----------------------------------------------------------------------

const ROOT = id(10);
const CONTENT = id(11);
const COLUMN = id(300);
const TITLE_STRIP = id(301);
const TITLE_STYLE = id(302);
const TITLE_REVEAL = id(303);
const SPONSOR_STRIP = id(400);
const SPONSOR_CONTENT = id(401);
const SPONSOR_LABEL_STYLE = id(402);
const SPONSOR_LABEL_REVEAL = id(403);
const SPONSOR_CHIP = id(404);
const SPONSOR_LOGO = id(405);
const SPONSOR_FRAME = id(406);
const SPONSOR_FRAME_STYLE = id(407);
const SPONSOR_CHIP_BODY = id(408);
const SPONSOR_PRESENCE = id(409);
const AWAY_EDGE = id(500);
const AWAY_EDGE_LIGHT = id(501);
const HOME_EDGE = id(502);
const HOME_EDGE_LIGHT = id(503);
const REVEAL_MASK = id(505);
const REVEAL_MASK_RECTANGLE = id(506);
const INTRO_SWEEP = id(600);
const SILHOUETTE = id(610);
const SPONSOR_MASK = id(620);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);
const AWAY_LOGO_ASSET = id(910);
const HOME_LOGO_ASSET = id(911);
const SPONSOR_ASSET = id(912);
const RANK_ASSET = id(950);
const SEPARATOR_ASSET = id(951);
// Converters. A boolean drives an opacity through ToNumber (shown when true) or through
// ToNumber and an inverting mapper (shown when false).
const RANK = id(960);
const RECORD_SEPARATOR = id(961);
const TO_NUMBER = id(962);
const INVERT = id(963);
const WHEN_FALSE = id(964);
const DIM_MAP = id(965);
const DIM = id(966);
const WEIGHT_DIM_MAP = id(967);
const WEIGHT_DIM = id(968);
const DETAIL_MAP = id(969);
const DETAIL = id(970);

// View model properties.
const P = {
  isPlaying: 1002, showScore: 1003, title: 1010,
  awaySchool: 1011, awayMascot: 1012, awayScore: 1013, awayRecord: 1014, awayConferenceRecord: 1015,
  homeSchool: 1016, homeMascot: 1017, homeScore: 1018, homeRecord: 1019, homeConferenceRecord: 1020,
  awayLogo: 1021, homeLogo: 1022, awayPrimaryColor: 1023, homePrimaryColor: 1024,
  awaySecondaryColor: 1025, homeSecondaryColor: 1026, sponsorLogo: 1027, showSponsor: 1028, sponsorChip: 1029,
  row: (index: number) => {
    const base = 1100 + index * 20;
    return {
      weight: base, onMat: base + 1, start: base + 2,
      away: { name: base + 3, rank: base + 4, detail: base + 5, points: base + 6, won: base + 7 },
      home: { name: base + 8, rank: base + 9, detail: base + 10, points: base + 11, won: base + 12 },
    };
  },
} as const;

type Radii = [number, number, number, number];

const AWAY_RADII: Radii = [OUTER_RADIUS, INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS];
const HOME_RADII: Radii = [INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS, OUTER_RADIUS];
const INNER_RADII: Radii = [INNER_RADIUS, INNER_RADIUS, INNER_RADIUS, INNER_RADIUS];
const SQUARE_RADII: Radii = [0, 0, 0, 0];
const CHIP_RADII: Radii = [4, 4, 4, 4];

const teamElements = (side: Side) => {
  const away = side === 'away';
  const base = away ? 100 : 200;
  return {
    side, name: away ? 'Away' : 'Home', data: away ? AWAY : HOME, score: dualScore(side),
    x: away ? 0 : HOME_X, radii: away ? AWAY_RADII : HOME_RADII,
    towardSeam: away ? 1 : -1,
    panel: id(base), content: id(base + 1), stripe: id(base + 2), hairline: id(base + 3), tint: id(base + 4),
    logo: id(base + 5), scoreGroup: id(base + 7), recordGroup: id(base + 8),
    schoolReveal: id(base + 10), mascotReveal: id(base + 11), scoreReveal: id(base + 12), lineReveal: id(base + 13),
    recordReveal: id(base + 14), conferenceReveal: id(base + 15), lineupChip: id(base + 16), liveChip: id(base + 17),
    schoolStyle: id(base + 20), mascotStyle: id(base + 21), scoreStyle: id(base + 22), lineStyle: id(base + 23),
    recordStyle: id(base + 24), conferenceStyle: id(base + 25),
    logoAsset: away ? AWAY_LOGO_ASSET : HOME_LOGO_ASSET,
    property: away
      ? {
        school: P.awaySchool, mascot: P.awayMascot, score: P.awayScore, record: P.awayRecord,
        conferenceRecord: P.awayConferenceRecord, logo: P.awayLogo, primary: P.awayPrimaryColor, secondary: P.awaySecondaryColor,
      }
      : {
        school: P.homeSchool, mascot: P.homeMascot, score: P.homeScore, record: P.homeRecord,
        conferenceRecord: P.homeConferenceRecord, logo: P.homeLogo, primary: P.homePrimaryColor, secondary: P.homeSecondaryColor,
      },
  };
};
const TEAMS = [teamElements('away'), teamElements('home')] as const;
type Team = (typeof TEAMS)[number];

// Per-row elements, 3000 + 100 per row.
const rowElements = (index: number) => {
  const base = 3000 + index * 100;
  const sideElements = (offset: number) => ({
    winNode: id(base + offset + 2), winTint: id(base + offset + 3),
    detailGate: id(base + offset + 4), detail: id(base + offset + 5), name: id(base + offset + 6), points: id(base + offset + 7),
    detailStyle: id(base + offset + 30), rankStyle: id(base + offset + 31), nameStyle: id(base + offset + 32), pointsStyle: id(base + offset + 33),
    detailReveal: id(base + offset + 50), nameReveal: id(base + offset + 51), pointsReveal: id(base + offset + 52), rankReveal: id(base + offset + 53),
  });
  return {
    index, name: `Row ${index + 1}`, state: STATES[index]!, property: P.row(index),
    node: id(base), gate: id(base + 1),
    matCell: id(base + 20), matOutline: id(base + 21),
    weightDimAway: id(base + 22), weightDimHome: id(base + 23),
    plainOuter: id(base + 24), plainInner: id(base + 25), startOuter: id(base + 26), startInner: id(base + 27), matGroup: id(base + 28),
    plainStyle: id(base + 70), startWeightStyle: id(base + 71), startTagStyle: id(base + 72), matWeightStyle: id(base + 73), matTagStyle: id(base + 74),
    plainReveal: id(base + 80), startWeightReveal: id(base + 81), startTagReveal: id(base + 82), matWeightReveal: id(base + 83), matTagReveal: id(base + 84),
    away: sideElements(0), home: sideElements(10),
  };
};
const ROWS = BOUTS.map((_, index) => rowElements(index));
type Row = (typeof ROWS)[number];

// --- markup helpers -------------------------------------------------------------------

const rectangle = (width: number, height: number, radii: Radii, position = '') =>
  `<Rectangle${position} width="${width}" height="${height}" originX="0" originY="0" linkCornerRadius="false" cornerRadiusTL="${radii[0]}" cornerRadiusTR="${radii[1]}" cornerRadiusBL="${radii[2]}" cornerRadiusBR="${radii[3]}"/>`;

const bound = (property: number, key: number, converterId = '') =>
  `<DataBindContext sourcePathIds="${pathTo(property)}" propertyKey="${key}"${converterId ? ` converterId="${converterId}"` : ''}/>`;

const glazeFill = (height: number) =>
  `<Fill><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="4D000000" position="1"/></LinearGradient></Fill>`;

const glaze = (name: string, width: number, height: number, radii: Radii, strokeTop = '73FFFFFF') => `<Shape name="${name} Glaze" x="0" y="0">
    ${rectangle(width, height, radii)}
    ${glazeFill(height)}
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="${strokeTop}" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>`;

const backing = (name: string, x: number, width: number, radii: Radii) => `<Shape name="${name} Backing" x="${x}" y="0">
    ${rectangle(width, CARD_HEIGHT, radii)}
    <Fill><SolidColor colorValue="D10E1116"/></Fill>
  </Shape>`;
const AWAY_BACKING_RADII: Radii = [OUTER_RADIUS, 0, OUTER_RADIUS, 0];
const HOME_BACKING_RADII: Radii = [0, OUTER_RADIUS, 0, OUTER_RADIUS];

const underlay = (name: string, width: number, height: number, radii: Radii) =>
  `<Shape name="${name}" x="0" y="0">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="59000000"/></Fill>
  </Shape>`;

const rise = (name: string, rangeId: string) =>
  `<TextModifierGroup name="${name} Rise" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="14"><TextModifierRange name="${name} Reveal" id="${rangeId}" unitsValue="1" modifyFrom="1" modifyTo="2" falloffFrom="1.4" falloffTo="2"/></TextModifierGroup>`;

type Run = {
  styleId: string; font: string; size: number; spacing: number; color: string; value: string;
  property?: number; converterId?: string; shadow?: boolean;
};
// A soft drop shadow under the big numbers, so they stand off the crest behind them: a feathered
// copy of the glyphs drawn first, the crisp fill over it.
const TEXT_SHADOW = '<Fill fillRule="clockwise"><SolidColor colorValue="CC000000"/><Feather strength="28" offsetY="12"/></Fill>';
/** A fixed-width line that shrinks to fit; each run has its own style. */
const text = (o: {
  name: string; x: number; y: number; width: number; size: number; reveal: string; align?: 'center' | 'right'; runs: Run[];
}) => `<Text name="${o.name}" x="${o.x}" y="${o.y}" originValue="baseline" wrapValue="noWrap" width="${o.width}" height="${Math.round(o.size * 1.2)}" sizingValue="fixed" overflowValue="fitFontSize"${o.align ? ` alignValue="${o.align}"` : ''}>
    ${o.runs.filter((r, i) => o.runs.findIndex((q) => q.styleId === r.styleId) === i).map((r) => `<TextStylePaint id="${r.styleId}" fontAssetId="${r.font}" fontSize="${r.size}" letterSpacing="${r.spacing}">${r.shadow ? TEXT_SHADOW : ''}<Fill><SolidColor colorValue="${r.color}"/></Fill></TextStylePaint>`).join('')}
    ${o.runs.map((r, i) => `<TextValueRun name="${o.name} Run ${i + 1}" styleId="${r.styleId}" text="${r.value}">${r.property === undefined ? '' : bound(r.property, TEXT, r.converterId)}</TextValueRun>`).join('')}
    ${rise(o.name, o.reveal)}</Text>`;

const single = (o: {
  name: string; x: number; y: number; width: number; font: string; size: number; spacing: number; color: string;
  styleId: string; value: string; property?: number; reveal: string; align?: 'center' | 'right'; shadow?: boolean;
}) => text({ ...o, runs: [{ styleId: o.styleId, font: o.font, size: o.size, spacing: o.spacing, color: o.color, value: o.value, property: o.property, shadow: o.shadow }] });

/** A node whose opacity follows a boolean through a converter. */
const gated = (name: string, nodeId: string, property: number, converterId: string, children: string, visible: boolean) =>
  `<Node name="${name}" id="${nodeId}" x="0" y="0" opacity="${visible ? 1 : 0}">${bound(property, OPACITY, converterId)}
  ${children}
</Node>`;


// --- team panels ----------------------------------------------------------------------

const RECORD_TEXT_WIDTH = RECORD_CHIP_WIDTH - 20;
const RECORD_TEXT_X = (TEAM_WIDTH - RECORD_TEXT_WIDTH) / 2;
const recordChip = (t: Team, y: number) => `<Shape name="${t.name} Record Chip Fill" x="${(TEAM_WIDTH - RECORD_CHIP_WIDTH) / 2}" y="${y}">
      ${rectangle(RECORD_CHIP_WIDTH, RECORD_CHIP_HEIGHT, CHIP_RADII)}
      <Fill><SolidColor colorValue="${RECORD_CHIP_COLOR}"/></Fill>
    </Shape>`;

const teamPanel = (t: Team) => {
  const stripeX = t.side === 'away' ? TEAM_WIDTH : 0;
  const stripeOrigin = t.side === 'away' ? 1 : 0;
  return `<Node name="${t.name} Panel" id="${t.panel}" x="${t.x}" y="0">
  <ClippingShape name="${t.name} Reveal Clip" sourceId="${REVEAL_MASK}"/>
  <Shape name="${t.name} Stripe" id="${t.stripe}" x="${stripeX}" y="0">
    <Rectangle width="${TEAM_WIDTH}" height="${STRIPE_HEIGHT}" originX="${stripeOrigin}" originY="0"/>
    <Fill><SolidColor colorValue="${t.data.secondary}">${bound(t.property.secondary, COLOR)}</SolidColor></Fill>
    <ClippingShape name="${t.name} Stripe Clip" sourceId="${t.tint}"/>
  </Shape>
  <Shape name="${t.name} Stripe Hairline" id="${t.hairline}" x="${stripeX}" y="${STRIPE_HEIGHT}">
    <Rectangle width="${TEAM_WIDTH}" height="1" originX="${stripeOrigin}" originY="0"/>
    <Fill><SolidColor colorValue="59FFFFFF"/></Fill>
    <ClippingShape name="${t.name} Stripe Hairline Clip" sourceId="${t.tint}"/>
  </Shape>
  <Node name="${t.name} Content" id="${t.content}" x="0" y="0">
    ${single({ name: `${t.name} School`, x: 20, y: 84, width: TEAM_WIDTH - 40, font: FONT_BOLD, size: 46, spacing: 0.5, color: '99FFFFFF', styleId: t.schoolStyle, value: t.data.school, property: t.property.school, reveal: t.schoolReveal, align: 'center' })}
    ${single({ name: `${t.name} Mascot`, x: 22, y: 142, width: TEAM_WIDTH - 44, font: FONT_BOLD, size: 62, spacing: 0.5, color: 'FFFFFFFF', styleId: t.mascotStyle, value: t.data.mascot, property: t.property.mascot, reveal: t.mascotReveal, align: 'center' })}
    <!-- Live and final: the dual score, with both records on one line under it. -->
    ${gated(`${t.name} Score Group`, t.scoreGroup, P.showScore, TO_NUMBER, `
    ${single({ name: `${t.name} Score`, x: 16, y: 660, width: TEAM_WIDTH - 32, font: FONT_BOLD, size: 230, spacing: 0.5, color: 'FFFFFFFF', styleId: t.scoreStyle, value: t.score, property: t.property.score, reveal: t.scoreReveal, align: 'center', shadow: true })}
    ${text({
      name: `${t.name} Record Line`, x: RECORD_TEXT_X, y: 714, width: RECORD_TEXT_WIDTH, size: 30, reveal: t.lineReveal, align: 'center', runs: [
        { styleId: t.lineStyle, font: FONT_BOLD, size: 30, spacing: 0.5, color: 'FFFFFFFF', value: t.data.record, property: t.property.record },
        { styleId: t.lineStyle, font: FONT_BOLD, size: 30, spacing: 0.5, color: 'FFFFFFFF', value: '  ·  ', property: t.property.conferenceRecord, converterId: RECORD_SEPARATOR },
        { styleId: t.lineStyle, font: FONT_BOLD, size: 30, spacing: 0.5, color: 'FFFFFFFF', value: t.data.conferenceRecord, property: t.property.conferenceRecord },
      ],
    })}`, true)}
    <!-- Lineup: the season record big, the conference record under it. -->
    ${gated(`${t.name} Record Group`, t.recordGroup, P.showScore, WHEN_FALSE, `
    ${single({ name: `${t.name} Record`, x: 16, y: 610, width: TEAM_WIDTH - 32, font: FONT_BOLD, size: 150, spacing: 0.5, color: 'FFFFFFFF', styleId: t.recordStyle, value: t.data.record, property: t.property.record, reveal: t.recordReveal, align: 'center', shadow: true })}
    ${single({ name: `${t.name} Conference Record`, x: RECORD_TEXT_X, y: 676, width: RECORD_TEXT_WIDTH, font: FONT_BOLD, size: 42, spacing: 0.5, color: 'FFFFFFFF', styleId: t.conferenceStyle, value: t.data.conferenceRecord, property: t.property.conferenceRecord, reveal: t.conferenceReveal, align: 'center' })}`, false)}
    <!-- Below the text: the record chips, then the crest. -->
    ${gated(`${t.name} Live Record Chip`, t.liveChip, P.showScore, TO_NUMBER, recordChip(t, 678), true)}
    ${gated(`${t.name} Lineup Record Chip`, t.lineupChip, P.showScore, WHEN_FALSE, recordChip(t, 639), false)}
    <Node name="${t.name} Logo Group" id="${t.logo}" x="${PANEL_CENTRE + (t.side === 'away' ? -1 : 1) * CREST_X_OFFSET}" y="${CREST_Y}">
      <ClippingShape name="${t.name} Crest Clip" sourceId="${t.tint}"/>
      <Image name="${t.name} Logo" x="0" y="0" opacity="${CREST_OPACITY}" scaleX="${CREST_SCALE}" scaleY="${CREST_SCALE}" assetId="${t.logoAsset}">${bound(t.property.logo, IMAGE)}</Image>
    </Node>
  </Node>
  ${glaze(t.name, TEAM_WIDTH, CARD_HEIGHT, t.radii)}
  <Shape name="${t.name} Tint" id="${t.tint}" x="0" y="0" opacity="${TINT_OPACITY}">
    ${rectangle(TEAM_WIDTH, CARD_HEIGHT, t.radii)}
    <Fill><SolidColor colorValue="${t.data.primary}">${bound(t.property.primary, COLOR)}</SolidColor></Fill>
  </Shape>
  ${underlay(`${t.name} Underlay`, TEAM_WIDTH, CARD_HEIGHT, t.radii)}
  ${t.side === 'away'
    ? backing(t.name, 0, TEAM_WIDTH + GAP / 2, AWAY_BACKING_RADII)
    : backing(t.name, -GAP / 2, TEAM_WIDTH + GAP / 2, HOME_BACKING_RADII)}
</Node>`;
};

// --- table ----------------------------------------------------------------------------

const titleStrip = `<Node name="Title Strip" id="${TITLE_STRIP}" x="0" y="0">
  ${single({ name: 'Title', x: 24, y: 43, width: COLUMN_WIDTH - 48, font: FONT_BOLD, size: 40, spacing: 1, color: 'FFFFFFFF', styleId: TITLE_STYLE, value: TITLE, property: P.title, reveal: TITLE_REVEAL, align: 'center' })}
</Node>`;

/**
 * One wrestler's half of a row. The detail at the outer edge shows the season record, or
 * the result once this wrestler wins; it hides when the other wrestler wins. The name
 * dims when the other wrestler wins. The team points show beside the weight on a win.
 */
const wrestlerCell = (r: Row, side: Side) => {
  const e = r[side];
  const s = r.state[side];
  const p = r.property[side];
  const other = side === 'away' ? r.property.home : r.property.away;
  const otherWon = side === 'away' ? r.state.home.won : r.state.away.won;
  const away = side === 'away';
  const label = `${r.name} ${away ? 'Away' : 'Home'}`;
  const detailX = away ? DETAIL_INSET : COLUMN_WIDTH - DETAIL_INSET - DETAIL_WIDTH;
  const nameX = away ? AWAY_NAME_RIGHT - NAME_WIDTH : HOME_NAME_LEFT;
  const pointsCentre = away ? AWAY_POINTS_CENTRE : HOME_POINTS_CENTRE;
  return `${gated(`${label} Detail Gate`, e.detailGate, other.won, WHEN_FALSE, `<Node name="${label} Detail" id="${e.detail}" x="0" y="0" opacity="${s.won ? 0.9 : 0.6}">${bound(p.won, OPACITY, DETAIL)}
    ${single({ name: `${label} Detail`, x: detailX, y: 41, width: DETAIL_WIDTH, font: FONT_REGULAR, size: 26, spacing: 2, color: 'FFFFFFFF', styleId: e.detailStyle, value: s.detail, property: p.detail, reveal: e.detailReveal, align: away ? undefined : 'right' })}
  </Node>`, !otherWon)}
  <Node name="${label} Name" id="${e.name}" x="0" y="0" opacity="${otherWon ? 0.5 : 1}">${bound(other.won, OPACITY, DIM)}
    ${single({ name: `${label} Name`, x: nameX, y: 43, width: NAME_WIDTH, font: FONT_BOLD, size: 34, spacing: 0.5, color: 'FFFFFFFF', styleId: e.nameStyle, value: s.name, property: p.name, reveal: e.nameReveal, align: away ? 'right' : undefined })}
    ${text({
      name: `${label} Rank`, x: away ? AWAY_RANK_X : HOME_RANK_X, y: 43, width: RANK_WIDTH, size: 26, reveal: e.rankReveal, align: away ? undefined : 'right', runs: [
        { styleId: e.rankStyle, font: FONT_REGULAR, size: 26, spacing: 1, color: 'B3FFFFFF', value: s.rank ? `#${s.rank}` : '', property: p.rank, converterId: RANK },
      ],
    })}
  </Node>
  ${gated(`${label} Points`, e.points, p.won, TO_NUMBER, single({ name: `${label} Points`, x: pointsCentre - POINTS_WIDTH / 2, y: 45, width: POINTS_WIDTH, font: FONT_BOLD, size: 40, spacing: 0.5, color: 'FFFFFFFF', styleId: e.pointsStyle, value: s.points, property: p.points, reveal: e.pointsReveal, align: 'center' }), s.won)}`;
};

/** The weight alone, or raised over a tag. */
const weightText = (r: Row, name: string, styleId: string, reveal: string, y: number, size: number) =>
  single({ name: `${r.name} ${name}`, x: WEIGHT_X + 10, y, width: WEIGHT_WIDTH - 20, font: FONT_BOLD, size, spacing: 0.5, color: 'FFFFFFFF', styleId, value: r.state.weight, property: r.property.weight, reveal, align: 'center' });
const tagText = (r: Row, name: string, value: string, styleId: string, reveal: string) =>
  single({ name: `${r.name} ${name}`, x: WEIGHT_X + 6, y: 53, width: WEIGHT_WIDTH - 12, font: FONT_REGULAR, size: 16, spacing: 2, color: 'D9FFFFFF', styleId, value, reveal, align: 'center' });

/**
 * The weight column. Exactly one of three versions shows: on the mat (weight over
 * `ON THE MAT`), the start (weight over `START`, unless on the mat), or the weight alone.
 * A finished bout's weight dims a little.
 */
const weightCell = (r: Row) => {
  const st = r.state;
  const p = r.property;
  return `<Node name="${r.name} Weight Dim Away" id="${r.weightDimAway}" x="0" y="0" opacity="${st.away.won ? 0.75 : 1}">${bound(p.away.won, OPACITY, WEIGHT_DIM)}
  <Node name="${r.name} Weight Dim Home" id="${r.weightDimHome}" x="0" y="0" opacity="${st.home.won ? 0.75 : 1}">${bound(p.home.won, OPACITY, WEIGHT_DIM)}
    ${gated(`${r.name} On The Mat`, r.matGroup, p.onMat, TO_NUMBER, `${weightText(r, 'Mat Weight', r.matWeightStyle, r.matWeightReveal, 35, 32)}
    ${tagText(r, 'Mat Tag', 'ON THE MAT', r.matTagStyle, r.matTagReveal)}`, st.onMat)}
    ${gated(`${r.name} Start`, r.startOuter, p.start, TO_NUMBER, gated(`${r.name} Start Off The Mat`, r.startInner, p.onMat, WHEN_FALSE, `${weightText(r, 'Start Weight', r.startWeightStyle, r.startWeightReveal, 35, 32)}
    ${tagText(r, 'Start Tag', 'START', r.startTagStyle, r.startTagReveal)}`, !st.onMat), st.start)}
    ${gated(`${r.name} Plain`, r.plainOuter, p.onMat, WHEN_FALSE, gated(`${r.name} Plain Not Start`, r.plainInner, p.start, WHEN_FALSE, weightText(r, 'Weight', r.plainStyle, r.plainReveal, 43, 34), !st.start), !st.onMat)}
  </Node>
</Node>`;
};

/** The winner's cell: the team tint out to the hairlines, with the glaze fill. */
const winTint = (r: Row, side: Side, t: Team) => {
  const e = r[side];
  const x = side === 'away' ? 0 : HOME_CELL_X;
  return `<Node name="${r.name} ${t.name} Win" id="${e.winNode}" x="${x}" y="0" opacity="${TINT_OPACITY}">
    <Shape name="${r.name} ${t.name} Win Tint" id="${e.winTint}" x="0" y="${-GAP / 2}" opacity="${r.state[side].won ? 1 : 0}">${bound(r.property[side].won, OPACITY, TO_NUMBER)}
      ${rectangle(CELL_WIDTH, ROW_HEIGHT + GAP, SQUARE_RADII)}
      <Fill><SolidColor colorValue="${t.data.primary}">${bound(t.property.primary, COLOR)}</SolidColor></Fill>
      ${glazeFill(ROW_HEIGHT + GAP)}
    </Shape>
  </Node>`;
};

const boutRow = (r: Row) => `<Node name="${r.name}" id="${r.node}" x="0" y="${rowY(r.index)}">
  ${wrestlerCell(r, 'away')}
  ${weightCell(r)}
  ${wrestlerCell(r, 'home')}
  <!-- The marks: the outline and lit weight cell of the bout on the mat, and the
       winner's tint. The intro fades them in after the text. -->
  <Node name="${r.name} Marks" id="${r.gate}" x="0" y="0">
    <Shape name="${r.name} Mat Outline" id="${r.matOutline}" x="1" y="-1" opacity="${r.state.onMat ? 1 : 0}">${bound(r.property.onMat, OPACITY, TO_NUMBER)}
      ${rectangle(COLUMN_WIDTH - 2, ROW_HEIGHT + 2, SQUARE_RADII)}
      <Stroke thickness="2"><SolidColor colorValue="${MAT_OUTLINE_COLOR}"/></Stroke>
    </Shape>
    <Shape name="${r.name} Mat Weight Cell" id="${r.matCell}" x="${WEIGHT_X}" y="${-GAP / 2}" opacity="${r.state.onMat ? 1 : 0}">${bound(r.property.onMat, OPACITY, TO_NUMBER)}
      ${rectangle(WEIGHT_WIDTH, ROW_HEIGHT + GAP, SQUARE_RADII)}
      <Fill><SolidColor colorValue="${MAT_CELL_COLOR}"/></Fill>
    </Shape>
    ${winTint(r, 'away', TEAMS[0])}
    ${winTint(r, 'home', TEAMS[1])}
  </Node>
</Node>`;

const PINNED = 'positionTypeValue="absolute" positionLeft="0" positionLeftUnitsValue="points" positionTop="0" positionTopUnitsValue="points"';

// A full-colour logo sits on the white chip (`sponsorChip`). A white wordmark made for dark glass
// sits on the strip itself, with no chip. With no sponsor (`showSponsor` false) the strip is bare.
const sponsorStrip = `<Node name="Sponsor Strip" id="${SPONSOR_STRIP}" x="0" y="${STRIP_Y}">
  <Node name="Sponsor Sliding Content" id="${SPONSOR_CONTENT}" x="0" y="0">
    <ClippingShape name="Sponsor Slide Clip" sourceId="${SPONSOR_MASK}"/>
    ${gated('Sponsor Presence', SPONSOR_PRESENCE, P.showSponsor, TO_NUMBER, `${single({ name: 'Sponsor Label', x: SPONSOR_LABEL_X, y: 38, width: SPONSOR_LABEL_WIDTH, font: FONT_REGULAR, size: 22, spacing: 3, color: 'A6FFFFFF', styleId: SPONSOR_LABEL_STYLE, value: 'PRESENTED BY', reveal: SPONSOR_LABEL_REVEAL, align: 'right' })}
    <Node name="Sponsor Chip" id="${SPONSOR_CHIP}" x="${CHIP_X}" y="${CHIP_INSET}">
      <Node name="Sponsor Logo Box" x="${(CHIP_WIDTH - SPONSOR_BOX_WIDTH) / 2}" y="${(CHIP_HEIGHT - SPONSOR_BOX_HEIGHT) / 2}">
        <LayoutComponent name="Sponsor Logo Frame" id="${SPONSOR_FRAME}" width="${SPONSOR_BOX_WIDTH}" height="${SPONSOR_BOX_HEIGHT}" styleId="${SPONSOR_FRAME_STYLE}">
          <LayoutComponentStyle name="Sponsor Logo Frame Style" id="${SPONSOR_FRAME_STYLE}" ${PINNED}/>
          <Image name="Sponsor Logo" id="${SPONSOR_LOGO}" fit="contain" alignmentX="0" alignmentY="0" assetId="${SPONSOR_ASSET}">${bound(P.sponsorLogo, IMAGE)}</Image>
        </LayoutComponent>
      </Node>
      ${gated('Sponsor Chip Body', SPONSOR_CHIP_BODY, P.sponsorChip, TO_NUMBER, `<Shape name="Sponsor Chip Fill" x="0" y="0">
        ${rectangle(CHIP_WIDTH, CHIP_HEIGHT, CHIP_RADII)}
        <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${CHIP_HEIGHT}"><GradientStop colorValue="FFFFFFFF" position="0"/><GradientStop colorValue="FFE9ECF0" position="1"/></LinearGradient></Fill>
      </Shape>`, true)}
    </Node>`, true)}
  </Node>
</Node>`;

const columnHairlines = `<Shape name="Table Hairlines" x="0" y="0">
  ${DIVIDER_YS.map((y) => rectangle(COLUMN_WIDTH, 1, SQUARE_RADII, ` x="0" y="${y}"`)).join('\n  ')}
  <Fill><SolidColor colorValue="${HAIRLINE_COLOR}"/></Fill>
</Shape>`;

const labelBand = `<Shape name="Table Weight Band" x="${WEIGHT_X}" y="${LABEL_BAND_Y}">
  ${rectangle(WEIGHT_WIDTH, LABEL_BAND_HEIGHT, SQUARE_RADII)}
  <Fill><SolidColor colorValue="${LABEL_BAND_COLOR}"/></Fill>
</Shape>`;


const column = `<Node name="Table" id="${COLUMN}" x="${COLUMN_X}" y="0">
  <ClippingShape name="Table Reveal Clip" sourceId="${REVEAL_MASK}"/>
  ${columnHairlines}
  ${titleStrip}
${ROWS.map(boutRow).join('\n')}
  ${sponsorStrip}
  ${labelBand}
  ${glaze('Table', COLUMN_WIDTH, CARD_HEIGHT, INNER_RADII, '59FFFFFF')}
  ${backing('Table', -GAP / 2, COLUMN_WIDTH + GAP, SQUARE_RADII)}
</Node>`;

const silhouette = rectangle(CARD_WIDTH, CARD_HEIGHT, [OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS], ' x="0" y="0"');

// --- timelines ------------------------------------------------------------------------

type Key = { frame: number; value: number; ease?: string; linear?: boolean };
type Track = { objectId: string; propertyKey: number; keys: Key[] };

const renderTrack = ({ objectId, propertyKey, keys }: Track) => {
  const frames = keys.map(({ frame, value, ease, linear }) => {
    if (ease) return `    <KeyFrameDouble frame="${frame}" value="${value}" interpolationType="cubic">${ease}</KeyFrameDouble>`;
    return `    <KeyFrameDouble frame="${frame}" value="${value}" interpolationType="${linear ? 'linear' : 'hold'}"/>`;
  });
  return `  <KeyedObject objectId="${objectId}"><KeyedProperty propertyKey="${propertyKey}">\n${frames.join('\n')}\n  </KeyedProperty></KeyedObject>`;
};

const hold = (objectId: string, propertyKey: number, value: number): Track =>
  ({ objectId, propertyKey, keys: [{ frame: 0, value }] });
const move = (objectId: string, propertyKey: number, from: number, to: number, start: number, end: number, ease: string): Track => ({
  objectId, propertyKey,
  keys: start > 0
    ? [{ frame: 0, value: from }, { frame: start, value: from, ease }, { frame: end, value: to }]
    : [{ frame: 0, value: from, ease }, { frame: end, value: to }],
});
const scale = (objectId: string, from: number, to: number, start: number, end: number, ease: string): Track[] =>
  [move(objectId, SCALE_X, from, to, start, end, ease), move(objectId, SCALE_Y, from, to, start, end, ease)];
/** Text behind a leading edge. */
const reveal = (rangeId: string, start: number, end: number): Track[] => [
  move(rangeId, MODIFY_FROM, 0, 1, start, end, EASE_OUT),
  move(rangeId, FALLOFF_FROM, 0.4, 1.4, start, end, EASE_OUT),
];
/** Text that waits on open glass: the ramp starts wholly before the line. */
const revealOnGlass = (rangeId: string, start: number, end: number): Track[] => [
  move(rangeId, MODIFY_FROM, -0.4, 1, start, end, EASE_OUT),
  move(rangeId, FALLOFF_FROM, 0, 1.4, start, end, EASE_OUT),
];
const revealed = (rangeId: string): Track[] => [hold(rangeId, MODIFY_FROM, 1), hold(rangeId, FALLOFF_FROM, 1.4)];
const closing = (objectId: string, propertyKey: number, from: number, to: number, start: number, end: number) =>
  move(objectId, propertyKey, from, to, start, end, EASE_IN);

const teamRanges = (t: Team) => [t.schoolReveal, t.mascotReveal, t.scoreReveal, t.lineReveal, t.recordReveal, t.conferenceReveal];
const weightRanges = (r: Row) => [r.plainReveal, r.startWeightReveal, r.startTagReveal, r.matWeightReveal, r.matTagReveal];
const wrestlerRanges = (r: Row) => (['away', 'home'] as const).flatMap((s) => [r[s].detailReveal, r[s].rankReveal, r[s].nameReveal, r[s].pointsReveal]);
const RANGES = [
  TITLE_REVEAL, SPONSOR_LABEL_REVEAL,
  ...TEAMS.flatMap(teamRanges),
  ...ROWS.flatMap((r) => [...weightRanges(r), ...wrestlerRanges(r)]),
];
const GATES = ROWS.map((r) => r.gate);
const EDGE_LIGHTS = [AWAY_EDGE_LIGHT, HOME_EDGE_LIGHT];
const STRIPES = TEAMS.flatMap((t) => [t.stripe, t.hairline]);

const edgeFlare = (fadeFrom: number, fadeTo: number): Key[] => [
  { frame: 0, value: 0, linear: true }, { frame: 2, value: 1, linear: true },
  { frame: fadeFrom, value: 1, ease: EASE_OUT }, { frame: fadeTo, value: 0, linear: true },
];
const edgeClosing: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 6, value: 0, linear: true },
  { frame: 10, value: 0.45, linear: true }, { frame: 22, value: 0.45, linear: true }, { frame: 24, value: 0, linear: true },
];

const intro: Track[] = [
  hold(CONTENT, OPACITY, 1),
  move(REVEAL_MASK_RECTANGLE, PATH_WIDTH, 0, MASK_WIDTH, WIPE_START, WIPE_END, EASE_WIPE),
  move(AWAY_EDGE, X, SEAM_X, -8, WIPE_START, WIPE_END, EASE_WIPE),
  move(HOME_EDGE, X, SEAM_X, CARD_WIDTH + 8, WIPE_START, WIPE_END, EASE_WIPE),
  ...EDGE_LIGHTS.flatMap((light): Track[] => [
    move(light, SCALE_Y, 0, 1, 0, 16, EASE_OUT),
    { objectId: light, propertyKey: OPACITY, keys: edgeFlare(18, 42) },
  ]),
  ...reveal(TITLE_REVEAL, 14, 40),
  ...TEAMS.flatMap((t): Track[] => [
    move(t.content, X, t.towardSeam * CONTENT_DRIFT, 0, 14, 64, EASE_OUT),
    ...scale(t.logo, 1.12, 1, 22, 70, EASE_OUT),
    move(t.logo, OPACITY, 0, 1, 22, 42, EASE_OUT),
    move(t.stripe, SCALE_X, 0, 1, 24, 50, EASE_WIPE),
    move(t.hairline, SCALE_X, 0, 1, 24, 50, EASE_WIPE),
    ...reveal(t.schoolReveal, 26, 48),
    ...reveal(t.mascotReveal, 28, 54),
    ...reveal(t.scoreReveal, 32, 58),
    ...reveal(t.recordReveal, 32, 58),
    ...reveal(t.lineReveal, 38, 62),
    ...reveal(t.conferenceReveal, 38, 62),
  ]),
  // The weights rise first, then the wrestlers, row by row from the top; the marks light last.
  ...ROWS.flatMap((r): Track[] => {
    const i = r.index;
    return [
      ...weightRanges(r).flatMap((range) => revealOnGlass(range, 16 + 2 * i, 36 + 2 * i)),
      ...wrestlerRanges(r).flatMap((range) => revealOnGlass(range, 22 + 2 * i, 44 + 2 * i)),
      move(r.gate, OPACITY, 0, 1, 46 + 2 * i, 62 + 2 * i, EASE_OUT),
    ];
  }),
  move(SPONSOR_CONTENT, Y, -SPONSOR_SLIDE, 0, 30, 54, EASE_OUT),
  ...reveal(SPONSOR_LABEL_REVEAL, 36, 56),
  move(SPONSOR_LOGO, OPACITY, 0, 1, 30, 54, EASE_OUT),
  move(INTRO_SWEEP, X, SWEEP_START, SWEEP_END, 44, INTRO_FRAMES, EASE_SWEEP),
  {
    objectId: INTRO_SWEEP, propertyKey: OPACITY, keys: [
      { frame: 0, value: 0, linear: true }, { frame: 44, value: 0, linear: true }, { frame: 50, value: 0.65, linear: true },
      { frame: INTRO_FRAMES - 10, value: 0.65, linear: true }, { frame: INTRO_FRAMES, value: 0, linear: true },
    ],
  },
];

const settledRanges = RANGES.flatMap(revealed);
const settledGates = GATES.map((gate) => hold(gate, OPACITY, 1));
const settledSweep = [hold(INTRO_SWEEP, X, SWEEP_END), hold(INTRO_SWEEP, OPACITY, 0)];

const settled: Track[] = [
  hold(CONTENT, OPACITY, 1),
  hold(REVEAL_MASK_RECTANGLE, PATH_WIDTH, MASK_WIDTH),
  hold(AWAY_EDGE, X, -8),
  hold(HOME_EDGE, X, CARD_WIDTH + 8),
  ...EDGE_LIGHTS.flatMap((light) => [hold(light, SCALE_Y, 1), hold(light, OPACITY, 0)]),
  ...TEAMS.flatMap((t) => [
    hold(t.content, X, 0),
    hold(t.logo, SCALE_X, 1), hold(t.logo, SCALE_Y, 1), hold(t.logo, OPACITY, 1),
  ]),
  ...STRIPES.map((stripe) => hold(stripe, SCALE_X, 1)),
  ...settledGates,
  hold(SPONSOR_CONTENT, Y, 0),
  hold(SPONSOR_LOGO, OPACITY, 1),
  ...settledRanges,
  ...settledSweep,
];

const outro: Track[] = [
  { objectId: CONTENT, propertyKey: OPACITY, keys: [{ frame: 0, value: 1 }, { frame: OUTRO_FRAMES, value: 0 }] },
  closing(REVEAL_MASK_RECTANGLE, PATH_WIDTH, MASK_WIDTH, 0, 2, OUTRO_FRAMES),
  closing(AWAY_EDGE, X, -8, SEAM_X, 2, OUTRO_FRAMES),
  closing(HOME_EDGE, X, CARD_WIDTH + 8, SEAM_X, 2, OUTRO_FRAMES),
  ...EDGE_LIGHTS.flatMap((light): Track[] => [hold(light, SCALE_Y, 1), { objectId: light, propertyKey: OPACITY, keys: edgeClosing }]),
  ...TEAMS.flatMap((t): Track[] => [
    closing(t.content, X, 0, t.towardSeam * 24, 0, OUTRO_FRAMES),
    closing(t.logo, SCALE_X, 1, 1.06, 0, 16), closing(t.logo, SCALE_Y, 1, 1.06, 0, 16),
    closing(t.logo, OPACITY, 1, 0, 0, 16),
  ]),
  ...STRIPES.map((stripe) => closing(stripe, SCALE_X, 1, 0, 6, 22)),
  ...settledGates,
  closing(SPONSOR_CONTENT, Y, 0, -SPONSOR_SLIDE, 0, 18),
  hold(SPONSOR_LOGO, OPACITY, 1),
  ...settledRanges,
  ...settledSweep,
];

const hidden: Track[] = [
  hold(CONTENT, OPACITY, 0),
  ...EDGE_LIGHTS.map((light) => hold(light, OPACITY, 0)),
  hold(INTRO_SWEEP, OPACITY, 0),
];

const animation = (name: string, local: number, duration: number, loop: 'oneShot' | 'loop', tracks: Track[]) =>
  `<LinearAnimation name="${name}" id="${id(local)}" fps="60" duration="${duration}" loopValue="${loop}">\n${tracks.map(renderTrack).join('\n')}\n</LinearAnimation>`;

// --- state machine --------------------------------------------------------------------

const onAir = (value: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${value}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bound(P.isPlaying, 634)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const ID = { hold: 30, intro: 31, outro: 32, hidden: 33 } as const;
const STATE = { hold: 40, intro: 41, outro: 42, hidden: 43 } as const;

const stateMachine = `<StateMachine name="Dual Scorecard" id="${id(7)}">
<StateMachineLayer name="Display">
  <AnyState x="820" y="-120"/><ExitState x="940" y="-120"/>
  <EntryState x="0" y="0"><StateTransition stateToId="${id(STATE.hidden)}"/></EntryState>
  <AnimationState x="180" y="140" id="${id(STATE.hidden)}" animationId="${id(ID.hidden)}"><StateTransition stateToId="${id(STATE.intro)}" duration="0">${onAir('equal')}</StateTransition></AnimationState>
  <AnimationState x="180" y="0" id="${id(STATE.intro)}" animationId="${id(ID.intro)}" reset="true">
    <StateTransition stateToId="${id(STATE.hold)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/>
    <StateTransition stateToId="${id(STATE.outro)}" duration="0">${onAir('notEqual')}</StateTransition>
  </AnimationState>
  <AnimationState x="420" y="0" id="${id(STATE.hold)}" animationId="${id(ID.hold)}"><StateTransition stateToId="${id(STATE.outro)}" duration="0">${onAir('notEqual')}</StateTransition></AnimationState>
  <AnimationState x="660" y="0" id="${id(STATE.outro)}" animationId="${id(ID.outro)}" reset="true"><StateTransition stateToId="${id(STATE.hidden)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/></AnimationState>
</StateMachineLayer>
</StateMachine>`;

// --- view model -----------------------------------------------------------------------

const string = (name: string, local: number) => `<ViewModelPropertyString name="${name}" id="${id(local)}" componentProps="1"/>`;
const boolean = (name: string, local: number) => `<ViewModelPropertyBoolean name="${name}" id="${id(local)}" componentProps="1"/>`;
const image = (name: string, local: number) => `<ViewModelPropertyAssetImage name="${name}" id="${id(local)}" componentProps="1"/>`;
const color = (name: string, local: number) => `<ViewModelPropertyColor name="${name}" id="${id(local)}" componentProps="1"/>`;

const SIDE_FIELDS = ['name', 'rank', 'detail', 'points'] as const;
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const viewModelProperties = [
  boolean('isPlaying', P.isPlaying),
  boolean('showScore', P.showScore),
  string('title', P.title),
  ...TEAMS.flatMap((t) => [
    string(`${t.side}School`, t.property.school),
    string(`${t.side}Mascot`, t.property.mascot),
    string(`${t.side}Score`, t.property.score),
    string(`${t.side}Record`, t.property.record),
    string(`${t.side}ConferenceRecord`, t.property.conferenceRecord),
    image(`${t.side}Logo`, t.property.logo),
    color(`${t.side}PrimaryColor`, t.property.primary),
    color(`${t.side}SecondaryColor`, t.property.secondary),
  ]),
  image('sponsorLogo', P.sponsorLogo),
  boolean('showSponsor', P.showSponsor),
  boolean('sponsorChip', P.sponsorChip),
  ...ROWS.flatMap((r) => {
    const row = `row${r.index + 1}`;
    return [
      string(`${row}Weight`, r.property.weight),
      ...(['away', 'home'] as const).flatMap((s) => [
        ...SIDE_FIELDS.map((f) => string(`${row}${capital(s)}${capital(f)}`, r.property[s][f])),
        boolean(`${row}${capital(s)}Won`, r.property[s].won),
      ]),
      boolean(`${row}OnMat`, r.property.onMat),
      boolean(`${row}Start`, r.property.start),
    ];
  }),
];

const stringValue = (local: number, value: string) => `<ViewModelInstanceString viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;
const booleanValue = (local: number, value: boolean) => `<ViewModelInstanceBoolean viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;
const imageValue = (local: number, asset: string) => `<ViewModelInstanceAssetImage viewModelPropertyId="${id(local)}" propertyValue="${asset}"/>`;
const colorValue = (local: number, value: string) => `<ViewModelInstanceColor viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;

const viewModelDefaults = [
  booleanValue(P.isPlaying, false),
  booleanValue(P.showScore, true),
  stringValue(P.title, TITLE),
  ...TEAMS.flatMap((t) => [
    stringValue(t.property.school, t.data.school),
    stringValue(t.property.mascot, t.data.mascot),
    stringValue(t.property.score, t.score),
    stringValue(t.property.record, t.data.record),
    stringValue(t.property.conferenceRecord, t.data.conferenceRecord),
    imageValue(t.property.logo, t.logoAsset),
    colorValue(t.property.primary, t.data.primary),
    colorValue(t.property.secondary, t.data.secondary),
  ]),
  imageValue(P.sponsorLogo, SPONSOR_ASSET),
  booleanValue(P.showSponsor, true),
  booleanValue(P.sponsorChip, true),
  ...ROWS.flatMap((r) => [
    stringValue(r.property.weight, r.state.weight),
    ...(['away', 'home'] as const).flatMap((s) => [
      ...SIDE_FIELDS.map((f) => stringValue(r.property[s][f], r.state[s][f])),
      booleanValue(r.property[s].won, r.state[s].won),
    ]),
    booleanValue(r.property.onMat, r.state.onMat),
    booleanValue(r.property.start, r.state.start),
  ]),
];

// --- document -------------------------------------------------------------------------

const edgeLight = (name: string, lightId: string, glowToward: 1 | -1) => `<Node name="${name} Edge Light" id="${lightId}" y="${CARD_HEIGHT / 2}" opacity="0">
    <Shape name="${name} Edge Line" y="-${CARD_HEIGHT / 2}"><Rectangle width="2" height="${CARD_HEIGHT}" originX="0.5" originY="0"/><Fill><SolidColor colorValue="E6FFFFFF"/></Fill></Shape>
    <Shape name="${name} Edge Glow" y="-${CARD_HEIGHT / 2}"><Rectangle width="44" height="${CARD_HEIGHT}" originX="${glowToward === 1 ? 0 : 1}" originY="0"/><Fill><LinearGradient startX="0" startY="0" endX="${44 * glowToward}" endY="0"><GradientStop colorValue="30FFFFFF" position="0"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill></Shape>
  </Node>`;

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_dual_scorecard.ts; edit that file, not this one.
     Wrestling dual scorecard v2: a card, ${CARD_WIDTH} x ${CARD_HEIGHT}, on a transparent 1920 x 1080 canvas
     (origin ${CARD_X}, ${CARD_Y}). Tinted team panels at either end carry the school, mascot, logo
     and the dual score (or, in the lineup, the season record); between them a dark glass
     table holds the title, ten bouts in weight order and the sponsor strip. Sibling draw
     order is front to back; within one shape the last paint declared is on top. -->
<Artboard name="Wrestling Dual Scorecard v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Dual Scorecard v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>

<Node name="Dual Scorecard Card" id="${ROOT}" x="${CARD_X}" y="${CARD_Y}">

<Node name="Away Leading Edge" id="${AWAY_EDGE}" x="-8">
  ${edgeLight('Away', AWAY_EDGE_LIGHT, 1)}
</Node>
<Node name="Home Leading Edge" id="${HOME_EDGE}" x="${CARD_WIDTH + 8}">
  ${edgeLight('Home', HOME_EDGE_LIGHT, -1)}
</Node>
<Shape name="Card Specular Sweep" id="${INTRO_SWEEP}" x="${SWEEP_END}" y="${CARD_HEIGHT / 2}" rotation="0.3490659" opacity="0">
  <Rectangle width="180" height="${Math.round(CARD_HEIGHT * 1.7)}" originX="0.5" originY="0.5"/>
  <Fill><LinearGradient startX="-90" startY="0" endX="90" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="24FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
  <ClippingShape name="Sweep Silhouette Clip" sourceId="${SILHOUETTE}"/>
</Shape>

<Node name="Card Content" id="${CONTENT}" x="0" y="0">
${teamPanel(TEAMS[0])}

${column}

${teamPanel(TEAMS[1])}
</Node>

<!-- Unpainted clip sources. The reveal mask is centred on the seam and opens both ways at
     once; at rest it covers the card. -->
<Shape name="Card Reveal Mask" id="${REVEAL_MASK}" x="${SEAM_X}" y="-8"><Rectangle id="${REVEAL_MASK_RECTANGLE}" width="${MASK_WIDTH}" height="${CARD_HEIGHT + 16}" originX="0.5" originY="0"/></Shape>
<Shape name="Card Silhouette" id="${SILHOUETTE}">
  ${silhouette}
</Shape>
<Shape name="Sponsor Slide Mask" id="${SPONSOR_MASK}" x="${COLUMN_X}" y="${STRIP_Y}">${rectangle(COLUMN_WIDTH, STRIP_HEIGHT, INNER_RADII)}</Shape>
</Node>

${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

${stateMachine}
</Artboard>

<FontAsset name="Dual Scorecard v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Dual Scorecard v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Dual Scorecard v2 Lehigh" id="${AWAY_LOGO_ASSET}" file="${AWAY.logoFile}"/>
<ImageAsset name="Dual Scorecard v2 Drexel" id="${HOME_LOGO_ASSET}" file="${HOME.logoFile}"/>
<ImageAsset name="Dual Scorecard v2 Drexel Physical Therapy" id="${SPONSOR_ASSET}" file="assets/images/sponsors/drexel_physical_therapy_trimmed.png"/>
<ScriptAsset name="dual_scorecard_rank" folderPath="graphics/wrestling-v2" id="${RANK_ASSET}" file="graphics/wrestling-v2/dual_scorecard_rank.luau"/>
<ScriptAsset name="dual_scorecard_record_separator" folderPath="graphics/wrestling-v2" id="${SEPARATOR_ASSET}" file="graphics/basketball-v2/record_separator.luau"/>
<ScriptedDataConverter name="Dual Scorecard Rank" id="${RANK}" scriptAssetId="${RANK_ASSET}"/>
<ScriptedDataConverter name="Dual Scorecard Record Separator" id="${RECORD_SEPARATOR}" scriptAssetId="${SEPARATOR_ASSET}"/>
<DataConverterToNumber name="Dual Scorecard Shown" id="${TO_NUMBER}"/>
<DataConverterRangeMapper name="Dual Scorecard Invert" id="${INVERT}" minInput="0" maxInput="1" minOutput="1" maxOutput="0" clampLower="true" clampUpper="true"/>
<DataConverterGroup name="Dual Scorecard Hidden When True" id="${WHEN_FALSE}"><DataConverterGroupItem converterId="${TO_NUMBER}"/><DataConverterGroupItem converterId="${INVERT}"/></DataConverterGroup>
<DataConverterRangeMapper name="Dual Scorecard Loser Dim Map" id="${DIM_MAP}" minInput="0" maxInput="1" minOutput="1" maxOutput="0.5" clampLower="true" clampUpper="true"/>
<DataConverterGroup name="Dual Scorecard Loser Dim" id="${DIM}"><DataConverterGroupItem converterId="${TO_NUMBER}"/><DataConverterGroupItem converterId="${DIM_MAP}"/></DataConverterGroup>
<DataConverterRangeMapper name="Dual Scorecard Weight Dim Map" id="${WEIGHT_DIM_MAP}" minInput="0" maxInput="1" minOutput="1" maxOutput="0.75" clampLower="true" clampUpper="true"/>
<DataConverterGroup name="Dual Scorecard Weight Dim" id="${WEIGHT_DIM}"><DataConverterGroupItem converterId="${TO_NUMBER}"/><DataConverterGroupItem converterId="${WEIGHT_DIM_MAP}"/></DataConverterGroup>
<DataConverterRangeMapper name="Dual Scorecard Detail Map" id="${DETAIL_MAP}" minInput="0" maxInput="1" minOutput="0.6" maxOutput="0.9" clampLower="true" clampUpper="true"/>
<DataConverterGroup name="Dual Scorecard Detail" id="${DETAIL}"><DataConverterGroupItem converterId="${TO_NUMBER}"/><DataConverterGroupItem converterId="${DETAIL_MAP}"/></DataConverterGroup>

<ViewModel name="WrestlingDualScorecardV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${viewModelProperties.join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${viewModelDefaults.join('\n')}
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'dual_scorecard.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
