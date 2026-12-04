/**
 * Generates the Wrestler lower third scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_wrestler_lower_third.ts
 *
 * writes wrestler_lower_third.rml beside this file. Edit this file, not the output.
 *
 * Basketball's player lower third (`graphics/basketball-v2/player_lower_third.rml`) for a
 * wrestler: the same block, panels and intro/outro. A singlet has no number, so the weight
 * class stands where the jersey number does, and the rank stands over the class year where
 * the position does.
 *
 *   Headshot panel  the marker and the headshot, cropped by the panel.
 *   Name panel      weight class, first and last name, `RANKED #11` over the class year.
 *   Strip           a muted label (`SEASON`) and the stat line.
 *
 * The state machine has one layer, Display (Hidden -> Intro -> Hold -> Outro, gated on
 * `isPlaying`). wrestler_lower_third_controller.luau writes the `_`-prefixed view model
 * properties bound below: the rank label, the class year's height, and the strip's gap and
 * presence (a blank stat line hides its label too).
 */

import { join } from 'node:path';

const PREFIX = 60;
const ARTBOARD_Y = 38600;

// Test data: Jalen Brooks of Drexel at 157 (see the package spec).
const WRESTLER = {
  firstName: 'DEVIN', lastName: 'BROOKS', weightClass: '157', rank: '11', classYear: 'SOPHOMORE',
  statLabel: 'SEASON', statLine: '13-2  ·  4 FALLS  ·  2 TECH FALLS  ·  3 MAJORS',
};
const TEAM = { logoFile: 'assets/images/scorebug/drexel.png', primary: 'FF07294D', secondary: 'FFFFC600' };
const RANK_LABEL = 'RANKED #';
const STAT_GAP = '    ';

// Geometry: the player lower third's. Centred at the bottom of the frame on the scorebug's
// baseline, 820 wide so it keeps 24 clear of the scorebug.
const BLOCK_X = 550;
const BLOCK_Y = 890;
const GAP = 4;
const HALF_GAP = GAP / 2;
const HEADSHOT_WIDTH = 140;
const BLOCK_HEIGHT = 132;
const NAME_HEIGHT = 84;
const STRIP_HEIGHT = 44;
const COLUMN_X = HEADSHOT_WIDTH + GAP;
const COLUMN_WIDTH = 676;
const BLOCK_WIDTH = COLUMN_X + COLUMN_WIDTH;
const STRIP_Y = NAME_HEIGHT + GAP;
const SEAM = HEADSHOT_WIDTH + HALF_GAP;
const OUTER_RADIUS = 12;
// Square where the panels meet, so the block reads as one piece (as on the dual scorecard and the matchup).
const INNER_RADIUS = 0;
const MARKER_WIDTH = 8;
const CONTENT_DRIFT = 22;
const SWEEP_START = -120;
const SWEEP_END = BLOCK_WIDTH + 120;
// Name panel columns: the weight class, the name, then rank over class year at the right.
const WEIGHT_X = 20;
const WEIGHT_WIDTH = 140;
const NAME_X = 168;
const NAME_WIDTH = 294;
const RANK_RIGHT = COLUMN_WIDTH - 20;
const RANK_WIDTH = 180;
const RANK_BASELINE = 40;
const CLASS_RANKED_BASELINE = 68;
const CLASS_ALONE_BASELINE = 52;
// The crest, as on the matchup: the team's logo large, faint and cropped by the name panel.
const LOGO_SCALE = 0.55;
const CREST_X = 520;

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
const HEADSHOT_PANEL = id(100);
const MARKER = id(101);
const HEADSHOT_FRAME = id(110);
const HEADSHOT_TINT = id(130);
const NAME_PANEL = id(200);
const NAME_CONTENT = id(210);
const TEAM_LOGO = id(211);
const NAME_TINT = id(230);
const WEIGHT_REVEAL = id(240);
const NAME_REVEAL = id(241);
const RANK_REVEAL = id(243);
const CLASS_REVEAL = id(244);
const STRIP = id(300);
const STRIP_SLIDE = id(310);
const STAT_REVEAL = id(340);
const HEADSHOT_EDGE = id(500);
const HEADSHOT_MASK = id(501);
const HEADSHOT_EDGE_LIGHT = id(502);
const NAME_EDGE = id(505);
const NAME_MASK = id(506);
const NAME_EDGE_LIGHT = id(507);
const INTRO_SWEEP = id(600);
const SILHOUETTE = id(610);
const STRIP_MASK = id(620);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);
const HEADSHOT_ASSET = id(910);
const LOGO_ASSET = id(911);
const CONTROLLER_ASSET = id(950);

// View model properties. Underscored ones are written by the controller script; operators
// never set them.
const P = {
  isPlaying: 1002,
  firstName: 1010, lastName: 1011, weightClass: 1012, rank: 1013, classYear: 1014,
  statLabel: 1015, statLine: 1016,
  headshot: 1020, teamLogo: 1021, teamPrimaryColor: 1022, teamSecondaryColor: 1023,
  rankLabel: 1050, classYearY: 1051, statGap: 1052, statOpacity: 1053,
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

// The scorecard's strong shadow under the big weight, the matchup's light one under the other text on team colour.
const TEXT_SHADOW = '<Fill fillRule="clockwise"><SolidColor colorValue="CC000000"/><Feather strength="28" offsetY="12"/></Fill>';
const TEXT_SHADOW_SOFT = '<Fill fillRule="clockwise"><SolidColor colorValue="99000000"/><Feather strength="10" offsetY="4"/></Fill>';
const paint = (styleId: string, font: string, size: number, spacing: number, color: string, shadow = '') =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${spacing}">${shadow}<Fill><SolidColor colorValue="${color}"/></Fill></TextStylePaint>`;

const run = (name: string, styleId: string, value: string, property?: number) =>
  `<TextValueRun name="${name}" styleId="${styleId}" text="${value}">${property === undefined ? '' : bound(property, TEXT)}</TextValueRun>`;

// Corner radii: the block's outer corners take 12, every seam 3.
const HEADSHOT_RADII: Radii = [OUTER_RADIUS, INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS];
const NAME_RADII: Radii = [INNER_RADIUS, OUTER_RADIUS, INNER_RADIUS, INNER_RADIUS];
const STRIP_RADII: Radii = [INNER_RADIUS, INNER_RADIUS, INNER_RADIUS, OUTER_RADIUS];

// --- headshot panel -------------------------------------------------------------------

// The frame covers the panel with any headshot, whatever its size, and aligns it to the
// top; the tint shape crops it to the rounded corners.
const headshotPanel = `<Node name="Headshot Panel" id="${HEADSHOT_PANEL}" x="0" y="0">
  <ClippingShape name="Headshot Reveal Clip" sourceId="${HEADSHOT_MASK}"/>
  <Shape name="Headshot Marker" id="${MARKER}" x="0" y="0">
    ${rectangle(MARKER_WIDTH, BLOCK_HEIGHT, [OUTER_RADIUS, 0, OUTER_RADIUS, 0])}
    <Fill><SolidColor colorValue="${TEAM.secondary}">${bound(P.teamSecondaryColor, COLOR)}</SolidColor></Fill>
  </Shape>
  ${glaze('Headshot', HEADSHOT_WIDTH, BLOCK_HEIGHT, HEADSHOT_RADII)}
  <LayoutComponent name="Headshot Frame" id="${HEADSHOT_FRAME}" x="0" y="0" width="${HEADSHOT_WIDTH}" height="${BLOCK_HEIGHT}" styleId="${id(111)}">
    <LayoutComponentStyle name="Headshot Frame Style" id="${id(111)}"/>
    <ClippingShape name="Headshot Clip" sourceId="${HEADSHOT_TINT}"/>
    <Image name="Headshot" fit="cover" alignmentX="0" alignmentY="-1" assetId="${HEADSHOT_ASSET}">${bound(P.headshot, IMAGE)}</Image>
  </LayoutComponent>
  ${teamTint('Headshot Tint', HEADSHOT_TINT, HEADSHOT_WIDTH, BLOCK_HEIGHT, HEADSHOT_RADII)}
  ${underlay('Headshot Underlay', HEADSHOT_WIDTH, BLOCK_HEIGHT, HEADSHOT_RADII)}
  ${backing('Headshot Backing', 0, HEADSHOT_WIDTH + HALF_GAP, BLOCK_HEIGHT, [OUTER_RADIUS, 0, OUTER_RADIUS, 0])}
</Node>`;

// --- name panel -----------------------------------------------------------------------

const namePanel = `<Node name="Name Panel" id="${NAME_PANEL}" x="${COLUMN_X}" y="0">
  <ClippingShape name="Name Reveal Clip" sourceId="${NAME_MASK}"/>
  <Node name="Name Content" id="${NAME_CONTENT}">
  <Text name="Weight Class" x="${WEIGHT_X}" y="70" originValue="baseline" wrapValue="noWrap" width="${WEIGHT_WIDTH}" height="74" sizingValue="fixed" overflowValue="fitFontSize">
    ${paint(id(220), FONT_BOLD, 68, 0, 'FFFFFFFF', TEXT_SHADOW)}
    ${paint(id(221), FONT_BOLD, 22, 0.5, '99FFFFFF', TEXT_SHADOW_SOFT)}
    ${run('Weight Class Value', id(220), WRESTLER.weightClass, P.weightClass)}
    ${run('Weight Class Unit', id(221), ' LBS')}
    ${rise('Weight Class', WEIGHT_REVEAL)}
  </Text>
  <!-- Centred on the weight: the name's capitals (Zuume 54, 37 tall) share their midpoint with the weight's
       (Zuume 68, 46 tall, on baseline 70), so the baseline sits 5 higher. -->
  <Text name="Full Name" x="${NAME_X}" y="65" originValue="baseline" wrapValue="noWrap" width="${NAME_WIDTH}" height="60" sizingValue="fixed" overflowValue="fitFontSize">
    ${paint(id(222), FONT_REGULAR, 54, 0.5, 'D9FFFFFF', TEXT_SHADOW_SOFT)}
    ${paint(id(223), FONT_BOLD, 54, 0.5, 'FFFFFFFF', TEXT_SHADOW_SOFT)}
    ${run('First Name Value', id(222), WRESTLER.firstName, P.firstName)}
    ${run('Name Gap', id(222), ' ')}
    ${run('Last Name Value', id(223), WRESTLER.lastName, P.lastName)}
    ${rise('Name', NAME_REVEAL)}
  </Text>
  <!-- RANKED #11 over the class year; unranked, the class year stands alone, lowered. -->
  <Text name="Rank" x="${RANK_RIGHT - RANK_WIDTH}" y="${RANK_BASELINE}" originValue="baseline" wrapValue="noWrap" width="${RANK_WIDTH}" height="36" sizingValue="fixed" overflowValue="fitFontSize" alignValue="right">
    ${paint(id(224), FONT_BOLD, 30, 1, 'FFFFFFFF', TEXT_SHADOW_SOFT)}
    ${run('Rank Label', id(224), RANK_LABEL, P.rankLabel)}
    ${run('Rank Value', id(224), WRESTLER.rank, P.rank)}
    ${rise('Rank', RANK_REVEAL)}
  </Text>
  <Text name="Class Year" x="${RANK_RIGHT - RANK_WIDTH}" y="${CLASS_RANKED_BASELINE}" originValue="baseline" wrapValue="noWrap" width="${RANK_WIDTH}" height="28" sizingValue="fixed" overflowValue="fitFontSize" alignValue="right">${bound(P.classYearY, Y)}
    ${paint(id(225), FONT_BOLD, 22, 0.5, '99FFFFFF', TEXT_SHADOW_SOFT)}
    ${run('Class Year Value', id(225), WRESTLER.classYear, P.classYear)}
    ${rise('Class Year', CLASS_REVEAL)}
  </Text>
  </Node>
  ${glaze('Name', COLUMN_WIDTH, NAME_HEIGHT, NAME_RADII)}
  <!-- The crest: a large faded mark, cropped by the panel. -->
  <Image name="Team Logo" id="${TEAM_LOGO}" x="${CREST_X}" y="${NAME_HEIGHT / 2}" opacity="0.18" scaleX="${LOGO_SCALE}" scaleY="${LOGO_SCALE}" assetId="${LOGO_ASSET}">${bound(P.teamLogo, IMAGE)}<ClippingShape name="Team Logo Clip" sourceId="${NAME_TINT}"/></Image>
  ${teamTint('Name Tint', NAME_TINT, COLUMN_WIDTH, NAME_HEIGHT, NAME_RADII)}
  ${underlay('Name Underlay', COLUMN_WIDTH, NAME_HEIGHT, NAME_RADII)}
  ${backing('Name Backing', -HALF_GAP, COLUMN_WIDTH + HALF_GAP, NAME_HEIGHT + GAP, [0, OUTER_RADIUS, 0, 0])}
</Node>`;

// --- strip ----------------------------------------------------------------------------

const strip = `<Node name="Stat Strip" id="${STRIP}" x="${COLUMN_X}" y="${STRIP_Y}">
  <ClippingShape name="Stat Reveal Clip" sourceId="${STRIP_MASK}"/>
  <Node name="Stat Sliding Content" id="${STRIP_SLIDE}">
  <Text name="Stat Line" x="20" y="32" originValue="baseline" wrapValue="noWrap" width="${COLUMN_WIDTH - 40}" height="34" sizingValue="fixed" overflowValue="fitFontSize">${bound(P.statOpacity, OPACITY)}
    ${paint(id(320), FONT_BOLD, 22, 0.5, '99FFFFFF')}
    ${paint(id(321), FONT_BOLD, 28, 0.5, 'FFFFFFFF')}
    ${run('Stat Label Value', id(320), WRESTLER.statLabel, P.statLabel)}
    ${run('Stat Label Gap', id(320), STAT_GAP, P.statGap)}
    ${run('Stat Line Value', id(321), WRESTLER.statLine, P.statLine)}
    ${rise('Stat Line', STAT_REVEAL)}
  </Text>
  ${glaze('Stat', COLUMN_WIDTH, STRIP_HEIGHT, STRIP_RADII, '59FFFFFF', '40000000')}
  ${backing('Stat Backing', -HALF_GAP, COLUMN_WIDTH + HALF_GAP, STRIP_HEIGHT, [0, 0, 0, OUTER_RADIUS])}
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

// Each text reveal and its frames, the player lower third's.
const REVEALS: [string, number, number][] = [
  [WEIGHT_REVEAL, 14, 32], [NAME_REVEAL, 18, 40], [RANK_REVEAL, 24, 44], [CLASS_REVEAL, 26, 46], [STAT_REVEAL, 28, 46],
];
const GROUPS = [HEADSHOT_PANEL, NAME_PANEL, STRIP];
const EDGE_LIGHTS = [HEADSHOT_EDGE_LIGHT, NAME_EDGE_LIGHT];
const HEADSHOT_EDGE_END = -8;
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
  move(HEADSHOT_EDGE, X, SEAM, HEADSHOT_EDGE_END, 6, 36, EASE_WIPE),
  move(NAME_EDGE, X, SEAM, NAME_EDGE_END, 6, 40, EASE_WIPE),
  ...EDGE_LIGHTS.map((light) => move(light, SCALE_Y, 0, 1, 0, 12, EASE_OUT)),
  ...EDGE_LIGHTS.map((light): Track => ({ objectId: light, propertyKey: OPACITY, keys: edgeFlare })),
  move(MARKER, SCALE_Y, 0, 1, 18, 38, EASE_OUT),
  move(HEADSHOT_FRAME, Y, 10, 0, 8, 42, EASE_OUT),
  move(NAME_CONTENT, X, -CONTENT_DRIFT, 0, 8, 44, EASE_OUT),
  move(TEAM_LOGO, SCALE_X, LOGO_SCALE * 1.12, LOGO_SCALE, 8, 48, EASE_OUT),
  move(TEAM_LOGO, SCALE_Y, LOGO_SCALE * 1.12, LOGO_SCALE, 8, 48, EASE_OUT),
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
  hold(HEADSHOT_EDGE, X, HEADSHOT_EDGE_END),
  hold(NAME_EDGE, X, NAME_EDGE_END),
  ...EDGE_LIGHTS.flatMap((light) => [hold(light, SCALE_Y, 1), hold(light, OPACITY, 0)]),
  hold(MARKER, SCALE_Y, 1),
  hold(HEADSHOT_FRAME, Y, 0),
  hold(NAME_CONTENT, X, 0),
  hold(TEAM_LOGO, SCALE_X, LOGO_SCALE), hold(TEAM_LOGO, SCALE_Y, LOGO_SCALE),
  hold(STRIP_SLIDE, Y, 0),
  ...settledRanges,
  hold(INTRO_SWEEP, X, SWEEP_END),
  hold(INTRO_SWEEP, OPACITY, 0),
];

const outro: Track[] = [
  ...GROUPS.map((group): Track => ({ objectId: group, propertyKey: OPACITY, keys: [{ frame: 0, value: 1 }, { frame: OUTRO_FRAMES, value: 0 }] })),
  closing(HEADSHOT_EDGE, X, HEADSHOT_EDGE_END, SEAM, 4, OUTRO_FRAMES),
  closing(NAME_EDGE, X, NAME_EDGE_END, SEAM, 2, OUTRO_FRAMES),
  ...EDGE_LIGHTS.flatMap((light): Track[] => [hold(light, SCALE_Y, 1), { objectId: light, propertyKey: OPACITY, keys: edgeClosing }]),
  closing(MARKER, SCALE_Y, 1, 0, 8, OUTRO_FRAMES),
  closing(HEADSHOT_FRAME, Y, 0, 8, 0, OUTRO_FRAMES),
  closing(NAME_CONTENT, X, 0, -18, 0, OUTRO_FRAMES),
  hold(TEAM_LOGO, SCALE_X, LOGO_SCALE), hold(TEAM_LOGO, SCALE_Y, LOGO_SCALE),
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

const stateMachine = `<StateMachine name="Wrestler Lower Third" id="${id(7)}">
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

const TEXT_PROPERTIES = ['firstName', 'lastName', 'weightClass', 'rank', 'classYear', 'statLabel', 'statLine'] as const;

const viewModelProperties = [
  `<ViewModelPropertyBoolean name="isPlaying" id="${id(P.isPlaying)}" componentProps="1"/>`,
  ...TEXT_PROPERTIES.map((name) => string(name, P[name])),
  image('headshot', P.headshot),
  image('teamLogo', P.teamLogo),
  color('teamPrimaryColor', P.teamPrimaryColor),
  color('teamSecondaryColor', P.teamSecondaryColor),
  string('_rankLabel', P.rankLabel),
  number('_classYearY', P.classYearY),
  string('_statGap', P.statGap),
  number('_statOpacity', P.statOpacity),
];

const viewModelDefaults = [
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.isPlaying)}" propertyValue="false"/>`,
  ...TEXT_PROPERTIES.map((name) => stringValue(P[name], WRESTLER[name])),
  imageValue(P.headshot, HEADSHOT_ASSET),
  imageValue(P.teamLogo, LOGO_ASSET),
  colorValue(P.teamPrimaryColor, TEAM.primary),
  colorValue(P.teamSecondaryColor, TEAM.secondary),
  stringValue(P.rankLabel, RANK_LABEL),
  numberValue(P.classYearY, CLASS_RANKED_BASELINE),
  stringValue(P.statGap, STAT_GAP),
  numberValue(P.statOpacity, 1),
];

// --- document -------------------------------------------------------------------------

const edgeLight = (name: string, lightId: string, glowToward: 1 | -1, height: number) => `<Node name="${name} Edge Light" id="${lightId}" y="${height / 2}" opacity="0">
    <Shape name="${name} Edge Line" y="-${height / 2}"><Rectangle width="2" height="${height}" originX="0.5" originY="0"/><Fill><SolidColor colorValue="E6FFFFFF"/></Fill></Shape>
    <Shape name="${name} Edge Glow" y="-${height / 2}"><Rectangle width="44" height="${height}" originX="${glowToward === 1 ? 0 : 1}" originY="0"/><Fill><LinearGradient startX="0" startY="0" endX="${44 * glowToward}" endY="0"><GradientStop colorValue="30FFFFFF" position="0"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill></Shape>
  </Node>`;

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_wrestler_lower_third.ts; edit that file, not this one.
     Wrestling wrestler lower third v2: a tinted-glass block, ${BLOCK_WIDTH} x ${BLOCK_HEIGHT}, centred at the
     bottom of a transparent 1920 x 1080 canvas (origin ${BLOCK_X}, ${BLOCK_Y}), on the same baseline as the
     scorebug. Headshot panel on the left; the name panel (weight class, first and last name,
     rank over class year) and the dark glass stat strip stack to its right. Sibling draw
     order is front to back; within one shape the last paint declared is on top. -->
<Artboard name="Wrestling Wrestler Lower Third v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Wrestler Lower Third v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>
<!-- Shows the rank label, places the class year and sets the strip's gap. -->
<ScriptedDrawable name="Wrestler Lower Third Controller" scriptAssetId="${CONTROLLER_ASSET}"/>

<Node name="Lower Third" id="${ROOT}" x="${BLOCK_X}" y="${BLOCK_Y}">

<!-- Seam ignition, outward reveal edges and a finishing glass sheen. -->
<Node name="Headshot Leading Edge" id="${HEADSHOT_EDGE}" x="${HEADSHOT_EDGE_END}">
  <Shape name="Headshot Reveal Mask" id="${HEADSHOT_MASK}" y="-8"><Rectangle width="900" height="${BLOCK_HEIGHT + 16}" originX="0" originY="0"/></Shape>
  ${edgeLight('Headshot', HEADSHOT_EDGE_LIGHT, 1, BLOCK_HEIGHT)}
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

<!-- ============================ Headshot panel ============================ -->
${headshotPanel}

<!-- ============================== Name panel ============================== -->
${namePanel}

<!-- ============================== Stat strip ============================== -->
${strip}

<Shape name="Block Silhouette" id="${SILHOUETTE}">${silhouette}</Shape>
<Shape name="Stat Reveal Mask" id="${STRIP_MASK}" x="${COLUMN_X - HALF_GAP}" y="${STRIP_Y}"><Rectangle width="${COLUMN_WIDTH + HALF_GAP}" height="${STRIP_HEIGHT}" originX="0" originY="0"/></Shape>
</Node>

<!-- Intro: seam ignition, outward glass wipes, rising type and one sheen; ${INTRO_FRAMES / 60} s.
     Hold and Outro explicitly restore every animated property for repeat takes. -->
${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

<!-- isPlaying drives the graphic: true takes it on air (Intro then Hold), false
     dismisses it (Outro then Hidden). It defaults to false, so nothing shows
     until the host raises it. -->
${stateMachine}
</Artboard>

<FontAsset name="Wrestler Lower Third v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Wrestler Lower Third v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Wrestler Lower Third v2 Headshot Placeholder" id="${HEADSHOT_ASSET}" file="assets/images/headshots/placeholder.png"/>
<ImageAsset name="Wrestler Lower Third v2 Drexel" id="${LOGO_ASSET}" file="${TEAM.logoFile}"/>
<ScriptAsset name="wrestler_lower_third_controller" folderPath="graphics/wrestling-v2" id="${CONTROLLER_ASSET}" file="graphics/wrestling-v2/wrestler_lower_third_controller.luau"/>

<ViewModel name="WrestlingWrestlerLowerThirdV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${viewModelProperties.join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${viewModelDefaults.join('\n')}
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'wrestler_lower_third.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
