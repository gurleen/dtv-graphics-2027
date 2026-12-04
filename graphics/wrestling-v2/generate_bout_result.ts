/**
 * Generates the Bout Result lower third scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_bout_result.ts
 *
 * writes bout_result.rml beside this file. Edit this file, not the output.
 *
 * Basketball's team lower third (`graphics/basketball-v2/generate_team_lower_third.ts`) for
 * the end of a bout, in the winner's colours: the same block, logo panel and intro/outro.
 *
 *   Logo panel    the winner's marker and logo.
 *   Name panel    the winner's first and last name; the result (`DEC 8-5`) at the right.
 *   Points cell   the team points the result earns (`+3`), dark glass.
 *   Strip         `DEF.`, the loser's rank, name and school; at the right the dual score after
 *                 this bout, each team's colour chip, acronym and score.
 *
 * The state machine has one layer, Display (Hidden -> Intro -> Hold -> Outro, gated on
 * `isPlaying`). bout_result_controller.luau writes the `_`-prefixed view model properties
 * bound below: the gaps between optional values and the loser's rank text.
 */

import { join } from 'node:path';

const PREFIX = 61;
const ARTBOARD_Y = 39800;

// Test data: Brooks (DREX) beats #4 Kessler (LEH) at 157; the dual goes from 10-3 to 10-6.
const WINNER = { firstName: 'DEVIN', lastName: 'BROOKS', resultType: 'DEC', resultDetail: '8-5', teamPoints: '+3' };
const LOSER = { rank: '4', name: 'COLE KESSLER', school: 'LEHIGH' };
const TEAM = { logoFile: 'assets/images/scorebug/drexel.png', primary: 'FF07294D', secondary: 'FFFFC600' };
const DUAL = {
  away: { acronym: 'LEH', score: '10', primary: 'FF6C2B2A' },
  home: { acronym: 'DREX', score: '6', primary: 'FF07294D' },
};
const RESULT_GAP = ' ';
const LOSER_RANK_TEXT = `#${LOSER.rank} `;
const SCHOOL_GAP = '   ';

// Geometry. Centred at the bottom of the frame on the scorebug's baseline, 820 wide so it
// keeps 24 clear of the scorebug. The name row splits into the name panel and the points
// cell; the strip runs under both.
const BLOCK_X = 550;
const BLOCK_Y = 890;
const GAP = 4;
const HALF_GAP = GAP / 2;
const LOGO_SIZE = 132;
const NAME_HEIGHT = 84;
const STRIP_HEIGHT = 44;
const BLOCK_HEIGHT = NAME_HEIGHT + GAP + STRIP_HEIGHT;
const COLUMN_X = LOGO_SIZE + GAP;
const COLUMN_WIDTH = 684;
const BLOCK_WIDTH = COLUMN_X + COLUMN_WIDTH;
const POINTS_WIDTH = 88;
const NAME_WIDTH = COLUMN_WIDTH - POINTS_WIDTH - GAP;
const POINTS_X = COLUMN_X + NAME_WIDTH + GAP;
const STRIP_Y = NAME_HEIGHT + GAP;
const SEAM = LOGO_SIZE + HALF_GAP;
const OUTER_RADIUS = 12;
// Square where the panels meet, so the block reads as one piece (as on the dual scorecard and the matchup).
const INNER_RADIUS = 0;
const MARKER_WIDTH = 8;
const CONTENT_DRIFT = 22;
const TEXT_INSET = 24;
const SWEEP_START = -120;
const SWEEP_END = BLOCK_WIDTH + 120;
// Name panel columns: the name from the left, the result flush right.
const RESULT_WIDTH = 200;
const RESULT_X = NAME_WIDTH - TEXT_INSET - RESULT_WIDTH;
const NAME_TEXT_WIDTH = RESULT_X - TEXT_INSET - 16;
// Strip columns: the loser from the left, the dual score in a row flush right.
const DUAL_WIDTH = 240;
const DUAL_X = COLUMN_WIDTH - TEXT_INSET - DUAL_WIDTH;
const LOSER_WIDTH = DUAL_X - TEXT_INSET - 16;
const CHIP_WIDTH = 8;
const CHIP_HEIGHT = 22;

// Timeline lengths in frames at 60 fps.
const INTRO_FRAMES = 72;
const OUTRO_FRAMES = 24;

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
const LOGO_PANEL = id(100);
const MARKER = id(101);
const LOGO_TINT = id(130);
const LOGO_GROUP = id(140);
const NAME_PANEL = id(200);
const NAME_CONTENT = id(210);
const NAME_TINT = id(230);
const NAME_REVEAL = id(240);
const RESULT_REVEAL = id(241);
const POINTS_PANEL = id(250);
const POINTS_CONTENT = id(251);
const POINTS_REVEAL = id(252);
const STRIP = id(300);
const STRIP_SLIDE = id(310);
const LOSER_REVEAL = id(340);
const AWAY_DUAL_REVEAL = id(341);
const HOME_DUAL_REVEAL = id(342);
const DUAL_ROW = id(350);
const LOGO_EDGE = id(500);
const LOGO_MASK = id(501);
const LOGO_EDGE_LIGHT = id(502);
const NAME_EDGE = id(505);
const NAME_MASK = id(506);
const NAME_EDGE_LIGHT = id(507);
const INTRO_SWEEP = id(600);
const SILHOUETTE = id(610);
const STRIP_MASK = id(620);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);
const LOGO_ASSET = id(911);
const CONTROLLER_ASSET = id(950);

// View model properties. Underscored ones are written by the controller script; operators
// never set them.
const P = {
  isPlaying: 1002,
  firstName: 1010, lastName: 1011, resultType: 1012, resultDetail: 1013, teamPoints: 1014,
  loserRank: 1015, loserName: 1016, loserSchool: 1017,
  awayAcronym: 1018, homeAcronym: 1019,
  teamLogo: 1021, teamPrimaryColor: 1022, teamSecondaryColor: 1023,
  awayPrimaryColor: 1024, homePrimaryColor: 1025,
  awayDualScore: 1030, homeDualScore: 1031,
  resultGap: 1050, loserRankText: 1051, loserSchoolGap: 1052,
} as const;

// --- markup helpers -------------------------------------------------------------------

type Radii = [number, number, number, number];

const rectangle = (width: number, height: number, radii: Radii, position = '') =>
  `<Rectangle${position} width="${width}" height="${height}" originX="0" originY="0" linkCornerRadius="false" cornerRadiusTL="${radii[0]}" cornerRadiusTR="${radii[1]}" cornerRadiusBL="${radii[2]}" cornerRadiusBR="${radii[3]}"/>`;

const bound = (property: number, key: number) => `<DataBindContext sourcePathIds="${pathTo(property)}" propertyKey="${key}"/>`;

const glaze = (name: string, width: number, height: number, radii: Radii, strokeTop = '73FFFFFF', bottom = '4D000000') => `<Shape name="${name} Glaze" x="0" y="0">
    ${rectangle(width, height, radii)}
    <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="${bottom}" position="1"/></LinearGradient></Fill>
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="${strokeTop}" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>`;

const teamTint = (name: string, tintId: string, width: number, height: number, radii: Radii) =>
  `<Shape name="${name}" id="${tintId}" x="0" y="0" opacity="${TINT_OPACITY}">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="${TEAM.primary}">${bound(P.teamPrimaryColor, COLOR)}</SolidColor></Fill>
  </Shape>`;

const underlay = (name: string, width: number, height: number, radii: Radii) =>
  `<Shape name="${name}" x="0" y="0">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="59000000"/></Fill>
  </Shape>`;

const backing = (name: string, x: number, width: number, height: number, radii: Radii) =>
  `<Shape name="${name}" x="${x}" y="0">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="D10E1116"/></Fill>
  </Shape>`;

const rise = (name: string, rangeId: string) =>
  `<TextModifierGroup name="${name} Rise" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="14"><TextModifierRange name="${name} Reveal" id="${rangeId}" unitsValue="1" modifyFrom="1" modifyTo="2" falloffFrom="1.4" falloffTo="2"/></TextModifierGroup>`;

// The matchup's light shadow under text on team colour, so it holds over the crest.
const TEXT_SHADOW_SOFT = '<Fill fillRule="clockwise"><SolidColor colorValue="99000000"/><Feather strength="10" offsetY="4"/></Fill>';
const paint = (styleId: string, font: string, size: number, spacing: number, color: string, shadow = false) =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${spacing}">${shadow ? TEXT_SHADOW_SOFT : ''}<Fill><SolidColor colorValue="${color}"/></Fill></TextStylePaint>`;

// The winner's crest in the name panel, as on the matchup: large, faint and cropped, behind the result.
const CREST_X = 470;
const CREST_SCALE = 0.5;
const CREST_OPACITY = 0.18;

const run = (name: string, styleId: string, value: string, property?: number) =>
  `<TextValueRun name="${name}" styleId="${styleId}" text="${value}">${property === undefined ? '' : bound(property, TEXT)}</TextValueRun>`;

// Corner radii: the block's outer corners take 12, every seam 3.
const LOGO_RADII: Radii = [OUTER_RADIUS, INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS];
const NAME_RADII: Radii = [INNER_RADIUS, INNER_RADIUS, INNER_RADIUS, INNER_RADIUS];
const POINTS_RADII: Radii = [INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS, INNER_RADIUS];
const STRIP_RADII: Radii = [INNER_RADIUS, INNER_RADIUS, INNER_RADIUS, OUTER_RADIUS];

// --- logo panel -----------------------------------------------------------------------

// The team lower third's: the logo box is 118 units square (the 1024 source at 0.115), so
// a logo draws at about 84, over a soft bloom as if the glass were lit from behind.
const logoPanel = `<Node name="Logo Panel" id="${LOGO_PANEL}" x="0" y="0">
  <ClippingShape name="Logo Reveal Clip" sourceId="${LOGO_MASK}"/>
  <Shape name="Logo Marker" id="${MARKER}" x="0" y="0">
    ${rectangle(MARKER_WIDTH, LOGO_SIZE, [OUTER_RADIUS, 0, OUTER_RADIUS, 0])}
    <Fill><SolidColor colorValue="${TEAM.secondary}">${bound(P.teamSecondaryColor, COLOR)}</SolidColor></Fill>
  </Shape>
  ${glaze('Logo', LOGO_SIZE, LOGO_SIZE, LOGO_RADII)}
  <Node name="Logo Group" id="${LOGO_GROUP}" x="70" y="${LOGO_SIZE / 2}">
    <Image name="Team Logo" x="0" y="0" scaleX="0.115" scaleY="0.115" assetId="${LOGO_ASSET}">${bound(P.teamLogo, IMAGE)}</Image>
  </Node>
  ${teamTint('Logo Tint', LOGO_TINT, LOGO_SIZE, LOGO_SIZE, LOGO_RADII)}
  ${underlay('Logo Underlay', LOGO_SIZE, LOGO_SIZE, LOGO_RADII)}
  ${backing('Logo Backing', 0, LOGO_SIZE + HALF_GAP, LOGO_SIZE, [OUTER_RADIUS, 0, OUTER_RADIUS, 0])}
</Node>`;

// --- name panel and points cell -------------------------------------------------------

// The winner's name in Regular then Bold on one line; the result type in Bold, then its
// detail (the score, or the time of a fall) in Regular, flush right. Both shrink to fit.
const namePanel = `<Node name="Name Panel" id="${NAME_PANEL}" x="${COLUMN_X}" y="0">
  <ClippingShape name="Name Reveal Clip" sourceId="${NAME_MASK}"/>
  <Node name="Name Content" id="${NAME_CONTENT}">
  <Text name="Winner Name" x="${TEXT_INSET}" y="60" originValue="baseline" wrapValue="noWrap" width="${NAME_TEXT_WIDTH}" height="60" sizingValue="fixed" overflowValue="fitFontSize">
    ${paint(id(220), FONT_REGULAR, 54, 0.5, 'D9FFFFFF', true)}
    ${paint(id(221), FONT_BOLD, 54, 0.5, 'FFFFFFFF', true)}
    ${run('First Name Value', id(220), WINNER.firstName, P.firstName)}
    ${run('Name Gap', id(220), ' ')}
    ${run('Last Name Value', id(221), WINNER.lastName, P.lastName)}
    ${rise('Name', NAME_REVEAL)}
  </Text>
  <Text name="Result" x="${RESULT_X}" y="58" originValue="baseline" wrapValue="noWrap" width="${RESULT_WIDTH}" height="52" sizingValue="fixed" overflowValue="fitFontSize" alignValue="right">
    ${paint(id(222), FONT_BOLD, 46, 1, 'FFFFFFFF', true)}
    ${paint(id(223), FONT_REGULAR, 46, 1, 'E6FFFFFF', true)}
    ${run('Result Type Value', id(222), WINNER.resultType, P.resultType)}
    ${run('Result Gap', id(223), RESULT_GAP, P.resultGap)}
    ${run('Result Detail Value', id(223), WINNER.resultDetail, P.resultDetail)}
    ${rise('Result', RESULT_REVEAL)}
  </Text>
  </Node>
  <Node name="Crest" x="${CREST_X}" y="${NAME_HEIGHT / 2}">
    <ClippingShape name="Crest Clip" sourceId="${NAME_TINT}"/>
    <Image name="Crest Image" opacity="${CREST_OPACITY}" scaleX="${CREST_SCALE}" scaleY="${CREST_SCALE}" assetId="${LOGO_ASSET}">${bound(P.teamLogo, IMAGE)}</Image>
  </Node>
  ${glaze('Name', NAME_WIDTH, NAME_HEIGHT, NAME_RADII)}
  ${teamTint('Name Tint', NAME_TINT, NAME_WIDTH, NAME_HEIGHT, NAME_RADII)}
  ${underlay('Name Underlay', NAME_WIDTH, NAME_HEIGHT, NAME_RADII)}
  ${backing('Name Backing', -HALF_GAP, NAME_WIDTH + GAP, NAME_HEIGHT + GAP, [0, 0, 0, 0])}
</Node>`;

// Dark glass: its backing piece is its body. It wipes open with the name panel.
const pointsPanel = `<Node name="Points Cell" id="${POINTS_PANEL}" x="${POINTS_X}" y="0">
  <ClippingShape name="Points Reveal Clip" sourceId="${NAME_MASK}"/>
  <Node name="Points Content" id="${POINTS_CONTENT}">
  <Text name="Team Points" x="6" y="62" originValue="baseline" wrapValue="noWrap" width="${POINTS_WIDTH - 12}" height="64" sizingValue="fixed" overflowValue="fitFontSize" alignValue="center">
    ${paint(id(253), FONT_BOLD, 56, 0.5, 'FFFFFFFF')}
    ${run('Team Points Value', id(253), WINNER.teamPoints, P.teamPoints)}
    ${rise('Team Points', POINTS_REVEAL)}
  </Text>
  </Node>
  ${glaze('Points', POINTS_WIDTH, NAME_HEIGHT, POINTS_RADII, '59FFFFFF')}
  ${backing('Points Backing', -HALF_GAP, POINTS_WIDTH + HALF_GAP, NAME_HEIGHT + GAP, [0, OUTER_RADIUS, 0, 0])}
</Node>`;

// --- strip ----------------------------------------------------------------------------

// The dual score: a row of boxes flush right, so each colour chip sits against its
// acronym whatever the acronym's width.
const dualTeam = (label: 'Away' | 'Home', team: (typeof DUAL)['away'], base: number, color: number, acronym: number, score: number, rangeId: string, first: boolean) => `
    <LayoutComponent name="${label} Chip" id="${id(base)}" width="${CHIP_WIDTH}" height="${CHIP_HEIGHT}" styleId="${id(base + 1)}">
      <LayoutComponentStyle name="${label} Chip Style" id="${id(base + 1)}"${first ? '' : ' marginLeft="18" marginLeftUnitsValue="points"'}/>
      <!-- A shape, not the box's own paint: a box's fill ignores the strip's clips. -->
      <Shape name="Chip Paint">
        <LayoutParticipant layoutWidthScaleType="fill" layoutHeightScaleType="fill"/>
        <Rectangle width="${CHIP_WIDTH}" height="${CHIP_HEIGHT}" originX="0" originY="0" cornerRadiusTL="2"/>
        <Fill><SolidColor colorValue="${team.primary}">${bound(color, COLOR)}</SolidColor></Fill>
        <Stroke thickness="1"><SolidColor colorValue="99FFFFFF"/></Stroke>
      </Shape>
    </LayoutComponent>
    <Text name="${label} Dual Score" wrapValue="noWrap">
      <LayoutParticipant layoutWidthScaleType="hug" layoutHeightScaleType="hug"/>
      ${paint(id(base + 2), FONT_BOLD, 22, 0.5, '99FFFFFF')}
      ${paint(id(base + 3), FONT_BOLD, 28, 0.5, 'FFFFFFFF')}
      ${run(`${label} Acronym Value`, id(base + 2), team.acronym, acronym)}
      ${run(`${label} Dual Gap`, id(base + 2), ' ')}
      ${run(`${label} Dual Score Value`, id(base + 3), team.score, score)}
      ${rise(`${label} Dual Score`, rangeId)}
    </Text>`;

// Top-level layout boxes flow one after another in the artboard's layout, so the row is
// pinned absolute at its node's origin and placed by that node.
const dualRow = `<Node name="Dual Score Anchor" x="${DUAL_X}" y="0">
  <LayoutComponent name="Dual Score" id="${DUAL_ROW}" width="${DUAL_WIDTH}" height="${STRIP_HEIGHT}" styleId="${id(351)}">
    <LayoutComponentStyle name="Dual Score Style" id="${id(351)}" positionTypeValue="absolute" positionLeft="0" positionLeftUnitsValue="points" positionTop="0" positionTopUnitsValue="points" flexDirectionValue="row" layoutAlignmentType="centerRight" gapHorizontal="8" gapHorizontalUnitsValue="points"/>${dualTeam('Away', DUAL.away, 360, P.awayPrimaryColor, P.awayAcronym, P.awayDualScore, AWAY_DUAL_REVEAL, true)}${dualTeam('Home', DUAL.home, 370, P.homePrimaryColor, P.homeAcronym, P.homeDualScore, HOME_DUAL_REVEAL, false)}
  </LayoutComponent>
  </Node>`;

const strip = `<Node name="Strip" id="${STRIP}" x="${COLUMN_X}" y="${STRIP_Y}">
  <ClippingShape name="Strip Reveal Clip" sourceId="${STRIP_MASK}"/>
  <Node name="Strip Sliding Content" id="${STRIP_SLIDE}">
  <!-- DEF., then the loser's rank and name, then the school; the gaps follow the values. -->
  <Text name="Loser" x="${TEXT_INSET}" y="32" originValue="baseline" wrapValue="noWrap" width="${LOSER_WIDTH}" height="34" sizingValue="fixed" overflowValue="fitFontSize">
    ${paint(id(320), FONT_BOLD, 22, 0.5, '99FFFFFF')}
    ${paint(id(321), FONT_BOLD, 28, 0.5, 'FFFFFFFF')}
    ${run('Defeated Label', id(320), 'DEF.   ')}
    ${run('Loser Rank Value', id(321), LOSER_RANK_TEXT, P.loserRankText)}
    ${run('Loser Name Value', id(321), LOSER.name, P.loserName)}
    ${run('Loser School Gap', id(320), SCHOOL_GAP, P.loserSchoolGap)}
    ${run('Loser School Value', id(320), LOSER.school, P.loserSchool)}
    ${rise('Loser', LOSER_REVEAL)}
  </Text>
  ${dualRow}
  ${glaze('Strip', COLUMN_WIDTH, STRIP_HEIGHT, STRIP_RADII, '59FFFFFF', '40000000')}
  ${backing('Strip Backing', -HALF_GAP, COLUMN_WIDTH + HALF_GAP, STRIP_HEIGHT, [0, 0, 0, OUTER_RADIUS])}
  </Node>
</Node>`;

const silhouette = rectangle(BLOCK_WIDTH, BLOCK_HEIGHT, [OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS], ' x="0" y="0"');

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
/** A move from `from` to `to` over frames start..end, holding before and after. */
const move = (objectId: string, propertyKey: number, from: number, to: number, start: number, end: number, ease: string): Track => ({
  objectId, propertyKey,
  keys: start > 0
    ? [{ frame: 0, value: from }, { frame: start, value: from, ease }, { frame: end, value: to }]
    : [{ frame: 0, value: from, ease }, { frame: end, value: to }],
});
const closing = (objectId: string, propertyKey: number, from: number, to: number, start: number, end: number) =>
  move(objectId, propertyKey, from, to, start, end, EASE_IN);
const reveal = (rangeId: string, start: number, end: number): Track[] => [
  move(rangeId, MODIFY_FROM, 0, 1, start, end, EASE_OUT),
  move(rangeId, FALLOFF_FROM, 0.4, 1.4, start, end, EASE_OUT),
];
const revealed = (rangeId: string): Track[] => [hold(rangeId, MODIFY_FROM, 1), hold(rangeId, FALLOFF_FROM, 1.4)];

// Each text reveal and its frames: the name first, then the result as the wipe passes it,
// the points last on the name row; the strip's text rises as the strip lands.
const REVEALS: [string, number, number][] = [
  [NAME_REVEAL, 20, 44], [RESULT_REVEAL, 26, 46], [POINTS_REVEAL, 30, 50],
  [LOSER_REVEAL, 28, 46], [AWAY_DUAL_REVEAL, 31, 49], [HOME_DUAL_REVEAL, 34, 52],
];
const GROUPS = [LOGO_PANEL, NAME_PANEL, POINTS_PANEL, STRIP];
const EDGE_LIGHTS = [LOGO_EDGE_LIGHT, NAME_EDGE_LIGHT];
const LOGO_EDGE_END = -8;
const NAME_EDGE_END = BLOCK_WIDTH + 8;

const edgeFlare: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 2, value: 1, linear: true },
  { frame: 18, value: 1, ease: EASE_OUT }, { frame: 40, value: 0, linear: true },
];
const edgeClosing: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 6, value: 0, linear: true },
  { frame: 10, value: 0.45, linear: true }, { frame: 22, value: 0.45, linear: true }, { frame: 24, value: 0, linear: true },
];

const intro: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  move(LOGO_EDGE, X, SEAM, LOGO_EDGE_END, 6, 36, EASE_WIPE),
  move(NAME_EDGE, X, SEAM, NAME_EDGE_END, 6, 40, EASE_WIPE),
  ...EDGE_LIGHTS.map((light) => move(light, SCALE_Y, 0, 1, 0, 12, EASE_OUT)),
  ...EDGE_LIGHTS.map((light): Track => ({ objectId: light, propertyKey: OPACITY, keys: edgeFlare })),
  move(MARKER, SCALE_Y, 0, 1, 18, 38, EASE_OUT),
  move(LOGO_GROUP, SCALE_X, 1.12, 1, 8, 48, EASE_OUT),
  move(LOGO_GROUP, SCALE_Y, 1.12, 1, 8, 48, EASE_OUT),
  move(LOGO_GROUP, OPACITY, 0, 1, 8, 30, EASE_OUT),
  move(NAME_CONTENT, X, -CONTENT_DRIFT, 0, 8, 44, EASE_OUT),
  move(POINTS_CONTENT, X, -CONTENT_DRIFT, 0, 20, 50, EASE_OUT),
  move(STRIP_SLIDE, Y, -STRIP_HEIGHT, 0, 22, 46, EASE_OUT),
  ...REVEALS.flatMap(([rangeId, start, end]) => reveal(rangeId, start, end)),
  move(INTRO_SWEEP, X, SWEEP_START, SWEEP_END, 34, INTRO_FRAMES, EASE_SWEEP),
  {
    objectId: INTRO_SWEEP, propertyKey: OPACITY, keys: [
      { frame: 0, value: 0, linear: true }, { frame: 34, value: 0, linear: true }, { frame: 40, value: 0.65, linear: true },
      { frame: 62, value: 0.65, linear: true }, { frame: INTRO_FRAMES, value: 0, linear: true },
    ],
  },
];

const settledRanges = REVEALS.flatMap(([rangeId]) => revealed(rangeId));

const settled: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  hold(LOGO_EDGE, X, LOGO_EDGE_END),
  hold(NAME_EDGE, X, NAME_EDGE_END),
  ...EDGE_LIGHTS.flatMap((light) => [hold(light, SCALE_Y, 1), hold(light, OPACITY, 0)]),
  hold(MARKER, SCALE_Y, 1),
  hold(LOGO_GROUP, SCALE_X, 1), hold(LOGO_GROUP, SCALE_Y, 1), hold(LOGO_GROUP, OPACITY, 1),
  hold(NAME_CONTENT, X, 0),
  hold(POINTS_CONTENT, X, 0),
  hold(STRIP_SLIDE, Y, 0),
  ...settledRanges,
  hold(INTRO_SWEEP, X, SWEEP_END),
  hold(INTRO_SWEEP, OPACITY, 0),
];

const outro: Track[] = [
  ...GROUPS.map((group): Track => ({ objectId: group, propertyKey: OPACITY, keys: [{ frame: 0, value: 1 }, { frame: OUTRO_FRAMES, value: 0 }] })),
  closing(LOGO_EDGE, X, LOGO_EDGE_END, SEAM, 4, OUTRO_FRAMES),
  closing(NAME_EDGE, X, NAME_EDGE_END, SEAM, 2, OUTRO_FRAMES),
  ...EDGE_LIGHTS.flatMap((light): Track[] => [hold(light, SCALE_Y, 1), { objectId: light, propertyKey: OPACITY, keys: edgeClosing }]),
  closing(MARKER, SCALE_Y, 1, 0, 8, OUTRO_FRAMES),
  closing(LOGO_GROUP, SCALE_X, 1, 1.06, 0, OUTRO_FRAMES),
  closing(LOGO_GROUP, SCALE_Y, 1, 1.06, 0, OUTRO_FRAMES),
  closing(LOGO_GROUP, OPACITY, 1, 0, 0, 20),
  closing(NAME_CONTENT, X, 0, -18, 0, OUTRO_FRAMES),
  closing(POINTS_CONTENT, X, 0, -18, 0, OUTRO_FRAMES),
  closing(STRIP_SLIDE, Y, 0, -STRIP_HEIGHT, 0, 18),
  ...settledRanges,
  hold(INTRO_SWEEP, X, SWEEP_END),
  hold(INTRO_SWEEP, OPACITY, 0),
];

const hidden: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 0)),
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

const stateMachine = `<StateMachine name="Bout Result" id="${id(7)}">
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
const image = (name: string, local: number) => `<ViewModelPropertyAssetImage name="${name}" id="${id(local)}" componentProps="1"/>`;
const color = (name: string, local: number) => `<ViewModelPropertyColor name="${name}" id="${id(local)}" componentProps="1"/>`;

const stringValue = (local: number, value: string) => `<ViewModelInstanceString viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;
const colorValue = (local: number, value: string) => `<ViewModelInstanceColor viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;

const STRINGS: [string, number, string][] = [
  ['firstName', P.firstName, WINNER.firstName], ['lastName', P.lastName, WINNER.lastName],
  ['resultType', P.resultType, WINNER.resultType], ['resultDetail', P.resultDetail, WINNER.resultDetail],
  ['teamPoints', P.teamPoints, WINNER.teamPoints],
  ['loserRank', P.loserRank, LOSER.rank], ['loserName', P.loserName, LOSER.name], ['loserSchool', P.loserSchool, LOSER.school],
  ['awayAcronym', P.awayAcronym, DUAL.away.acronym], ['awayDualScore', P.awayDualScore, DUAL.away.score],
  ['homeAcronym', P.homeAcronym, DUAL.home.acronym], ['homeDualScore', P.homeDualScore, DUAL.home.score],
];
const COLORS: [string, number, string][] = [
  ['teamPrimaryColor', P.teamPrimaryColor, TEAM.primary], ['teamSecondaryColor', P.teamSecondaryColor, TEAM.secondary],
  ['awayPrimaryColor', P.awayPrimaryColor, DUAL.away.primary], ['homePrimaryColor', P.homePrimaryColor, DUAL.home.primary],
];
const INTERNAL: [string, number, string][] = [
  ['_resultGap', P.resultGap, RESULT_GAP], ['_loserRankText', P.loserRankText, LOSER_RANK_TEXT], ['_loserSchoolGap', P.loserSchoolGap, SCHOOL_GAP],
];

const viewModelProperties = [
  `<ViewModelPropertyBoolean name="isPlaying" id="${id(P.isPlaying)}" componentProps="1"/>`,
  ...STRINGS.map(([name, local]) => string(name, local)),
  image('teamLogo', P.teamLogo),
  ...COLORS.map(([name, local]) => color(name, local)),
  ...INTERNAL.map(([name, local]) => string(name, local)),
];

const viewModelDefaults = [
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.isPlaying)}" propertyValue="false"/>`,
  ...STRINGS.map(([, local, value]) => stringValue(local, value)),
  `<ViewModelInstanceAssetImage viewModelPropertyId="${id(P.teamLogo)}" propertyValue="${LOGO_ASSET}"/>`,
  ...COLORS.map(([, local, value]) => colorValue(local, value)),
  ...INTERNAL.map(([, local, value]) => stringValue(local, value)),
];

// --- document -------------------------------------------------------------------------

const edgeLight = (name: string, lightId: string, glowToward: 1 | -1, height: number) => `<Node name="${name} Edge Light" id="${lightId}" y="${height / 2}" opacity="0">
    <Shape name="${name} Edge Line" y="-${height / 2}"><Rectangle width="2" height="${height}" originX="0.5" originY="0"/><Fill><SolidColor colorValue="E6FFFFFF"/></Fill></Shape>
    <Shape name="${name} Edge Glow" y="-${height / 2}"><Rectangle width="44" height="${height}" originX="${glowToward === 1 ? 0 : 1}" originY="0"/><Fill><LinearGradient startX="0" startY="0" endX="${44 * glowToward}" endY="0"><GradientStop colorValue="30FFFFFF" position="0"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill></Shape>
  </Node>`;

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_bout_result.ts; edit that file, not this one.
     Wrestling bout result lower third v2: a tinted-glass block in the winner's colours,
     ${BLOCK_WIDTH} x ${BLOCK_HEIGHT}, centred at the bottom of a transparent 1920 x 1080 canvas (origin
     ${BLOCK_X}, ${BLOCK_Y}), on the same baseline as the scorebug. Logo panel on the left; the name panel
     (winner and result) and the points cell, then the dark glass strip (the loser and the dual
     score), stack to its right. Sibling draw order is front to back; within one shape the
     last paint declared is on top. -->
<Artboard name="Wrestling Bout Result v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Bout Result v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>
<!-- Sets the gaps between optional values and the loser's rank text. -->
<ScriptedDrawable name="Bout Result Controller" scriptAssetId="${CONTROLLER_ASSET}"/>

<Node name="Lower Third" id="${ROOT}" x="${BLOCK_X}" y="${BLOCK_Y}">

<!-- Seam ignition, outward reveal edges and a finishing glass sheen. -->
<Node name="Logo Leading Edge" id="${LOGO_EDGE}" x="${LOGO_EDGE_END}">
  <Shape name="Logo Reveal Mask" id="${LOGO_MASK}" y="-8"><Rectangle width="900" height="${BLOCK_HEIGHT + 16}" originX="0" originY="0"/></Shape>
  ${edgeLight('Logo', LOGO_EDGE_LIGHT, 1, LOGO_SIZE)}
</Node>
<Node name="Name Leading Edge" id="${NAME_EDGE}" x="${NAME_EDGE_END}">
  <Shape name="Name Reveal Mask" id="${NAME_MASK}" y="-8"><Rectangle width="900" height="${NAME_HEIGHT + 16}" originX="1" originY="0"/></Shape>
  ${edgeLight('Name', NAME_EDGE_LIGHT, -1, NAME_HEIGHT)}
</Node>
<Shape name="Glass Specular Sweep" id="${INTRO_SWEEP}" x="${SWEEP_END}" y="${BLOCK_HEIGHT / 2}" rotation="0.3490659" opacity="0">
  <Rectangle width="110" height="340"/>
  <Fill><LinearGradient startX="-55" startY="0" endX="55" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="20FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
  <ClippingShape name="Sweep Silhouette Clip" sourceId="${SILHOUETTE}"/>
</Shape>

<!-- ============================== Logo panel ============================== -->
${logoPanel}

<!-- ============================== Name panel ============================== -->
${namePanel}

<!-- ============================== Points cell ============================= -->
${pointsPanel}

<!-- ================================ Strip ================================= -->
${strip}

<Shape name="Block Silhouette" id="${SILHOUETTE}">${silhouette}</Shape>
<Shape name="Strip Slide Mask" id="${STRIP_MASK}" x="${COLUMN_X - HALF_GAP}" y="${STRIP_Y}"><Rectangle width="${COLUMN_WIDTH + HALF_GAP}" height="${STRIP_HEIGHT}" originX="0" originY="0"/></Shape>
</Node>

<!-- Intro: seam ignition, outward glass wipes, the strip sliding out from under the name
     row, rising type and one sheen; ${INTRO_FRAMES / 60} s. Hold and Outro explicitly restore every
     animated property for repeat takes. -->
${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

<!-- isPlaying drives the graphic: true takes it on air (Intro then Hold), false
     dismisses it (Outro then Hidden). It defaults to false, so nothing shows
     until the host raises it. -->
${stateMachine}
</Artboard>

<FontAsset name="Bout Result v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Bout Result v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Bout Result v2 Drexel" id="${LOGO_ASSET}" file="${TEAM.logoFile}"/>
<ScriptAsset name="bout_result_controller" folderPath="graphics/wrestling-v2" id="${CONTROLLER_ASSET}" file="graphics/wrestling-v2/bout_result_controller.luau"/>

<ViewModel name="WrestlingBoutResultV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${viewModelProperties.join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${viewModelDefaults.join('\n')}
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'bout_result.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
