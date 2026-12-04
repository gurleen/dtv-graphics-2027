/**
 * Generates the Tale of the Tape scene from one description:
 *
 *   bun graphics/wrestling-v2/generate_tale_of_the_tape.ts
 *
 * writes tale_of_the_tape.rml beside this file. Edit this file, not the output.
 *
 * A full-frame card that sets one bout's two wrestlers side by side, built on the dual scorecard's card
 * (same footprint, square seams, 24 outer corners):
 *
 *   Team panels   at either end, in team tint: the crest, the headshot, and the name over the school.
 *   Tape column   between them, one dark glass panel: the title and the weight, then six rows that
 *                 compare the two (record, rank, class, falls, tech falls, majors), and a strip at the
 *                 foot for the sponsor or, with none, the dual.
 *
 * Two graphics play it: Tale of the Tape and Featured Bout differ only in the title and the sponsor.
 * It carries the wrestling treatment (DESIGN_SYSTEM.md): Bold captions at 60% white, the crest, the strong
 * shadow under the weight and the light one under the names.
 *
 * The state machine has one layer, Display (Hidden -> Intro -> Hold -> Outro, gated on `isPlaying`). The
 * column opens from its centre, the team panels unfold outward from it, the wrestlers rise into their
 * panels and the rows fill top to bottom; the outro folds it all back to the centre.
 */

import { join } from 'node:path';

const PREFIX = 65;
const ARTBOARD_Y = 44600;

// Test data: Kessler of Lehigh against Brooks of Drexel at 157 (the package's sample bout).
const AWAY = {
  firstName: 'COLE', lastName: 'KESSLER', detail: 'LEHIGH', record: '16-1', rank: '#4', classYear: 'JR',
  falls: '6', techFalls: '3', majors: '4', logoFile: 'assets/images/scorebug/lehigh.png', primary: 'FF6C2B2A', secondary: 'FFB69E70',
};
const HOME = {
  firstName: 'DEVIN', lastName: 'BROOKS', detail: 'DREXEL', record: '13-2', rank: '#11', classYear: 'SO',
  falls: '4', techFalls: '2', majors: '3', logoFile: 'assets/images/scorebug/drexel.png', primary: 'FF07294D', secondary: 'FFFFC600',
};
const TITLE = 'TALE OF THE TAPE';
const WEIGHT = '157';
const FOOTER = 'LEHIGH AT DREXEL';

// Geometry: the dual scorecard's card, its team panels widened for the wrestlers.
const CARD_X = 160;
const CARD_Y = 158;
const CARD_WIDTH = 1600;
const CARD_HEIGHT = 764;
const GAP = 4;
const TEAM_WIDTH = 520;
const COLUMN_X = TEAM_WIDTH + GAP;
const COLUMN_WIDTH = CARD_WIDTH - 2 * (TEAM_WIDTH + GAP);
const HOME_X = COLUMN_X + COLUMN_WIDTH + GAP;
const COLUMN_CENTRE = COLUMN_WIDTH / 2;
const OUTER_RADIUS = 24;
const STRIPE_HEIGHT = 6;
const INSET = 24;
const TINT_OPACITY = 0.78;

// Team panel: the crest pushed toward the outer edge, the headshot from the top, the name block at the foot.
const CREST_X_OFFSET = 120;
const CREST_Y = 300;
const CREST_SCALE = 0.9;
const CREST_OPACITY = 0.18;
const HEADSHOT_Y = 28;
const HEADSHOT_HEIGHT = CARD_HEIGHT - HEADSHOT_Y;
const SHADE_Y = 360;
const FIRST_NAME_Y = 626;
const LAST_NAME_Y = 706;
const DETAIL_Y = 744;

// Tape column: the header, six rows, and the foot strip.
const HEADER_HEIGHT = 196;
const STRIP_HEIGHT = 60;
const STRIP_Y = CARD_HEIGHT - STRIP_HEIGHT;
const ROWS = [
  { key: 'record', label: 'RECORD' },
  { key: 'rank', label: 'RANK' },
  { key: 'classYear', label: 'CLASS' },
  { key: 'falls', label: 'FALLS' },
  { key: 'techFalls', label: 'TECH FALLS' },
  { key: 'majors', label: 'MAJORS' },
] as const;
const ROW_HEIGHT = Math.floor((STRIP_Y - HEADER_HEIGHT) / ROWS.length);
const rowY = (index: number) => HEADER_HEIGHT + index * ROW_HEIGHT;
const LABEL_WIDTH = 180;
const LABEL_X = COLUMN_CENTRE - LABEL_WIDTH / 2;
const VALUE_WIDTH = 150;
const AWAY_VALUE_X = (LABEL_X - VALUE_WIDTH) / 2;
const HOME_VALUE_X = COLUMN_WIDTH - AWAY_VALUE_X - VALUE_WIDTH;
const CHIP_INSET = 6;
const CHIP_WIDTH = 200;
const CHIP_HEIGHT = STRIP_HEIGHT - 2 * CHIP_INSET;
const CHIP_X = COLUMN_CENTRE + 10;
const SPONSOR_LABEL_WIDTH = 200;
const SPONSOR_LABEL_X = COLUMN_CENTRE - 10 - SPONSOR_LABEL_WIDTH;
const SPONSOR_BOX_WIDTH = 180;
const SPONSOR_BOX_HEIGHT = 38;

const INTRO_FRAMES = 90;
const OUTRO_FRAMES = 24;
const DRIFT = 40;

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

const id = (local: number) => `${PREFIX}:${local}`;
const pathTo = (property: number) => `${id(1000)}-${id(property)}`;

// --- identifiers ----------------------------------------------------------------------

const ROOT = id(10);
const COLUMN = id(100);
const COLUMN_CONTENT = id(101);
const COLUMN_MASK = id(102);
const STRIP_CONTENT = id(103);
const SWEEP = id(104);
const COLUMN_SILHOUETTE = id(105);
const TO_NUMBER = id(700);
const FONT_BOLD = id(900);
const FONT_REGULAR = id(901);
const SPONSOR_ASSET = id(912);


// View model properties.
const SIDE_FIELDS = ['firstName', 'lastName', 'detail', 'record', 'rank', 'classYear', 'falls', 'techFalls', 'majors'] as const;
type SideField = (typeof SIDE_FIELDS)[number];
const P = {
  isPlaying: 1002,
  title: 1010, weightClass: 1011, footer: 1012,
  showSponsor: 1020, sponsorChip: 1021, showFooter: 1022, sponsorLogo: 1023,
} as const;
const SIDE_BASE = { away: 1100, home: 1200 } as const;
type Side = keyof typeof SIDE_BASE;
const sideProperty = (side: Side, field: SideField | 'headshot' | 'logo' | 'primaryColor' | 'secondaryColor') => {
  const order = [...SIDE_FIELDS, 'headshot', 'logo', 'primaryColor', 'secondaryColor'] as const;
  return SIDE_BASE[side] + order.indexOf(field);
};
const sideName = (side: Side, field: string) => `${side}${field[0]!.toUpperCase()}${field.slice(1)}`;

const REVEAL = {
  title: id(800), weight: id(801), sponsorLabel: id(802), footer: id(803),
  label: (index: number) => id(810 + index),
  value: (side: Side, index: number) => id((side === 'away' ? 820 : 830) + index),
  firstName: (side: Side) => id(side === 'away' ? 840 : 850),
  lastName: (side: Side) => id(side === 'away' ? 841 : 851),
  detail: (side: Side) => id(side === 'away' ? 842 : 852),
};

/** Each team panel's animated parts, at a base of 200 (away) or 300 (home). */
const panelIds = (side: Side) => {
  const base = side === 'away' ? 200 : 300;
  return {
    panel: id(base), mask: id(base + 1), content: id(base + 2), headshot: id(base + 3), crest: id(base + 4), tint: id(base + 5),
    stripe: id(base + 6), clip: id(base + 7),
    headshotAsset: id(side === 'away' ? 910 : 911), logoAsset: id(side === 'away' ? 913 : 914),
  };
};

// --- markup helpers -------------------------------------------------------------------

/** Takes a layout component out of the artboard's flow, so it sits where its node puts it. */
const PINNED = 'positionTypeValue="absolute" positionLeft="0" positionLeftUnitsValue="points" positionTop="0" positionTopUnitsValue="points"';


type Radii = [number, number, number, number];
const SQUARE: Radii = [0, 0, 0, 0];

const rectangle = (width: number, height: number, radii: Radii, position = '') =>
  `<Rectangle${position} width="${width}" height="${height}" originX="0" originY="0" linkCornerRadius="false" cornerRadiusTL="${radii[0]}" cornerRadiusTR="${radii[1]}" cornerRadiusBL="${radii[2]}" cornerRadiusBR="${radii[3]}"/>`;

const bound = (property: number, key: number, converter?: string) =>
  `<DataBindContext sourcePathIds="${pathTo(property)}" propertyKey="${key}"${converter ? ` converterId="${converter}"` : ''}/>`;

const glaze = (name: string, width: number, height: number, radii: Radii, strokeTop = '73FFFFFF', bottom = '4D000000') => `<Shape name="${name} Glaze" x="0" y="0">
    ${rectangle(width, height, radii)}
    <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="${bottom}" position="1"/></LinearGradient></Fill>
    <Stroke thickness="1"><LinearGradient startX="0" startY="0" endX="0" endY="${height}"><GradientStop colorValue="${strokeTop}" position="0"/><GradientStop colorValue="0FFFFFFF" position="0.6"/></LinearGradient></Stroke>
  </Shape>`;

const rise = (name: string, rangeId: string) =>
  `<TextModifierGroup name="${name} Rise" modifyOpacity="true" modifyTranslation="true" invertOpacity="true" opacity="0" y="14"><TextModifierRange name="${name} Reveal" id="${rangeId}" unitsValue="1" modifyFrom="1" modifyTo="2" falloffFrom="1.4" falloffTo="2"/></TextModifierGroup>`;

const TEXT_SHADOW = '<Fill fillRule="clockwise"><SolidColor colorValue="CC000000"/><Feather strength="28" offsetY="12"/></Fill>';
const TEXT_SHADOW_SOFT = '<Fill fillRule="clockwise"><SolidColor colorValue="99000000"/><Feather strength="10" offsetY="4"/></Fill>';
const paint = (styleId: string, font: string, size: number, spacing: number, color: string, shadow = '') =>
  `<TextStylePaint id="${styleId}" fontAssetId="${font}" fontSize="${size}" letterSpacing="${spacing}">${shadow}<Fill><SolidColor colorValue="${color}"/></Fill></TextStylePaint>`;

const run = (name: string, styleId: string, value: string, property?: number) =>
  `<TextValueRun name="${name}" styleId="${styleId}" text="${value}">${property === undefined ? '' : bound(property, TEXT)}</TextValueRun>`;

/** A line on a baseline that shrinks to fit its width. */
const line = (o: { name: string; x: number; y: number; width: number; height: number; align?: 'left' | 'right' | 'center'; reveal: string; body: string }) =>
  `<Text name="${o.name}" x="${o.x}" y="${o.y}" originValue="baseline" wrapValue="noWrap" width="${o.width}" height="${o.height}" sizingValue="fixed" overflowValue="fitFontSize" alignValue="${o.align ?? 'center'}">
    ${o.body}
    ${rise(o.name, o.reveal)}
  </Text>`;

/** A node shown while a boolean property is true. */
const shownWhen = (name: string, property: number, visible: boolean, children: string) =>
  `<Node name="${name}" x="0" y="0" opacity="${visible ? 1 : 0}">${bound(property, OPACITY, TO_NUMBER)}
    ${children}
  </Node>`;

// --- team panels ----------------------------------------------------------------------

const teamPanel = (side: Side) => {
  const data = side === 'away' ? AWAY : HOME;
  const ids = panelIds(side);
  const x = side === 'away' ? 0 : HOME_X;
  const radii: Radii = side === 'away' ? [OUTER_RADIUS, 0, OUTER_RADIUS, 0] : [0, OUTER_RADIUS, 0, OUTER_RADIUS];
  const name = side === 'away' ? 'Away' : 'Home';
  const prop = (field: Parameters<typeof sideProperty>[1]) => sideProperty(side, field);
  // The crest sits toward the outer edge; the panel unfolds from its seam with the column.
  const crestX = TEAM_WIDTH / 2 + (side === 'away' ? -CREST_X_OFFSET : CREST_X_OFFSET);
  const seamX = side === 'away' ? TEAM_WIDTH + 2 : -2;
  const styleBase = side === 'away' ? 400 : 500;
  return `<Node name="${name} Panel" id="${ids.panel}" x="${x}" y="0">
  <Shape name="${name} Reveal Mask" id="${ids.mask}" x="${seamX}" y="-4"><Rectangle width="${TEAM_WIDTH + 8}" height="${CARD_HEIGHT + 8}" originX="${side === 'away' ? 1 : 0}" originY="0"/></Shape>
  <Node name="${name} Masked" x="0" y="0">
    <ClippingShape name="${name} Reveal Clip" sourceId="${ids.mask}"/>
    <Node name="${name} Name Block" id="${ids.content}" x="0" y="0">
    ${line({
      name: `${name} First Name`, x: INSET, y: FIRST_NAME_Y, width: TEAM_WIDTH - 2 * INSET, height: 50, reveal: REVEAL.firstName(side),
      body: [paint(id(styleBase), FONT_BOLD, 44, 0.5, 'D9FFFFFF', TEXT_SHADOW_SOFT), run(`${name} First Name Value`, id(styleBase), data.firstName, prop('firstName'))].join('\n    '),
    })}
    ${line({
      name: `${name} Last Name`, x: INSET, y: LAST_NAME_Y, width: TEAM_WIDTH - 2 * INSET, height: 96, reveal: REVEAL.lastName(side),
      body: [paint(id(styleBase + 1), FONT_BOLD, 92, 0.5, 'FFFFFFFF', TEXT_SHADOW), run(`${name} Last Name Value`, id(styleBase + 1), data.lastName, prop('lastName'))].join('\n    '),
    })}
    ${line({
      name: `${name} Detail`, x: INSET, y: DETAIL_Y, width: TEAM_WIDTH - 2 * INSET, height: 30, reveal: REVEAL.detail(side),
      body: [paint(id(styleBase + 2), FONT_BOLD, 26, 0.5, '99FFFFFF', TEXT_SHADOW_SOFT), run(`${name} Detail Value`, id(styleBase + 2), data.detail, prop('detail'))].join('\n    '),
    })}
    </Node>
    <!-- A shade under the name so it holds over the wrestler's jersey. -->
    <Shape name="${name} Name Shade" x="0" y="${SHADE_Y}">
      ${rectangle(TEAM_WIDTH, CARD_HEIGHT - SHADE_Y, [0, 0, radii[2], radii[3]])}
      <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${CARD_HEIGHT - SHADE_Y}"><GradientStop colorValue="00000000" position="0"/><GradientStop colorValue="BF000000" position="0.55"/><GradientStop colorValue="F2000000" position="1"/></LinearGradient></Fill>
    </Shape>
    <Shape name="${name} Stripe" id="${ids.stripe}" x="0" y="0">
      ${rectangle(TEAM_WIDTH, STRIPE_HEIGHT, [radii[0], radii[1], 0, 0])}
      <Fill><SolidColor colorValue="${data.secondary}">${bound(prop('secondaryColor'), COLOR)}</SolidColor></Fill>
    </Shape>
    <LayoutComponent name="${name} Headshot Frame" id="${ids.headshot}" x="0" y="${HEADSHOT_Y}" width="${TEAM_WIDTH}" height="${HEADSHOT_HEIGHT}" styleId="${id(styleBase + 50)}">
      <LayoutComponentStyle name="${name} Headshot Frame Style" id="${id(styleBase + 50)}" ${PINNED}/>
      <ClippingShape name="${name} Headshot Clip" sourceId="${ids.clip}"/>
      <Image name="${name} Headshot" fit="cover" alignmentX="0" alignmentY="-1" assetId="${ids.headshotAsset}">${bound(prop('headshot'), IMAGE)}</Image>
    </LayoutComponent>
    ${glaze(name, TEAM_WIDTH, CARD_HEIGHT, radii)}
    <Node name="${name} Crest" id="${ids.crest}" x="${crestX}" y="${CREST_Y}">
      <ClippingShape name="${name} Crest Clip" sourceId="${ids.clip}"/>
      <Image name="${name} Crest Image" opacity="${CREST_OPACITY}" scaleX="${CREST_SCALE}" scaleY="${CREST_SCALE}" assetId="${ids.logoAsset}">${bound(prop('logo'), IMAGE)}</Image>
    </Node>
    <Shape name="${name} Tint" id="${ids.tint}" x="0" y="0" opacity="${TINT_OPACITY}">
      ${rectangle(TEAM_WIDTH, CARD_HEIGHT, radii)}
      <Fill><SolidColor colorValue="${data.primary}">${bound(prop('primaryColor'), COLOR)}</SolidColor></Fill>
    </Shape>
    <Shape name="${name} Underlay" x="0" y="0">${rectangle(TEAM_WIDTH, CARD_HEIGHT, radii)}<Fill><SolidColor colorValue="59000000"/></Fill></Shape>
  </Node>
  <Shape name="${name} Panel Clip Source" id="${ids.clip}" x="0" y="0">${rectangle(TEAM_WIDTH, CARD_HEIGHT, radii)}</Shape>
</Node>`;
};

// --- tape column ----------------------------------------------------------------------

const rowMarkup = (row: (typeof ROWS)[number], index: number) => {
  const y = rowY(index);
  const baseline = y + ROW_HEIGHT / 2;
  const value = (side: Side) => {
    const data = side === 'away' ? AWAY : HOME;
    const style = id((side === 'away' ? 620 : 630) + index);
    return line({
      name: `${row.label} ${side === 'away' ? 'Away' : 'Home'}`, x: side === 'away' ? AWAY_VALUE_X : HOME_VALUE_X, y: baseline + 22, width: VALUE_WIDTH, height: 64,
      reveal: REVEAL.value(side, index),
      body: [paint(style, FONT_BOLD, 60, 0.5, 'FFFFFFFF'), run(`${row.label} ${side} Value`, style, data[row.key], sideProperty(side, row.key))].join('\n    '),
    });
  };
  return `${value('away')}
  ${line({
    name: `${row.label} Label`, x: LABEL_X, y: baseline + 9, width: LABEL_WIDTH, height: 30, reveal: REVEAL.label(index),
    body: [paint(id(610 + index), FONT_BOLD, 26, 0.5, '99FFFFFF'), run(`${row.label} Label Value`, id(610 + index), row.label)].join('\n    '),
  })}
  ${value('home')}`;
};

const hairlines = `<Shape name="Tape Hairlines" x="0" y="0">
  ${[HEADER_HEIGHT, ...ROWS.map((_, index) => rowY(index + 1))].map((y) => rectangle(COLUMN_WIDTH - 2 * INSET, 1, SQUARE, ` x="${INSET}" y="${y}"`)).join('\n  ')}
  <Fill><SolidColor colorValue="1FFFFFFF"/></Fill>
</Shape>`;

const labelBand = `<Shape name="Tape Label Band" x="${LABEL_X}" y="${HEADER_HEIGHT}">
  ${rectangle(LABEL_WIDTH, STRIP_Y - HEADER_HEIGHT, SQUARE)}
  <Fill><SolidColor colorValue="0AFFFFFF"/></Fill>
</Shape>`;

// With a sponsor the strip presents it (a full-colour logo on the white chip, a wordmark for dark glass on the
// strip itself); with none it names the dual.
const strip = `<Node name="Foot Strip" id="${STRIP_CONTENT}" x="0" y="${STRIP_Y}">
  ${shownWhen('Sponsor Presence', P.showSponsor, false, `${line({
    name: 'Sponsor Label', x: SPONSOR_LABEL_X, y: 38, width: SPONSOR_LABEL_WIDTH, height: 28, align: 'right', reveal: REVEAL.sponsorLabel,
    body: [paint(id(640), FONT_REGULAR, 22, 3, 'A6FFFFFF'), run('Sponsor Label Value', id(640), 'PRESENTED BY')].join('\n    '),
  })}
    <Node name="Sponsor Chip" x="${CHIP_X}" y="${CHIP_INSET}">
      <Node name="Sponsor Logo Box" x="${(CHIP_WIDTH - SPONSOR_BOX_WIDTH) / 2}" y="${(CHIP_HEIGHT - SPONSOR_BOX_HEIGHT) / 2}">
        <LayoutComponent name="Sponsor Logo Frame" width="${SPONSOR_BOX_WIDTH}" height="${SPONSOR_BOX_HEIGHT}" styleId="${id(641)}">
          <LayoutComponentStyle name="Sponsor Logo Frame Style" id="${id(641)}" ${PINNED}/>
          <Image name="Sponsor Logo" fit="contain" alignmentX="0" alignmentY="0" assetId="${SPONSOR_ASSET}">${bound(P.sponsorLogo, IMAGE)}</Image>
        </LayoutComponent>
      </Node>
      ${shownWhen('Sponsor Chip Body', P.sponsorChip, true, `<Shape name="Sponsor Chip Fill" x="0" y="0">
        ${rectangle(CHIP_WIDTH, CHIP_HEIGHT, [6, 6, 6, 6])}
        <Fill><LinearGradient startX="0" startY="0" endX="0" endY="${CHIP_HEIGHT}"><GradientStop colorValue="FFFFFFFF" position="0"/><GradientStop colorValue="FFE9ECF0" position="1"/></LinearGradient></Fill>
      </Shape>`)}
    </Node>`)}
  ${shownWhen('Footer Presence', P.showFooter, true, line({
    name: 'Footer', x: INSET, y: 40, width: COLUMN_WIDTH - 2 * INSET, height: 30, reveal: REVEAL.footer,
    body: [paint(id(642), FONT_BOLD, 26, 0.5, '99FFFFFF'), run('Footer Value', id(642), FOOTER, P.footer)].join('\n    '),
  }))}
</Node>`;

const COLUMN_RADII: Radii = SQUARE;

const column = `<Node name="Tape Column" id="${COLUMN}" x="${COLUMN_X}" y="0">
  <Shape name="Column Reveal Mask" id="${COLUMN_MASK}" x="${COLUMN_CENTRE}" y="-4"><Rectangle width="${COLUMN_WIDTH + 2 * GAP + 4}" height="${CARD_HEIGHT + 8}" originX="0.5" originY="0"/></Shape>
  <Node name="Column Masked" x="0" y="0">
    <ClippingShape name="Column Reveal Clip" sourceId="${COLUMN_MASK}"/>
    <Shape name="Glass Specular Sweep" id="${SWEEP}" x="-300" y="${CARD_HEIGHT / 2}" rotation="0.3490659" opacity="0">
      <Rectangle width="120" height="1200"/>
      <Fill><LinearGradient startX="-60" startY="0" endX="60" endY="0"><GradientStop colorValue="00FFFFFF" position="0"/><GradientStop colorValue="20FFFFFF" position="0.5"/><GradientStop colorValue="00FFFFFF" position="1"/></LinearGradient></Fill>
      <ClippingShape name="Sweep Column Clip" sourceId="${COLUMN_SILHOUETTE}"/>
    </Shape>
    <Node name="Column Content" id="${COLUMN_CONTENT}" x="0" y="0">
    ${line({
      name: 'Title', x: INSET, y: 58, width: COLUMN_WIDTH - 2 * INSET, height: 40, reveal: REVEAL.title,
      body: [paint(id(600), FONT_BOLD, 34, 0.5, 'B3FFFFFF'), run('Title Value', id(600), TITLE, P.title)].join('\n    '),
    })}
    ${line({
      name: 'Weight', x: INSET, y: 168, width: COLUMN_WIDTH - 2 * INSET, height: 120, reveal: REVEAL.weight,
      body: [
        paint(id(601), FONT_BOLD, 116, 0.5, 'FFFFFFFF', TEXT_SHADOW),
        paint(id(602), FONT_BOLD, 56, 0.5, '99FFFFFF', TEXT_SHADOW),
        run('Weight Value', id(601), WEIGHT, P.weightClass),
        run('Weight Unit', id(602), ' LBS'),
      ].join('\n    '),
    })}
    ${ROWS.map(rowMarkup).join('\n  ')}
    ${strip}
    </Node>
    ${hairlines}
    ${labelBand}
    <Shape name="Foot Strip Band" x="0" y="${STRIP_Y}">${rectangle(COLUMN_WIDTH, STRIP_HEIGHT, SQUARE)}<Fill><SolidColor colorValue="0AFFFFFF"/></Fill></Shape>
    ${glaze('Column', COLUMN_WIDTH, CARD_HEIGHT, COLUMN_RADII, '59FFFFFF')}
    <Shape name="Column Backing" x="${-GAP / 2}" y="0">${rectangle(COLUMN_WIDTH + GAP, CARD_HEIGHT, SQUARE)}<Fill><SolidColor colorValue="EB08090C"/></Fill></Shape>
  </Node>
  <Shape name="Column Silhouette" id="${COLUMN_SILHOUETTE}" x="0" y="0">${rectangle(COLUMN_WIDTH, CARD_HEIGHT, COLUMN_RADII)}</Shape>
</Node>`;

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
const reveal = (rangeId: string, start: number, end: number): Track[] => [
  move(rangeId, MODIFY_FROM, 0, 1, start, end, EASE_OUT),
  move(rangeId, FALLOFF_FROM, 0.4, 1.4, start, end, EASE_OUT),
];
const revealed = (rangeId: string): Track[] => [hold(rangeId, MODIFY_FROM, 1), hold(rangeId, FALLOFF_FROM, 1.4)];

const SIDES: Side[] = ['away', 'home'];
// Type rises top to bottom after the column opens: the header, then the rows, each side a beat apart; the names
// follow the wrestlers into their panels.
const REVEALS: [string, number, number][] = [
  [REVEAL.title, 14, 34], [REVEAL.weight, 18, 40],
  ...ROWS.flatMap((_, index): [string, number, number][] => [
    [REVEAL.value('away', index), 24 + 3 * index, 46 + 3 * index],
    [REVEAL.label(index), 26 + 3 * index, 48 + 3 * index],
    [REVEAL.value('home', index), 24 + 3 * index, 46 + 3 * index],
  ]),
  [REVEAL.sponsorLabel, 44, 62], [REVEAL.footer, 44, 62],
  ...SIDES.flatMap((side): [string, number, number][] => [
    [REVEAL.firstName(side), 34, 54], [REVEAL.lastName(side), 38, 60], [REVEAL.detail(side), 42, 62],
  ]),
];
const GROUPS = [COLUMN, ...SIDES.map((side) => panelIds(side).panel)];

const intro: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  move(COLUMN_MASK, SCALE_X, 0, 1, 0, 26, EASE_WIPE),
  move(COLUMN_CONTENT, Y, 12, 0, 6, 40, EASE_OUT),
  ...SIDES.flatMap((side) => {
    const ids = panelIds(side);
    const outward = side === 'away' ? -1 : 1;
    return [
      move(ids.mask, SCALE_X, 0, 1, 12, 44, EASE_WIPE),
      move(ids.headshot, Y, HEADSHOT_Y + DRIFT, HEADSHOT_Y, 20, 62, EASE_OUT),
      move(ids.content, X, -outward * 24, 0, 22, 58, EASE_OUT),
      move(ids.crest, SCALE_X, 1.15, 1, 14, 64, EASE_OUT),
      move(ids.crest, SCALE_Y, 1.15, 1, 14, 64, EASE_OUT),
      move(ids.stripe, SCALE_X, 0, 1, 24, 50, EASE_OUT),
    ];
  }),
  ...REVEALS.flatMap(([rangeId, start, end]) => reveal(rangeId, start, end)),
  move(SWEEP, X, -300, COLUMN_WIDTH + 300, 48, INTRO_FRAMES, EASE_SWEEP),
  {
    objectId: SWEEP, propertyKey: OPACITY, keys: [
      { frame: 0, value: 0, linear: true }, { frame: 48, value: 0, linear: true }, { frame: 54, value: 0.65, linear: true },
      { frame: 80, value: 0.65, linear: true }, { frame: INTRO_FRAMES, value: 0, linear: true },
    ],
  },
];

const settledSides = SIDES.flatMap((side) => {
  const ids = panelIds(side);
  return [hold(ids.mask, SCALE_X, 1), hold(ids.headshot, Y, HEADSHOT_Y), hold(ids.content, X, 0), hold(ids.crest, SCALE_X, 1), hold(ids.crest, SCALE_Y, 1), hold(ids.stripe, SCALE_X, 1)];
});
const settledRanges = REVEALS.flatMap(([rangeId]) => revealed(rangeId));

const settled: Track[] = [
  ...GROUPS.map((group) => hold(group, OPACITY, 1)),
  hold(COLUMN_MASK, SCALE_X, 1), hold(COLUMN_CONTENT, Y, 0),
  ...settledSides,
  ...settledRanges,
  hold(SWEEP, X, COLUMN_WIDTH + 300), hold(SWEEP, OPACITY, 0),
];

const outro: Track[] = [
  // The panels fold into the column and the column closes on its centre, two frames early, with a fade under it
  // so the last frame is empty.
  ...GROUPS.map((group): Track => ({ objectId: group, propertyKey: OPACITY, keys: [{ frame: 0, value: 1, linear: true }, { frame: 10, value: 1, linear: true }, { frame: OUTRO_FRAMES - 2, value: 0 }] })),
  ...SIDES.flatMap((side) => {
    const ids = panelIds(side);
    return [move(ids.mask, SCALE_X, 1, 0, 0, 16, EASE_IN), hold(ids.headshot, Y, HEADSHOT_Y), hold(ids.content, X, 0), hold(ids.crest, SCALE_X, 1), hold(ids.crest, SCALE_Y, 1), hold(ids.stripe, SCALE_X, 1)];
  }),
  move(COLUMN_MASK, SCALE_X, 1, 0, 6, OUTRO_FRAMES - 2, EASE_IN),
  hold(COLUMN_CONTENT, Y, 0),
  ...settledRanges,
  hold(SWEEP, X, COLUMN_WIDTH + 300), hold(SWEEP, OPACITY, 0),
];

const hidden: Track[] = [...GROUPS.map((group) => hold(group, OPACITY, 0)), hold(SWEEP, OPACITY, 0)];

const animation = (name: string, local: number, duration: number, loop: 'oneShot' | 'loop', tracks: Track[]) =>
  `<LinearAnimation name="${name}" id="${id(local)}" fps="60" duration="${duration}" loopValue="${loop}">\n${tracks.map(renderTrack).join('\n')}\n</LinearAnimation>`;

// --- state machine --------------------------------------------------------------------

const onAir = (value: 'equal' | 'notEqual') =>
  `<TransitionViewModelCondition opValue="${value}"><TransitionPropertyViewModelComparator><BindablePropertyBoolean>${bound(P.isPlaying, 634)}</BindablePropertyBoolean></TransitionPropertyViewModelComparator><TransitionValueBooleanComparator value="true"/></TransitionViewModelCondition>`;

const ID = { hold: 30, intro: 31, outro: 32, hidden: 33 } as const;
const STATE = { hold: 40, intro: 41, outro: 42, hidden: 43 } as const;

const stateMachine = `<StateMachine name="Tale of the Tape" id="${id(7)}">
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

const sideDefaults = (side: Side) => {
  const data = side === 'away' ? AWAY : HOME;
  const ids = panelIds(side);
  return {
    properties: [
      ...SIDE_FIELDS.map((field) => `<ViewModelPropertyString name="${sideName(side, field)}" id="${id(sideProperty(side, field))}" componentProps="1"/>`),
      `<ViewModelPropertyAssetImage name="${sideName(side, 'headshot')}" id="${id(sideProperty(side, 'headshot'))}" componentProps="1"/>`,
      `<ViewModelPropertyAssetImage name="${sideName(side, 'logo')}" id="${id(sideProperty(side, 'logo'))}" componentProps="1"/>`,
      `<ViewModelPropertyColor name="${sideName(side, 'primaryColor')}" id="${id(sideProperty(side, 'primaryColor'))}" componentProps="1"/>`,
      `<ViewModelPropertyColor name="${sideName(side, 'secondaryColor')}" id="${id(sideProperty(side, 'secondaryColor'))}" componentProps="1"/>`,
    ],
    defaults: [
      ...SIDE_FIELDS.map((field) => `<ViewModelInstanceString viewModelPropertyId="${id(sideProperty(side, field))}" propertyValue="${data[field]}"/>`),
      `<ViewModelInstanceAssetImage viewModelPropertyId="${id(sideProperty(side, 'headshot'))}" propertyValue="${ids.headshotAsset}"/>`,
      `<ViewModelInstanceAssetImage viewModelPropertyId="${id(sideProperty(side, 'logo'))}" propertyValue="${ids.logoAsset}"/>`,
      `<ViewModelInstanceColor viewModelPropertyId="${id(sideProperty(side, 'primaryColor'))}" propertyValue="${data.primary}"/>`,
      `<ViewModelInstanceColor viewModelPropertyId="${id(sideProperty(side, 'secondaryColor'))}" propertyValue="${data.secondary}"/>`,
    ],
  };
};

const viewModelProperties = [
  `<ViewModelPropertyBoolean name="isPlaying" id="${id(P.isPlaying)}" componentProps="1"/>`,
  ...(['title', 'weightClass', 'footer'] as const).map((name) => `<ViewModelPropertyString name="${name}" id="${id(P[name])}" componentProps="1"/>`),
  ...(['showSponsor', 'sponsorChip', 'showFooter'] as const).map((name) => `<ViewModelPropertyBoolean name="${name}" id="${id(P[name])}" componentProps="1"/>`),
  `<ViewModelPropertyAssetImage name="sponsorLogo" id="${id(P.sponsorLogo)}" componentProps="1"/>`,
  ...SIDES.flatMap((side) => sideDefaults(side).properties),
];

const viewModelDefaults = [
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.isPlaying)}" propertyValue="false"/>`,
  `<ViewModelInstanceString viewModelPropertyId="${id(P.title)}" propertyValue="${TITLE}"/>`,
  `<ViewModelInstanceString viewModelPropertyId="${id(P.weightClass)}" propertyValue="${WEIGHT}"/>`,
  `<ViewModelInstanceString viewModelPropertyId="${id(P.footer)}" propertyValue="${FOOTER}"/>`,
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.showSponsor)}" propertyValue="false"/>`,
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.sponsorChip)}" propertyValue="false"/>`,
  `<ViewModelInstanceBoolean viewModelPropertyId="${id(P.showFooter)}" propertyValue="true"/>`,
  `<ViewModelInstanceAssetImage viewModelPropertyId="${id(P.sponsorLogo)}" propertyValue="${SPONSOR_ASSET}"/>`,
  ...SIDES.flatMap((side) => sideDefaults(side).defaults),
];

// --- document -------------------------------------------------------------------------

const document = `<Rive version="1" kind="fragment">
<!-- Generated by generate_tale_of_the_tape.ts; edit that file, not this one.
     Wrestling tale of the tape v2: a ${CARD_WIDTH} x ${CARD_HEIGHT} card at (${CARD_X}, ${CARD_Y}). Team panels at either
     end carry the crest, the headshot and the name; the dark glass column between them carries the title, the
     weight and six comparison rows over a strip for the sponsor or the dual. Sibling draw order is front to back;
     within one shape the last paint declared is on top. -->
<Artboard name="Wrestling Tale of the Tape v2" id="${id(2)}" x="0" y="${ARTBOARD_Y}" width="1920" height="1080" viewModelId="${id(1000)}" viewModelInstanceId="${id(1001)}" defaultStateMachineId="${id(7)}" styleId="${id(5)}">
<LayoutComponentStyle name="Tale of the Tape v2 Style" id="${id(5)}"/>
<Fill><SolidColor colorValue="00000000"/></Fill>

<Node name="Card" id="${ROOT}" x="${CARD_X}" y="${CARD_Y}">
${column}

${teamPanel('away')}

${teamPanel('home')}
</Node>

<!-- Intro: the column opens from its centre, the panels unfold outward from it, the wrestlers rise and the rows
     fill top to bottom, then one sheen crosses the glass; ${INTRO_FRAMES / 60} s. Hold and Outro restore every
     animated property for repeat takes. -->
${animation('Intro', ID.intro, INTRO_FRAMES, 'oneShot', intro)}

${animation('Hold', ID.hold, 1, 'loop', settled)}

${animation('Outro', ID.outro, OUTRO_FRAMES, 'oneShot', outro)}

${animation('Hidden', ID.hidden, 1, 'oneShot', hidden)}

${stateMachine}
</Artboard>

<FontAsset name="Tale of the Tape v2 Zuume Bold" id="${FONT_BOLD}" file="assets/fonts/Zuume-Bold.ttf"/>
<FontAsset name="Tale of the Tape v2 Zuume Regular" id="${FONT_REGULAR}" file="assets/fonts/Zuume-Regular.ttf"/>
<ImageAsset name="Tale of the Tape v2 Away Headshot Placeholder" id="${panelIds('away').headshotAsset}" file="assets/images/headshots/placeholder.png"/>
<ImageAsset name="Tale of the Tape v2 Home Headshot Placeholder" id="${panelIds('home').headshotAsset}" file="assets/images/headshots/placeholder.png"/>
<ImageAsset name="Tale of the Tape v2 Lehigh" id="${panelIds('away').logoAsset}" file="${AWAY.logoFile}"/>
<ImageAsset name="Tale of the Tape v2 Drexel" id="${panelIds('home').logoAsset}" file="${HOME.logoFile}"/>
<ImageAsset name="Tale of the Tape v2 Sponsor" id="${SPONSOR_ASSET}" file="assets/images/sponsors/belfor_trimmed.png"/>
<DataConverterToNumber name="Shown" id="${TO_NUMBER}"/>

<ViewModel name="WrestlingTaleOfTheTapeV2" id="${id(1000)}" defaultInstanceId="${id(1001)}">
${viewModelProperties.join('\n')}
<ViewModelInstance name="Default" id="${id(1001)}" exports="true">
${viewModelDefaults.join('\n')}
</ViewModelInstance>
</ViewModel>
</Rive>
`;

const file = join(import.meta.dir, 'tale_of_the_tape.rml');
await Bun.write(file, document);
console.log(`wrote ${file}`);
