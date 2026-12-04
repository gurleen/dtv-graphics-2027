/**
 * Generates the Wrestler Bio sidebar scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_wrestler_bio.ts
 *
 * writes wrestler_bio.rml beside this file. Edit this file, not the output.
 *
 * A column on the left of the frame, the bout scorebug's width and standing on it, for a
 * wrestler's story while the bout goes on behind: four panels stacked with square seams.
 *
 *   Name panel     first and last name over the school, class year and weight (team tint).
 *   Photo panel    the crest and the headshot, the national rank over it (team tint).
 *   Season panel   SEASON, the record large, and the bonus wins beside it (dark glass).
 *   Notes panel    HOMETOWN and its value, then up to three lines the operator writes (dark glass).
 *
 * It carries the wrestling treatment (DESIGN_SYSTEM.md): Bold captions at 60% white, the crest,
 * the strong shadow under the big numbers and the light one under the text on team colour.
 *
 * The state machine has one layer, Display (Hidden -> Intro -> Hold -> Outro, gated on
 * `isPlaying`). The intro is a light that ignites along the top and wipes the column open
 * downward; the outro folds it back up.
 */

import { join } from 'node:path';

const PREFIX = 63;
const ARTBOARD_Y = 42200;

// Test data: Devin Brooks of Drexel at 157 (the package's sample wrestler).
const WRESTLER = {
  firstName: 'DEVIN', lastName: 'BROOKS', detail: 'DREXEL  ·  SOPHOMORE  ·  157 LBS', rank: '11',
  hometown: 'BETHLEHEM, PA', record: '13-2', bonus: '4 FALLS&#10;2 TECH FALLS&#10;3 MAJORS',
  note1: '2025 EIWA RUNNER-UP', note2: 'NCAA QUALIFIER AS A FRESHMAN', note3: '',
};
const DEFAULT_NOTE_COUNT = [WRESTLER.note1, WRESTLER.note2, WRESTLER.note3].filter(Boolean).length;
const TEAM = { logoFile: 'assets/images/scorebug/drexel.png', primary: 'FF07294D', secondary: 'FFFFC600' };

// Geometry: the bout scorebug's column (x 96, 430 wide), standing 16 above it (its top is 846).
const BLOCK_X = 96;
const BLOCK_W = 430;
const GAP = 4;
const NAME_H = 96;
const PHOTO_Y = NAME_H + GAP;
const PHOTO_H = 220;
const SEASON_Y = PHOTO_Y + PHOTO_H + GAP;
const SEASON_H = 112;
const NOTES_Y = SEASON_Y + SEASON_H + GAP;
// The notes panel fits what it holds: the hometown, then 56 for each note the operator wrote.
const NOTES_BASE_H = 112;
const NOTES_MAX = 3;
const NOTE_H_FIXED = 56;
const notesHeight = (count: number) => NOTES_BASE_H + count * NOTE_H_FIXED;
const NOTES_H = notesHeight(NOTES_MAX);
const DEFAULT_NOTES_H = notesHeight(DEFAULT_NOTE_COUNT);
const BLOCK_H = NOTES_Y + NOTES_H;
// The column stands 16 above the bout scorebug (its top is 846) whatever its height.
const BLOCK_BOTTOM = 846 - 16;
const BLOCK_Y = BLOCK_BOTTOM - BLOCK_H;
const blockY = (count: number) => BLOCK_BOTTOM - (NOTES_Y + notesHeight(count));
const OUTER_RADIUS = 12;
const MARKER_W = 8;
const INSET = 24;
const TEXT_W = BLOCK_W - 2 * INSET;
// The photo panel: the crest large and faint at the left, the headshot at the right.
const CREST_X = 130;
const CREST_SCALE = 0.75;
const CREST_OPACITY = 0.18;
const HEADSHOT_X = 170;
const HEADSHOT_W = BLOCK_W - HEADSHOT_X;
// The notes: a divider under the hometown, then three slots, each a marker and two lines.
const NOTE_TOP = 100;
const NOTE_H = NOTE_H_FIXED;
const NOTE_TEXT_X = INSET + 16;

const INTRO_FRAMES = 72;
const OUTRO_FRAMES = 24;
const SWEEP_START = -120;
const SWEEP_END = BLOCK_H + 120;
const DRIFT = 18;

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
const NAME_PANEL = id(100);
const NAME_CONTENT = id(101);
const NAME_TINT = id(102);
const MARKER = id(103);
const PHOTO_PANEL = id(200);
const PHOTO_TINT = id(202);
const HEADSHOT_FRAME = id(203);
const CREST = id(204);
const RANK_GROUP = id(205);
const SEASON_PANEL = id(300);
const SEASON_CONTENT = id(301);
const NOTES_PANEL = id(400);
const NOTES_CONTENT = id(401);
const EDGE = id(500);
const MASK = id(501);
const EDGE_LIGHT = id(502);
const INTRO_SWEEP = id(600);
const SILHOUETTE = id(610);
const TO_NUMBER = id(700);
const NOTES_HEIGHT = id(701), BLOCK_Y_FROM_NOTES = id(702), DIVIDER_SHOWN = id(703), BLOCK_HEIGHT_FROM_NOTES = id(704);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);
const HEADSHOT_ASSET = id(910);
const LOGO_ASSET = id(911);

const REVEAL = {
  name: id(800), detail: id(801), rank: id(802), rankLabel: id(803), seasonLabel: id(804), record: id(805),
  bonus: id(806), hometownLabel: id(807), hometown: id(808), note1: id(809), note2: id(810), note3: id(811),
} as const;

// View model properties.
const P = {
  isPlaying: 1002,
  firstName: 1010, lastName: 1011, detail: 1012, rank: 1013, hometown: 1014, record: 1015, bonus: 1016,
  note1: 1017, note2: 1018, note3: 1019,
  ranked: 1030, hometownShown: 1031, seasonShown: 1032, shownNote1: 1033, shownNote2: 1034, shownNote3: 1035, noteCount: 1036,
  headshot: 1040, teamLogo: 1041, teamPrimaryColor: 1042, teamSecondaryColor: 1043,
} as const;

// --- markup helpers -------------------------------------------------------------------

type Radii = [number, number, number, number];

const rectangle = (width: number, height: number, radii: Radii, position = '') =>
  `<Rectangle${position} width="${width}" height="${height}" originX="0" originY="0" linkCornerRadius="false" cornerRadiusTL="${radii[0]}" cornerRadiusTR="${radii[1]}" cornerRadiusBL="${radii[2]}" cornerRadiusBR="${radii[3]}"/>`;

const bound = (property: number, key: number, converter?: string) =>
  `<DataBindContext sourcePathIds="${pathTo(property)}" propertyKey="${key}"${converter ? ` converterId="${converter}"` : ''}/>`;

const glaze = (name: string, height: number, radii: Radii, strokeTop = '73FFFFFF', bottom = '4D000000') => `<Shape name="${name} Glaze" x="0" y="0">
    ${rectangle(BLOCK_W, height, radii)}
    <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="${bottom}" position="1"/></LinearGradient></Fill>
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="${strokeTop}" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>`;

const teamTint = (name: string, tintId: string, height: number, radii: Radii) => `<Shape name="${name}" id="${tintId}" x="0" y="0" opacity="${TINT_OPACITY}">
    ${rectangle(BLOCK_W, height, radii)}
    <Fill><SolidColor colorValue="${TEAM.primary}">${bound(P.teamPrimaryColor, COLOR)}</SolidColor></Fill>
  </Shape>`;

const underlay = (name: string, height: number, radii: Radii) =>
  `<Shape name="${name}" x="0" y="0">${rectangle(BLOCK_W, height, radii)}<Fill><SolidColor colorValue="59000000"/></Fill></Shape>`;

const darkGlass = (name: string, height: number, radii: Radii) =>
  `<Shape name="${name}" x="0" y="0">${rectangle(BLOCK_W, height, radii)}<Fill><SolidColor colorValue="D10E1116"/></Fill></Shape>`;

const rise = (name: string, rangeId: string) =>
  `<TextModifierGroup name="${name} Rise" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="14"><TextModifierRange name="${name} Reveal" id="${rangeId}" unitsValue="1" modifyFrom="1" modifyTo="2" falloffFrom="1.4" falloffTo="2"/></TextModifierGroup>`;

// The wrestling graphics' shadows: strong under the big numbers, light under the rest of the text on team colour.
const TEXT_SHADOW = '<Fill fillRule="clockwise"><SolidColor colorValue="CC000000"/><Feather strength="28" offsetY="12"/></Fill>';
const TEXT_SHADOW_SOFT = '<Fill fillRule="clockwise"><SolidColor colorValue="99000000"/><Feather strength="10" offsetY="4"/></Fill>';
const paint = (styleId: string, font: string, size: number, spacing: number, color: string, shadow = '') =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${spacing}">${shadow}<Fill><SolidColor colorValue="${color}"/></Fill></TextStylePaint>`;

const run = (name: string, styleId: string, value: string, property?: number) =>
  `<TextValueRun name="${name}" styleId="${styleId}" text="${value}">${property === undefined ? '' : bound(property, TEXT)}</TextValueRun>`;

/** A line that shrinks to fit its width. */
const line = (o: { name: string; x: number; y: number; width: number; height: number; align?: 'right' | 'center'; reveal: string; body: string }) =>
  `<Text name="${o.name}" x="${o.x}" y="${o.y}" originValue="baseline" wrapValue="noWrap" width="${o.width}" height="${o.height}" sizingValue="fixed" overflowValue="fitFontSize"${o.align ? ` alignValue="${o.align}"` : ''}>
    ${o.body}
    ${rise(o.name, o.reveal)}
  </Text>`;

/** A box that wraps onto two lines, centred on its height, and shrinks if two are not enough. */
const block = (o: { name: string; x: number; y: number; width: number; height: number; reveal: string; body: string }) =>
  `<Text name="${o.name}" x="${o.x}" y="${o.y}" wrapValue="wrap" width="${o.width}" height="${o.height}" sizingValue="fixed" overflowValue="fitFontSize" verticalAlignValue="middle" fitFromBaseline="false">
    ${o.body}
    ${rise(o.name, o.reveal)}
  </Text>`;

/** A node shown while a boolean property is true. */
const shownWhen = (name: string, property: number, visible: boolean, children: string) =>
  `<Node name="${name}" x="0" y="0" opacity="${visible ? 1 : 0}">${bound(property, OPACITY, TO_NUMBER)}
    ${children}
  </Node>`;

const NAME_RADII: Radii = [OUTER_RADIUS, OUTER_RADIUS, 0, 0];
const SQUARE: Radii = [0, 0, 0, 0];
const NOTES_RADII: Radii = [0, 0, OUTER_RADIUS, OUTER_RADIUS];

// --- name panel -----------------------------------------------------------------------

const namePanel = `<Node name="Name Panel" id="${NAME_PANEL}" x="0" y="0">
  <ClippingShape name="Name Reveal Clip" sourceId="${MASK}"/>
  <Shape name="Marker" id="${MARKER}" x="0" y="0">
    ${rectangle(MARKER_W, NAME_H, [OUTER_RADIUS, 0, 0, 0])}
    <Fill><SolidColor colorValue="${TEAM.secondary}">${bound(P.teamSecondaryColor, COLOR)}</SolidColor></Fill>
  </Shape>
  <Node name="Name Content" id="${NAME_CONTENT}" x="0" y="0">
  ${line({
    name: 'Full Name', x: INSET, y: 52, width: TEXT_W, height: 54, reveal: REVEAL.name,
    body: [
      paint(id(110), FONT_REGULAR, 46, 0.5, 'D9FFFFFF', TEXT_SHADOW_SOFT),
      paint(id(111), FONT_BOLD, 46, 0.5, 'FFFFFFFF', TEXT_SHADOW_SOFT),
      run('First Name Value', id(110), WRESTLER.firstName, P.firstName),
      run('Name Gap', id(110), ' '),
      run('Last Name Value', id(111), WRESTLER.lastName, P.lastName),
    ].join('\n    '),
  })}
  ${line({
    name: 'Detail', x: INSET, y: 82, width: TEXT_W, height: 28, reveal: REVEAL.detail,
    body: [paint(id(112), FONT_BOLD, 22, 0.5, '99FFFFFF', TEXT_SHADOW_SOFT), run('Detail Value', id(112), WRESTLER.detail, P.detail)].join('\n    '),
  })}
  </Node>
  ${glaze('Name', NAME_H, NAME_RADII)}
  ${teamTint('Name Tint', NAME_TINT, NAME_H, NAME_RADII)}
  ${underlay('Name Underlay', NAME_H, NAME_RADII)}
</Node>`;

// --- photo panel ----------------------------------------------------------------------

const photoPanel = `<Node name="Photo Panel" id="${PHOTO_PANEL}" x="0" y="${PHOTO_Y}">
  <ClippingShape name="Photo Reveal Clip" sourceId="${MASK}"/>
  <!-- The national rank, large, over the crest; it goes when the wrestler is unranked. -->
  ${shownWhen('Rank Presence', P.ranked, true, `<Node name="Rank" id="${RANK_GROUP}" x="0" y="0">
    ${line({
      name: 'Rank Number', x: INSET, y: 150, width: 150, height: 110, reveal: REVEAL.rank,
      body: [
        paint(id(210), FONT_REGULAR, 50, 0, '99FFFFFF', TEXT_SHADOW),
        paint(id(211), FONT_BOLD, 104, 0, 'FFFFFFFF', TEXT_SHADOW),
        run('Rank Sign', id(210), '#'),
        run('Rank Value', id(211), WRESTLER.rank, P.rank),
      ].join('\n      '),
    })}
    ${line({
      name: 'Rank Label', x: INSET, y: 182, width: 150, height: 26, reveal: REVEAL.rankLabel,
      body: [paint(id(212), FONT_BOLD, 20, 0.5, '99FFFFFF', TEXT_SHADOW_SOFT), run('Rank Label Value', id(212), 'NATIONAL RANK')].join('\n      '),
    })}
  </Node>`)}
  <LayoutComponent name="Headshot Frame" id="${HEADSHOT_FRAME}" x="${HEADSHOT_X}" y="0" width="${HEADSHOT_W}" height="${PHOTO_H}" styleId="${id(220)}">
    <LayoutComponentStyle name="Headshot Frame Style" id="${id(220)}"/>
    <ClippingShape name="Headshot Clip" sourceId="${PHOTO_TINT}"/>
    <Image name="Headshot" fit="cover" alignmentX="0" alignmentY="-1" assetId="${HEADSHOT_ASSET}">${bound(P.headshot, IMAGE)}</Image>
  </LayoutComponent>
  ${glaze('Photo', PHOTO_H, SQUARE)}
  <!-- The crest: the team's logo large and faint, cropped by the panel. -->
  <Node name="Crest" id="${CREST}" x="${CREST_X}" y="${PHOTO_H / 2}">
    <ClippingShape name="Crest Clip" sourceId="${PHOTO_TINT}"/>
    <Image name="Crest Image" opacity="${CREST_OPACITY}" scaleX="${CREST_SCALE}" scaleY="${CREST_SCALE}" assetId="${LOGO_ASSET}">${bound(P.teamLogo, IMAGE)}</Image>
  </Node>
  ${teamTint('Photo Tint', PHOTO_TINT, PHOTO_H, SQUARE)}
  ${underlay('Photo Underlay', PHOTO_H, SQUARE)}
</Node>`;

// --- season panel ---------------------------------------------------------------------

const seasonPanel = `<Node name="Season Panel" id="${SEASON_PANEL}" x="0" y="${SEASON_Y}">
  <ClippingShape name="Season Reveal Clip" sourceId="${MASK}"/>
  <Node name="Season Content" id="${SEASON_CONTENT}" x="0" y="0">
  ${shownWhen('Season Presence', P.seasonShown, true, `${line({
    name: 'Season Label', x: INSET, y: 34, width: 140, height: 26, reveal: REVEAL.seasonLabel,
    body: [paint(id(310), FONT_BOLD, 20, 0.5, '99FFFFFF'), run('Season Label Value', id(310), 'SEASON')].join('\n    '),
  })}`)}
  ${line({
    name: 'Record', x: INSET, y: 94, width: 140, height: 70, reveal: REVEAL.record,
    body: [paint(id(311), FONT_BOLD, 64, 0.5, 'FFFFFFFF'), run('Record Value', id(311), WRESTLER.record, P.record)].join('\n    '),
  })}
  ${block({
    name: 'Bonus Wins', x: 176, y: 22, width: BLOCK_W - 176 - INSET, height: 76, reveal: REVEAL.bonus,
    body: [paint(id(312), FONT_BOLD, 28, 0.5, 'FFFFFFFF'), run('Bonus Wins Value', id(312), WRESTLER.bonus, P.bonus)].join('\n    '),
  })}
  </Node>
  ${glaze('Season', SEASON_H, SQUARE, '59FFFFFF', '40000000')}
  ${darkGlass('Season Glass', SEASON_H, SQUARE)}
</Node>`;

// --- notes panel ----------------------------------------------------------------------

const noteSlot = (n: 1 | 2 | 3) => {
  const text = `note${n}` as const;
  const shown = `shownNote${n}` as const;
  const y = NOTE_TOP + (n - 1) * NOTE_H;
  return shownWhen(`Note ${n} Presence`, P[shown], WRESTLER[text] !== '', `<Shape name="Note ${n} Marker" x="${INSET}" y="${y + 10}">
      ${rectangle(4, NOTE_H - 20, SQUARE)}
      <Fill><SolidColor colorValue="${TEAM.secondary}">${bound(P.teamSecondaryColor, COLOR)}</SolidColor></Fill>
    </Shape>
    ${block({
      name: `Note ${n}`, x: NOTE_TEXT_X, y, width: BLOCK_W - NOTE_TEXT_X - INSET, height: NOTE_H, reveal: REVEAL[text],
      body: [paint(id(410 + n), FONT_BOLD, 26, 0.5, 'FFFFFFFF'), run(`Note ${n} Value`, id(410 + n), WRESTLER[text], P[text])].join('\n      '),
    })}`);
};

const notesPanel = `<Node name="Notes Panel" id="${NOTES_PANEL}" x="0" y="${NOTES_Y}">
  <ClippingShape name="Notes Reveal Clip" sourceId="${MASK}"/>
  <Node name="Notes Content" id="${NOTES_CONTENT}" x="0" y="0">
  ${shownWhen('Hometown Presence', P.hometownShown, true, `${line({
    name: 'Hometown Label', x: INSET, y: 36, width: TEXT_W, height: 26, reveal: REVEAL.hometownLabel,
    body: [paint(id(402), FONT_BOLD, 20, 0.5, '99FFFFFF'), run('Hometown Label Value', id(402), 'HOMETOWN')].join('\n    '),
  })}
  ${line({
    name: 'Hometown', x: INSET, y: 72, width: TEXT_W, height: 36, reveal: REVEAL.hometown,
    body: [paint(id(403), FONT_BOLD, 32, 0.5, 'FFFFFFFF'), run('Hometown Value', id(403), WRESTLER.hometown, P.hometown)].join('\n    '),
  })}
  <Shape name="Notes Divider" x="${INSET}" y="${NOTE_TOP - 8}" opacity="${DEFAULT_NOTE_COUNT > 0 ? 1 : 0}">${bound(P.noteCount, OPACITY, DIVIDER_SHOWN)}${rectangle(TEXT_W, 1, SQUARE)}<Fill><SolidColor colorValue="1FFFFFFF"/></Fill></Shape>`)}
  ${noteSlot(1)}
  ${noteSlot(2)}
  ${noteSlot(3)}
  </Node>
  <Shape name="Notes Glaze" x="0" y="0">
    ${rectangle(BLOCK_W, DEFAULT_NOTES_H, NOTES_RADII).replace('/>', `>${bound(P.noteCount, 21, NOTES_HEIGHT)}</Rectangle>`)}
    <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${DEFAULT_NOTES_H}">${bound(P.noteCount, 35, NOTES_HEIGHT)}<GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="40000000" position="1"/></LinearGradient></Fill>
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${DEFAULT_NOTES_H}">${bound(P.noteCount, 35, NOTES_HEIGHT)}<GradientStop colorValue="59FFFFFF" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>
  <Shape name="Notes Glass" x="0" y="0">${rectangle(BLOCK_W, DEFAULT_NOTES_H, NOTES_RADII).replace('/>', `>${bound(P.noteCount, 21, NOTES_HEIGHT)}</Rectangle>`)}<Fill><SolidColor colorValue="D10E1116"/></Fill></Shape>
</Node>`;

const silhouette = rectangle(BLOCK_W, NOTES_Y + DEFAULT_NOTES_H, [OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS, OUTER_RADIUS], ' x="0" y="0"').replace('/>', `>${bound(P.noteCount, 21, BLOCK_HEIGHT_FROM_NOTES)}</Rectangle>`);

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

// Text rises in top to bottom, a beat behind the wipe that opens its panel.
const REVEALS: [string, number, number][] = [
  [REVEAL.name, 12, 32], [REVEAL.detail, 16, 36], [REVEAL.rank, 18, 40], [REVEAL.rankLabel, 22, 42],
  [REVEAL.seasonLabel, 24, 42], [REVEAL.record, 26, 46], [REVEAL.bonus, 28, 48],
  [REVEAL.hometownLabel, 30, 48], [REVEAL.hometown, 32, 50], [REVEAL.note1, 34, 52], [REVEAL.note2, 36, 54], [REVEAL.note3, 38, 56],
];
const GROUPS = [NAME_PANEL, PHOTO_PANEL, SEASON_PANEL, NOTES_PANEL];
const CONTENTS = [NAME_CONTENT, SEASON_CONTENT, NOTES_CONTENT];
const EDGE_END = BLOCK_H + 8;

const edgeFlare: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 2, value: 1, linear: true },
  { frame: 22, value: 1, ease: EASE_OUT }, { frame: 44, value: 0, linear: true },
];
const edgeClosing: Key[] = [
  { frame: 0, value: 0, linear: true }, { frame: 4, value: 0.45, linear: true },
  { frame: 18, value: 0.45, linear: true }, { frame: 22, value: 0, linear: true },
];

const intro: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  move(EDGE, Y, 0, EDGE_END, 4, 44, EASE_WIPE),
  move(EDGE_LIGHT, SCALE_X, 0, 1, 0, 12, EASE_OUT),
  { objectId: EDGE_LIGHT, propertyKey: OPACITY, keys: edgeFlare },
  move(MARKER, SCALE_Y, 0, 1, 10, 30, EASE_OUT),
  ...CONTENTS.map((content) => move(content, X, -DRIFT, 0, 8, 44, EASE_OUT)),
  move(HEADSHOT_FRAME, Y, 14, 0, 14, 48, EASE_OUT),
  move(CREST, SCALE_X, 1.12, 1, 10, 50, EASE_OUT),
  move(CREST, SCALE_Y, 1.12, 1, 10, 50, EASE_OUT),
  ...REVEALS.flatMap(([rangeId, start, end]) => reveal(rangeId, start, end)),
  move(INTRO_SWEEP, Y, SWEEP_START, SWEEP_END, 34, INTRO_FRAMES, EASE_SWEEP),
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
  hold(EDGE, Y, EDGE_END),
  hold(EDGE_LIGHT, SCALE_X, 1), hold(EDGE_LIGHT, OPACITY, 0),
  hold(MARKER, SCALE_Y, 1),
  ...CONTENTS.map((content) => hold(content, X, 0)),
  hold(HEADSHOT_FRAME, Y, 0),
  hold(CREST, SCALE_X, 1), hold(CREST, SCALE_Y, 1),
  ...settledRanges,
  hold(INTRO_SWEEP, Y, SWEEP_END), hold(INTRO_SWEEP, OPACITY, 0),
];

const outro: Track[] = [
  // The fold finishes two frames early and a fade runs under it, so the last frame is empty.
  ...GROUPS.map((group): Track => ({ objectId: group, propertyKey: OPACITY, keys: [{ frame: 0, value: 1, linear: true }, { frame: 8, value: 1, linear: true }, { frame: OUTRO_FRAMES - 2, value: 0 }] })),
  closing(EDGE, Y, EDGE_END, 0, 0, OUTRO_FRAMES - 2),
  hold(EDGE_LIGHT, SCALE_X, 1), { objectId: EDGE_LIGHT, propertyKey: OPACITY, keys: edgeClosing },
  closing(MARKER, SCALE_Y, 1, 0, 6, OUTRO_FRAMES),
  ...CONTENTS.map((content) => closing(content, X, 0, -14, 0, OUTRO_FRAMES)),
  closing(HEADSHOT_FRAME, Y, 0, 10, 0, OUTRO_FRAMES),
  hold(CREST, SCALE_X, 1), hold(CREST, SCALE_Y, 1),
  ...settledRanges,
  hold(INTRO_SWEEP, Y, SWEEP_END), hold(INTRO_SWEEP, OPACITY, 0),
];

const hidden: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 0)),
  hold(EDGE_LIGHT, OPACITY, 0),
  hold(INTRO_SWEEP, OPACITY, 0),
];

const animation = (name: string, local: number, duration: number, loop: 'oneShot' | 'loop', tracks: Track[]) =>
  `<LinearAnimation name="${name}" id="${id(local)}" fps="60" duration="${duration}" loopValue="${loop}">\n${tracks.map(renderTrack).join('\n')}\n</LinearAnimation>`;

// --- state machine --------------------------------------------------------------------

const onAir = (value: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${value}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bound(P.isPlaying, 634)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const ID = { hold: 30, intro: 31, outro: 32, hidden: 33 } as const;
const STATE = { hold: 40, intro: 41, outro: 42, hidden: 43 } as const;

const stateMachine = `<StateMachine name="Wrestler Bio" id="${id(7)}">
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

const TEXT_PROPERTIES = ['firstName', 'lastName', 'detail', 'rank', 'hometown', 'record', 'bonus', 'note1', 'note2', 'note3'] as const;
const BOOLEAN_PROPERTIES = ['ranked', 'hometownShown', 'seasonShown', 'shownNote1', 'shownNote2', 'shownNote3'] as const;
const BOOLEAN_DEFAULTS: Record<(typeof BOOLEAN_PROPERTIES)[number], boolean> = {
  ranked: WRESTLER.rank !== '', hometownShown: WRESTLER.hometown !== '', seasonShown: WRESTLER.record !== '',
  shownNote1: WRESTLER.note1 !== '', shownNote2: WRESTLER.note2 !== '', shownNote3: WRESTLER.note3 !== '',
};

const viewModelProperties = [
  `<ViewModelPropertyBoolean name="isPlaying" id="${id(P.isPlaying)}" componentProps="1"/>`,
  ...TEXT_PROPERTIES.map((name) => `<ViewModelPropertyString name="${name}" id="${id(P[name])}" componentProps="1"/>`),
  ...BOOLEAN_PROPERTIES.map((name) => `<ViewModelPropertyBoolean name="${name}" id="${id(P[name])}" componentProps="1"/>`),
  `<ViewModelPropertyNumber name="noteCount" id="${id(P.noteCount)}" componentProps="1"/>`,
  `<ViewModelPropertyAssetImage name="headshot" id="${id(P.headshot)}" componentProps="1"/>`,
  `<ViewModelPropertyAssetImage name="teamLogo" id="${id(P.teamLogo)}" componentProps="1"/>`,
  `<ViewModelPropertyColor name="teamPrimaryColor" id="${id(P.teamPrimaryColor)}" componentProps="1"/>`,
  `<ViewModelPropertyColor name="teamSecondaryColor" id="${id(P.teamSecondaryColor)}" componentProps="1"/>`,
];

const viewModelDefaults = [
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.isPlaying)}" propertyValue="false"/>`,
  ...TEXT_PROPERTIES.map((name) => `<ViewModelInstanceString viewModelPropertyId="${id(P[name])}" propertyValue="${WRESTLER[name]}"/>`),
  ...BOOLEAN_PROPERTIES.map((name) => `<ViewModelInstanceBoolean viewModelPropertyId="${id(P[name])}" propertyValue="${BOOLEAN_DEFAULTS[name]}"/>`),
  `<ViewModelInstanceNumber viewModelPropertyId="${id(P.noteCount)}" propertyValue="${DEFAULT_NOTE_COUNT}"/>`,
  `<ViewModelInstanceAssetImage viewModelPropertyId="${id(P.headshot)}" propertyValue="${HEADSHOT_ASSET}"/>`,
  `<ViewModelInstanceAssetImage viewModelPropertyId="${id(P.teamLogo)}" propertyValue="${LOGO_ASSET}"/>`,
  `<ViewModelInstanceColor viewModelPropertyId="${id(P.teamPrimaryColor)}" propertyValue="${TEAM.primary}"/>`,
  `<ViewModelInstanceColor viewModelPropertyId="${id(P.teamSecondaryColor)}" propertyValue="${TEAM.secondary}"/>`,
];

// --- document -------------------------------------------------------------------------

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_wrestler_bio.ts; edit that file, not this one.
     Wrestling wrestler bio v2: a ${BLOCK_W} x ${BLOCK_H} column at (${BLOCK_X}, ${BLOCK_Y}), the bout scorebug's width,
     standing 16 above it. Name, photo, season and notes panels stack with square seams. Sibling
     draw order is front to back; within one shape the last paint declared is on top. -->
<Artboard name="Wrestling Wrestler Bio v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Wrestler Bio v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>

<Node name="Bio" id="${ROOT}" x="${BLOCK_X}" y="${blockY(DEFAULT_NOTE_COUNT)}">${bound(P.noteCount, Y, BLOCK_Y_FROM_NOTES)}

<!-- A light ignites along the top and carries down; the column shows above it. -->
<Node name="Leading Edge" id="${EDGE}" x="0" y="${EDGE_END}">
  <Shape name="Reveal Mask" id="${MASK}" x="-8"><Rectangle width="${BLOCK_W + 16}" height="2000" originX="0" originY="1"/></Shape>
  <Node name="Edge Light" id="${EDGE_LIGHT}" x="${BLOCK_W / 2}" opacity="0">
    <Shape name="Edge Line"><Rectangle width="${BLOCK_W}" height="2" originX="0.5" originY="0.5"/><Fill><SolidColor colorValue="E6FFFFFF"/></Fill></Shape>
    <Shape name="Edge Glow"><Rectangle width="${BLOCK_W}" height="44" originX="0.5" originY="1"/><Fill><LinearGradient startX="0" startY="0" endX="0" endY="-44"><GradientStop colorValue="30FFFFFF" position="0"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill></Shape>
  </Node>
</Node>
<Shape name="Glass Specular Sweep" id="${INTRO_SWEEP}" x="${BLOCK_W / 2}" y="${SWEEP_END}" rotation="0.3490659" opacity="0">
  <Rectangle width="700" height="110"/>
  <Fill><LinearGradient startX="0" startY="-55" endX="0" endY="55"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="20FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
  <ClippingShape name="Sweep Silhouette Clip" sourceId="${SILHOUETTE}"/>
</Shape>

${namePanel}

${photoPanel}

${seasonPanel}

${notesPanel}

<Shape name="Block Silhouette" id="${SILHOUETTE}">${silhouette}</Shape>
</Node>

<!-- Intro: a light along the top wipes the column open downward, type rises panel by
     panel and one sheen crosses the glass; ${INTRO_FRAMES / 60} s. Hold and Outro restore every
     animated property for repeat takes. -->
${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

${stateMachine}
</Artboard>

<FontAsset name="Wrestler Bio v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Wrestler Bio v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Wrestler Bio v2 Headshot Placeholder" id="${HEADSHOT_ASSET}" file="assets/images/headshots/placeholder.png"/>
<ImageAsset name="Wrestler Bio v2 Drexel" id="${LOGO_ASSET}" file="${TEAM.logoFile}"/>
<DataConverterToNumber name="Shown" id="${TO_NUMBER}"/>
<DataConverterRangeMapper name="Notes Height" id="${NOTES_HEIGHT}" minInput="0" maxInput="${NOTES_MAX}" minOutput="${notesHeight(0)}" maxOutput="${notesHeight(NOTES_MAX)}" clampLower="true" clampUpper="true"/>
<DataConverterRangeMapper name="Block Height" id="${BLOCK_HEIGHT_FROM_NOTES}" minInput="0" maxInput="${NOTES_MAX}" minOutput="${NOTES_Y + notesHeight(0)}" maxOutput="${NOTES_Y + notesHeight(NOTES_MAX)}" clampLower="true" clampUpper="true"/>
<DataConverterRangeMapper name="Block Y" id="${BLOCK_Y_FROM_NOTES}" minInput="0" maxInput="${NOTES_MAX}" minOutput="${blockY(0)}" maxOutput="${blockY(NOTES_MAX)}" clampLower="true" clampUpper="true"/>
<DataConverterRangeMapper name="Divider Shown" id="${DIVIDER_SHOWN}" minInput="0" maxInput="1" minOutput="0" maxOutput="1" clampLower="true" clampUpper="true"/>

<ViewModel name="WrestlingWrestlerBioV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${viewModelProperties.join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${viewModelDefaults.join('\n')}
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'wrestler_bio.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
