/**
 * Generates the wrestling Bout Scorebug scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_bout_scorebug.ts
 *
 * writes bout_scorebug.rml beside this file. Edit this file, not the output.
 *
 * The basketball scorebug's corner block, laid out for a dual meet: 430 x 176 at (96, 846).
 *
 *   Strip  40 high across the top: the weight class (157 LBS), then each team's colour chip,
 *          acronym and dual score, right-aligned. It slides up from behind the rows once the glass
 *          is open.
 *   Rows   one per wrestler, 234 x 64, away above home: team tint, the 8-wide secondary
 *          marker, surname and rank after it (shrunk to fit; every surname starts at one edge), stall pips under the name, and the bout
 *          score on a 62-wide cell in the wrestler's band colour. A call replaces rank and
 *          surname and brightens the row; a score change flashes the row and rolls the score.
 *          A dimmed row is the bout's loser.
 *   Clock  192 x 132 dark glass: the label (weight and period, FINAL, UP NEXT), the clock, the
 *          riding-time cell in the leader's band colour (neutral when nobody leads, outlined
 *          with `RT +1` on a riding-time point) and the sponsor strip. A non-empty centre text
 *          (`DEC 8-5`, `165 LBS`) replaces the clock and the riding cell.
 *
 * bout_scorebug_controller.luau computes the score roll and flash, the call and centre
 * crossfades, the rank run and the tabular clocks. The state machine has one layer, Display
 * (Hidden -> Intro -> Hold -> Outro, gated on `isPlaying`).
 */

import { join } from 'node:path';

const NS = 58;
const ARTBOARD_Y = 36200;

// Geometry, in block coordinates; the block's origin is (96, 846).
const BLOCK_X = 96;
const BLOCK_Y = 846;
const BLOCK_W = 430;
const BLOCK_H = 176;
const STRIP_H = 40;
const GAP = 4;
const ROWS_Y = STRIP_H + GAP;
const ROW_W = 234;
const ROW_H = 64;
const CLOCK_X = ROW_W + GAP;
const CLOCK_W = BLOCK_W - CLOCK_X;
const CLOCK_H = 2 * ROW_H + GAP;
const SEAM = ROW_W + GAP / 2;
const CELL_W = 62;
const CELL_X = ROW_W - CELL_W;
const NAME_X = 20;
const NAME_W = CELL_X - 10 - NAME_X;
const NAME_BASELINE = 45;
const OUTER = 12;
// Square where the panels meet, so the bug reads as one block (as on the other wrestling graphics).
const INNER = 0;
const MARKER_W = 8;
const RIDING = { x: 128, y: 40, w: 58, h: 54 };
// With riding time the clock stands left of the riding cell; with none the cell is gone and the clock is centred.
const CLOCK_TEXT_W = 124;
const CLOCK_SIDE_X = 4;
const RIDING_SLIDE = 44;
const CLOCK_CENTRED_X = (CLOCK_W - CLOCK_TEXT_W) / 2;
// Regulation's three periods as bars over the clock: the current one lit, those done half lit, those to come
// faint. Overtime, UP NEXT and FINAL are words on the same line instead.
const PIP_W = 30;
const PIP_H = 6;
const PIP_GAP = 6;
const PIP_Y = 21;
const PIP_PAST = 0.45;
const PIP_CURRENT = 1;
const CREST_X = 110;
const CREST_SCALE = 0.3;
const CREST_OPACITY = 0.18;
const SPONSOR_Y = 115.5;
const SPONSOR_DROP = 8;
const DRIFT = 16;
const ROWS_EDGE_REST = -8;
const CLOCK_EDGE_REST = BLOCK_W + 10;
const LIGHT_Y = ROWS_Y + CLOCK_H / 2;

// Test data: the 157 bout, Lehigh at Drexel.
const DEFAULTS = {
  awayAcronym: 'LEH', homeAcronym: 'DREX', awayDualScore: 10, homeDualScore: 3,
  awayPrimaryColor: 'FF6C2B2A', homePrimaryColor: 'FF07294D',
  awaySecondaryColor: 'FFB69E70', homeSecondaryColor: 'FFFFC600',
  awayBandColor: 'FFD42E2E', homeBandColor: 'FF1E9E4A',
  awayRank: '4', homeRank: '11', awayName: 'KESSLER', homeName: 'BROOKS',
  awayScore: '4', homeScore: '5', weightClass: '157', label: '', clock: '1:24', ridingTime: '0:47',
};

const EASE_OUT = '<CubicEaseInterpolator x1="0.16" y1="1" x2="0.3" y2="1"/>';
const EASE_IN = '<CubicEaseInterpolator x1="0.7" y1="0" x2="0.84" y2="0"/>';
const WIPE = '<CubicEaseInterpolator x1="0.6" y1="0" x2="0.1" y2="1"/>';
const IGNITE = '<CubicEaseInterpolator x1="0.22" y1="1" x2="0.36" y2="1"/>';
const FADE = '<CubicEaseInterpolator x1="0.4" y1="0" x2="0.6" y2="1"/>';
const DRIFT_EASE = '<CubicEaseInterpolator x1="0.33" y1="1" x2="0.68" y2="1"/>';
const CASCADE = '<CubicEaseInterpolator x1="0.4" y1="0" x2="0.2" y2="1"/>';
const PULSE = '<CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1"/>';
const TRACE = '<CubicEaseInterpolator x1="0.65" y1="0" x2="0.35" y2="1"/>';
const TRACE_FADE = '<CubicEaseInterpolator x1="0.37" y1="0" x2="0.63" y2="1"/>';
const SWEEP = '<CubicEaseInterpolator x1="0.45" y1="0" x2="0.25" y2="1"/>';

const X = 13, Y = 14, SCALE_X = 16, SCALE_Y = 17, OPACITY = 18, COLOR = 37, TRIM_END = 115;
const IMAGE = 206, TEXT = 268, FALLOFF_FROM = 317, FALLOFF_TO = 318, MODIFY_FROM = 327, MODIFY_TO = 336, BOOL = 634;

const id = (local: number) => `${NS}:${local}`;
const xml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// --- identifiers ----------------------------------------------------------------------

const ROOT = id(10);
const BACKING = id(15);
const STRIP = id(400);
const CLOCK = id(300);
const CLOCK_CONTENT = id(350);
const LABEL_REVEAL = id(351);
const CLOCK_REVEAL = id(352);
const RIDING_REVEAL = id(353);
const CENTER_REVEAL = id(354);
const TRACE_SHAPE = id(360);
// The riding point: a flash, a +1 that pops out of the cell, a trace round it, and the labels held back until it lands.
const POINT_FLASH = id(390), POINT_BURST = id(391), POINT_TRACE = id(393), POINT_TRACE_TRIM = id(394), RIDING_LABELS = id(395);
// The point secured: a shine across the cell and a ring that closes in from its edge, then the label reads SECURED.
// The ring stays inside the cell: the clock panel clips anything past its foot.
const SECURE_SHINE = id(396), SECURE_RING = id(397), RIDING_CELL_CLIP = id(398);
const TRACE_TRIM = id(361);
const SPONSOR = id(362);
const DIVIDER = id(363);
const ROWS_EDGE = id(500), ROWS_MASK = id(501), ROWS_LIGHT = id(502);
const CLOCK_EDGE = id(505), CLOCK_MASK = id(506), CLOCK_LIGHT = id(507);
const SHEEN = id(600), SILHOUETTE = id(610), STRIP_MASK = id(620);
const BOLD = id(900), REGULAR = id(901), AWAY_LOGO_ASSET = id(910), HOME_LOGO_ASSET = id(911), SPONSOR_ASSET = id(912), SCRIPT = id(950);

// View model properties. Public ones are listed first; `_` ones are written by the controller.
const P = {
  isPlaying: 1002,
  awayAcronym: 1010, homeAcronym: 1011, awayDualScore: 1012, homeDualScore: 1013,
  awayRank: 1014, homeRank: 1015, awayName: 1016, homeName: 1017,
  awayScore: 1018, homeScore: 1019,
  awayPrimaryColor: 1020, homePrimaryColor: 1021, awaySecondaryColor: 1022, homeSecondaryColor: 1023,
  awayBandColor: 1024, homeBandColor: 1025,
  awayCall: 1026, homeCall: 1027, awayStalls: 1028, homeStalls: 1029,
  awayDimmed: 1030, homeDimmed: 1031, awayRiding: 1032, homeRiding: 1033,
  ridingTime: 1034, ridingPoint: 1035, label: 1036, clock: 1037, centerText: 1038, sponsorLogo: 1039,
  awayLogo: 1040, homeLogo: 1041, weightClass: 1042,
  periodPips: 1043, period1: 1044, period2: 1045, period3: 1046, ridingSecured: 1047,
  _awayShown: 1050, _awayIncoming: 1051, _awayRoll: 1052, _awayFlash: 1053,
  _awayRankText: 1054, _awayCallText: 1055, _awayCallLevel: 1056,
  _homeShown: 1060, _homeIncoming: 1061, _homeRoll: 1062, _homeFlash: 1063,
  _homeRankText: 1064, _homeCallText: 1065, _homeCallLevel: 1066,
  _centerText: 1070, _centerLevel: 1071, _ridingLit: 1072, _ridingShown: 1073,
  _clockChar1: 1080, _clockChar2: 1081, _clockChar3: 1082, _clockChar4: 1083, _clockChar5: 1084,
  _clockSpacing1: 1085, _clockSpacing2: 1086, _clockSpacing3: 1087, _clockSpacing4: 1088, _clockSpacing5: 1089,
  _clockX: 1090,
  _ridingChar1: 1091, _ridingChar2: 1092, _ridingChar3: 1093, _ridingChar4: 1094,
  _ridingSpacing1: 1095, _ridingSpacing2: 1096, _ridingSpacing3: 1097, _ridingSpacing4: 1098,
  _ridingX: 1099,
} as const;
type Prop = keyof typeof P;

// Converters.
const C = {
  wholeNumber: 1101, visible: 1100, inverse: 1102, clockSlide: 1103, ridingSlide: 1104,
  stallPip1: 1120, stallPip2: 1121,
} as const;

// --- markup helpers -------------------------------------------------------------------

type Radii = [tl: number, tr: number, bl: number, br: number];

const rectangle = (width: number, height: number, radii: Radii) =>
  `<Rectangle width="${width}" height="${height}" originX="0" originY="0" linkCornerRadius="false" cornerRadiusTL="${radii[0]}" cornerRadiusTR="${radii[1]}" cornerRadiusBL="${radii[2]}" cornerRadiusBR="${radii[3]}"/>`;

const bind = (property: Prop, key: number, converter?: number) =>
  `<DataBindContext sourcePathIds="${id(1000)}-${id(P[property])}" propertyKey="${key}"${converter ? ` converterId="${id(converter)}"` : ''}/>`;

const solid = (color: string, binding = '') => `<Fill><SolidColor colorValue="${color}">${binding}</SolidColor></Fill>`;

const glaze = (name: string, width: number, height: number, radii: Radii, bottom = '4D000000', top = '73FFFFFF') =>
  `<Shape name="${name} Glaze">${rectangle(width, height, radii)}
    <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="${bottom}" position="1"/></LinearGradient></Fill>
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="${top}" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>`;

// The wrestling graphics' shadows: strong under the bout scores, light under the rest of the text on colour.
const TEXT_SHADOW_SOFT = '<Fill fillRule="clockwise"><SolidColor colorValue="99000000"/><Feather strength="10" offsetY="4"/></Fill>';
const paint = (styleId: string, font: string, size: number, spacing: number, color = 'FFFFFFFF', binding = '', shadow = '') =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${spacing}">${binding}${shadow}<Fill><SolidColor colorValue="${color}"/></Fill></TextStylePaint>`;

const tabularPaint = (styleId: string, font: string, size: number, spacing: Prop, value: number) =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${value}">${bind(spacing, 390)}<Fill><SolidColor colorValue="FFFFFFFF"/></Fill><TextStyleFeature name="kern" tag="1801810542" featureValue="0"/></TextStylePaint>`;

const run = (name: string, styleId: string, value: string, property?: Prop, converter?: number) =>
  `<TextValueRun name="${name}" styleId="${styleId}" text="${xml(value)}">${property ? bind(property, TEXT, converter) : ''}</TextValueRun>`;

// The letter-by-letter rise. Forward builds from the first glyph (the clock panel, from
// the seam rightward); backward builds from the last (the rows, from the seam leftward).
type Direction = 'forward' | 'backward';
const cascade = (name: string, rangeId: string, direction: Direction, drop: number) =>
  `<TextModifierGroup name="${name} Cascade" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="${drop}"><TextModifierRange name="${name} Cascade Range" id="${rangeId}" unitsValue="1" ${direction === 'forward'
    ? 'modifyFrom="1" falloffFrom="1.45" falloffTo="2" modifyTo="2"'
    : 'modifyFrom="-1" falloffFrom="-1" falloffTo="-0.45" modifyTo="0"'}><CubicInterpolatorComponent name="${name} Cascade Ease" x1="0.42" y1="0" x2="0.58" y2="1"/></TextModifierRange></TextModifierGroup>`;

// Zuume has no tabular figures; the controller pads each digit run to the widest digit.
// The same arithmetic runs here, so the Default instance matches what the controller writes.
type Face = { advance: number[]; cell: number; size: number };
const CLOCK_FACE: Face = { advance: [373, 236, 369, 369, 355, 371, 375, 316, 371, 375], cell: 375, size: 62 };
const RIDING_FACE: Face = { advance: [383, 227, 371, 379, 332, 375, 384, 307, 381, 384], cell: 384, size: 30 };
const digitPad = (face: Face, char: string) => (/^\d$/.test(char) ? ((face.cell - face.advance[Number(char)]!) * face.size) / 1000 / 2 : 0);
const round = (value: number) => Math.round(value * 10000) / 10000;
const tabular = (face: Face, text: string, slots: number) => {
  const chars: string[] = [], spacings: number[] = [];
  for (let i = 0; i < slots; i++) {
    const char = i < slots - 1 ? text.charAt(i) : text.slice(i);
    const next = i < Math.min(text.length, slots) - 1 ? text.charAt(i + 1) : '';
    chars.push(char);
    spacings.push(round(0.5 + digitPad(face, char) + digitPad(face, next)));
  }
  return { chars, spacings, x: round(digitPad(face, text.charAt(0)) / 2) };
};
const CLOCK_LAYOUT = tabular(CLOCK_FACE, DEFAULTS.clock, 5);
const RIDING_LAYOUT = tabular(RIDING_FACE, DEFAULTS.ridingTime, 4);

// Every eased bind owns its interpolator, so the eased state is never shared.
const convertersXml: string[] = [];
let nextConverter = 1130;
const eased = (name: string, steps: number[], duration: number) => {
  const ease = nextConverter++;
  const group = nextConverter++;
  convertersXml.push(`<DataConverterInterpolator name="${name} Ease" id="${id(ease)}" duration="${duration}"/>`);
  convertersXml.push(`<DataConverterGroup name="${name}" id="${id(group)}">${[...steps, ease].map((step) => `<DataConverterGroupItem converterId="${id(step)}"/>`).join('')}</DataConverterGroup>`);
  return group;
};
const shownGroup = (name: string) => {
  const group = nextConverter++;
  convertersXml.push(`<DataConverterGroup name="${name}" id="${id(group)}"><DataConverterGroupItem converterId="${id(C.inverse)}"/></DataConverterGroup>`);
  return group;
};

// --- dual strip -----------------------------------------------------------------------

// The chips and team texts sit in a fixed row box aligned right, so each chip hugs its
// acronym whatever its length.
const dualTeam = (side: 'away' | 'home', base: number) => {
  const acronym = side === 'away' ? 'awayAcronym' : 'homeAcronym';
  const dual = side === 'away' ? 'awayDualScore' : 'homeDualScore';
  const primary = side === 'away' ? 'awayPrimaryColor' : 'homePrimaryColor';
  const label = side === 'away' ? 'Away' : 'Home';
  return `<LayoutComponent name="${label} Chip" id="${id(base)}" clip="false" width="7" height="18" styleId="${id(base + 1)}">
        <LayoutComponentStyle name="${label} Chip Style" id="${id(base + 1)}"/>
        <!-- A box's own paint ignores the strip's clip, so the chip is a shape filling the box. -->
        <Shape name="${label} Chip Paint">
          <LayoutParticipant layoutWidthScaleType="fill" layoutHeightScaleType="fill"/>
          <Rectangle width="7" height="18" originX="0" originY="0" cornerRadiusTL="2"/>
          ${solid('FFFFFFFF', bind(primary, COLOR))}
          <Stroke thickness="1"><SolidColor colorValue="99FFFFFF"/></Stroke>
        </Shape>
      </LayoutComponent>
      <Text name="${label} Dual" id="${id(base + 2)}" wrapValue="noWrap">
        <LayoutParticipant layoutWidthScaleType="hug" layoutHeightScaleType="hug"/>
        ${paint(id(base + 3), BOLD, 23, 0.5, '99FFFFFF')}
        ${paint(id(base + 4), BOLD, 27, 0.5)}
        ${run(`${label} Dual Acronym`, id(base + 3), DEFAULTS[acronym], acronym)}${run(`${label} Dual Gap`, id(base + 3), ' ')}${run(`${label} Dual Score`, id(base + 4), String(DEFAULTS[dual]), dual, C.wholeNumber)}
      </Text>`;
};

// Clear of the weight class in the corner; the row is right-aligned inside it.
const DUAL_BOX_X = 130;
const DUAL_BOX_W = BLOCK_W - 16 - DUAL_BOX_X;
const strip = `<Node name="Dual Strip" id="${STRIP}" x="0" y="0">
  <ClippingShape name="Dual Strip Clip" sourceId="${STRIP_MASK}"/>
  <!-- The weight class in the corner, then the dual score at the other end. -->
  <Text name="Weight Class" x="18" y="29" originValue="baseline" wrapValue="noWrap" width="120" height="34" sizingValue="fixed" overflowValue="fitFontSize">
    ${paint(id(410), BOLD, 26, 0.5, 'FFFFFFFF', '', TEXT_SHADOW_SOFT)}${paint(id(411), BOLD, 18, 0.5, '99FFFFFF')}
    ${run('Weight Class Value', id(410), DEFAULTS.weightClass, 'weightClass')}${run('Weight Class Unit', id(411), ' LBS')}
  </Text>
  <Node name="Dual Scores" x="${DUAL_BOX_X}" y="0">
    <LayoutComponent name="Dual Row" id="${id(420)}" clip="false" width="${DUAL_BOX_W}" height="${STRIP_H}" styleId="${id(421)}">
      <LayoutComponentStyle name="Dual Row Style" id="${id(421)}" positionTypeValue="absolute" positionLeft="0" positionLeftUnitsValue="points" positionTop="0" positionTopUnitsValue="points" layoutWidthScaleType="fixed" layoutHeightScaleType="fixed" flexDirectionValue="row" layoutAlignmentType="centerRight" gapHorizontal="8" gapHorizontalUnitsValue="points"/>
      ${dualTeam('away', 430)}
      <LayoutComponent name="Dual Spacer" id="${id(425)}" clip="false" width="8" height="1" styleId="${id(426)}"><LayoutComponentStyle name="Dual Spacer Style" id="${id(426)}"/></LayoutComponent>
      ${dualTeam('home', 440)}
    </LayoutComponent>
  </Node>
  ${glaze('Dual Strip', BLOCK_W, STRIP_H, [OUTER, OUTER, INNER, INNER])}
  <Shape name="Dual Strip Backing">${rectangle(BLOCK_W, STRIP_H, [OUTER, OUTER, 0, 0])}${solid('D10E1116')}</Shape>
</Node>`;

// --- wrestler rows --------------------------------------------------------------------

const row = (side: 'away' | 'home') => {
  const away = side === 'away';
  const base = away ? 100 : 200;
  const L = away ? 'Away' : 'Home';
  const p = <T extends string>(name: T) => `${side}${name}` as Prop;
  const q = <T extends string>(name: T) => `_${side}${name}` as Prop;
  const y = away ? ROWS_Y : ROWS_Y + ROW_H + GAP;
  const radii: Radii = away ? [INNER, INNER, INNER, INNER] : [INNER, INNER, OUTER, INNER];
  const flash = `<Shape name="${L} Flash" opacity="0">${bind(q('Flash'), OPACITY)}${rectangle(ROW_W, ROW_H, radii)}
      <Fill><LinearGradient startX="${ROW_W}" startY="0" endX="80" endY="0"><GradientStop colorValue="73FFFFFF" position="0"/><GradientStop colorValue="26FFFFFF" position="1"/></LinearGradient></Fill>
    </Shape>`;
  const pips = [0, 1].map((n) => `<Shape name="${L} Stall ${n + 1}" x="${n * 20}" y="0" opacity="0">${bind(p('Stalls'), OPACITY, eased(`${L} Stall Pip ${n + 1}`, [n === 0 ? C.stallPip1 : C.stallPip2], 0.3))}
          <Rectangle width="16" height="4" originX="0" originY="0" cornerRadiusTL="2"/>${solid('FFFFFFFF')}</Shape>`).join('\n        ');
  const scoreText = (name: string, styleId: string, baseline: number, property: Prop, extra = '') =>
    `<Text name="${name}" x="0" y="${baseline}" originValue="baseline" wrapValue="noWrap" width="${CELL_W}" sizingValue="fixed" alignValue="center">${paint(styleId, BOLD, 54, 0, 'FFFFFFFF')}${run(`${name} Value`, styleId, DEFAULTS[p('Score') as 'awayScore'], property)}${extra}</Text>`;
  return `<Node name="${L} Row" id="${id(base)}" x="0" y="${y}">
  <Shape name="${L} Dim" opacity="0">${bind(p('Dimmed'), OPACITY, eased(`${L} Dim`, [C.visible], 0.35))}
    <ClippingShape name="${L} Dim Clip" sourceId="${ROWS_MASK}"/>
    ${rectangle(ROW_W, ROW_H, radii)}${solid('8C0E1116')}
  </Shape>
  <Shape name="${L} Marker" id="${id(base + 1)}" x="0" y="${away ? ROW_H : 0}">
    <Rectangle width="${MARKER_W}" height="${ROW_H}" originX="0" originY="${away ? 1 : 0}" linkCornerRadius="false" cornerRadiusTL="${INNER}" cornerRadiusBL="${radii[2]}"/>
    ${solid('FFFFFFFF', bind(p('SecondaryColor'), COLOR))}
  </Shape>
  <Node name="${L} Panel" id="${id(base + 2)}">
    <ClippingShape name="${L} Reveal Clip" sourceId="${ROWS_MASK}"/>
    <Node name="${L} Content" id="${id(base + 50)}" x="0" y="0">
      <Node name="${L} Score Window" x="${CELL_X}" y="0">
        <ClippingShape name="${L} Score Clip" sourceId="${id(base + 11)}"/>
        <Node name="${L} Score Reel" id="${id(base + 12)}">${bind(q('Roll'), Y)}
          ${scoreText(`${L} Score`, id(base + 20), 51, q('Shown'), cascade(`${L} Score`, id(base + 52), 'backward', 24))}
          ${scoreText(`${L} Incoming Score`, id(base + 25), 51 + ROW_H, q('Incoming'))}
        </Node>
        <Shape name="${L} Score Clip Area" id="${id(base + 11)}"><Rectangle width="${CELL_W}" height="${ROW_H}" originX="0" originY="0"/></Shape>
      </Node>
      <Text name="${L} Call" x="${NAME_X}" y="${NAME_BASELINE}" opacity="0" originValue="baseline" wrapValue="noWrap" width="${NAME_W}" height="38" sizingValue="fixed" overflowValue="fitFontSize">${bind(q('CallLevel'), OPACITY)}
        ${paint(id(base + 21), BOLD, 30, 1, 'FFFFFFFF', '', TEXT_SHADOW_SOFT)}${run(`${L} Call Value`, id(base + 21), '', q('CallText'))}
      </Text>
      <Text name="${L} Name" x="${NAME_X}" y="${NAME_BASELINE}" originValue="baseline" wrapValue="noWrap" width="${NAME_W}" height="46" sizingValue="fixed" overflowValue="fitFontSize">${bind(q('CallLevel'), OPACITY, shownGroup(`${L} Name Shown`))}
        ${paint(id(base + 22), REGULAR, 26, 1, 'B3FFFFFF', '', TEXT_SHADOW_SOFT)}${paint(id(base + 23), BOLD, 38, 0.5, 'FFFFFFFF', '', TEXT_SHADOW_SOFT)}
        ${run(`${L} Name Value`, id(base + 23), DEFAULTS[p('Name') as 'awayName'], p('Name'))}${run(`${L} Rank Value`, id(base + 22), ` #${DEFAULTS[p('Rank') as 'awayRank']}`, q('RankText'))}
        ${cascade(`${L} Name`, id(base + 51), 'backward', 20)}
      </Text>
      <Node name="${L} Stalls" x="${NAME_X}" y="${NAME_BASELINE + 6}">
        ${pips}
      </Node>
    </Node>
    ${flash}
    ${glaze(L, ROW_W, ROW_H, radii)}
    <Node name="${L} Score Cell" x="${CELL_X}" y="0">
      <Shape name="${L} Score Cell Divider"><Rectangle width="1" height="${ROW_H}" originX="0" originY="0"/>${solid('59FFFFFF')}</Shape>
      <Shape name="${L} Score Cell Band">${rectangle(CELL_W, ROW_H, [0, INNER, 0, INNER])}${solid(DEFAULTS[p('BandColor') as 'awayBandColor'], bind(p('BandColor'), COLOR))}</Shape>
    </Node>
    <!-- The crest, as on the other wrestling graphics: the team's logo large and faint, cropped by the row, under the score cell's band. -->
    <Node name="${L} Crest" x="${CREST_X}" y="${ROW_H / 2}">
      <ClippingShape name="${L} Crest Clip" sourceId="${id(base + 70)}"/>
      <Image name="${L} Crest Image" opacity="${CREST_OPACITY}" scaleX="${CREST_SCALE}" scaleY="${CREST_SCALE}" assetId="${away ? AWAY_LOGO_ASSET : HOME_LOGO_ASSET}">${bind(p('Logo'), IMAGE)}</Image>
    </Node>
    <Shape name="${L} Tint" id="${id(base + 70)}" opacity="0.78">${rectangle(ROW_W, ROW_H, radii)}${solid(DEFAULTS[p('PrimaryColor') as 'awayPrimaryColor'], bind(p('PrimaryColor'), COLOR))}</Shape>
    <Shape name="${L} Underlay">${rectangle(ROW_W, ROW_H, radii)}${solid('59000000')}</Shape>
  </Node>
</Node>`;
};

// --- clock panel ----------------------------------------------------------------------

const tabularText = (o: { name: string; prefix: 'clock' | 'riding'; layout: typeof CLOCK_LAYOUT; font: string; size: number; baseline: number; width: number; styleBase: number; reveal: string }) => {
  const paints = o.layout.chars.map((_, i) => tabularPaint(id(o.styleBase + i), o.font, o.size, `_${o.prefix}Spacing${i + 1}` as Prop, o.layout.spacings[i]!)).join('\n      ');
  const runs = o.layout.chars.map((char, i) => run(`${o.name} Character ${i + 1}`, id(o.styleBase + i), char, `_${o.prefix}Char${i + 1}` as Prop)).join('\n      ');
  return `<Text name="${o.name}" x="${o.layout.x}" y="${o.baseline}" originValue="baseline" wrapValue="noWrap" width="${o.width}" sizingValue="fixed" alignValue="center">${bind(`_${o.prefix}X` as Prop, X)}
      ${paints}
      ${runs}
      ${cascade(o.name, o.reveal, 'forward', o.name === 'Clock' ? 26 : 16)}
    </Text>`;
};

const ridingCell = `<Node name="Riding Cell" x="${RIDING.x}" y="${RIDING.y}">
        <Node name="Riding Point Burst" id="${POINT_BURST}" x="${RIDING.w / 2}" y="${RIDING.h / 2}" opacity="0">
          <Text name="Riding Point Burst Text" x="${-RIDING.w}" y="14" originValue="baseline" wrapValue="noWrap" width="${2 * RIDING.w}" sizingValue="fixed" alignValue="center">${paint(id(392), BOLD, 40, 0.5, 'FFFFFFFF', '', TEXT_SHADOW_SOFT)}${run('Riding Point Burst Value', id(392), '+1')}</Text>
        </Node>
        <Shape name="Riding Secured Shine" id="${SECURE_SHINE}" x="-24" y="${RIDING.h / 2}" rotation="0.35" opacity="0">
          <Rectangle width="22" height="${RIDING.h * 2}" originX="0.5" originY="0.5"/>
          <Fill><LinearGradient startX="-11" startY="0" endX="11" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="CCFFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
          <ClippingShape name="Riding Secured Shine Clip" sourceId="${RIDING_CELL_CLIP}"/>
        </Shape>
        <Shape name="Riding Point Flash" id="${POINT_FLASH}" opacity="0">
          <Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0"/>${solid('FFFFFFFF')}
        </Shape>
        <Shape name="Riding Point Trace" id="${POINT_TRACE}" x="${RIDING.w / 2}" y="${RIDING.h / 2}" opacity="0">
          <Rectangle width="${RIDING.w + 6}" height="${RIDING.h + 6}" originX="0.5" originY="0.5" cornerRadiusTL="4"/>
          <Stroke thickness="3" cap="round"><SolidColor colorValue="FFFFFFFF"/><TrimPath name="Riding Point Trace Trim" id="${POINT_TRACE_TRIM}" start="0" end="0"/></Stroke>
        </Shape>
        <Shape name="Riding Point Outline" opacity="0">${bind('ridingPoint', OPACITY, eased('Riding Point Outline', [C.visible], 0.2))}
          <Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0" cornerRadiusTL="3"/>
          <Stroke thickness="3"><SolidColor colorValue="FFFFFFFF"/></Stroke>
        </Shape>
        <Node name="Riding Labels" id="${RIDING_LABELS}">
        <Text name="Riding Label" x="0" y="17" originValue="baseline" wrapValue="noWrap" width="${RIDING.w}" sizingValue="fixed" alignValue="center">${bind('ridingPoint', OPACITY, eased('Riding Label', [C.visible, C.inverse], 0.2))}${paint(id(370), BOLD, 16, 0.5, 'E6FFFFFF')}${run('Riding Label Value', id(370), 'RT')}</Text>
        <Node name="Riding Point Label Until Secured" opacity="1">${bind('ridingSecured', OPACITY, eased('Riding Point Label Until Secured', [C.visible, C.inverse], 0.2))}
        <Text name="Riding Point Label" x="0" y="17" opacity="0" originValue="baseline" wrapValue="noWrap" width="${RIDING.w}" sizingValue="fixed" alignValue="center">${bind('ridingPoint', OPACITY, eased('Riding Point Label', [C.visible], 0.2))}${paint(id(371), BOLD, 16, 0.5, 'FFFFFFFF')}${run('Riding Point Label Value', id(371), 'RT +1')}</Text>
        </Node>
        <Text name="Riding Secured Label" x="0" y="17" opacity="0" originValue="baseline" wrapValue="noWrap" width="${RIDING.w}" height="20" sizingValue="fixed" overflowValue="fitFontSize" alignValue="center">${bind('ridingSecured', OPACITY, eased('Riding Secured Label', [C.visible], 0.2))}${paint(id(374), BOLD, 16, 0.5, 'FFFFFFFF')}${run('Riding Secured Label Value', id(374), 'SECURED')}</Text>
        </Node>
        <Node name="Riding Value" opacity="1">${bind('_ridingLit', OPACITY)}
          ${tabularText({ name: 'Riding Time', prefix: 'riding', layout: RIDING_LAYOUT, font: REGULAR, size: 30, baseline: 46, width: RIDING.w, styleBase: 380, reveal: RIDING_REVEAL })}
        </Node>
        <!-- Behind the label and time, so it passes under them. -->
        <Shape name="Riding Secured Ring" id="${SECURE_RING}" x="${RIDING.w / 2}" y="${RIDING.h / 2}" opacity="0">
          <Rectangle width="${RIDING.w - 6}" height="${RIDING.h - 6}" originX="0.5" originY="0.5" cornerRadiusTL="2"/>
          <Stroke thickness="2"><SolidColor colorValue="FFFFFFFF"/></Stroke>
        </Shape>
        <Shape name="Riding Cell Glaze">
          <Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0" cornerRadiusTL="3"/>
          <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${RIDING.h}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="33000000" position="1"/></LinearGradient></Fill>
          <Stroke thickness="1"><SolidColor colorValue="47FFFFFF"/></Stroke>
        </Shape>
        <Shape name="Riding Away Band" opacity="0">${bind('awayRiding', OPACITY, eased('Riding Away Band', [C.visible], 0.3))}
          <Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0" cornerRadiusTL="3"/>${solid(DEFAULTS.awayBandColor, bind('awayBandColor', COLOR))}
        </Shape>
        <Shape name="Riding Home Band" opacity="0">${bind('homeRiding', OPACITY, eased('Riding Home Band', [C.visible], 0.3))}
          <Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0" cornerRadiusTL="3"/>${solid(DEFAULTS.homeBandColor, bind('homeBandColor', COLOR))}
        </Shape>
        <Shape name="Riding Cell Clip Source" id="${RIDING_CELL_CLIP}"><Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0" cornerRadiusTL="3"/></Shape>
        <Shape name="Riding Neutral">
          <Rectangle width="${RIDING.w}" height="${RIDING.h}" originX="0" originY="0" cornerRadiusTL="3"/>${solid('14FFFFFF')}
        </Shape>
      </Node>`;

const clockPanel = `<Node name="Clock Panel" id="${CLOCK}" x="${CLOCK_X}" y="${ROWS_Y}">
  <ClippingShape name="Clock Reveal Clip" sourceId="${CLOCK_MASK}"/>
  <Node name="Clock Content" id="${CLOCK_CONTENT}" x="0" y="0">
    <Text name="Center" x="14" y="86" opacity="0" originValue="baseline" wrapValue="noWrap" width="${CLOCK_W - 28}" height="60" sizingValue="fixed" alignValue="center" overflowValue="fitFontSize">${bind('_centerLevel', OPACITY)}
      ${paint(id(372), BOLD, 50, 0.5)}${run('Center Value', id(372), '', '_centerText')}
      ${cascade('Center', CENTER_REVEAL, 'forward', 26)}
    </Text>
    <Node name="Clock Face">${bind('_centerLevel', OPACITY, shownGroup('Clock Face Shown'))}
      <Node name="Riding Slot" x="0" y="0">${bind('_ridingShown', X, C.ridingSlide)}${bind('_ridingShown', OPACITY)}
      <!-- Drawn round the riding cell during the intro, then faded out; invisible at rest. -->
      <Shape name="Riding Trace" id="${TRACE_SHAPE}" x="${RIDING.x + RIDING.w / 2}" y="${RIDING.y + RIDING.h / 2}" opacity="0">
        <Rectangle width="${RIDING.w + 4}" height="${RIDING.h + 4}" originX="0.5" originY="0.5" cornerRadiusTL="5"/>
        <Stroke thickness="1.5" cap="round"><SolidColor colorValue="E6FFFFFF"/><TrimPath name="Riding Trace Trim" id="${TRACE_TRIM}" start="0" end="1"/></Stroke>
      </Shape>
      ${ridingCell}
      </Node>
      <Node name="Clock Value" x="${CLOCK_SIDE_X}" y="0">${bind('_ridingShown', X, C.clockSlide)}
        ${tabularText({ name: 'Clock', prefix: 'clock', layout: CLOCK_LAYOUT, font: BOLD, size: 62, baseline: 89, width: CLOCK_TEXT_W, styleBase: 320, reveal: CLOCK_REVEAL })}
      </Node>
    </Node>
    <Node name="Period Pips" x="${(CLOCK_W - 3 * PIP_W - 2 * PIP_GAP) / 2}" y="${PIP_Y}" opacity="1">${bind('periodPips', OPACITY, eased('Period Pips', [C.visible], 0.25))}
      ${[1, 2, 3].map((n) => `<Node name="Period ${n}" x="${(n - 1) * (PIP_W + PIP_GAP)}" y="0">
        <Shape name="Period ${n} Lit">${bind(`period${n}` as Prop, OPACITY, eased(`Period ${n} Lit`, [], 0.3))}<Rectangle width="${PIP_W}" height="${PIP_H}" originX="0" originY="0" cornerRadiusTL="1"/>${solid('FFFFFFFF')}</Shape>
        <Shape name="Period ${n} Track"><Rectangle width="${PIP_W}" height="${PIP_H}" originX="0" originY="0" cornerRadiusTL="1"/>${solid('2EFFFFFF')}</Shape>
      </Node>`).join('\n      ')}
    </Node>
    <Text name="Label" x="10" y="33" originValue="baseline" wrapValue="noWrap" width="${CLOCK_W - 20}" height="30" sizingValue="fixed" alignValue="center" overflowValue="fitFontSize">${paint(id(373), BOLD, 24, 0.5, 'CCFFFFFF')}${run('Label Value', id(373), DEFAULTS.label, 'label')}
      ${cascade('Label', LABEL_REVEAL, 'forward', 14)}
    </Text>
    <Image name="Sponsor Logo" id="${SPONSOR}" x="${CLOCK_W / 2}" y="${SPONSOR_Y}" scaleX="0.105" scaleY="0.105" assetId="${SPONSOR_ASSET}">${bind('sponsorLogo', IMAGE)}</Image>
    <!-- Anchored at its seam end, so the intro draws it outward. -->
    <Shape name="Sponsor Divider" id="${DIVIDER}" x="10" y="99"><Rectangle width="${CLOCK_W - 20}" height="1" originX="0" originY="0"/>${solid('26FFFFFF')}</Shape>
  </Node>
  ${glaze('Clock', CLOCK_W, CLOCK_H, [INNER, INNER, INNER, OUTER], '40000000', '59FFFFFF')}
</Node>`;

// --- block ----------------------------------------------------------------------------

const edgeLight = (name: string, lightId: string, gradientToLeft: boolean) => `<Node name="${name} Edge Light" id="${lightId}" x="0" y="${LIGHT_Y}" opacity="0">
    <Shape name="${name} Edge Line"><Rectangle width="2" height="${CLOCK_H}" originX="0.5" originY="0.5"/>${solid('F2FFFFFF')}</Shape>
    <Shape name="${name} Edge Gradient"><Rectangle width="32" height="${CLOCK_H}" originX="${gradientToLeft ? 1 : 0}" originY="0.5"/>
      <Fill><LinearGradient startX="0" startY="0" endX="${gradientToLeft ? -32 : 32}" endY="0"><GradientStop colorValue="38FFFFFF" position="0"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
    </Shape>
  </Node>`;

const rowsMarkup = [row('away'), row('home')];

const block = `<Node name="Bout Scorebug" id="${ROOT}" x="${BLOCK_X}" y="${BLOCK_Y}">
<Shape name="Block Specular Sweep" id="${SHEEN}" x="${BLOCK_W + 90}" y="${BLOCK_H / 2}" rotation="0.3490659" opacity="0">
  <Rectangle width="60" height="460" originX="0.5" originY="0.5"/>
  <Fill><LinearGradient startX="-30" startY="0" endX="30" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="24FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
  <ClippingShape name="Block Specular Sweep Clip" sourceId="${SILHOUETTE}"/>
</Shape>
<!-- The intro starts on the seam between the rows and the clock panel. Each edge carries an
     unpainted mask that reveals its side as it travels outward, and a light on the mask edge. -->
<Node name="Rows Leading Edge" id="${ROWS_EDGE}" x="${ROWS_EDGE_REST}" y="0">
  <Shape name="Rows Reveal Mask" id="${ROWS_MASK}" x="0" y="-60"><Rectangle width="600" height="300" originX="0" originY="0"/></Shape>
  ${edgeLight('Rows', ROWS_LIGHT, false)}
</Node>
<Node name="Clock Leading Edge" id="${CLOCK_EDGE}" x="${CLOCK_EDGE_REST}" y="0">
  <Shape name="Clock Reveal Mask" id="${CLOCK_MASK}" x="0" y="-60"><Rectangle width="600" height="300" originX="1" originY="0"/></Shape>
  ${edgeLight('Clock', CLOCK_LIGHT, true)}
</Node>
${strip}
${rowsMarkup.join('\n')}
${clockPanel}
<!-- Dark glass behind the rows and the clock panel, split at the seam; each half opens with
     its side's leading edge. It owns the 4-unit gap under the sliding strip. -->
<Node name="Block Backing" id="${BACKING}" x="0" y="0">
  <Node name="Rows Backing"><ClippingShape name="Rows Backing Clip" sourceId="${ROWS_MASK}"/>
    <Shape name="Rows Backing Body" x="0" y="${STRIP_H}">${rectangle(SEAM, BLOCK_H - STRIP_H, [0, 0, OUTER, 0])}${solid('D10E1116')}</Shape>
  </Node>
  <Node name="Clock Backing"><ClippingShape name="Clock Backing Clip" sourceId="${CLOCK_MASK}"/>
    <Shape name="Clock Backing Body" x="${SEAM}" y="${STRIP_H}">${rectangle(BLOCK_W - SEAM, BLOCK_H - STRIP_H, [0, 0, 0, OUTER])}${solid('D10E1116')}</Shape>
  </Node>
</Node>
<!-- Clip sources: unpainted, so they contribute geometry and draw nothing. -->
<Shape name="Block Silhouette" id="${SILHOUETTE}"><Rectangle width="${BLOCK_W}" height="${BLOCK_H}" originX="0" originY="0" cornerRadiusTL="${OUTER}"/></Shape>
<Shape name="Dual Strip Mask" id="${STRIP_MASK}" x="-20" y="-60"><Rectangle width="${BLOCK_W + 40}" height="${STRIP_H + 60}" originX="0" originY="0"/></Shape>
</Node>`;

// --- timelines ------------------------------------------------------------------------

type Key = [frame: number, value: number, ease?: string];
type Track = { object: string; key: number; rest: number; intro: Key[]; outro: Key[] };

const keyframes = (keys: Key[]) => keys.map(([frame, value, ease]) => ease
  ? `<KeyFrameDouble frame="${frame}" value="${value}" interpolationType="cubic">${ease}</KeyFrameDouble>`
  : `<KeyFrameDouble frame="${frame}" value="${value}" interpolationType="hold"/>`).join('');
const keyed = (object: string, key: number, keys: Key[]) =>
  `  <KeyedObject objectId="${object}"><KeyedProperty propertyKey="${key}">${keyframes(keys)}</KeyedProperty></KeyedObject>`;

const tracks: Track[] = [];
const track = (object: string, key: number, rest: number, intro: Key[], outro: Key[]) => tracks.push({ object, key, rest, intro, outro });
const steady = (object: string, key: number, value: number) => track(object, key, value, [[0, value]], [[0, value]]);

// Restored by every take, since Hidden turns them off.
for (const panel of [id(100), id(200), CLOCK, BACKING, STRIP]) steady(panel, OPACITY, 1);

// Ignition on the seam, then the edges carry the light outward and fade.
for (const light of [ROWS_LIGHT, CLOCK_LIGHT]) {
  track(light, SCALE_Y, 1, [[0, 0, IGNITE], [12, 1]], [[0, 1], [20, 1, EASE_IN], [24, 0]]);
  track(light, OPACITY, 0, [[0, 1], [14, 1, FADE], [34, 0]], [[0, 0, PULSE], [3, 0.85], [20, 0.85, PULSE], [24, 0]]);
}
track(ROWS_EDGE, X, ROWS_EDGE_REST, [[0, SEAM], [5, SEAM, WIPE], [34, ROWS_EDGE_REST]], [[0, ROWS_EDGE_REST], [2, ROWS_EDGE_REST, EASE_IN], [20, SEAM]]);
track(CLOCK_EDGE, X, CLOCK_EDGE_REST, [[0, SEAM], [5, SEAM, WIPE], [34, CLOCK_EDGE_REST]], [[0, CLOCK_EDGE_REST], [2, CLOCK_EDGE_REST, EASE_IN], [20, SEAM]]);

// Content drifts outward behind the edges.
for (const [content, sign] of [[id(150), 1], [id(250), 1], [CLOCK_CONTENT, -1]] as const) {
  track(content, X, 0, [[0, DRIFT * sign], [5, DRIFT * sign, DRIFT_EASE], [46, 0]], [[0, 0, EASE_IN], [20, 12 * sign]]);
}

// Markers draw outward from the seam between the rows.
for (const marker of [id(101), id(201)]) track(marker, SCALE_Y, 1, [[0, 0], [22, 0, EASE_OUT], [40, 1]], [[0, 1, EASE_IN], [9, 0]]);

// The dual strip rises from behind the rows once the glass is open, and retracts first.
track(STRIP, Y, 0, [[0, STRIP_H + GAP], [22, STRIP_H + GAP, EASE_OUT], [46, 0]], [[0, 0, EASE_IN], [16, STRIP_H + GAP]]);

// Text rises in letter by letter from the seam outward: rows backward, clock forward.
const backward = (range: string, from: number, outroFrom: number) => {
  track(range, FALLOFF_TO, -0.45, [[0, 1], [from, 1, CASCADE], [from + 18, -0.45]], [[0, -0.45], [outroFrom, -0.45, EASE_IN], [outroFrom + 14, 1]]);
  track(range, MODIFY_TO, 0, [[0, 1.45], [from, 1.45, CASCADE], [from + 18, 0]], [[0, 0], [outroFrom, 0, EASE_IN], [outroFrom + 14, 1.45]]);
};
const forward = (range: string, from: number, outroFrom: number) => {
  track(range, MODIFY_FROM, 1, [[0, -0.45], [from, -0.45, CASCADE], [from + 18, 1]], [[0, 1], [outroFrom, 1, EASE_IN], [outroFrom + 14, -0.45]]);
  track(range, FALLOFF_FROM, 1.45, [[0, 0], [from, 0, CASCADE], [from + 18, 1.45]], [[0, 1.45], [outroFrom, 1.45, EASE_IN], [outroFrom + 14, 0]]);
};
backward(id(152), 10, 5);
backward(id(252), 10, 5);
backward(id(151), 16, 0);
backward(id(251), 16, 0);
forward(LABEL_REVEAL, 10, 5);
forward(CLOCK_REVEAL, 13, 3);
forward(CENTER_REVEAL, 13, 3);
forward(RIDING_REVEAL, 18, 0);

// A trace draws round the riding cell and fades.
track(TRACE_TRIM, TRIM_END, 1, [[0, 0], [18, 0, TRACE], [40, 1]], [[0, 1]]);
track(TRACE_SHAPE, OPACITY, 0, [[0, 1], [40, 1, TRACE_FADE], [54, 0]], [[0, 0]]);

// Sponsor strip: the divider draws outward from the seam and the logo rises into place.
track(DIVIDER, SCALE_X, 1, [[0, 0], [16, 0, EASE_OUT], [40, 1]], [[0, 1, EASE_IN], [14, 0]]);
track(SPONSOR, Y, SPONSOR_Y, [[0, SPONSOR_Y + SPONSOR_DROP], [20, SPONSOR_Y + SPONSOR_DROP, EASE_OUT], [44, SPONSOR_Y]], [[0, SPONSOR_Y, EASE_IN], [12, SPONSOR_Y + SPONSOR_DROP]]);
track(SPONSOR, OPACITY, 1, [[0, 0], [22, 0, DRIFT_EASE], [36, 1]], [[0, 1, EASE_IN], [12, 0]]);

// One specular sweep crosses the glass as the build settles.
track(SHEEN, X, BLOCK_W + 90, [[0, -80], [30, -80, SWEEP], [64, BLOCK_W + 90]], [[0, BLOCK_W + 90]]);
track(SHEEN, OPACITY, 0, [[0, 1], [66, 0]], [[0, 0]]);

const INTRO_FRAMES = 66;
const OUTRO_FRAMES = 24;
const animation = (name: string, local: number, frames: number, loop: string, body: string[]) =>
  `<LinearAnimation name="${name}" id="${id(local)}" fps="60" duration="${frames}" loopValue="${loop}">\n${body.join('\n')}\n</LinearAnimation>`;

const intro = animation('Intro', 31, INTRO_FRAMES, 'oneShot', tracks.map((t) => keyed(t.object, t.key, t.intro)));
const hold = animation('Hold', 30, 1, 'loop', tracks.map((t) => keyed(t.object, t.key, [[0, t.rest]])));
const outro = animation('Outro', 32, OUTRO_FRAMES, 'oneShot', tracks.map((t) => keyed(t.object, t.key, t.outro)));
const hidden = animation('Hidden', 33, 1, 'oneShot',
  [id(100), id(200), CLOCK, BACKING, STRIP, ROWS_LIGHT, CLOCK_LIGHT, SHEEN].map((object) => keyed(object, OPACITY, [[0, 0]])));

// Riding point: its own layer, so it can fire at any moment of the bout without touching Display.
const POINT_FRAMES = 50;
const earn = animation('Riding Point Earned', 34, POINT_FRAMES, 'oneShot', [
  keyed(POINT_FLASH, OPACITY, [[0, 0, FADE], [5, 0.9, FADE], [28, 0]]),
  keyed(POINT_BURST, OPACITY, [[0, 0, EASE_OUT], [4, 1], [20, 1, EASE_IN], [32, 0]]),
  keyed(POINT_BURST, Y, [[0, RIDING.h / 2, EASE_OUT], [34, -8]]),
  keyed(POINT_BURST, SCALE_X, [[0, 0.5, EASE_OUT], [10, 1.15, EASE_OUT], [18, 1]]),
  keyed(POINT_BURST, SCALE_Y, [[0, 0.5, EASE_OUT], [10, 1.15, EASE_OUT], [18, 1]]),
  keyed(POINT_TRACE_TRIM, TRIM_END, [[0, 0], [6, 0, TRACE], [30, 1]]),
  keyed(POINT_TRACE, OPACITY, [[0, 1], [30, 1, TRACE_FADE], [46, 0]]),
  keyed(RIDING_LABELS, OPACITY, [[0, 1, EASE_IN], [4, 0], [32, 0, EASE_OUT], [44, 1]]),
]);
const pointRest = (name: string, local: number) => animation(name, local, 1, 'loop', [
  keyed(POINT_FLASH, OPACITY, [[0, 0]]), keyed(POINT_BURST, OPACITY, [[0, 0]]), keyed(POINT_TRACE, OPACITY, [[0, 0]]), keyed(RIDING_LABELS, OPACITY, [[0, 1]]),
]);
// Riding point secured: its own layer too, for the moment the point can no longer be lost.
const SECURE_FRAMES = 48;
const secure = animation('Riding Point Secured', 37, SECURE_FRAMES, 'oneShot', [
  keyed(SECURE_SHINE, X, [[0, -24, FADE], [26, RIDING.w + 24]]),
  keyed(SECURE_SHINE, OPACITY, [[0, 0, FADE], [4, 1], [22, 1, FADE], [26, 0]]),
  keyed(SECURE_RING, OPACITY, [[0, 0], [6, 1, TRACE_FADE], [36, 0]]),
  keyed(SECURE_RING, SCALE_X, [[0, 1], [6, 1, EASE_OUT], [36, 0.55]]),
  keyed(SECURE_RING, SCALE_Y, [[0, 1], [6, 1, EASE_OUT], [36, 0.45]]),
]);
const secureRest = (name: string, local: number) => animation(name, local, 1, 'loop', [
  keyed(SECURE_SHINE, OPACITY, [[0, 0]]), keyed(SECURE_RING, OPACITY, [[0, 0]]), keyed(SECURE_RING, SCALE_X, [[0, 1]]), keyed(SECURE_RING, SCALE_Y, [[0, 1]]),
]);
const secureHeld = secureRest('Riding Point Secured Held', 38);
const secureNone = secureRest('Riding Point Not Secured', 39);
const secured = (op: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${op}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bind('ridingSecured', BOOL)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;
const pointHeld = pointRest('Riding Point Held', 35);
const pointNone = pointRest('Riding Point None', 36);
const riding = (op: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${op}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bind('ridingPoint', BOOL)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const playing = (op: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${op}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bind('isPlaying', BOOL)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const stateMachine = `<StateMachine name="Bout Scorebug" id="${id(7)}"><StateMachineLayer name="Display">
  <AnyState x="820" y="-120"/><ExitState x="940" y="-120"/>
  <EntryState x="0" y="0"><StateTransition stateToId="${id(43)}"/></EntryState>
  <AnimationState x="180" y="140" id="${id(43)}" animationId="${id(33)}"><StateTransition stateToId="${id(41)}" duration="0">${playing('equal')}</StateTransition></AnimationState>
  <AnimationState x="180" y="0" id="${id(41)}" animationId="${id(31)}" reset="true">
    <StateTransition stateToId="${id(40)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/>
    <StateTransition stateToId="${id(42)}" duration="0">${playing('notEqual')}</StateTransition>
  </AnimationState>
  <AnimationState x="420" y="0" id="${id(40)}" animationId="${id(30)}"><StateTransition stateToId="${id(42)}" duration="0">${playing('notEqual')}</StateTransition></AnimationState>
  <AnimationState x="660" y="0" id="${id(42)}" animationId="${id(32)}" reset="true"><StateTransition stateToId="${id(43)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/></AnimationState>
</StateMachineLayer><StateMachineLayer name="Riding Point">
  <AnyState x="820" y="200"/><ExitState x="940" y="200"/>
  <EntryState x="0" y="300"><StateTransition stateToId="${id(46)}"/></EntryState>
  <AnimationState x="180" y="300" id="${id(46)}" animationId="${id(36)}"><StateTransition stateToId="${id(44)}" duration="0">${riding('equal')}</StateTransition></AnimationState>
  <AnimationState x="420" y="300" id="${id(44)}" animationId="${id(34)}" reset="true">
    <StateTransition stateToId="${id(45)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/>
    <StateTransition stateToId="${id(46)}" duration="0">${riding('notEqual')}</StateTransition>
  </AnimationState>
  <AnimationState x="660" y="300" id="${id(45)}" animationId="${id(35)}"><StateTransition stateToId="${id(46)}" duration="0">${riding('notEqual')}</StateTransition></AnimationState>
</StateMachineLayer><StateMachineLayer name="Riding Secured">
  <AnyState x="820" y="500"/><ExitState x="940" y="500"/>
  <EntryState x="0" y="600"><StateTransition stateToId="${id(49)}"/></EntryState>
  <AnimationState x="180" y="600" id="${id(49)}" animationId="${id(39)}"><StateTransition stateToId="${id(47)}" duration="0">${secured('equal')}</StateTransition></AnimationState>
  <AnimationState x="420" y="600" id="${id(47)}" animationId="${id(37)}" reset="true">
    <StateTransition stateToId="${id(48)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/>
    <StateTransition stateToId="${id(49)}" duration="0">${secured('notEqual')}</StateTransition>
  </AnimationState>
  <AnimationState x="660" y="600" id="${id(48)}" animationId="${id(38)}"><StateTransition stateToId="${id(49)}" duration="0">${secured('notEqual')}</StateTransition></AnimationState>
</StateMachineLayer></StateMachine>`;

// --- view model -----------------------------------------------------------------------

type Value = string | number | boolean;
const element = (name: Prop, value: Value) => {
  if (name === 'sponsorLogo') return ['AssetImage', SPONSOR_ASSET] as const;
  if (name === 'awayLogo') return ['AssetImage', AWAY_LOGO_ASSET] as const;
  if (name === 'homeLogo') return ['AssetImage', HOME_LOGO_ASSET] as const;
  if (typeof value === 'boolean') return ['Boolean', String(value)] as const;
  if (typeof value === 'number') return ['Number', String(value)] as const;
  if (/Color$/.test(name)) return ['Color', value] as const;
  return ['String', value] as const;
};
const VALUES: Record<Prop, Value> = {
  isPlaying: false,
  ...DEFAULTS,
  awayCall: '', homeCall: '', awayStalls: 0, homeStalls: 0,
  awayDimmed: false, homeDimmed: false, awayRiding: false, homeRiding: true,
  ridingPoint: false, ridingSecured: false, centerText: '', sponsorLogo: '', awayLogo: '', homeLogo: '',
  periodPips: true, period1: PIP_PAST, period2: PIP_CURRENT, period3: 0,
  _awayShown: DEFAULTS.awayScore, _awayIncoming: DEFAULTS.awayScore, _awayRoll: 0, _awayFlash: 0,
  _awayRankText: ` #${DEFAULTS.awayRank}`, _awayCallText: '', _awayCallLevel: 0,
  _homeShown: DEFAULTS.homeScore, _homeIncoming: DEFAULTS.homeScore, _homeRoll: 0, _homeFlash: 0,
  _homeRankText: ` #${DEFAULTS.homeRank}`, _homeCallText: '', _homeCallLevel: 0,
  _centerText: '', _centerLevel: 0, _ridingLit: 1, _ridingShown: 1,
  ...Object.fromEntries(CLOCK_LAYOUT.chars.map((c, i) => [`_clockChar${i + 1}`, c])),
  ...Object.fromEntries(CLOCK_LAYOUT.spacings.map((s, i) => [`_clockSpacing${i + 1}`, s])),
  _clockX: CLOCK_LAYOUT.x,
  ...Object.fromEntries(RIDING_LAYOUT.chars.map((c, i) => [`_ridingChar${i + 1}`, c])),
  ...Object.fromEntries(RIDING_LAYOUT.spacings.map((s, i) => [`_ridingSpacing${i + 1}`, s])),
  _ridingX: RIDING_LAYOUT.x,
} as Record<Prop, Value>;

const names = Object.keys(P) as Prop[];
const viewModel = `<ViewModel name="WrestlingBoutScorebugV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${names.map((name) => {
  const [kind] = element(name, VALUES[name]);
  return `<ViewModelProperty${kind} name="${name}" id="${id(P[name])}"${name.startsWith('_') ? '' : ' componentProps="1"'}/>`;
}).join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${names.map((name) => {
  const [kind, value] = element(name, VALUES[name]);
  return `<ViewModelInstance${kind} viewModelPropertyId="${id(P[name])}" propertyValue="${xml(String(value))}"/>`;
}).join('\n')}
</ViewModelInstance>
</ViewModel>`;

const converters = `<DataConverterToString name="Whole Number" id="${id(C.wholeNumber)}" decimals="0" round="true"/>
<!-- A boolean read as 0 or 1, for opacity. -->
<DataConverterToNumber name="Visible" id="${id(C.visible)}"/>
<DataConverterRangeMapper name="Clock Slide" id="${id(C.clockSlide)}" minInput="0" maxInput="1" minOutput="${CLOCK_CENTRED_X}" maxOutput="${CLOCK_SIDE_X}" clampLower="true" clampUpper="true"/>
<DataConverterRangeMapper name="Riding Slide" id="${id(C.ridingSlide)}" minInput="0" maxInput="1" minOutput="${RIDING_SLIDE}" maxOutput="0" clampLower="true" clampUpper="true"/>
<DataConverterRangeMapper name="Inverse" id="${id(C.inverse)}" minInput="0" maxInput="1" minOutput="1" maxOutput="0" clampLower="true" clampUpper="true"/>
<!-- Stall pip n shows when the wrestler has n or more warnings. -->
<DataConverterRangeMapper name="Stall Pip 1" id="${id(C.stallPip1)}" minInput="0" maxInput="1" minOutput="0" maxOutput="1" clampLower="true" clampUpper="true"/>
<DataConverterRangeMapper name="Stall Pip 2" id="${id(C.stallPip2)}" minInput="1" maxInput="2" minOutput="0" maxOutput="1" clampLower="true" clampUpper="true"/>
${convertersXml.join('\n')}`;

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_bout_scorebug.ts; edit that file, not this one.
     Wrestling bout scorebug v2: the basketball scorebug's tinted-glass corner block for a dual
     meet, 430 x 176 at (96, 846) on a transparent 1920 x 1080 canvas. Dual strip on top, away
     row above home row, dark-glass clock panel on the right. Sibling draw order is front to back. -->
<Artboard name="Wrestling Bout Scorebug v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Bout Scorebug v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>
<ScriptedDrawable name="Bout Scorebug Controller" scriptAssetId="${SCRIPT}"/>
${block}
${intro}
${hold}
${outro}
${hidden}
${earn}
${pointHeld}
${pointNone}
${secure}
${secureHeld}
${secureNone}
${stateMachine}
</Artboard>
<FontAsset name="Bout Scorebug v2 Zuume Bold" id="${BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Bout Scorebug v2 Zuume Regular" id="${REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Bout Scorebug v2 Lehigh" id="${AWAY_LOGO_ASSET}" file="assets/images/scorebug/lehigh.png"/>
<ImageAsset name="Bout Scorebug v2 Drexel" id="${HOME_LOGO_ASSET}" file="assets/images/scorebug/drexel.png"/>
<ImageAsset name="Bout Scorebug v2 Independence Blue Cross" id="${SPONSOR_ASSET}" file="assets/images/sponsors/independence_blue_cross.png"/>
${viewModel}
${converters}
<ScriptAsset name="bout_scorebug_controller" folderPath="graphics/wrestling-v2" id="${SCRIPT}" file="graphics/wrestling-v2/bout_scorebug_controller.luau"/>
</Rive>
`;

await Bun.write(join(import.meta.dir, 'bout_scorebug.rml'), document);
