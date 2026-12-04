/**
 * Generates the Bout Matchup lower third scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_bout_matchup.ts
 *
 * writes bout_matchup.rml beside this file. Edit this file, not the output.
 *
 * Basketball's matchup locator lower third
 * (`graphics/basketball-v2/generate_matchup_locator_lower_third.ts`) for the next bout of a
 * dual: the same block, motion and glass, with the two wrestlers in place of the schools.
 * The block spans the action-safe width and stands on the scorebug's baseline, so it
 * overlaps the scorebug: take the scorebug off air before playing it.
 *
 *   Band    a wrestler's panel at each end: a cut-out headshot at the outer end (the team
 *           logo, large and cropped, when the headshot is blank), first and last name over
 *           record and detail, and a large national rank at the seam end. The weight class
 *           over POUNDS takes the centre cell.
 *   Tab     a title above the weight cell (`UP NEXT`); a blank title hides it.
 *   Strip   DUAL SCORE with each team's colour chip, school and score, then PRESENTED BY
 *           and the sponsor logo.
 *
 * The state machine has one layer, Display (Hidden -> Intro -> Hold -> Outro, gated on
 * `isPlaying`). bout_matchup_controller.luau writes the `_`-prefixed view model properties
 * bound below: the presence of the title, ranks, headshots, logos and sponsor, the name
 * column's width and the gap in each record line.
 */

import { join } from 'node:path';

const PREFIX = 59;
const ARTBOARD_Y = 37400;

// Test data: #4 Kessler (LEH) v #11 Brooks (DREX) at 157, the dual at 10-3 (see the package spec).
const AWAY = {
  firstName: 'COLE', lastName: 'KESSLER', rank: '4', record: '16-1', detail: 'JUNIOR  ·  LEHIGH',
  school: 'LEHIGH', dualScore: '10',
  logoFile: 'assets/images/scorebug/lehigh.png', logoName: 'Lehigh', primary: 'FF6C2B2A', secondary: 'FFB69E70',
};
const HOME = {
  firstName: 'DEVIN', lastName: 'BROOKS', rank: '11', record: '13-2', detail: 'DREXEL  ·  SOPHOMORE',
  school: 'DREXEL', dualScore: '3',
  logoFile: 'assets/images/scorebug/drexel.png', logoName: 'Drexel', primary: 'FF07294D', secondary: 'FFFFC600',
};
const TITLE = 'UP NEXT';
const WEIGHT_CLASS = '157';
const RECORD_GAP = '   ';

// Geometry. The block spans the action-safe width (x 96 to 1824) and stands on the
// scorebug's baseline (y 1022). The event title tab sits above the middle of the band and
// the strip runs the full width below it; y 0 is the tab's top edge.
const BLOCK_X = 96;
const BLOCK_WIDTH = 1728;
const GAP = 4;
const TAB_WIDTH = 440;
const TAB_HEIGHT = 44;
const TAB_Y = 0;
const BAND_Y = TAB_Y + TAB_HEIGHT + GAP;
const BAND_HEIGHT = 136;
const BAND_BOTTOM = BAND_Y + BAND_HEIGHT;
const STRIP_Y = BAND_BOTTOM + GAP;
const STRIP_HEIGHT = 52;
const BLOCK_HEIGHT = STRIP_Y + STRIP_HEIGHT;
const BLOCK_Y = 1022 - BLOCK_HEIGHT;
const SEAM = BLOCK_WIDTH / 2;
const VERSUS_WIDTH = 136;
const VERSUS_X = SEAM - VERSUS_WIDTH / 2;
const AWAY_PANEL_X = 0;
const PANEL_WIDTH = VERSUS_X - GAP;
const HOME_PANEL_X = VERSUS_X + VERSUS_WIDTH + GAP;
const TAB_X = SEAM - TAB_WIDTH / 2;
const OUTER_RADIUS = 12;
// Square where the panels meet, so the band reads as one block cut in three (as on the dual scorecard).
const INNER_RADIUS = 0;
const MARKER_WIDTH = 8;
const CONTENT_DRIFT = 22;
const TEXT_INSET = 24;
// The logo sits at its panel's outer end, larger than the band, so the panel crops it at
// the outer edge, top and bottom. A 1024 logo source holds about 600 x 430 of visible
// mark: at 0.44 that is about 264 x 189 against the band's 136. LOGO_CENTRE is the
// distance of the logo's centre from the panel's outer edge; the text starts TEXT_START
// from that edge, clear of the widest mark.
const LOGO_SCALE = 0.44;
// The crest sits toward the seam, behind the rank, and fills the inner end when a wrestler is unranked.
const CREST_FROM_SEAM = 172;
const CREST_SCALE = 0.7;
const CREST_OPACITY = 0.18;
const LOGO_CENTRE = 62;
const LOGO_DRIFT = 24;
// The cut-out headshot stands in a frame at the outer end, from just under the band's top
// to its foot; the panel crops it. The text column starts TEXT_START from the outer edge,
// clear of the headshot and of the widest logo.
const HEADSHOT_INSET = 16;
const HEADSHOT_WIDTH = 156;
const HEADSHOT_TOP = 8;
const TEXT_START = 212;
// The rank stands at the seam end, RANK_WIDTH wide; the name column's width with a rank
// and without one is the controller's (NAME_WIDTH_RANKED / NAME_WIDTH_UNRANKED there).
const RANK_WIDTH = 150;
const NAME_WIDTH_RANKED = 408;
const BLOOM_SIZE = 380;
// The Independence Blue Cross export is 1600 x 204; 26.5 units tall on the strip.
const SPONSOR_SCALE = 0.13;
const SPONSOR_WIDTH = 1600 * SPONSOR_SCALE;
const SPONSOR_X = BLOCK_WIDTH - TEXT_INSET - SPONSOR_WIDTH / 2;
const SPONSOR_LABEL_WIDTH = 200;
const SPONSOR_LABEL_X = SPONSOR_X - SPONSOR_WIDTH / 2 - 16 - SPONSOR_LABEL_WIDTH;
// How far the tab and strip travel: each starts wholly behind its slide mask.
const TAB_DROP = TAB_HEIGHT + GAP;
const STRIP_DROP = STRIP_HEIGHT + GAP;
// The reveal mask and edge lights run REVEAL_OVERHANG past each end of the block.
const REVEAL_OVERHANG = 24;
const SWEEP_START = -120;
const SWEEP_END = BLOCK_WIDTH + 120;

// Timeline lengths in frames at 60 fps.
const INTRO_FRAMES = 84;
const OUTRO_FRAMES = 24;
const WIPE_START = 6;
const WIPE_END = 40;
const SWEEP_FROM = 44;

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
const TEXT_WIDTH = 285;
const FALLOFF_FROM = 317;
const FALLOFF_TO = 318;
const MODIFY_FROM = 327;
const MODIFY_TO = 336;

const TINT_OPACITY = 0.78;

// Top-level layout boxes flow one after another in the artboard's layout, so each is pinned
// absolute at its node's origin and placed by that node.
const PINNED = 'positionTypeValue="absolute" positionLeft="0" positionLeftUnitsValue="points" positionTop="0" positionTopUnitsValue="points"';

const id = (local: number) => `${PREFIX}:${local}`;
const pathTo = (property: number) => `${id(1000)}-${id(property)}`;

// --- identifiers ----------------------------------------------------------------------

const ROOT = id(10);
const BAND = id(300);
const WEIGHT = id(310);
const WEIGHT_STYLE = id(311);
const WEIGHT_REVEAL = id(312);
const POUNDS_STYLE = id(313);
const POUNDS_REVEAL = id(314);
const TAB = id(400);
const TAB_PRESENCE = id(401);
const TAB_RISE = id(402);
const TITLE_STYLE = id(403);
const TITLE_REVEAL = id(404);
const TAB_SWEEP = id(405);
const STRIP = id(450);
const STRIP_SLIDE = id(451);
const DUAL_ROW = id(452);
const DUAL_LABEL_STYLE = id(453);
const DUAL_REVEAL = id(454);
const SPONSOR_LABEL_STYLE = id(455);
const SPONSOR_LABEL_REVEAL = id(456);
const SPONSOR_LOGO = id(457);
const SPONSOR = id(458);
const AWAY_EDGE_LIGHT = id(502);
const HOME_EDGE_LIGHT = id(507);
const REVEAL_MASK = id(510);
const TAB_MASK = id(512);
const STRIP_MASK = id(513);
const INTRO_SWEEP = id(600);
const SILHOUETTE = id(610);
const TAB_SILHOUETTE = id(611);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);
const AWAY_LOGO_ASSET = id(910);
const HOME_LOGO_ASSET = id(911);
const SPONSOR_ASSET = id(912);
const HEADSHOT_ASSET = id(913);
const CONTROLLER_ASSET = id(950);

// View model properties. Underscored ones are written by the controller script;
// operators never set them. Each side's take their offset from its base.
const P = {
  isPlaying: 1002, title: 1003, weightClass: 1004,
  sponsorLogo: 1050,
  titleOpacity: 1060, sponsorOpacity: 1061,
} as const;
const SIDE_PROPERTIES = {
  firstName: 0, lastName: 1, rank: 2, record: 3, detail: 4, headshot: 5, logo: 6,
  primaryColor: 7, secondaryColor: 8, school: 9, dualScore: 10,
} as const;
const SIDE_INTERNAL = { recordGap: 30, rankOpacity: 31, nameWidth: 32, headshotOpacity: 33, logoOpacity: 34 } as const;
const AWAY_PROPERTIES = 1010;
const HOME_PROPERTIES = 1100;

// --- markup helpers -------------------------------------------------------------------

type Radii = [number, number, number, number];

const rectangle = (width: number, height: number, radii: Radii, position = '') =>
  `<Rectangle${position} width="${width}" height="${height}" originX="0" originY="0" linkCornerRadius="false" cornerRadiusTL="${radii[0]}" cornerRadiusTR="${radii[1]}" cornerRadiusBL="${radii[2]}" cornerRadiusBR="${radii[3]}"/>`;

const bound = (property: number, key: number) => `<DataBindContext sourcePathIds="${pathTo(property)}" propertyKey="${key}"/>`;

const glaze = (name: string, width: number, height: number, radii: Radii, strokeTop = '73FFFFFF') => `<Shape name="${name} Glaze" x="0" y="0">
    ${rectangle(width, height, radii)}
    <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="4D000000" position="1"/></LinearGradient></Fill>
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="${strokeTop}" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>`;

// The block's dark backing: one piece per moving part, laid out so the pieces tile the
// block's outline once and the 4-unit seams read as glass, not video. A piece is the last
// child of its panel, so it opens, moves and fades with it.
type Piece = { x: number; y: number; width: number; height: number; radii: Radii };

const backing = (name: string, { x, y, width, height, radii }: Piece) => `<Shape name="${name} Backing" x="${x}" y="${y}">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="D10E1116"/></Fill>
  </Shape>`;

/** Dark glass: a glaze over its backing piece, which is the panel's body. */
const darkGlass = (name: string, width: number, height: number, radii: Radii, piece: Piece) =>
  `${glaze(name, width, height, radii, '59FFFFFF')}
  ${backing(name, piece)}`;

const tint = (name: string, tintId: string, width: number, height: number, radii: Radii, color: string, property: number) =>
  `<Shape name="${name}" id="${tintId}" x="0" y="0" opacity="${TINT_OPACITY}">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="${color}">${bound(property, COLOR)}</SolidColor></Fill>
  </Shape>`;

const underlay = (name: string, width: number, height: number, radii: Radii) =>
  `<Shape name="${name}" x="0" y="0">
    ${rectangle(width, height, radii)}
    <Fill><SolidColor colorValue="59000000"/></Fill>
  </Shape>`;

// Text reveals. Each glyph rises 14 into place as it fades in, one after another. The
// range starts wholly past the first glyph (a forward reveal) or the last (a backward
// one), so no glyph shows before its turn, and ends wholly clear of the text.
type Direction = 'forward' | 'backward';

const RANGE_AT_REST: Record<Direction, string> = {
  forward: 'modifyFrom="1" modifyTo="2" falloffFrom="1.4" falloffTo="2"',
  backward: 'modifyFrom="-1" modifyTo="0" falloffFrom="-1" falloffTo="-0.4"',
};

const rise = (name: string, rangeId: string, direction: Direction) =>
  `<TextModifierGroup name="${name} Rise" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="14"><TextModifierRange name="${name} Reveal" id="${rangeId}" unitsValue="1" ${RANGE_AT_REST[direction]}/></TextModifierGroup>`;

// The big numbers' drop shadow, as on the dual scorecard: a feathered copy under the crisp fill.
const TEXT_SHADOW = '<Fill fillRule="clockwise"><SolidColor colorValue="CC000000"/><Feather strength="28" offsetY="12"/></Fill>';
// A lighter one under the rest of the text on team colour, so it holds over the crest and a bright tint.
const TEXT_SHADOW_SOFT = '<Fill fillRule="clockwise"><SolidColor colorValue="99000000"/><Feather strength="10" offsetY="4"/></Fill>';
const SHADOWS = { none: '', strong: TEXT_SHADOW, soft: TEXT_SHADOW_SOFT } as const;
const paint = (styleId: string, font: string, size: number, spacing: number, color: string, shadow: boolean | keyof typeof SHADOWS = false) =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${spacing}">${SHADOWS[shadow === true ? 'strong' : shadow === false ? 'none' : shadow]}<Fill><SolidColor colorValue="${color}"/></Fill></TextStylePaint>`;

const run = (name: string, styleId: string, value: string, property?: number) =>
  `<TextValueRun name="${name}" styleId="${styleId}" text="${value}">${property === undefined ? '' : bound(property, TEXT)}</TextValueRun>`;

/** A fixed text box, shrunk to fit when its value is longer. */
const textBox = (o: { name: string; x: number; y: number; width: number; height: number; align?: string; body: string }) =>
  `<Text name="${o.name}" x="${o.x}" y="${o.y}" originValue="baseline" wrapValue="noWrap" width="${o.width}" height="${o.height}" sizingValue="fixed" overflowValue="fitFontSize"${o.align ? ` alignValue="${o.align}"` : ''}>
    ${o.body}
  </Text>`;

// Corner radii: the block's outer corners take 12, every seam 3.
const PANEL_RADII: Radii = [INNER_RADIUS, INNER_RADIUS, INNER_RADIUS, INNER_RADIUS];
const TAB_RADII: Radii = [OUTER_RADIUS, OUTER_RADIUS, INNER_RADIUS, INNER_RADIUS];
const STRIP_RADII: Radii = [INNER_RADIUS, INNER_RADIUS, OUTER_RADIUS, OUTER_RADIUS];
const SQUARE: Radii = [0, 0, 0, 0];

// --- sides ----------------------------------------------------------------------------

// Each side is laid out from the seam outward: the away side's outer end is at the
// left, the home side's at the right. Per-side elements are numbered from a base.
type Team = typeof AWAY;
const sideProperties = (base: number) => ({
  ...Object.fromEntries(Object.entries(SIDE_PROPERTIES).map(([name, offset]) => [name, base + offset])),
  ...Object.fromEntries(Object.entries(SIDE_INTERNAL).map(([name, offset]) => [name, base + offset])),
}) as Record<keyof typeof SIDE_PROPERTIES | keyof typeof SIDE_INTERNAL, number>;

const side = (o: { label: 'Away' | 'Home'; key: 'away' | 'home'; team: Team; base: number; properties: number; outward: -1 | 1; logoAsset: string }) => {
  const away = o.outward === -1;
  return {
    ...o, p: sideProperties(o.properties),
    panelX: away ? AWAY_PANEL_X : HOME_PANEL_X,
    // The seam takes 2 units each side of the gap to the weight cell; the gap under the
    // band, above the sliding strip, is the band's.
    backing: {
      x: away ? 0 : -GAP / 2, y: 0, width: PANEL_WIDTH + GAP / 2, height: BAND_HEIGHT + GAP,
      radii: (away ? [OUTER_RADIUS, 0, 0, 0] : [0, OUTER_RADIUS, 0, 0]) as Radii,
    },
    panelRadii: (away ? [OUTER_RADIUS, INNER_RADIUS, INNER_RADIUS, INNER_RADIUS] : [INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS, INNER_RADIUS]) as Radii,
    // The marker runs down the panel's outer edge, over the headshot or logo there.
    markerX: away ? 0 : PANEL_WIDTH - MARKER_WIDTH,
    markerRadii: (away ? [OUTER_RADIUS, 0, INNER_RADIUS, 0] : [0, OUTER_RADIUS, 0, INNER_RADIUS]) as Radii,
    logoX: away ? LOGO_CENTRE : PANEL_WIDTH - LOGO_CENTRE,
    headshotX: away ? HEADSHOT_INSET : PANEL_WIDTH - HEADSHOT_INSET - HEADSHOT_WIDTH,
    // Type reads away from the seam: the away side's is left-aligned and revealed from
    // its last glyph, the home side's right-aligned and revealed from its first. The home
    // column's origin is its right end, so the controller's width grows it toward the seam.
    textX: away ? TEXT_START : PANEL_WIDTH - TEXT_START,
    textOrigin: away ? 0 : 1,
    align: away ? undefined : 'right',
    // The rank stands at the seam end, aligned to it.
    rankX: away ? PANEL_WIDTH - TEXT_INSET - RANK_WIDTH : TEXT_INSET,
    rankAlign: away ? 'right' : undefined,
    direction: (away ? 'backward' : 'forward') as Direction,
    seamward: (away ? 'forward' : 'backward') as Direction,
    ids: {
      marker: id(o.base + 2), logo: id(o.base + 3), bloom: id(o.base + 4),
      logoPresence: id(o.base + 5), headshotPresence: id(o.base + 6), headshot: id(o.base + 7), headshotStyle: id(o.base + 8), headshotFrame: id(o.base + 9),
      panel: id(o.base + 10), content: id(o.base + 11), panelTint: id(o.base + 12),
      firstNameStyle: id(o.base + 20), lastNameStyle: id(o.base + 21), recordStyle: id(o.base + 22), detailStyle: id(o.base + 23),
      rankSignStyle: id(o.base + 24), rankStyle: id(o.base + 25), rankLabelStyle: id(o.base + 26),
      nameReveal: id(o.base + 30), recordReveal: id(o.base + 31), rankReveal: id(o.base + 32), rankLabelReveal: id(o.base + 33),
      rank: id(o.base + 40),
    },
  };
};

const SIDES = [
  side({ label: 'Away', key: 'away', team: AWAY, base: 100, properties: AWAY_PROPERTIES, outward: -1, logoAsset: AWAY_LOGO_ASSET }),
  side({ label: 'Home', key: 'home', team: HOME, base: 200, properties: HOME_PROPERTIES, outward: 1, logoAsset: HOME_LOGO_ASSET }),
];
type Side = (typeof SIDES)[number];

// --- band -----------------------------------------------------------------------------

const NAME_BASELINE = 72;
const RECORD_BASELINE = 116;
const RANK_BASELINE = 88;
const RANK_LABEL_BASELINE = 118;

/** A fixed text box whose width the controller writes, anchored at the side's outer end. */
const columnBox = (s: Side, o: { name: string; y: number; height: number; body: string }) =>
  `<Text name="${o.name}" x="${s.textX}" y="${o.y}" originX="${s.textOrigin}" originValue="baseline" wrapValue="noWrap" width="${NAME_WIDTH_RANKED}" height="${o.height}" sizingValue="fixed" overflowValue="fitFontSize"${s.align ? ` alignValue="${s.align}"` : ''}>${bound(s.p.nameWidth, TEXT_WIDTH)}
    ${o.body}
  </Text>`;

const recordRuns = (s: Side) => {
  const record = run(`${s.label} Record Value`, s.ids.recordStyle, s.team.record, s.p.record);
  const gap = run(`${s.label} Record Gap`, s.ids.detailStyle, RECORD_GAP, s.p.recordGap);
  const detail = run(`${s.label} Detail Value`, s.ids.detailStyle, s.team.detail, s.p.detail);
  // The record stands nearest the headshot on both sides.
  return s.outward === -1 ? [record, gap, detail] : [detail, gap, record];
};

const panel = (s: Side) => `<Node name="${s.label} Panel" id="${s.ids.panel}" x="${s.panelX}" y="${BAND_Y}">
  <Node name="${s.label} Content" id="${s.ids.content}" x="0" y="0">
  <!-- First name in Regular, last name in Bold, on one line. -->
  ${columnBox(s, {
    name: `${s.label} Name`, y: NAME_BASELINE, height: 66,
    body: [
      paint(s.ids.firstNameStyle, FONT_REGULAR, 58, 0.5, 'D9FFFFFF', 'soft'),
      paint(s.ids.lastNameStyle, FONT_BOLD, 58, 0.5, 'FFFFFFFF', 'soft'),
      run(`${s.label} First Name`, s.ids.firstNameStyle, s.team.firstName, s.p.firstName),
      run(`${s.label} Name Gap`, s.ids.firstNameStyle, ' '),
      run(`${s.label} Last Name`, s.ids.lastNameStyle, s.team.lastName, s.p.lastName),
      rise(`${s.label} Name`, s.ids.nameReveal, s.direction),
    ].join('\n    '),
  })}
  <!-- The record, then the detail (class year and school); the gap is empty when either is blank. -->
  ${columnBox(s, {
    name: `${s.label} Record`, y: RECORD_BASELINE, height: 38,
    body: [
      paint(s.ids.recordStyle, FONT_BOLD, 34, 1, 'FFFFFFFF', 'soft'),
      paint(s.ids.detailStyle, FONT_BOLD, 28, 0.5, '99FFFFFF', 'soft'),
      ...recordRuns(s),
      rise(`${s.label} Record`, s.ids.recordReveal, s.direction),
    ].join('\n    '),
  })}
  <!-- The national rank at the seam end; the controller fades it out when the rank is blank. -->
  <Node name="${s.label} Rank" id="${s.ids.rank}" x="0" y="0">${bound(s.p.rankOpacity, OPACITY)}
  ${textBox({
    name: `${s.label} Rank Number`, x: s.rankX, y: RANK_BASELINE, width: RANK_WIDTH, height: 96, align: s.rankAlign,
    body: [
      paint(s.ids.rankSignStyle, FONT_REGULAR, 46, 0, '99FFFFFF', true),
      paint(s.ids.rankStyle, FONT_BOLD, 88, 0, 'FFFFFFFF', true),
      run(`${s.label} Rank Sign`, s.ids.rankSignStyle, '#'),
      run(`${s.label} Rank Value`, s.ids.rankStyle, s.team.rank, s.p.rank),
      rise(`${s.label} Rank Number`, s.ids.rankReveal, s.seamward),
    ].join('\n    '),
  })}
  ${textBox({
    name: `${s.label} Rank Label`, x: s.rankX, y: RANK_LABEL_BASELINE, width: RANK_WIDTH, height: 22, align: s.rankAlign,
    body: [
      paint(s.ids.rankLabelStyle, FONT_BOLD, 20, 0.5, '99FFFFFF', 'soft'),
      run(`${s.label} Rank Label Value`, s.ids.rankLabelStyle, 'NATIONAL RANK'),
      rise(`${s.label} Rank Label`, s.ids.rankLabelReveal, s.seamward),
    ].join('\n    '),
  })}
  </Node>
  </Node>
  <!-- Grows upward from the panel's bottom edge. -->
  <Shape name="${s.label} Marker" id="${s.ids.marker}" x="${s.markerX}" y="${BAND_HEIGHT}">
    ${rectangle(MARKER_WIDTH, BAND_HEIGHT, s.markerRadii, ` x="0" y="${-BAND_HEIGHT}"`)}
    <Fill><SolidColor colorValue="${s.team.secondary}">${bound(s.p.secondaryColor, COLOR)}</SolidColor></Fill>
  </Shape>
  <!-- The cut-out headshot covers its frame, aligned to the top; the tint crops it at the
       band's foot. The controller shows it only when the headshot is a real image. -->
  <Node name="${s.label} Headshot Presence" id="${s.ids.headshotPresence}" x="0" y="0">${bound(s.p.headshotOpacity, OPACITY)}
  <Node name="${s.label} Headshot" id="${s.ids.headshot}" x="${s.headshotX}" y="${HEADSHOT_TOP}">
  <LayoutComponent name="${s.label} Headshot Frame" id="${s.ids.headshotFrame}" width="${HEADSHOT_WIDTH}" height="${BAND_HEIGHT - HEADSHOT_TOP}" styleId="${s.ids.headshotStyle}">
    <LayoutComponentStyle name="${s.label} Headshot Frame Style" id="${s.ids.headshotStyle}" ${PINNED}/>
    <ClippingShape name="${s.label} Headshot Clip" sourceId="${s.ids.panelTint}"/>
    <Image name="${s.label} Headshot" fit="cover" alignmentX="0" alignmentY="-1" assetId="${HEADSHOT_ASSET}">${bound(s.p.headshot, IMAGE)}</Image>
  </LayoutComponent>
  </Node>
  </Node>
  <!-- With no headshot, the team logo: larger than the band, cropped at the outer edge,
       top and bottom, as on the matchup locator lower third. -->
  <Node name="${s.label} Logo Presence" id="${s.ids.logoPresence}" x="0" y="0">${bound(s.p.logoOpacity, OPACITY)}
  <Node name="${s.label} Logo" id="${s.ids.logo}" x="${s.logoX}" y="${BAND_HEIGHT / 2}">
    <ClippingShape name="${s.label} Logo Clip" sourceId="${s.ids.panelTint}"/>
    <Image name="${s.label} Logo Image" scaleX="${LOGO_SCALE}" scaleY="${LOGO_SCALE}" assetId="${s.logoAsset}">${bound(s.p.logo, IMAGE)}</Image>
  </Node>
  <Shape name="${s.label} Logo Bloom" id="${s.ids.bloom}" x="${s.logoX}" y="${BAND_HEIGHT / 2}">
    <Ellipse width="${BLOOM_SIZE}" height="${BLOOM_SIZE}"/>
    <Fill><RadialGradient startX="0" startY="0" endX="${BLOOM_SIZE / 2}" endY="0"><GradientStop colorValue="2EFFFFFF" position="0"/><GradientStop colorValue="12FFFFFF" position="0.45"/><GradientStop colorValue="00FFFFFF" position="1"/></RadialGradient></Fill>
    <ClippingShape name="${s.label} Logo Bloom Clip" sourceId="${s.ids.panelTint}"/>
  </Shape>
  </Node>
  <!-- The crest, as on the dual scorecard: the team's logo large and faint, cropped by the band. -->
  <Node name="${s.label} Crest" x="${s.outward === -1 ? PANEL_WIDTH - CREST_FROM_SEAM : CREST_FROM_SEAM}" y="${BAND_HEIGHT / 2}">
    <ClippingShape name="${s.label} Crest Clip" sourceId="${s.ids.panelTint}"/>
    <Image name="${s.label} Crest Image" opacity="${CREST_OPACITY}" scaleX="${CREST_SCALE}" scaleY="${CREST_SCALE}" assetId="${s.logoAsset}">${bound(s.p.logo, IMAGE)}</Image>
  </Node>
  ${glaze(`${s.label} Panel`, PANEL_WIDTH, BAND_HEIGHT, s.panelRadii)}
  ${tint(`${s.label} Panel Tint`, s.ids.panelTint, PANEL_WIDTH, BAND_HEIGHT, s.panelRadii, s.team.primary, s.p.primaryColor)}
  ${underlay(`${s.label} Panel Underlay`, PANEL_WIDTH, BAND_HEIGHT, s.panelRadii)}
  ${backing(`${s.label} Panel`, s.backing)}
</Node>`;

// The weight class over POUNDS, in the cell the locator gives to VS.
const weight = `<Node name="Weight Panel" id="${WEIGHT}" x="${VERSUS_X}" y="${BAND_Y}">
  ${textBox({
    name: 'Weight Class', x: 8, y: 86, width: VERSUS_WIDTH - 16, height: 84, align: 'center',
    body: [
      paint(WEIGHT_STYLE, FONT_BOLD, 78, 0.5, 'FFFFFFFF', true),
      run('Weight Class Value', WEIGHT_STYLE, WEIGHT_CLASS, P.weightClass),
      rise('Weight Class', WEIGHT_REVEAL, 'forward'),
    ].join('\n    '),
  })}
  ${textBox({
    name: 'Pounds', x: 8, y: 116, width: VERSUS_WIDTH - 16, height: 24, align: 'center',
    body: [
      paint(POUNDS_STYLE, FONT_BOLD, 22, 0.5, '99FFFFFF'),
      run('Pounds Value', POUNDS_STYLE, 'POUNDS'),
      rise('Pounds', POUNDS_REVEAL, 'forward'),
    ].join('\n    '),
  })}
  ${darkGlass('Weight', VERSUS_WIDTH, BAND_HEIGHT, PANEL_RADII, { x: -GAP / 2, y: 0, width: VERSUS_WIDTH + GAP, height: BAND_HEIGHT + GAP, radii: SQUARE })}
</Node>`;

const band = `<Node name="Band" id="${BAND}" x="0" y="0">
  <ClippingShape name="Band Reveal Clip" sourceId="${REVEAL_MASK}"/>
  ${weight}
  ${SIDES.map(panel).join('\n  ')}
</Node>`;

// --- title ----------------------------------------------------------------------------

const sweep = (name: string, sweepId: string, clipId: string) => `<Shape name="${name}" id="${sweepId}" x="${SWEEP_END}" y="${BLOCK_HEIGHT / 2}" rotation="0.3490659" opacity="0">
  <Rectangle width="130" height="${BLOCK_HEIGHT * 1.7}"/>
  <Fill><LinearGradient startX="-65" startY="0" endX="65" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="20FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
  <ClippingShape name="${name} Clip" sourceId="${clipId}"/>
</Shape>`;

// The tab rises out from behind the band; its mask ends at the band's top edge, so its backing rises with it.
const title = `<Node name="Title" id="${TAB}" x="0" y="0">
  <ClippingShape name="Title Reveal Clip" sourceId="${REVEAL_MASK}"/>
  <ClippingShape name="Title Rise Clip" sourceId="${TAB_MASK}"/>
  <!-- Faded out by the controller when the title is blank, sheen and all. -->
  <Node name="Title Presence" id="${TAB_PRESENCE}" x="0" y="0">${bound(P.titleOpacity, OPACITY)}
  ${sweep('Title Specular Sweep', TAB_SWEEP, TAB_SILHOUETTE)}
  <Node name="Title Rise" id="${TAB_RISE}" x="${TAB_X}" y="${TAB_Y}">
  ${textBox({
    name: 'Title Text', x: TEXT_INSET, y: 32, width: TAB_WIDTH - 2 * TEXT_INSET, height: 34, align: 'center',
    body: [
      paint(TITLE_STYLE, FONT_BOLD, 28, 1, 'FFFFFFFF'),
      run('Title Value', TITLE_STYLE, TITLE, P.title),
      rise('Title', TITLE_REVEAL, 'forward'),
    ].join('\n    '),
  })}
  ${darkGlass('Title', TAB_WIDTH, TAB_HEIGHT, TAB_RADII, { x: 0, y: 0, width: TAB_WIDTH, height: TAB_HEIGHT + GAP, radii: [OUTER_RADIUS, OUTER_RADIUS, 0, 0] })}
  </Node>
  </Node>
</Node>`;

// --- strip ----------------------------------------------------------------------------

// DUAL SCORE, then each team's colour chip, school and score: a row of boxes, so each
// chip sits against its school whatever the name's width.
const CHIP_WIDTH = 8;
const CHIP_HEIGHT = 24;
const DUAL_ROW_WIDTH = 700;

const dualTeam = (s: Side, index: number) => `
    <LayoutComponent name="${s.label} Chip" id="${id(460 + index * 10)}" width="${CHIP_WIDTH}" height="${CHIP_HEIGHT}" styleId="${id(461 + index * 10)}">
      <LayoutComponentStyle name="${s.label} Chip Style" id="${id(461 + index * 10)}" marginLeft="${index === 0 ? 8 : 18}" marginLeftUnitsValue="points"/>
      <!-- A shape, not the box's own paint: a box's fill ignores the strip's clips. -->
      <Shape name="Chip Paint">
        <LayoutParticipant layoutWidthScaleType="fill" layoutHeightScaleType="fill"/>
        <Rectangle width="${CHIP_WIDTH}" height="${CHIP_HEIGHT}" originX="0" originY="0" cornerRadiusTL="2"/>
        <Fill><SolidColor colorValue="${s.team.primary}">${bound(s.p.primaryColor, COLOR)}</SolidColor></Fill>
        <Stroke thickness="1"><SolidColor colorValue="99FFFFFF"/></Stroke>
      </Shape>
    </LayoutComponent>
    <Text name="${s.label} Dual Score" wrapValue="noWrap">
      <LayoutParticipant layoutWidthScaleType="hug" layoutHeightScaleType="hug"/>
      ${paint(id(462 + index * 10), FONT_BOLD, 24, 0.5, '99FFFFFF')}
      ${paint(id(463 + index * 10), FONT_BOLD, 30, 0.5, 'FFFFFFFF')}
      ${run(`${s.label} School Value`, id(462 + index * 10), s.team.school, s.p.school)}
      ${run(`${s.label} Dual Gap`, id(462 + index * 10), ' ')}
      ${run(`${s.label} Dual Score Value`, id(463 + index * 10), s.team.dualScore, s.p.dualScore)}
      ${rise(`${s.label} Dual Score`, id(464 + index * 10), 'forward')}
    </Text>`;

const dualRow = `<Node name="Dual Score Anchor" x="${TEXT_INSET}" y="0">
  <LayoutComponent name="Dual Score" id="${DUAL_ROW}" width="${DUAL_ROW_WIDTH}" height="${STRIP_HEIGHT}" styleId="${id(459)}">
    <LayoutComponentStyle name="Dual Score Style" id="${id(459)}" ${PINNED} flexDirectionValue="row" layoutAlignmentType="centerLeft" gapHorizontal="8" gapHorizontalUnitsValue="points"/>
    <Text name="Dual Score Label" wrapValue="noWrap">
      <LayoutParticipant layoutWidthScaleType="hug" layoutHeightScaleType="hug"/>
      ${paint(DUAL_LABEL_STYLE, FONT_BOLD, 22, 0.5, '99FFFFFF')}
      ${run('Dual Score Label Value', DUAL_LABEL_STYLE, 'DUAL SCORE')}
      ${rise('Dual Score Label', DUAL_REVEAL, 'forward')}
    </Text>${SIDES.map(dualTeam).join('')}
  </LayoutComponent>
  </Node>`;

const strip = `<Node name="Strip" id="${STRIP}" x="0" y="${STRIP_Y}">
  <ClippingShape name="Strip Reveal Clip" sourceId="${REVEAL_MASK}"/>
  <ClippingShape name="Strip Slide Clip" sourceId="${STRIP_MASK}"/>
  <Node name="Strip Slide" id="${STRIP_SLIDE}" x="0" y="0">
  ${dualRow}
  <!-- Faded out by the controller when the sponsor logo is blank. -->
  <Node name="Sponsor" id="${SPONSOR}" x="0" y="0">${bound(P.sponsorOpacity, OPACITY)}
  ${textBox({
    name: 'Sponsor Label', x: SPONSOR_LABEL_X, y: 33, width: SPONSOR_LABEL_WIDTH, height: 24, align: 'right',
    body: [
      paint(SPONSOR_LABEL_STYLE, FONT_REGULAR, 20, 2, 'A6FFFFFF'),
      run('Sponsor Label Value', SPONSOR_LABEL_STYLE, 'PRESENTED BY'),
      rise('Sponsor Label', SPONSOR_LABEL_REVEAL, 'forward'),
    ].join('\n    '),
  })}
  <Image name="Sponsor Logo" id="${SPONSOR_LOGO}" x="${SPONSOR_X}" y="${STRIP_HEIGHT / 2}" scaleX="${SPONSOR_SCALE}" scaleY="${SPONSOR_SCALE}" assetId="${SPONSOR_ASSET}">${bound(P.sponsorLogo, IMAGE)}</Image>
  </Node>
  ${darkGlass('Strip', BLOCK_WIDTH, STRIP_HEIGHT, STRIP_RADII, { x: 0, y: 0, width: BLOCK_WIDTH, height: STRIP_HEIGHT, radii: [0, 0, OUTER_RADIUS, OUTER_RADIUS] })}
  </Node>
</Node>`;

// The block's outer outline, band and strip with the seams between them; the tab has its own.
const silhouette = rectangle(BLOCK_WIDTH, BLOCK_HEIGHT - BAND_Y, [OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS], ` x="0" y="${BAND_Y}"`);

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
const scale = (objectId: string, from: number, to: number, start: number, end: number, ease: string): Track[] =>
  [move(objectId, SCALE_X, from, to, start, end, ease), move(objectId, SCALE_Y, from, to, start, end, ease)];
const holdScale = (objectId: string, value: number): Track[] => [hold(objectId, SCALE_X, value), hold(objectId, SCALE_Y, value)];

// A forward reveal moves the range's leading edge from before the first glyph to past
// the last; a backward one moves its trailing edge from past the last to before the first.
const reveal = (rangeId: string, direction: Direction, start: number, end: number): Track[] => direction === 'forward'
  ? [move(rangeId, MODIFY_FROM, -0.4, 1, start, end, EASE_OUT), move(rangeId, FALLOFF_FROM, 0, 1.4, start, end, EASE_OUT)]
  : [move(rangeId, MODIFY_TO, 1.4, 0, start, end, EASE_OUT), move(rangeId, FALLOFF_TO, 1, -0.4, start, end, EASE_OUT)];
const revealed = (rangeId: string, direction: Direction): Track[] => direction === 'forward'
  ? [hold(rangeId, MODIFY_FROM, 1), hold(rangeId, FALLOFF_FROM, 1.4)]
  : [hold(rangeId, MODIFY_TO, 0), hold(rangeId, FALLOFF_TO, -0.4)];

const RANGES: [string, Direction][] = [
  [WEIGHT_REVEAL, 'forward'], [POUNDS_REVEAL, 'forward'], [TITLE_REVEAL, 'forward'], [DUAL_REVEAL, 'forward'], [SPONSOR_LABEL_REVEAL, 'forward'],
  ...SIDES.flatMap((s, index): [string, Direction][] => [
    [s.ids.nameReveal, s.direction], [s.ids.recordReveal, s.direction],
    [s.ids.rankReveal, s.seamward], [s.ids.rankLabelReveal, s.seamward],
    [id(464 + index * 10), 'forward'],
  ]),
];
const GROUPS = [BAND, TAB, STRIP];
const EDGE_LIGHTS = [AWAY_EDGE_LIGHT, HOME_EDGE_LIGHT];
const SWEEPS = [INTRO_SWEEP, TAB_SWEEP];

const edgeFlare = (fadeFrom: number, fadeTo: number): Key[] => [
  { frame: 0, value: 0, linear: true }, { frame: 2, value: 1, linear: true },
  { frame: fadeFrom, value: 1, ease: EASE_OUT }, { frame: fadeTo, value: 0, linear: true },
];
const edgeClosing: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 6, value: 0, linear: true },
  { frame: 10, value: 0.45, linear: true }, { frame: 22, value: 0.45, linear: true }, { frame: 24, value: 0, linear: true },
];
const sweepOpacity: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: SWEEP_FROM, value: 0, linear: true }, { frame: SWEEP_FROM + 6, value: 0.65, linear: true },
  { frame: INTRO_FRAMES - 10, value: 0.65, linear: true }, { frame: INTRO_FRAMES, value: 0, linear: true },
];

const AWAY_EDGE_END = -REVEAL_OVERHANG;
const HOME_EDGE_END = BLOCK_WIDTH + REVEAL_OVERHANG;

const intro: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  // Seam ignition at the weight cell; the glass wipes outward to both ends.
  move(REVEAL_MASK, SCALE_X, 0, 1, WIPE_START, WIPE_END, EASE_WIPE),
  move(AWAY_EDGE_LIGHT, X, SEAM, AWAY_EDGE_END, WIPE_START, WIPE_END, EASE_WIPE),
  move(HOME_EDGE_LIGHT, X, SEAM, HOME_EDGE_END, WIPE_START, WIPE_END, EASE_WIPE),
  ...EDGE_LIGHTS.flatMap((light): Track[] => [
    move(light, SCALE_Y, 0, 1, 0, 12, EASE_OUT),
    { objectId: light, propertyKey: OPACITY, keys: edgeFlare(18, 42) },
  ]),
  ...reveal(WEIGHT_REVEAL, 'forward', 8, 28),
  ...reveal(POUNDS_REVEAL, 'forward', 14, 34),
  ...SIDES.flatMap((s, index): Track[] => [
    move(s.ids.content, X, -s.outward * CONTENT_DRIFT, 0, 8, 44, EASE_OUT),
    // The rank rises first, at the seam, as the wipe leaves it.
    ...reveal(s.ids.rankReveal, s.seamward, 10, 32),
    ...reveal(s.ids.rankLabelReveal, s.seamward, 16, 38),
    ...reveal(s.ids.nameReveal, s.direction, 14, 40),
    ...reveal(s.ids.recordReveal, s.direction, 20, 46),
    ...reveal(id(464 + index * 10), 'forward', 30 + index * 3, 52 + index * 3),
    // The headshot rises into its frame as the wipe reaches the outer end.
    move(s.ids.headshot, Y, HEADSHOT_TOP + 12, HEADSHOT_TOP, 22, 56, EASE_OUT),
    move(s.ids.headshot, OPACITY, 0, 1, 22, 42, EASE_OUT),
    // The logo settles in as the wipe reaches the outer end, drifting outward with it.
    move(s.ids.logo, X, s.logoX - s.outward * LOGO_DRIFT, s.logoX, 22, 60, EASE_OUT),
    ...scale(s.ids.logo, 1.12, 1, 22, 60, EASE_OUT),
    move(s.ids.logo, OPACITY, 0, 1, 22, 42, EASE_OUT),
    ...scale(s.ids.bloom, 0.7, 1, 26, 62, EASE_OUT),
    move(s.ids.bloom, OPACITY, 0, 1, 26, 56, EASE_OUT),
    move(s.ids.marker, SCALE_Y, 0, 1, 34, 54, EASE_OUT),
  ]),
  move(STRIP_SLIDE, Y, -STRIP_DROP, 0, 16, 42, EASE_OUT),
  ...reveal(DUAL_REVEAL, 'forward', 26, 48),
  ...reveal(SPONSOR_LABEL_REVEAL, 'forward', 34, 54),
  move(SPONSOR_LOGO, OPACITY, 0, 1, 36, 58, EASE_OUT),
  move(TAB_RISE, Y, TAB_Y + TAB_DROP, TAB_Y, 30, 54, EASE_OUT),
  ...reveal(TITLE_REVEAL, 'forward', 36, 58),
  ...SWEEPS.flatMap((sweepId): Track[] => [
    move(sweepId, X, SWEEP_START, SWEEP_END, SWEEP_FROM, INTRO_FRAMES, EASE_SWEEP),
    { objectId: sweepId, propertyKey: OPACITY, keys: sweepOpacity },
  ]),
];

const settledRanges = RANGES.flatMap(([rangeId, direction]) => revealed(rangeId, direction));

const settled: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  hold(REVEAL_MASK, SCALE_X, 1),
  hold(AWAY_EDGE_LIGHT, X, AWAY_EDGE_END),
  hold(HOME_EDGE_LIGHT, X, HOME_EDGE_END),
  ...EDGE_LIGHTS.flatMap((light) => [hold(light, SCALE_Y, 1), hold(light, OPACITY, 0)]),
  ...SIDES.flatMap((s): Track[] => [
    hold(s.ids.content, X, 0),
    hold(s.ids.headshot, Y, HEADSHOT_TOP), hold(s.ids.headshot, OPACITY, 1),
    hold(s.ids.logo, X, s.logoX), ...holdScale(s.ids.logo, 1), hold(s.ids.logo, OPACITY, 1),
    ...holdScale(s.ids.bloom, 1), hold(s.ids.bloom, OPACITY, 1),
    hold(s.ids.marker, SCALE_Y, 1),
  ]),
  hold(STRIP_SLIDE, Y, 0),
  hold(SPONSOR_LOGO, OPACITY, 1),
  hold(TAB_RISE, Y, TAB_Y),
  ...settledRanges,
  ...SWEEPS.flatMap((sweepId) => [hold(sweepId, X, SWEEP_END), hold(sweepId, OPACITY, 0)]),
];

const outro: Track[] = [
  ...GROUPS.map((group): Track => ({ objectId: group, propertyKey: OPACITY, keys: [{ frame: 0, value: 1 }, { frame: OUTRO_FRAMES, value: 0 }] })),
  // The glass closes back into the seam.
  closing(REVEAL_MASK, SCALE_X, 1, 0, 2, OUTRO_FRAMES),
  closing(AWAY_EDGE_LIGHT, X, AWAY_EDGE_END, SEAM, 2, OUTRO_FRAMES),
  closing(HOME_EDGE_LIGHT, X, HOME_EDGE_END, SEAM, 2, OUTRO_FRAMES),
  ...EDGE_LIGHTS.flatMap((light): Track[] => [hold(light, SCALE_Y, 1), { objectId: light, propertyKey: OPACITY, keys: edgeClosing }]),
  ...SIDES.flatMap((s): Track[] => [
    closing(s.ids.content, X, 0, -s.outward * 18, 0, OUTRO_FRAMES),
    hold(s.ids.headshot, Y, HEADSHOT_TOP),
    closing(s.ids.headshot, OPACITY, 1, 0, 0, 14),
    hold(s.ids.logo, X, s.logoX),
    ...[SCALE_X, SCALE_Y].map((key) => closing(s.ids.logo, key, 1, 1.06, 0, OUTRO_FRAMES)),
    closing(s.ids.logo, OPACITY, 1, 0, 0, 12),
    ...holdScale(s.ids.bloom, 1),
    closing(s.ids.bloom, OPACITY, 1, 0, 0, 14),
    closing(s.ids.marker, SCALE_Y, 1, 0, 0, 12),
  ]),
  closing(STRIP_SLIDE, Y, 0, -STRIP_DROP, 0, 16),
  closing(SPONSOR_LOGO, OPACITY, 1, 0, 0, 12),
  closing(TAB_RISE, Y, TAB_Y, TAB_Y + TAB_DROP, 0, 16),
  ...settledRanges,
  ...SWEEPS.flatMap((sweepId) => [hold(sweepId, X, SWEEP_END), hold(sweepId, OPACITY, 0)]),
];

const hidden: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 0)),
  ...EDGE_LIGHTS.map((light) => hold(light, OPACITY, 0)),
  ...SWEEPS.map((sweepId) => hold(sweepId, OPACITY, 0)),
];

const animation = (name: string, local: number, duration: number, loop: 'oneShot' | 'loop', tracks: Track[]) =>
  `<LinearAnimation name="${name}" id="${id(local)}" fps="60" duration="${duration}" loopValue="${loop}">\n${tracks.map(renderTrack).join('\n')}\n</LinearAnimation>`;

// --- state machine --------------------------------------------------------------------

const onAir = (value: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${value}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bound(P.isPlaying, 634)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const ID = { hold: 30, intro: 31, outro: 32, hidden: 33 } as const;
const STATE = { hold: 40, intro: 41, outro: 42, hidden: 43 } as const;

const stateMachine = `<StateMachine name="Bout Matchup" id="${id(7)}">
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
const number = (name: string, local: number) => `<ViewModelPropertyNumber name="${name}" id="${id(local)}" componentProps="1"/>`;
const image = (name: string, local: number) => `<ViewModelPropertyAssetImage name="${name}" id="${id(local)}" componentProps="1"/>`;
const color = (name: string, local: number) => `<ViewModelPropertyColor name="${name}" id="${id(local)}" componentProps="1"/>`;

const stringValue = (local: number, value: string) => `<ViewModelInstanceString viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;
const numberValue = (local: number, value: number) => `<ViewModelInstanceNumber viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;
const imageValue = (local: number, asset: string) => `<ViewModelInstanceAssetImage viewModelPropertyId="${id(local)}" propertyValue="${asset}"/>`;
const colorValue = (local: number, value: string) => `<ViewModelInstanceColor viewModelPropertyId="${id(local)}" propertyValue="${value}"/>`;

const SIDE_TEXT = ['firstName', 'lastName', 'rank', 'record', 'detail', 'school', 'dualScore'] as const;
const capitalised = (name: string) => name[0]!.toUpperCase() + name.slice(1);

const viewModelProperties = [
  `<ViewModelPropertyBoolean name="isPlaying" id="${id(P.isPlaying)}" componentProps="1"/>`,
  string('title', P.title),
  string('weightClass', P.weightClass),
  ...SIDES.flatMap((s) => [
    ...SIDE_TEXT.map((name) => string(`${s.key}${capitalised(name)}`, s.p[name])),
    image(`${s.key}Headshot`, s.p.headshot),
    image(`${s.key}Logo`, s.p.logo),
    color(`${s.key}PrimaryColor`, s.p.primaryColor),
    color(`${s.key}SecondaryColor`, s.p.secondaryColor),
  ]),
  image('sponsorLogo', P.sponsorLogo),
  number('_titleOpacity', P.titleOpacity),
  number('_sponsorOpacity', P.sponsorOpacity),
  ...SIDES.flatMap((s) => [
    string(`_${s.key}RecordGap`, s.p.recordGap),
    number(`_${s.key}RankOpacity`, s.p.rankOpacity),
    number(`_${s.key}NameWidth`, s.p.nameWidth),
    number(`_${s.key}HeadshotOpacity`, s.p.headshotOpacity),
    number(`_${s.key}LogoOpacity`, s.p.logoOpacity),
  ]),
];

const viewModelDefaults = [
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.isPlaying)}" propertyValue="false"/>`,
  stringValue(P.title, TITLE),
  stringValue(P.weightClass, WEIGHT_CLASS),
  ...SIDES.flatMap((s) => [
    ...SIDE_TEXT.map((name) => stringValue(s.p[name], s.team[name])),
    imageValue(s.p.headshot, HEADSHOT_ASSET),
    imageValue(s.p.logo, s.logoAsset),
    colorValue(s.p.primaryColor, s.team.primary),
    colorValue(s.p.secondaryColor, s.team.secondary),
  ]),
  imageValue(P.sponsorLogo, SPONSOR_ASSET),
  numberValue(P.titleOpacity, 1),
  numberValue(P.sponsorOpacity, 1),
  ...SIDES.flatMap((s) => [
    stringValue(s.p.recordGap, RECORD_GAP),
    numberValue(s.p.rankOpacity, 1),
    numberValue(s.p.nameWidth, NAME_WIDTH_RANKED),
    numberValue(s.p.headshotOpacity, 1),
    numberValue(s.p.logoOpacity, 0),
  ]),
];

// --- document -------------------------------------------------------------------------

// The edge lights span the band only: the strip and the tab arrive after the wipe, so a
// taller light would hang in empty space beside them.
const LIGHT_HEIGHT = BAND_HEIGHT;
const edgeLight = (name: string, lightId: string, x: number, glowToward: 1 | -1) => `<Node name="${name} Edge Light" id="${lightId}" x="${x}" y="${BAND_Y + LIGHT_HEIGHT / 2}" opacity="0">
    <Shape name="${name} Edge Line" y="-${LIGHT_HEIGHT / 2}"><Rectangle width="2" height="${LIGHT_HEIGHT}" originX="0.5" originY="0"/><Fill><SolidColor colorValue="E6FFFFFF"/></Fill></Shape>
    <Shape name="${name} Edge Glow" y="-${LIGHT_HEIGHT / 2}"><Rectangle width="44" height="${LIGHT_HEIGHT}" originX="${glowToward === 1 ? 0 : 1}" originY="0"/><Fill><LinearGradient startX="0" startY="0" endX="${44 * glowToward}" endY="0"><GradientStop colorValue="30FFFFFF" position="0"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill></Shape>
  </Node>`;

// The masks reach past the block on every side.
const MASK_MARGIN = 60;

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_bout_matchup.ts; edit that file, not this one.
     Wrestling bout matchup lower third v2: a tinted-glass block, ${BLOCK_WIDTH} x ${BLOCK_HEIGHT}, at the
     bottom of a transparent 1920 x 1080 canvas (origin ${BLOCK_X}, ${BLOCK_Y}), on the scorebug's
     baseline. The band holds the away wrestler's panel, the weight cell and the home
     wrestler's panel; each panel has a cut-out headshot (or the team logo) at its outer end
     and the national rank at its seam end. A title tab sits above the weight cell and the
     dual score and sponsor strip runs below. Sibling draw order is front to back; within one
     shape the last paint declared is on top. -->
<Artboard name="Wrestling Bout Matchup v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Bout Matchup v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>
<!-- Shows the title, ranks, headshots, logos and sponsor, and sets the name columns and gaps. -->
<ScriptedDrawable name="Bout Matchup Controller" scriptAssetId="${CONTROLLER_ASSET}"/>

<Node name="Lower Third" id="${ROOT}" x="${BLOCK_X}" y="${BLOCK_Y}">

<!-- Seam ignition at the weight cell; the two edges wipe outward to the ends. -->
${edgeLight('Away', AWAY_EDGE_LIGHT, AWAY_EDGE_END, 1)}
${edgeLight('Home', HOME_EDGE_LIGHT, HOME_EDGE_END, -1)}
${sweep('Glass Specular Sweep', INTRO_SWEEP, SILHOUETTE)}

<!-- ================================ Title ================================== -->
${title}

<!-- ============================== Band ===================================== -->
${band}

<!-- ============================== Strip ==================================== -->
${strip}

<!-- Unpainted shapes: the clip sources. -->
<Shape name="Reveal Mask" id="${REVEAL_MASK}" x="${SEAM}" y="${-MASK_MARGIN}"><Rectangle width="${BLOCK_WIDTH + 2 * REVEAL_OVERHANG}" height="${BLOCK_HEIGHT + 2 * MASK_MARGIN}" originX="0.5" originY="0"/></Shape>
<Shape name="Title Rise Mask" id="${TAB_MASK}" x="${TAB_X - TEXT_INSET}" y="${TAB_Y - TEXT_INSET}"><Rectangle width="${TAB_WIDTH + 2 * TEXT_INSET}" height="${TAB_HEIGHT + GAP + TEXT_INSET}" originX="0" originY="0"/></Shape>
<Shape name="Strip Slide Mask" id="${STRIP_MASK}" x="${-MASK_MARGIN}" y="${STRIP_Y - GAP / 2}"><Rectangle width="${BLOCK_WIDTH + 2 * MASK_MARGIN}" height="${STRIP_HEIGHT + GAP / 2 + MASK_MARGIN}" originX="0" originY="0"/></Shape>
<Shape name="Block Silhouette" id="${SILHOUETTE}">${silhouette}</Shape>
<Shape name="Title Silhouette" id="${TAB_SILHOUETTE}">${rectangle(TAB_WIDTH, TAB_HEIGHT, TAB_RADII, ` x="${TAB_X}" y="${TAB_Y}"`)}</Shape>
</Node>

<!-- Intro: seam ignition at the weight cell, glass wiping outward, rising type, the
     headshots or logos settling in at the outer ends, the title tab and strip sliding out, and one sheen;
     ${INTRO_FRAMES / 60} s. Hold and Outro explicitly restore every animated property for
     repeat takes. -->
${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

<!-- Display: isPlaying true takes the graphic on air (Intro then Hold), false dismisses
     it (Outro then Hidden). Defaults off. -->
${stateMachine}
</Artboard>

<FontAsset name="Bout Matchup v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Bout Matchup v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Bout Matchup v2 ${AWAY.logoName}" id="${AWAY_LOGO_ASSET}" file="${AWAY.logoFile}"/>
<ImageAsset name="Bout Matchup v2 ${HOME.logoName}" id="${HOME_LOGO_ASSET}" file="${HOME.logoFile}"/>
<ImageAsset name="Bout Matchup v2 Independence Blue Cross" id="${SPONSOR_ASSET}" file="assets/images/sponsors/independence_blue_cross.png"/>
<ImageAsset name="Bout Matchup v2 Headshot Placeholder" id="${HEADSHOT_ASSET}" file="assets/images/headshots/placeholder.png"/>
<ScriptAsset name="bout_matchup_controller" folderPath="graphics/wrestling-v2" id="${CONTROLLER_ASSET}" file="graphics/wrestling-v2/bout_matchup_controller.luau"/>

<ViewModel name="WrestlingBoutMatchupV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${viewModelProperties.join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${viewModelDefaults.join('\n')}
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'bout_matchup.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
