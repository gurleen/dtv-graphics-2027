/**
 * What every Scorebug Slider shares: the slab and how it opens. A slider is the scorebug made
 * longer, not a panel beside it.
 *
 * The scorebug's right edge is pulled out like a drawer. An edge of light ignites there, one half
 * per row, and runs out to the right with a band of the team's primary colour behind it. The
 * band's trailing edge uncovers the glass and what is on it, and the light goes out at the far
 * end. The Outro pushes the drawer back in.
 *
 * Coordinates are the slab's own: x 0 is the scorebug's right edge and y 0 its top. The rows are
 * the scorebug's rows: `upper` beside the away team and `lower` beside the home team. A slider
 * about one team gives both rows that team's colours.
 *
 * Two limits of the air runtime (Canvas 2D) shape what is drawn here. It does not blur, so there
 * is no Feather. And a scene with no script needs no signature to load, so nothing here runs Luau.
 */

import { type Attributes, type Child, EASE, type Ease, type Element, from, h, type Moving, moving, type Property, type Scene, type Stepped, through, to } from './rml';
import { BUG_WIDTH, JOINT_X } from './slider_fit';

// --- geometry -------------------------------------------------------------------------

/** The scorebug's top edge. Widths are in slider_fit.ts. */
const TOP_Y = 890;
export const HEIGHT = 132;
/** The scorebug's rows: 64 high, 4 apart. */
export const ROW = 64;
export const LOWER_Y = 68;
type Side = 'upper' | 'lower';
const CORNER = 12;

// --- timing, in frames at 60 fps -------------------------------------------------------

export const INTRO = 84;
export const OUTRO = 30;

/** The edge leaves, and how long its run takes. The lower row follows the upper. */
export const PULL = 8;
export const RUN = 30;
export const ROW_LAG = 3;
/** The band's trailing edge follows its leading one. */
export const TRAIL = 6;
export const TRAIL_RUN = 32;

/** On a slab with a title the bands stay closed this much longer. Add it to `uncovered` and to INTRO. */
export const TITLE_HOLD = 26;

/** In the Outro the bands flood back over what they uncovered, by FLOOD, and then the edges return. */
const FLOOD = 17;
const CLOSE = 8;
const CLOSED = 25;

const bezier = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
/** How far along an eased move is, `at` from 0 to 1 of its time. */
const eased = ([x1, y1, x2, y2]: Ease, at: number) => {
  let [low, high] = [0, 1];
  for (let step = 0; step < 40; step++) {
    const middle = (low + high) / 2;
    if (bezier(x1, x2, middle) < at) low = middle;
    else high = middle;
  }
  return bezier(y1, y2, low);
};

const LAG = { upper: 0, lower: ROW_LAG } as const;

/** The frame the trailing edge uncovers `x` on a slab `width` wide: when what stands there may start to move. */
export const uncovered = (x: number, width: number, row: Side = 'lower') => {
  const start = PULL + TRAIL + LAG[row];
  for (let frame = 0; frame <= TRAIL_RUN; frame++) {
    if (eased(EASE.split, frame / TRAIL_RUN) * width >= x) return start + frame;
  }
  return start + TRAIL_RUN;
};

// --- elements ---------------------------------------------------------------------------

export const node = (name: string, attributes: Attributes, ...children: Child[]) => h('Node', { name, ...attributes }, ...children);

export const clip = (scene: Scene, mask: string) => h('ClippingShape', { name: `${mask} Clip`, sourceId: scene.ref(mask) });

type Corners = { readonly tl?: number; readonly tr?: number; readonly br?: number; readonly bl?: number };
const corners = ({ tl = 0, tr = 0, br = 0, bl = 0 }: Corners) =>
  tl || tr || br || bl ? { linkCornerRadius: false, cornerRadiusTL: tl, cornerRadiusTR: tr, cornerRadiusBL: bl, cornerRadiusBR: br } : {};

type Size = number | Property<'number'> | Moving;
interface Rect extends Attributes {
  readonly width: Size;
  readonly height: Size;
}

/** A painted rectangle with its origin at the top left, or at `originX` and `originY`. The last paint is on top. */
export const rect = (name: string, { width, height, originX = 0, originY = 0, ...placed }: Rect, paints: Child, round: Corners = {}) =>
  h('Shape', { name, ...placed }, h('Rectangle', { name: `${name} Path`, width, height, originX, originY, ...corners(round) }), paints);

type Color = string | Property<'color'>;
export const solid = (colorValue: Color) => h('Fill', {}, h('SolidColor', { colorValue }));

interface Rule {
  readonly x?: number;
  /** The y it grows from, up and down. */
  readonly middle?: number;
  readonly height?: number;
  readonly color?: string;
  readonly start: number;
}
/** A hairline between columns. */
export const rule = (name: string, { x, middle = HEIGHT / 2, height = HEIGHT - 16, color = '24FFFFFF', start }: Rule) =>
  rect(name, { x, y: middle, width: 1, height, originY: 0.5, scaleY: moving(1, { enter: from(0, start, start + 24) }) }, solid(color));

type Stop = readonly [position: number, color: Color];
const stopsOf = (stops: readonly Stop[]) => stops.map(([position, colorValue]) => h('GradientStop', { colorValue, position }));
const gradient = (line: readonly [number, number, number, number], stops: readonly Stop[]) =>
  h('LinearGradient', { startX: line[0], startY: line[1], endX: line[2], endY: line[3] }, stopsOf(stops));
/** A fill that runs from (x1, y1) to (x2, y2) in the shape's own units. */
export const ramp = (line: readonly [number, number, number, number], ...stops: Stop[]) => h('Fill', {}, gradient(line, stops));

/** The shading the scorebug's panels carry: darker to the foot, a hairline lit from above. */
export const glazePaint = (height: number, foot: string, rim: string) => [
  ramp([0, 0, 0, height], [0, '00000000'], [1, foot]),
  h('Stroke', { thickness: 1 }, gradient([0, 0, 0, height], [[0, rim], [0.6, '0FFFFFFF']])),
];

/** A panel of team-coloured glass, as the scorebug's rows are painted. Content goes before it. */
export const tint = (name: string, color: Property<'color'>, area: { x?: number; y?: number; width: number; height: number }, round: Corners = {}) => [
  rect(`${name} Glaze`, area, glazePaint(area.height, '4D000000', '73FFFFFF'), round),
  rect(`${name} Tint`, { ...area, opacity: 0.78 }, solid(color), round),
  rect(`${name} Underlay`, area, solid('59000000'), round),
];

/** Team logos are 1024 square and carry their own margin, so one a little taller than its cell fills it. */
const LOGO = 1024;
const LOGO_FILL = 1.125;

interface LogoCell {
  readonly logo: Property<'image'>;
  readonly color: Property<'color'>;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
  /** The frame the logo starts to settle. */
  readonly start: number;
  /** The image's height in cells: more for a short, wide cell. */
  readonly fill?: number;
}
/** A team's logo on its colour. The soft dark disc behind it keeps a logo readable on its own colour. */
export const logoCell = (scene: Scene, name: string, { logo, color, y = 0, width, height, start, fill = LOGO_FILL }: LogoCell) => {
  const scale = (height * fill) / LOGO;
  const settle = moving(scale, { enter: from(scale * 1.4, start, start + 34) });
  const shade = height * 1.7;
  return node(
    `${name} Cell`,
    { y },
    node(
      `${name} Cell Content`,
      {},
      clip(scene, `${name} Cell Window`),
      h('Image', { name, x: width / 2, y: height / 2, assetId: logo, scaleX: settle, scaleY: settle }),
      h(
        'Shape',
        { name: `${name} Shade`, x: width / 2, y: height / 2, scaleY: 0.7 },
        h('Ellipse', { width: shade, height: shade }),
        h('Fill', {}, h('RadialGradient', { startX: 0, startY: 0, endX: shade / 2, endY: 0 }, stopsOf([[0, '73000000'], [0.45, '2E000000'], [1, '00000000']]))),
      ),
      rect(`${name} Cell Window`, { width, height }, null),
    ),
    tint(`${name} Cell`, color, { width, height }),
  );
};

export interface Style {
  readonly size: number;
  readonly regular?: boolean;
  readonly color?: string | Property<'color'>;
  readonly spacing?: number;
}
/** Text alphas, from DESIGN_SYSTEM.md. */
export const WHITE = { full: 'FFFFFFFF', first: 'D9FFFFFF', label: 'B3FFFFFF', faint: '99FFFFFF' } as const;

export type Run = readonly [text: string | Property<'string'>, style: Style];

interface TextOptions {
  readonly x?: number;
  /** The baseline. */
  readonly y?: number;
  /** With a width, text is aligned in it and a longer line shrinks to fit. */
  readonly width?: number;
  readonly align?: 'left' | 'center' | 'right';
  /** Frames over which the letters rise in, first to last. */
  readonly rise?: readonly [start: number, end: number];
  /** Extra children: a LayoutParticipant, for text in a box. */
  readonly participant?: Element;
}

/** One line of text made of runs, each in its own style. */
export const line = (scene: Scene, name: string, { x, y, width, align, rise, participant }: TextOptions, ...runs: Run[]) => {
  const styles = [...new Map(runs.map(([, style]) => [JSON.stringify(style), style])).values()];
  const styleName = (style: Style) => `${name} Style ${styles.findIndex((each) => JSON.stringify(each) === JSON.stringify(style)) + 1}`;
  // fitFontSize fits the height too, so the box needs room for the font's full line.
  const height = Math.ceil(Math.max(...styles.map((style) => style.size)) * 1.3);
  const placed = participant
    ? { overflowValue: 'fit' }
    : { x, y, originValue: 'baseline', ...(width ? { width, height, sizingValue: 'fixed', alignValue: align, overflowValue: 'fitFontSize' } : { sizingValue: 'autoWidth' }) };
  return h(
    'Text',
    { name, wrapValue: 'noWrap', ...placed },
    participant,
    styles.map((style) =>
      h(
        'TextStylePaint',
        { name: styleName(style), fontAssetId: style.regular ? scene.font.regular : scene.font.bold, fontSize: style.size, letterSpacing: style.spacing ?? 0.5 },
        solid(style.color ?? WHITE.full),
      ),
    ),
    runs.map(([text, style], index) => h('TextValueRun', { name: `${name} Run ${index + 1}`, styleId: scene.ref(styleName(style)), text })),
    rise &&
      h(
        'TextModifierGroup',
        { name: `${name} Rise`, modifyOpacity: true, modifyTranslation: true, invertOpacity: true, opacity: 0, y: 16 },
        h('TextModifierRange', {
          name: `${name} Reveal`,
          unitsValue: 1,
          modifyFrom: moving(1, { enter: from(-0.4, ...rise) }),
          modifyTo: 2,
          falloffFrom: moving(1.4, { enter: from(0, ...rise) }),
          falloffTo: 2,
        }),
      ),
  );
};

// --- comparisons ----------------------------------------------------------------------------

type Text = Property<'string'>;
interface Contender {
  readonly value: Text;
  readonly detail: Text;
  readonly leads: Property<'boolean'>;
  /** The figure's: a leader's takes its team's secondary. */
  readonly color: Property<'color'>;
}
/** One thing both teams have a figure for. */
export interface Comparison {
  readonly label: Text;
  readonly away: Contender;
  readonly home: Contender;
}

/** A leading figure's colour in the test data. Saint Joseph's near-black secondary would not read on its red, so its figures stay white. */
export const figurePreview = (side: 'away' | 'home', leads: boolean) => (leads && side === 'home' ? 'FFFFC600' : WHITE.full);

/** The properties of one comparison, `stat1Label` to `stat1HomeLeads`, and what they show by default. */
export const comparison = (
  scene: Scene,
  name: string,
  shows: { readonly label: string; readonly away: readonly [value: string, detail?: string]; readonly home: readonly [value: string, detail?: string]; readonly lead?: 'away' | 'home' },
): Comparison => {
  const contender = (side: 'away' | 'home'): Contender => {
    const prefix = `${name}${side === 'away' ? 'Away' : 'Home'}`;
    const [value, detail = ''] = shows[side];
    return { value: scene.string(`${prefix}Value`, value), detail: scene.string(`${prefix}Detail`, detail), leads: scene.boolean(`${prefix}Leads`, shows.lead === side), color: scene.color(`${prefix}Color`, figurePreview(side, shows.lead === side)) };
  };
  return { label: scene.string(`${name}Label`, shows.label), away: contender('away'), home: contender('home') };
};

const RAIL_HEIGHT = 32;
const RAIL_Y = (HEIGHT - RAIL_HEIGHT) / 2;

interface Versus {
  readonly x: number;
  readonly width: number;
  /** The frame each row may start to move. */
  readonly start: Readonly<Record<Side, number>>;
  readonly colors: Readonly<Record<'away' | 'home', Property<'color'>>>;
}
/**
 * A comparison as a column: the away figure over the label, the home figure under it. The figures
 * roll out from behind the label, and then the leader's cell fills with the team's colour.
 */
export const versus = (scene: Scene, name: string, { label, ...figures }: Comparison, { x, width, start, colors }: Versus) => {
  const cell = (side: 'away' | 'home') => {
    const away = side === 'away';
    const title = `${name} ${away ? 'Away' : 'Home'}`;
    const opens = start[away ? 'upper' : 'lower'];
    const { value, detail, leads, color } = figures[side];
    return node(
      title,
      { y: away ? 0 : RAIL_Y + RAIL_HEIGHT },
      clip(scene, `${title} Window`),
      node(
        `${title} Roll`,
        { y: moving(0, { enter: from(away ? RAIL_Y : -RAIL_Y, opens, opens + 26) }) },
        line(scene, `${title} Figure`, { y: 40, width, align: 'center' }, [value, { size: 44, color }], ['  ', { size: 22 }], [detail, { size: 28, regular: true, color: WHITE.first }]),
      ),
      node(
        `${title} Lead`,
        { y: away ? RAIL_Y : 0, opacity: leads },
        node(
          `${title} Lead Fill`,
          { scaleY: moving(1, { enter: from(0, opens + 16, opens + 38) }) },
          node(`${title} Lead Place`, { y: away ? -RAIL_Y : 0 }, tint(`${title} Lead`, colors[side], { width, height: RAIL_Y })),
        ),
      ),
      rect(`${title} Window`, { width, height: RAIL_Y }, null),
    );
  };
  const at = start.lower;
  return node(
    name,
    { x },
    rule(`${name} Rule`, { start: at }),
    line(scene, `${name} Label`, { y: RAIL_Y + 24, width, align: 'center', rise: [at, at + 26] }, [label, { size: 23, color: WHITE.label }]),
    cell('away'),
    cell('home'),
    rect(`${name} Rail`, { y: RAIL_Y, width, height: RAIL_HEIGHT }, solid('14FFFFFF')),
  );
};

// --- boxes --------------------------------------------------------------------------------

type Length = number | `${number}%` | { readonly percent: Moving };
const lengths = (prefix: string, values: Readonly<Record<string, Length | undefined>>) =>
  Object.fromEntries(
    Object.entries(values).flatMap(([side, value]) => {
      if (value === undefined) return [];
      const property = `${prefix}${side[0]!.toUpperCase()}${side.slice(1)}`;
      if (typeof value === 'number') return [[property, value], [`${property}UnitsValue`, 'points']];
      return [[property, typeof value === 'string' ? Number(value.slice(0, -1)) : value.percent], [`${property}UnitsValue`, 'percent']];
    }),
  );

interface Box {
  readonly width?: Size | { readonly percent: Moving | number };
  readonly height?: number | { readonly percent: number };
  /** Pins the box to its parent's edges, out of the flow. */
  readonly pin?: { readonly left?: Length; readonly right?: Length; readonly top?: Length; readonly bottom?: Length };
  readonly pad?: { readonly left?: number; readonly right?: number };
  readonly round?: Corners;
  readonly scaleY?: Moving;
  readonly opacity?: number | Moving | Property<'boolean'>;
  readonly style?: Attributes;
}

/** A layout box and the style that shapes it. Its own paint ignores clips, so it is for what must show outside the glass. */
export const box = (scene: Scene, name: string, { width = 0, height = 0, pin, pad, round, scaleY, opacity, style }: Box, ...children: Child[]) => {
  const wide = typeof width === 'object' && 'percent' in width;
  const tall = typeof height === 'object';
  /** Pinned to both sides, the box is as wide as the space between them. */
  const stretched = pin?.left !== undefined && pin.right !== undefined;
  return h(
    'LayoutComponent',
    { name, clip: false, width: wide ? width.percent : width, height: tall ? height.percent : height, opacity, scaleY, styleId: scene.ref(`${name} Style`) },
    h('LayoutComponentStyle', {
      name: `${name} Style`,
      ...(pin && { positionTypeValue: 'absolute', ...lengths('position', pin) }),
      ...(pad && lengths('padding', pad)),
      ...((wide || stretched) && { widthUnitsValue: wide ? 'percent' : 'auto' }),
      ...(tall && { heightUnitsValue: 'percent' }),
      ...(round && { linkCornerRadius: false, ...corners(round) }),
      ...style,
    }),
    ...children,
  );
};

/** A shape that fills the box it is in: for a clip, or for paint a clip has to reach. */
export const filled = (name: string, attributes: { readonly opacity?: number } = {}, ...paints: Child[]) =>
  h(
    'Shape',
    { name, ...attributes },
    h('LayoutParticipant', { layoutWidthScaleType: 'fill', layoutHeightScaleType: 'fill' }),
    h('Rectangle', { name: `${name} Path`, width: 100, height: HEIGHT, originX: 0, originY: 0 }),
    ...paints,
  );

interface Bust {
  readonly headshot: Property<'image'>;
  readonly x?: number;
  readonly width: number;
  /** How far the head stands above the slab. */
  readonly above: number;
  /** Where the shoulders end: the slab's foot, or the top of a strip. */
  readonly foot?: number;
  /** The frame it starts to rise. */
  readonly start: number;
  /** The frame of the Outro it starts to drop: a little before the band gets there, so the head ducks behind it. */
  readonly exit: number;
  /** On a scene with steps: how far below its place the head stands, and moves, as the team changes. */
  readonly swap?: Stepped;
}
/** A headshot that breaks out above the slab, for `front`. It rises from behind its foot and drops back there. */
export const bust = (scene: Scene, name: string, { headshot, x = 0, width, above, foot = HEIGHT, start, exit, swap }: Bust) => {
  /** A headshot's 3:4, or the whole opening where that is taller, so the shoulders always reach the foot. */
  const height = Math.max((width * 4) / 3, above + foot);
  const shade = Math.round((above + foot) * 0.28);
  // Built where it stands, after the clips, so the ids it takes keep their order.
  const rise = () =>
    node(
      `${name} Rise`,
      { y: moving(0, { enter: from(height, start, start + 38), exit: to(height, exit, exit + 12) }) },
      node(
        `${name} Place`,
        { y: -above },
        box(scene, `${name} Frame`, { width, height, pin: { left: 0, top: 0 } }, h('Image', { name: `${name} Headshot`, fit: 'cover', alignmentX: 0, alignmentY: -1, assetId: headshot })),
      ),
    );
  return node(
    name,
    { x },
    // Both clips are here because Rive draws one photo only when the second clip is on a parent of them all.
    clip(scene, `${name} Window`),
    clip(scene, 'Front Window'),
    rect(`${name} Foot`, { y: foot - shade, width, height: shade, opacity: moving(1, { enter: from(0, start + 8, start + 30), exit: to(0, 0, 8) }) }, ramp([0, 0, 0, shade], [0, '00000000'], [1, '80000000'])),
    swap ? node(`${name} Swap`, { y: swap }, rise()) : rise(),
    rect(`${name} Window`, { y: -above, width, height: above + foot }, null),
  );
};

// --- the slab -------------------------------------------------------------------------------

/** The room above the slab for what stands in front of it. */
const FRONT_ROOM = 120;
const BAND_LIGHT = 260;
/** The light on a band's leading edge. */
const EDGE = 4;
const TITLE_X = 34;
const SHEEN = 120;
/** How far the sheen's slanted footprint reaches to each side of its centre. */
export const SHEEN_REACH = 90;
const SHEEN_FROM = 46;

export const sheenBar = (name: string) =>
  rect(`${name} Bar`, { width: SHEEN, height: HEIGHT * 2, originX: 0.5, originY: 0.5, rotation: 0.3490659 }, ramp([-SHEEN / 2, 0, SHEEN / 2, 0], [0, '00FFFFFF'], [0.5, '2EFFFFFF'], [1, '00FFFFFF']));

/** Glass that squares off the scorebug's rounded right corners, so the two blocks meet edge to edge. */
const squaredCorner = (name: string, y: number, vertices: readonly Element[], shade: string) =>
  h('Shape', { name, x: -CORNER, y }, h('PointsPath', { isClosed: true }, ...vertices), solid('D10E1116'), solid(shade));
const curve = (x: number, y: number, inRotation: number, inDistance: number, outRotation: number, outDistance: number) =>
  h('CubicDetachedVertex', { x, y, inRotation, inDistance, outRotation, outDistance });
const point = (x: number, y: number) => h('StraightVertex', { x, y });
/** The handle that makes a cubic a quarter circle. */
const HANDLE = CORNER * 0.5523;

export interface Row {
  readonly primary: Color;
}

interface Slab {
  /** A fixed width, a width the bind sends, or the width of what is in it. */
  readonly width: number | Property<'number'> | 'hug';
  readonly rows: Readonly<Record<Side, Row>>;
  /** The slider's name in two parts, one on each band: `ON THE`, `FLOOR`. It clears with the bands. A part may be drawn instead, from x 0 in the slab's rows: a sponsor. */
  readonly title?: Readonly<Record<Side, string | Element>>;
  /** Drawn on the glass and clipped to it. */
  readonly content: Child;
  /** A headshot that stands above the top edge. The bands pass in front of it, so the head ducks behind the slab. */
  readonly front?: Child;
}

/** The scene's root: the slab, what is on it, and the light that ties it to the scorebug. */
export function slab(scene: Scene, { width, rows, title, content, front }: Slab): Element {
  const hug = width === 'hug';
  const hold = title ? TITLE_HOLD : 0;
  /** How far across the slab a band's trailing edge is. */
  const trailingEdge = (side: Side) => {
    const clear = PULL + LAG[side] + TRAIL + hold;
    return { percent: moving(100, { enter: from(0, clear, clear + TRAIL_RUN, EASE.split), exit: to(0, LAG[side], FLOOD, EASE.split) }) };
  };
  /** The space between a row's leading edge and the trailing edge that follows it, where the team's colour runs. */
  const behindEdge = (side: Side) => {
    const start = PULL + LAG[side];
    return { left: trailingEdge(side), right: { percent: moving(0, { enter: from(100, start, start + RUN, EASE.split), exit: to(100, CLOSE, CLOSED) }) } };
  };
  /** One row's edge of light, at the end of a run as wide as the slab has opened, and the band behind it. */
  const drawer = (side: Side) => {
    const row = side === 'upper' ? 'Upper' : 'Lower';
    const top = side === 'upper' ? 0 : LOWER_Y;
    const start = PULL + LAG[side];
    const round: Corners = side === 'upper' ? { tr: CORNER, br: 3 } : { tr: 3, br: CORNER };
    const cleared = start + TRAIL + hold + TRAIL_RUN;
    return [
      title &&
        node(
          `${row} Word Window`,
          {},
          clip(scene, `${row} Band Window`),
          node(
            `${row} Word`,
            { x: moving(TITLE_X, { enter: from(TITLE_X - 70, start + 4, start + 46) }), opacity: moving(0, { enter: through([0, 1], [cleared, 0]) }) },
            typeof title[side] === 'string' ? line(scene, `${row} Word Text`, { y: top + 51 }, [title[side], { size: 58 }]) : title[side],
          ),
        ),
      box(
        scene,
        `${row} Run`,
        { width: { percent: moving(100, { enter: from(0, start, start + RUN, EASE.split), exit: to(0, CLOSE, CLOSED) }) }, height: ROW, pin: { left: 0, top } },
        box(
          scene,
          `${row} Edge`,
          {
            width: EDGE,
            height: ROW,
            pin: { right: 0, top: 0 },
            round,
            scaleY: moving(1, { enter: from(0, side === 'upper' ? 0 : 2, PULL + 4), exit: to(0, CLOSED - 2, OUTRO - 1) }),
            opacity: moving(0, { enter: through([0, 1], [start + RUN - 4, 1, EASE.out], [start + RUN + 12, 0]), exit: through([0, 0, 'linear'], [CLOSE, 1]) }),
          },
          h('ComponentOrigin', { originX: 0.5, originY: side === 'upper' ? 1 : 0 }),
          solid('F2FFFFFF'),
        ),
      ),
      box(
        scene,
        `${row} Band`,
        { height: ROW, pin: { top, ...behindEdge(side) }, round },
        box(
          scene,
          `${row} Band Light`,
          { width: { percent: 100 }, height: ROW, pin: { right: 0, top: 0 }, round, style: { maxWidth: BAND_LIGHT, maxWidthUnitsValue: 'points' } },
          ramp([0, 0, BAND_LIGHT, 0], [0, '00FFFFFF'], [1, '4DFFFFFF']),
        ),
        title && filled(`${row} Band Window`),
        solid(rows[side].primary),
        ramp([0, 0, 0, ROW], [0, '1AFFFFFF'], [0.5, '00FFFFFF'], [1, '33000000']),
      ),
    ];
  };

  /** Part of the clip on `front`. */
  const opening = (name: string, top: number, height: number, width: ReturnType<typeof trailingEdge> | { percent: number }) =>
    box(scene, name, { width, height, pin: { left: 0, top } }, filled(`${name} Shape`));

  const [sheenFrom, end] = [SHEEN_FROM + hold, INTRO + hold];
  const speed = (BUG_WIDTH + 2 * SHEEN_REACH + (typeof width === 'number' ? width : 900)) / (end - sheenFrom);
  const onSlab = sheenFrom + (BUG_WIDTH + SHEEN_REACH) / speed;
  const offSlab = end - SHEEN_REACH / speed;
  const frame = Math.round;

  return node(
    'Slider',
    { x: JOINT_X, y: TOP_Y, opacity: moving(1, { exit: through([0, 1], [OUTRO, 0]), hidden: 0 }) },
    front,
    node(
      'Slab',
      {},
      clip(scene, 'Glass Mask'),
      box(
        scene,
        'Panel',
        {
          width: hug ? 0 : width,
          height: HEIGHT,
          pin: { left: 0, top: 0 },
          style: { flexDirectionValue: 'row', ...(hug && { layoutWidthScaleType: 'hug' }) },
        },
        drawer('upper'),
        drawer('lower'),
        // The seam between the bands is glass too: neither the court nor the labels show through it.
        box(scene, 'Band Seam', { height: LOWER_Y - ROW, pin: { top: ROW, ...behindEdge('lower') } }, solid('FF0E1116')),
        box(
          scene,
          'Sheen Run',
          { width: { percent: moving(100, { enter: from(0, frame(onSlab), frame(offSlab), 'linear') }) }, height: HEIGHT, pin: { left: 0, top: 0 } },
          box(
            scene,
            'Sheen Anchor',
            { width: 0, height: HEIGHT, pin: { right: 0, top: 0 } },
            node(
              'Sheen',
              {
                y: HEIGHT / 2,
                x: moving(SHEEN_REACH, { enter: through([0, -SHEEN_REACH], [Math.min(frame(onSlab - SHEEN_REACH / speed), frame(onSlab) - 2), -SHEEN_REACH, 'linear'], [frame(onSlab), 0], [frame(offSlab), 0, 'linear'], [end, SHEEN_REACH]) }),
                opacity: moving(0, { enter: through([0, 1], [end, 0]) }),
              },
              sheenBar('Sheen'),
            ),
          ),
        ),
        front &&
          box(
            scene,
            'Front Window',
            { height: HEIGHT, pin: { left: 0, right: 0, top: 0 } },
            opening('Front Above', -FRONT_ROOM, FRONT_ROOM, { percent: 100 }),
            opening('Front Upper', 0, ROW, trailingEdge('upper')),
            opening('Front Lower', ROW, HEIGHT - ROW, trailingEdge('lower')),
          ),
        // A shape or text right inside a box is stretched to fill it; inside a node it keeps its size.
        hug ? content : node('Content', {}, content),
        box(
          scene,
          'Glass',
          {
            width: { percent: moving(100, { enter: from(0, PULL + ROW_LAG, PULL + ROW_LAG + RUN, EASE.split), exit: to(0, CLOSE, CLOSED) }) },
            height: HEIGHT,
            pin: { left: 0, top: 0 },
            round: { tr: CORNER, br: CORNER },
            // At zero width its stroke would draw a hairline on the scorebug's edge.
            opacity: moving(1, { enter: through([0, 0], [PULL + ROW_LAG, 1]), exit: through([0, 1], [CLOSED, 0]) }),
          },
          solid('D10E1116'),
          glazePaint(HEIGHT, '40000000', '59FFFFFF'),
          // In two parts: a filled shape is stretched to its box, and its corners with it.
          box(
            scene,
            'Glass Mask',
            { height: HEIGHT, pin: { left: 0, right: 0, top: 0 } },
            box(scene, 'Glass Mask Body', { height: HEIGHT, pin: { left: 0, right: 2 * CORNER - 1, top: 0 } }, filled('Glass Mask Body Shape')),
            box(scene, 'Glass Mask End', { height: HEIGHT, pin: { right: 0, top: 0 } }, node('Glass Mask End Place', { x: -2 * CORNER }, rect('Glass Mask End Shape', { width: 2 * CORNER, height: HEIGHT }, null, { tr: CORNER, br: CORNER }))),
          ),
        ),
      ),
    ),
    node(
      'Joint',
      { opacity: moving(1, { enter: through([0, 0], [PULL + 2, 1]), exit: through([0, 1], [CLOSED - 1, 0]) }) },
      squaredCorner('Top Corner', 0, [point(CORNER, 0), curve(CORNER, CORNER, 0, 0, -Math.PI / 2, HANDLE), curve(0, 0, 0, HANDLE, 0, 0)], '04000000'),
      squaredCorner('Bottom Corner', HEIGHT - CORNER, [point(CORNER, CORNER), curve(0, CORNER, 0, 0, 0, HANDLE), curve(CORNER, 0, Math.PI / 2, HANDLE, 0, 0)], '3D000000'),
    ),
    // The scorebug answers: its right edge glows as the edges light and again as they dock, and the
    // sheen crosses it on the way to the slab.
    node(
      'Bug Light',
      {},
      clip(scene, 'Bug Silhouette'),
      node(
        'Bug Sheen',
        { y: HEIGHT / 2, x: moving(SHEEN_REACH, { enter: through([0, -BUG_WIDTH - SHEEN_REACH], [sheenFrom, -BUG_WIDTH - SHEEN_REACH, 'linear'], [frame(onSlab + SHEEN_REACH / speed), SHEEN_REACH]) }) },
        sheenBar('Bug Sheen'),
      ),
      rect(
        'Bug Glow',
        {
          x: -150,
          width: 150,
          height: HEIGHT,
          opacity: moving(0, {
            enter: through([0, 0, 'linear'], [4, 1], [PULL, 1, EASE.out], [PULL + 26, 0]),
            exit: through([0, 0], [CLOSED - 5, 0, 'linear'], [CLOSED - 1, 0.8, 'linear'], [OUTRO, 0]),
          }),
        },
        ramp([0, 0, 150, 0], [0, '00FFFFFF'], [0.7, '24FFFFFF'], [1, '73FFFFFF']),
      ),
      rect('Bug Silhouette', { x: -BUG_WIDTH, width: BUG_WIDTH, height: HEIGHT }, null, { tl: CORNER, tr: CORNER, br: CORNER, bl: CORNER }),
    ),
  );
}
