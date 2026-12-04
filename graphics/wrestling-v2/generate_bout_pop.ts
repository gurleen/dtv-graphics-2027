/**
 * Generates the Bout Pop scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_bout_pop.ts
 *
 * writes bout_pop.rml beside this file. Edit this file, not the output.
 *
 * A two-line pop of dark glass that slides out of the bout scorebug's right edge, as tall as
 * its two wrestler rows: a small kicker (a team's acronym, or a category), a bold title and a
 * small tag on the first line (`RUTG  ANTHONY KNOX  FRESHMAN`), then the detail
 * (`#12 NATIONALLY  ·  7-0 THIS SEASON`). A marker on the seam edge takes the team's colour
 * when the pop is about one side. It takes the lower-third layer, so it is never on air with a
 * lower third. The marker is the team's secondary colour, as on the scorebug's rows. Built from basketball's Scorebug Slider (generate_scorebug_slider.ts).
 *
 * The glass hugs its text. A timeline cannot key a width it does not know, so the width
 * comes from layout: a hug `Panel` box holds the padded text, and the glass is an absolute
 * child box of the panel whose width is a percentage of it. Keying that percentage from 0
 * to 100 wipes the glass open from the seam, rounded edge leading, at any text length. The
 * runs that carry the sheen and the edge light are percentage boxes beside it. Two findings
 * decide which parts are boxes and which are shapes:
 *
 *   - A percent width resolves against the parent's content box, so the padding is on the
 *     text's own box, not on the panel.
 *   - A box's own fill and stroke ignore an ancestor's ClippingShape; Text and Shape obey
 *     it. So the glass clips the text and the sheen (a shape), while the edge light (lit in
 *     the seam gap before any glass shows) is a box.
 *
 * Text longer than the frame allows shrinks: the line's layout participant is capped at the
 * width left inside the action-safe margin, and `overflowValue="fit"` scales the line into
 * it, centred. `fitFontSize` sits the line high when it shrinks, and without the cap a hug
 * line shrinks to nothing.
 */

import { join } from 'node:path';

const PREFIX = 64;
const ARTBOARD_Y = 43400;

const KICKER = 'LEH';
const TITLE = 'COLE KESSLER';
const TAG = 'JUNIOR';
const DETAIL = '#4 NATIONALLY  ·  16-1 THIS SEASON  ·  6 FALLS  ·  3 TECH FALLS  ·  4 MAJORS';
const ACCENT = 'FFB69E70';

// Geometry. The pop stands beside the bout scorebug's two rows (the bug is 430 wide at x 96;
// its rows run from y 890 to 1022), one panel gap from its right edge.
const SCOREBUG_RIGHT = 96 + 430;
const GAP = 4;
const FOOT_Y = 890 + 132;
const HEIGHT = 132;
const MARKER_WIDTH = 8;
const STRIP_X = SCOREBUG_RIGHT + GAP;
const STRIP_Y = FOOT_Y - HEIGHT;
const ACTION_SAFE_RIGHT = 1920 - 96;
const MAX_WIDTH = ACTION_SAFE_RIGHT - STRIP_X;
// Square at the seam, as every wrestling panel meets another.
const SEAM_RADIUS = 0;
const OUTER_RADIUS = 12;
const INSET_LEFT = MARKER_WIDTH + 24;
const INSET_RIGHT = 28;
const TEXT_MAX_WIDTH = MAX_WIDTH - INSET_LEFT - INSET_RIGHT;

const KICKER_SIZE = 26;
const TITLE_SIZE = 44;
const DETAIL_SIZE = 32;
const GAP_TEXT = '  ';

const CONTENT_DRIFT = 22;
const OUTRO_DRIFT = 18;
const OUTRO_SINK = 10;
const GLOW_WIDTH = 44;
const LINE_WIDTH = 2;
// The line stops short of the glass's rounded corners, so the box (which the glass does
// not clip) never stands outside the curve.
const LINE_INSET = 8;
const SHEEN_WIDTH = 110;
// The sheen's centre travels from SHEEN_REACH before the run's end to SHEEN_REACH past it,
// so it starts and ends wholly off the glass (its slanted footprint is about ±70).
const SHEEN_REACH = 90;

// Timeline lengths in frames at 60 fps.
const INTRO_FRAMES = 72;
const OUTRO_FRAMES = 24;
const WIPE_START = 6;
const WIPE_END = 40;
const SWEEP_FROM = 34;

const EASE_OUT = '<CubicEaseInterpolator x1="0.16" y1="1" x2="0.3" y2="1"/>';
const EASE_WIPE = '<CubicEaseInterpolator x1="0.6" y1="0" x2="0.1" y2="1"/>';
const EASE_IN = '<CubicEaseInterpolator x1="0.7" y1="0" x2="0.84" y2="0"/>';
const EASE_SWEEP = '<CubicEaseInterpolator x1="0.4" y1="0" x2="0.6" y2="1"/>';

// Property keys used by the timelines and binds.
const BOX_WIDTH = 7;
const X = 13;
const Y = 14;
const SCALE_Y = 17;
const OPACITY = 18;
const TEXT = 268;
const BOOLEAN = 634;
const MODIFY_FROM = 327;
const FALLOFF_FROM = 317;

const id = (local: number) => `${PREFIX}:${local}`;
const pathTo = (property: number) => `${id(1000)}-${id(property)}`;

// --- identifiers ----------------------------------------------------------------------

const ROOT = id(10);
const PANEL = id(100);
const CONTENT = id(110);
const LINE = id(120);
const KICKER_STYLE = id(121);
const TITLE_STYLE = id(122);
const RISE = id(123);
const DETAIL_LINE = id(124);
const DETAIL_STYLE = id(125);
const DETAIL_RISE = id(126);
const MARKER = id(540);
const TO_NUMBER = id(700);
const KICKER_GAP = id(701);
const GAP_ASSET = id(950);
const GLASS = id(500);
const GLASS_MASK = id(510);
const EDGE_LIGHT = id(520);
const EDGE_LINE = id(522);
const EDGE_RUN = id(530);
const SHEEN_RUN = id(600);
const SHEEN_ANCHOR = id(602);
const SHEEN = id(604);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);

const IS_PLAYING = 1002;
const KICKER_PROPERTY = 1010;
const TITLE_PROPERTY = 1011;
const TAG_PROPERTY = 1012;
const DETAIL_PROPERTY = 1013;
const ACCENT_PROPERTY = 1014;
const ACCENTED_PROPERTY = 1015;
const COLOR = 37;

// --- markup helpers -------------------------------------------------------------------

const bound = (property: number, key: number, converter?: string) => `<DataBindContext sourcePathIds="${pathTo(property)}" propertyKey="${key}"${converter ? ` converterId="${converter}"` : ''}/>`;

const xml = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const RADII = `linkCornerRadius="false" cornerRadiusTL="${SEAM_RADIUS}" cornerRadiusTR="${OUTER_RADIUS}" cornerRadiusBL="${SEAM_RADIUS}" cornerRadiusBR="${OUTER_RADIUS}"`;

const pinned = (edges: Record<string, number>) =>
  `positionTypeValue="absolute" ${Object.entries(edges).map(([edge, value]) => `position${edge}="${value}" position${edge}UnitsValue="points"`).join(' ')}`;

/** A box pinned at the panel's top-left whose width is a percentage of the panel, keyed from the timelines. */
const runStyle = (name: string, styleId: string, extra = '') =>
  `<LayoutComponentStyle name="${name} Style" id="${styleId}" ${pinned({ Left: 0, Top: 0 })} widthUnitsValue="percent" heightUnitsValue="percent"${extra}/>`;

// --- the strip ------------------------------------------------------------------------

// Two lines in a column, each rising letter by letter. The first is the kicker (Bold at 60%),
// the title and the tag; the second the detail. An empty detail collapses, so a one-line pop
// centres on the rows.
const rise = (name: string, rangeId: string) =>
  `<TextModifierGroup name="${name} Rise" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="14"><TextModifierRange name="${name} Reveal" id="${rangeId}" unitsValue="1" modifyFrom="1" modifyTo="2" falloffFrom="1.4" falloffTo="2"/></TextModifierGroup>`;
const text = `<LayoutComponent name="Content" id="${CONTENT}" clip="false" width="0" height="${HEIGHT}" styleId="${id(111)}">
        <LayoutComponentStyle name="Content Style" id="${id(111)}" layoutWidthScaleType="hug" layoutHeightScaleType="fixed" flexDirectionValue="column" layoutAlignmentType="centerLeft" gapVertical="2" gapVerticalUnitsValue="points" paddingLeft="${INSET_LEFT}" paddingLeftUnitsValue="points" paddingRight="${INSET_RIGHT}" paddingRightUnitsValue="points"/>
        <Text name="Line" id="${LINE}" wrapValue="noWrap" overflowValue="fit">
          <LayoutParticipant layoutWidthScaleType="hug" layoutHeightScaleType="hug" maxWidth="${TEXT_MAX_WIDTH}" maxWidthUnitsValue="points"/>
          <TextStylePaint id="${KICKER_STYLE}" fontAssetId="${FONT_BOLD}" fontSize="${KICKER_SIZE}" letterSpacing="0.5"><Fill><SolidColor colorValue="99FFFFFF"/></Fill></TextStylePaint>
          <TextStylePaint id="${TITLE_STYLE}" fontAssetId="${FONT_BOLD}" fontSize="${TITLE_SIZE}" letterSpacing="0.5"><Fill><SolidColor colorValue="FFFFFFFF"/></Fill></TextStylePaint>
          <TextValueRun name="Kicker Value" styleId="${KICKER_STYLE}" text="${xml(KICKER)}">${bound(KICKER_PROPERTY, TEXT)}</TextValueRun>
          <TextValueRun name="Kicker Gap" styleId="${KICKER_STYLE}" text="${GAP_TEXT}">${bound(KICKER_PROPERTY, TEXT, KICKER_GAP)}</TextValueRun>
          <TextValueRun name="Title Value" styleId="${TITLE_STYLE}" text="${xml(TITLE)}">${bound(TITLE_PROPERTY, TEXT)}</TextValueRun>
          <TextValueRun name="Tag Gap" styleId="${KICKER_STYLE}" text="${GAP_TEXT}">${bound(TAG_PROPERTY, TEXT, KICKER_GAP)}</TextValueRun>
          <TextValueRun name="Tag Value" styleId="${KICKER_STYLE}" text="${xml(TAG)}">${bound(TAG_PROPERTY, TEXT)}</TextValueRun>
          ${rise('Line', RISE)}
        </Text>
        <Text name="Detail" id="${DETAIL_LINE}" wrapValue="noWrap" overflowValue="fit">
          <LayoutParticipant layoutWidthScaleType="hug" layoutHeightScaleType="hug" maxWidth="${TEXT_MAX_WIDTH}" maxWidthUnitsValue="points"/>
          <TextStylePaint id="${DETAIL_STYLE}" fontAssetId="${FONT_BOLD}" fontSize="${DETAIL_SIZE}" letterSpacing="0.5"><Fill><SolidColor colorValue="D9FFFFFF"/></Fill></TextStylePaint>
          <TextValueRun name="Detail Value" styleId="${DETAIL_STYLE}" text="${xml(DETAIL)}">${bound(DETAIL_PROPERTY, TEXT)}</TextValueRun>
          ${rise('Detail', DETAIL_RISE)}
        </Text>
      </LayoutComponent>`;

// The sheen is pinned to the end of a run whose width sweeps across the panel after the wipe.
const sheen = `<LayoutComponent name="Sheen Run" id="${SHEEN_RUN}" clip="false" width="0" height="100" styleId="${id(601)}">
        ${runStyle('Sheen Run', id(601))}
        <LayoutComponent name="Sheen Anchor" id="${SHEEN_ANCHOR}" clip="false" width="0" height="${HEIGHT}" styleId="${id(603)}">
          <LayoutComponentStyle name="Sheen Anchor Style" id="${id(603)}" ${pinned({ Right: 0, Top: 0 })}/>
          <Node name="Sheen" id="${SHEEN}" x="${-SHEEN_REACH}" y="${HEIGHT / 2}" opacity="0">
            <Shape name="Glass Specular Sweep" rotation="0.3490659">
              <Rectangle width="${SHEEN_WIDTH}" height="${HEIGHT * 2}"/>
              <Fill><LinearGradient startX="${-SHEEN_WIDTH / 2}" startY="0" endX="${SHEEN_WIDTH / 2}" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="20FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
            </Shape>
          </Node>
        </LayoutComponent>
      </LayoutComponent>`;

// The glass is the reveal: its width is keyed. The mask shape fills it and clips the
// text and the sheen. A fill participant stretches its path, corner radii and all, so the
// mask is square; neither the text nor the faint sheen reaches the rounded corners.
const glass = `<LayoutComponent name="Glass" id="${GLASS}" clip="false" width="0" height="100" styleId="${id(501)}">
        ${runStyle('Glass', id(501), ` ${RADII}`)}
        <Fill><SolidColor colorValue="D10E1116"/></Fill>
        <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${HEIGHT}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="4D000000" position="1"/></LinearGradient></Fill>
        <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${HEIGHT}"><GradientStop colorValue="73FFFFFF" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
        <!-- The marker: the team's colour on the seam edge when the pop is about one side. -->
        <LayoutComponent name="Marker" id="${MARKER}" clip="false" width="${MARKER_WIDTH}" height="100" opacity="1" styleId="${id(541)}">${bound(ACCENTED_PROPERTY, OPACITY, TO_NUMBER)}
          <LayoutComponentStyle name="Marker Style" id="${id(541)}" ${pinned({ Left: 0, Top: 0 })} heightUnitsValue="percent"/>
          <Fill><SolidColor colorValue="${ACCENT}">${bound(ACCENT_PROPERTY, COLOR)}</SolidColor></Fill>
        </LayoutComponent>
        <Shape name="Glass Mask" id="${GLASS_MASK}">
          <LayoutParticipant layoutWidthScaleType="fill" layoutHeightScaleType="fill"/>
          <Rectangle width="100" height="${HEIGHT}" originX="0" originY="0"/>
        </Shape>
      </LayoutComponent>`;

// The edge light is pinned to the end of a run as wide as the glass, so it moves with the
// glass's leading edge while the glass itself is still hidden. Its glow is the light box's
// own fill, as wide as the glass up to GLOW_WIDTH and rounded like the glass, so it stays
// within the glass at any width without a clip; the line stands in the seam gap before
// the glass opens.
const edge = `<LayoutComponent name="Edge Run" id="${EDGE_RUN}" clip="false" width="0" height="100" styleId="${id(531)}">
        ${runStyle('Edge Run', id(531))}
        <LayoutComponent name="Edge Light" id="${EDGE_LIGHT}" clip="false" width="100" height="100" opacity="0" styleId="${id(521)}">
          <LayoutComponentStyle name="Edge Light Style" id="${id(521)}" ${pinned({ Right: 0, Top: 0 })} widthUnitsValue="percent" heightUnitsValue="percent" maxWidth="${GLOW_WIDTH}" maxWidthUnitsValue="points" ${RADII}/>
          <ComponentOrigin originX="0.5" originY="0.5"/>
          <Fill><LinearGradient startX="0" startY="0" endX="${GLOW_WIDTH}" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="30FFFFFF" position="1"/></LinearGradient></Fill>
          <LayoutComponent name="Edge Line" id="${EDGE_LINE}" clip="false" width="${LINE_WIDTH}" height="${HEIGHT - 2 * LINE_INSET}" styleId="${id(523)}">
            <LayoutComponentStyle name="Edge Line Style" id="${id(523)}" ${pinned({ Right: 0, Top: LINE_INSET })} linkCornerRadius="true" cornerRadiusTL="1"/>
            <Fill><SolidColor colorValue="E6FFFFFF"/></Fill>
          </LayoutComponent>
        </LayoutComponent>
      </LayoutComponent>`;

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

const hold = (objectId: string, propertyKey: number, value: number): Track => ({ objectId, propertyKey, keys: [{ frame: 0, value }] });
/** A move from `from` to `to` over frames start..end, holding before and after. */
const move = (objectId: string, propertyKey: number, from: number, to: number, start: number, end: number, ease: string): Track => ({
  objectId, propertyKey,
  keys: start > 0
    ? [{ frame: 0, value: from }, { frame: start, value: from, ease }, { frame: end, value: to }]
    : [{ frame: 0, value: from, ease }, { frame: end, value: to }],
});
const closing = (objectId: string, propertyKey: number, from: number, to: number, start: number, end: number) =>
  move(objectId, propertyKey, from, to, start, end, EASE_IN);

// The glass and the edge light's run open and close together.
const WIPED = [GLASS, EDGE_RUN];

const edgeFlare: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 2, value: 1, linear: true },
  { frame: 24, value: 1, ease: EASE_OUT }, { frame: 44, value: 0, linear: true },
];
const edgeClosing: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 6, value: 0, linear: true },
  { frame: 10, value: 0.45, linear: true }, { frame: 18, value: 0.45, linear: true }, { frame: 22, value: 0, linear: true },
];
const sheenFade: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: SWEEP_FROM, value: 0, linear: true }, { frame: SWEEP_FROM + 6, value: 0.65, linear: true },
  { frame: INTRO_FRAMES - 10, value: 0.65, linear: true }, { frame: INTRO_FRAMES, value: 0, linear: true },
];

// The light ignites in the gap at the seam and moves with the glass's leading edge to the
// end of the text; the text drifts in behind it and rises letter by letter. The glass
// shows only once the wipe starts: at zero width its stroke draws a hairline at the seam.
const intro: Track[] = [
  { objectId: GLASS, propertyKey: OPACITY, keys: [{ frame: 0, value: 0 }, { frame: WIPE_START, value: 1 }] },
  hold(CONTENT, OPACITY, 1),
  hold(CONTENT, Y, 0),
  ...WIPED.map((box) => move(box, BOX_WIDTH, 0, 100, WIPE_START, WIPE_END, EASE_WIPE)),
  move(EDGE_LIGHT, SCALE_Y, 0, 1, 0, 12, EASE_OUT),
  { objectId: EDGE_LIGHT, propertyKey: OPACITY, keys: edgeFlare },
  move(CONTENT, X, -CONTENT_DRIFT, 0, 8, 44, EASE_OUT),
  move(RISE, MODIFY_FROM, -0.4, 1, 18, 46, EASE_OUT),
  move(RISE, FALLOFF_FROM, 0, 1.4, 18, 46, EASE_OUT),
  move(DETAIL_RISE, MODIFY_FROM, -0.4, 1, 24, 52, EASE_OUT),
  move(DETAIL_RISE, FALLOFF_FROM, 0, 1.4, 24, 52, EASE_OUT),
  move(SHEEN_RUN, BOX_WIDTH, 0, 100, SWEEP_FROM, INTRO_FRAMES, EASE_SWEEP),
  move(SHEEN, X, -SHEEN_REACH, SHEEN_REACH, SWEEP_FROM, INTRO_FRAMES, EASE_SWEEP),
  { objectId: SHEEN, propertyKey: OPACITY, keys: sheenFade },
];

const settledText: Track[] = [hold(RISE, MODIFY_FROM, 1), hold(RISE, FALLOFF_FROM, 1.4), hold(DETAIL_RISE, MODIFY_FROM, 1), hold(DETAIL_RISE, FALLOFF_FROM, 1.4)];

const settled: Track[] = [
  hold(GLASS, OPACITY, 1),
  hold(CONTENT, OPACITY, 1),
  hold(CONTENT, Y, 0),
  ...WIPED.map((box) => hold(box, BOX_WIDTH, 100)),
  hold(EDGE_LIGHT, SCALE_Y, 1),
  hold(EDGE_LIGHT, OPACITY, 0),
  hold(CONTENT, X, 0),
  ...settledText,
  hold(SHEEN_RUN, BOX_WIDTH, 100),
  hold(SHEEN, X, SHEEN_REACH),
  hold(SHEEN, OPACITY, 0),
];

// The text sinks and fades toward the seam while the glass closes back into the
// scorebug behind a brief edge light.
const outro: Track[] = [
  // The marker keeps its width as the glass closes, so the glass (and the marker in it) fades out first.
  { objectId: GLASS, propertyKey: OPACITY, keys: [{ frame: 0, value: 1 }, { frame: OUTRO_FRAMES - 8, value: 1, linear: true }, { frame: OUTRO_FRAMES - 2, value: 0 }] },
  closing(CONTENT, OPACITY, 1, 0, 0, 16),
  closing(CONTENT, Y, 0, OUTRO_SINK, 0, 16),
  ...WIPED.map((box) => closing(box, BOX_WIDTH, 100, 0, 2, OUTRO_FRAMES - 2)),
  hold(EDGE_LIGHT, SCALE_Y, 1),
  { objectId: EDGE_LIGHT, propertyKey: OPACITY, keys: edgeClosing },
  closing(CONTENT, X, 0, -OUTRO_DRIFT, 0, OUTRO_FRAMES),
  ...settledText,
  hold(SHEEN_RUN, BOX_WIDTH, 100),
  hold(SHEEN, X, SHEEN_REACH),
  hold(SHEEN, OPACITY, 0),
];

const hidden: Track[] = [
  hold(GLASS, OPACITY, 0),
  hold(CONTENT, OPACITY, 0),
  hold(EDGE_LIGHT, OPACITY, 0),
  hold(SHEEN, OPACITY, 0),
];

const animation = (name: string, local: number, duration: number, loop: 'oneShot' | 'loop', tracks: Track[]) =>
  `<LinearAnimation name="${name}" id="${id(local)}" fps="60" duration="${duration}" loopValue="${loop}">\n${tracks.map(renderTrack).join('\n')}\n</LinearAnimation>`;

// --- state machine --------------------------------------------------------------------

const isTrue = (value: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${value}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bound(IS_PLAYING, BOOLEAN)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const ID = { hold: 30, intro: 31, outro: 32, hidden: 33 } as const;
const STATE = { hold: 40, intro: 41, outro: 42, hidden: 43 } as const;

const stateMachine = `<StateMachine name="Bout Pop" id="${id(7)}">
<StateMachineLayer name="Display">
  <AnyState x="820" y="-120"/><ExitState x="940" y="-120"/>
  <EntryState x="0" y="0"><StateTransition stateToId="${id(STATE.hidden)}"/></EntryState>
  <AnimationState x="180" y="140" id="${id(STATE.hidden)}" animationId="${id(ID.hidden)}"><StateTransition stateToId="${id(STATE.intro)}" duration="0">${isTrue('equal')}</StateTransition></AnimationState>
  <AnimationState x="180" y="0" id="${id(STATE.intro)}" animationId="${id(ID.intro)}" reset="true">
    <StateTransition stateToId="${id(STATE.hold)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/>
    <StateTransition stateToId="${id(STATE.outro)}" duration="0">${isTrue('notEqual')}</StateTransition>
  </AnimationState>
  <AnimationState x="420" y="0" id="${id(STATE.hold)}" animationId="${id(ID.hold)}"><StateTransition stateToId="${id(STATE.outro)}" duration="0">${isTrue('notEqual')}</StateTransition></AnimationState>
  <AnimationState x="660" y="0" id="${id(STATE.outro)}" animationId="${id(ID.outro)}" reset="true"><StateTransition stateToId="${id(STATE.hidden)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="0"/></AnimationState>
</StateMachineLayer>
</StateMachine>`;

// --- document -------------------------------------------------------------------------

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_bout_pop.ts; edit that file, not this one.
     Wrestling bout pop v2: a two-line dark-glass pop that slides out of the bout scorebug's
     right edge, beside its two rows, on a transparent 1920 x 1080 canvas.
     ${HEIGHT} high at (${STRIP_X}, ${STRIP_Y}); as wide as its text, up to ${MAX_WIDTH} (right edge on x
     ${ACTION_SAFE_RIGHT}). Sibling draw order is front to back. -->
<Artboard name="Wrestling Bout Pop v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Bout Pop v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>

<!-- The panel hugs the padded text; everything else is pinned inside it. -->
<Node name="Bout Pop" id="${ROOT}" x="${STRIP_X}" y="${STRIP_Y}">
  <ClippingShape name="Glass Clip" sourceId="${GLASS_MASK}"/>
  <LayoutComponent name="Panel" id="${PANEL}" clip="false" width="0" height="${HEIGHT}" styleId="${id(101)}">
    <LayoutComponentStyle name="Panel Style" id="${id(101)}" ${pinned({ Left: 0, Top: 0 })} layoutWidthScaleType="hug" layoutHeightScaleType="fixed" flexDirectionValue="row"/>
      ${text}
      ${sheen}
      ${edge}
      ${glass}
  </LayoutComponent>
</Node>

<!-- Intro: ignition in the gap at the seam, one wipe out to the end of the text, rising
     type and one sheen; ${INTRO_FRAMES / 60} s. Hold and Outro explicitly restore every animated property
     for repeat takes. -->
${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

<!-- Display: isPlaying true takes the graphic on air (Intro then Hold), false dismisses it
     (Outro then Hidden). -->
${stateMachine}
</Artboard>

<FontAsset name="Bout Pop v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Bout Pop v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>

<DataConverterToNumber name="Accented" id="${TO_NUMBER}"/>
<!-- A gap that follows a value: two spaces after a kicker or before a tag, nothing when the value is empty. -->
<ScriptedDataConverter name="Gap After Value" id="${KICKER_GAP}" scriptAssetId="${GAP_ASSET}"/>
<ScriptAsset name="bout_pop_gap" folderPath="graphics/wrestling-v2" id="${GAP_ASSET}" file="graphics/wrestling-v2/bout_pop_gap.luau"/>

<ViewModel name="WrestlingBoutPopV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
<ViewModelPropertyBoolean name="isPlaying" id="${id(IS_PLAYING)}" componentProps="1"/>
<ViewModelPropertyString name="kicker" id="${id(KICKER_PROPERTY)}" componentProps="1"/>
<ViewModelPropertyString name="title" id="${id(TITLE_PROPERTY)}" componentProps="1"/>
<ViewModelPropertyString name="tag" id="${id(TAG_PROPERTY)}" componentProps="1"/>
<ViewModelPropertyString name="detail" id="${id(DETAIL_PROPERTY)}" componentProps="1"/>
<ViewModelPropertyColor name="accentColor" id="${id(ACCENT_PROPERTY)}" componentProps="1"/>
<ViewModelPropertyBoolean name="accented" id="${id(ACCENTED_PROPERTY)}" componentProps="1"/>
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
<ViewModelInstanceBoolean viewModelPropertyId="${id(IS_PLAYING)}" propertyValue="false"/>
<ViewModelInstanceString viewModelPropertyId="${id(KICKER_PROPERTY)}" propertyValue="${xml(KICKER)}"/>
<ViewModelInstanceString viewModelPropertyId="${id(TITLE_PROPERTY)}" propertyValue="${xml(TITLE)}"/>
<ViewModelInstanceString viewModelPropertyId="${id(TAG_PROPERTY)}" propertyValue="${xml(TAG)}"/>
<ViewModelInstanceString viewModelPropertyId="${id(DETAIL_PROPERTY)}" propertyValue="${xml(DETAIL)}"/>
<ViewModelInstanceColor viewModelPropertyId="${id(ACCENT_PROPERTY)}" propertyValue="${ACCENT}"/>
<ViewModelInstanceBoolean viewModelPropertyId="${id(ACCENTED_PROPERTY)}" propertyValue="true"/>
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'bout_pop.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
