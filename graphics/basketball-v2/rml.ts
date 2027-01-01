/**
 * Writes one Rive scene from a tree of elements, for the generators that draw a family of
 * scenes (the Scorebug Sliders). A value in an element's attributes is one of three things:
 *
 *   x: 20                                    a literal
 *   text: title                              a view model property, bound to the attribute
 *   y: moving(0, { enter: from(40, 20, 44) })  a value the timelines animate
 *
 * A moving value is declared once, with its resting value, where the element is. The writer
 * turns them into Intro, Hold, Outro and Hidden, and keys every one of them in the first
 * three, so a second take always starts from the same pose as the first.
 *
 *   opacity: stepped([1, 0], { forward, back })  a value the step changes animate
 *
 * A scene with `steps` shows one of two teams at a time and changes between them on air. A
 * stepped value rests at `shown[step]`; a second state machine layer, Team, keys it in
 * `First Shown`, `Second Shown`, `First To Second` and `Second To First`, and the Display
 * layer never does. Put a stepped value on a node that holds what the Display layer moves,
 * never on the same element and property, so the two layers never key one property.
 *
 * Elements are named, and names are how the scene refers to them: `ref('Glass Mask')` is the
 * id of the element with that name, declared before or after. A reference to a name no element
 * has, or that two elements share, throws.
 */

/** Cubic ease control points, named for where DESIGN_SYSTEM.md uses them. */
export const EASE = {
  out: [0.16, 1, 0.3, 1],
  split: [0.6, 0, 0.1, 1],
  sweep: [0.4, 0, 0.6, 1],
  in: [0.7, 0, 0.84, 0],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type Ease = readonly [number, number, number, number];

/** `ease` shapes the segment that starts here. `linear` is a constant rate; without either, the value holds. */
export interface Key {
  readonly frame: number;
  readonly value: number;
  readonly ease?: Ease | 'linear';
}

/** The keys of one timeline, given the value the element rests at. */
export type Segment = (rest: number) => readonly Key[];

/** Holds `value` until `start`, then eases to rest by `end`. */
export const from =
  (value: number, start: number, end: number, ease: Ease | 'linear' = EASE.out): Segment =>
  (rest) => [...(start > 0 ? [{ frame: 0, value }] : []), { frame: start, value, ease }, { frame: end, value: rest }];

/** Holds rest until `start`, then eases to `value` by `end`. */
export const to =
  (value: number, start: number, end: number, ease: Ease | 'linear' = EASE.in): Segment =>
  (rest) => [...(start > 0 ? [{ frame: 0, value: rest }] : []), { frame: start, value: rest, ease }, { frame: end, value }];

/** Any keys, `[frame, value, ease]`. The first must be frame 0, and an Intro's last must be the resting value. */
export const through =
  (...keys: readonly (readonly [frame: number, value: number, ease?: Ease | 'linear'])[]): Segment =>
  () => keys.map(([frame, value, ease]) => (ease ? { frame, value, ease } : { frame, value }));

export interface Moves {
  readonly enter?: Segment;
  readonly exit?: Segment;
  /** The value while the graphic is off air. Only the scene's root needs one. */
  readonly hidden?: number;
}

export interface Moving extends Moves {
  readonly kind: 'moving';
  readonly rest: number;
}

export const moving = (rest: number, moves: Moves): Moving => ({ kind: 'moving', rest, ...moves });

/** A value the Team layer keys: `shown[0]` while the first team shows, `shown[1]` the second. */
export interface Stepped {
  readonly kind: 'stepped';
  readonly shown: readonly [first: number, second: number];
  /** The change to the second team; it must end at `shown[1]`. */
  readonly forward: readonly Key[];
  /** The change back to the first; it must end at `shown[0]`. */
  readonly back: readonly Key[];
}

/** `forward` and `back` are given the value they end at, as a Segment is given its rest. */
export const stepped = (shown: readonly [number, number], { forward, back }: { readonly forward: Segment; readonly back: Segment }): Stepped => ({
  kind: 'stepped',
  shown,
  forward: forward(shown[1]),
  back: back(shown[0]),
});

/** Holds `start` until `from`, then eases to `end` by `to`: a change written out in full. */
export const shift =
  (start: number, end: number, from: number, to: number, ease: Ease | 'linear' = EASE.out): Segment =>
  () => [...(from > 0 ? [{ frame: 0, value: start }] : []), { frame: from, value: start, ease }, { frame: to, value: end }];

type PropertyKind = 'string' | 'number' | 'boolean' | 'color' | 'image';

/** A view model property. Put it where a value goes and the element binds to it. */
export interface Property<K extends PropertyKind = PropertyKind> {
  readonly kind: K;
  readonly name: string;
  readonly id: string;
  readonly preview: string;
}

/** A boolean property read the other way round: `displayValue: not(shows)` takes what does not show out of the layout. */
export interface Not {
  readonly kind: 'not';
  readonly property: Property<'boolean'>;
}
export const not = (property: Property<'boolean'>): Not => ({ kind: 'not', property });

type Range = readonly [number, number];
/** A number property taken from one range to another, and held at the ends: a lead to a height on a chart. */
export interface Scaled {
  readonly kind: 'scaled';
  readonly property: Property<'number'>;
  readonly from: Range;
  readonly to: Range;
}
export const scaled = (property: Property<'number'>, from: Range, to: Range): Scaled => ({ kind: 'scaled', property, from, to });

type Bound = Property | Not | Scaled;
type Value = string | number | boolean | Bound | Moving | Stepped | undefined;
export type Attributes = Readonly<Record<string, Value>>;

export interface Element {
  readonly tag: string;
  readonly attributes: Attributes;
  readonly children: readonly Element[];
}
/** Children may be nested lists, and a missing optional part may be null, false or undefined. */
export type Child = Element | readonly Child[] | null | false | undefined;

const flat = (children: readonly Child[]): Element[] =>
  children.flatMap((child) => (!child ? [] : Array.isArray(child) ? flat(child as readonly Child[]) : [child as Element]));

/** One element. The first child draws on top. */
export const h = (tag: string, attributes: Attributes = {}, ...children: Child[]): Element => ({ tag, attributes, children: flat(children) });

/** Numeric property keys, from `rive schema`. A key under an element's own name wins over `shared`. */
const KEYS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  shared: { x: 13, y: 14, rotation: 15, scaleX: 16, scaleY: 17, opacity: 18 },
  LayoutComponent: { width: 7, height: 8 },
  LayoutComponentStyle: { paddingLeft: 512, paddingRight: 513, positionLeft: 516, positionRight: 517, displayValue: 596 },
  LayoutParticipant: { maxWidth: 500, displayValue: 596 },
  Rectangle: { width: 20, height: 21 },
  Text: { width: 285 },
  TextStylePaint: { letterSpacing: 390 },
  TextValueRun: { text: 268 },
  TextModifierRange: { modifyFrom: 327, modifyTo: 336, falloffFrom: 317, falloffTo: 318 },
  TrimPath: { start: 114, end: 115 },
  StraightVertex: { x: 24, y: 25 },
  SolidColor: { colorValue: 37 },
  GradientStop: { colorValue: 38 },
  Image: { assetId: 206 },
  BindablePropertyBoolean: { propertyValue: 634 },
};

const keyOf = (tag: string, attribute: string) => {
  const key = KEYS[tag]?.[attribute] ?? KEYS.shared![attribute];
  if (key === undefined) throw new Error(`No property key for ${tag} ${attribute}; find it with \`rive schema ${tag}\` and add it to KEYS`);
  return key;
};

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
/** Six decimals are past what a pixel shows, and keep `0.1 + 0.2` out of the file. */
const number = (value: number) => String(Math.round(value * 1e6) / 1e6);

const isBound = (value: Value): value is Bound => typeof value === 'object' && value.kind !== 'moving' && value.kind !== 'stepped';
const propertyOf = (value: Bound): Property => ('property' in value ? value.property : value);
const isMoving = (value: Value): value is Moving => typeof value === 'object' && value.kind === 'moving';
const isStepped = (value: Value): value is Stepped => typeof value === 'object' && value.kind === 'stepped';

export interface SceneOptions {
  readonly namespace: number;
  /** `Scorebug Slider`: names the artboard, the state machine, the view model and the assets. */
  readonly name: string;
  readonly artboardY: number;
  readonly generator: string;
  /** What the scene is, for the comment at the top of the file. */
  readonly about: string;
  readonly introFrames: number;
  readonly outroFrames: number;
  /** Two teams, one at a time: adds the `step` property (0 the first, 1 the second) and the Team layer. */
  readonly steps?: { readonly changeFrames: number };
}

/** Local ids: 1 to 99 the artboard, timelines and states, then the named elements, then 900 fonts, 910 images, 1000 the view model, 1100 converters. */
const FIRST_REF = 100;
const FONTS = 900;
const MAX_REFS = FONTS - FIRST_REF;
const IMAGES = 910;
const VIEW_MODEL = 1000;
/** Properties run from 1010 up to the converters at 1100, and on from 2000 in a scene with more. */
const propertyId = (index: number) => (index < 90 ? VIEW_MODEL + 10 : 2000 - 90) + index;
const ELEMENT = { string: 'String', number: 'Number', boolean: 'Boolean', color: 'Color', image: 'AssetImage' } as const;

export function createScene(options: SceneOptions) {
  const { namespace, name } = options;
  const id = (local: number) => `${namespace}:${local}`;

  const ids = new Map<string, string>();
  const ref = (element: string) => {
    const known = ids.get(element);
    if (known) return known;
    if (ids.size === MAX_REFS) throw new Error(`${name} refers to more than ${MAX_REFS} elements; their ids would run into the fonts'`);
    const made = id(FIRST_REF + ids.size);
    ids.set(element, made);
    return made;
  };

  const properties: Property[] = [];
  const property = <K extends PropertyKind>(kind: K, propertyName: string, preview: string): Property<K> => {
    if (properties.some((each) => each.name === propertyName)) throw new Error(`Two properties are named ${propertyName}`);
    const made = { kind, name: propertyName, id: id(propertyId(properties.length)), preview };
    properties.push(made);
    return made;
  };

  const images = new Map<string, string>();
  const image = (assetName: string, file: string) => {
    if (!images.has(assetName)) images.set(assetName, file);
    return id(IMAGES + [...images.keys()].indexOf(assetName));
  };

  const toNumber = id(1100);
  const negate = id(1101);
  const toOpposite = id(1102);
  const isPlaying: Property<'boolean'> = { kind: 'boolean', name: 'isPlaying', id: id(1002), preview: 'false' };
  const step: Property<'number'> = { kind: 'number', name: 'step', id: id(1003), preview: '0' };

  /** One converter per pair of ranges, by their text. */
  const scales = new Map<string, Element>();
  const scale = ({ from, to }: Scaled) => {
    const key = `${from} to ${to}`;
    const known = scales.get(key);
    if (known) return known;
    const made = h('DataConverterRangeMapper', {
      name: `Scale ${key}`, id: id(1110 + scales.size), minInput: from[0], maxInput: from[1], minOutput: to[0], maxOutput: to[1], clampLower: true, clampUpper: true,
    });
    scales.set(key, made);
    return made;
  };

  const converterOf = (source: Bound, tag: string) => {
    if (source.kind === 'not') return toOpposite;
    if (source.kind === 'scaled') return scale(source).attributes.id;
    return source.kind === 'boolean' && tag !== 'BindablePropertyBoolean' ? toNumber : undefined;
  };
  const bind = (source: Bound, tag: string, attribute: string) =>
    h('DataBindContext', { sourcePathIds: `${id(VIEW_MODEL)}-${propertyOf(source).id}`, propertyKey: keyOf(tag, attribute), converterId: converterOf(source, tag) });

  /** What a bound attribute shows before its view model is read. */
  const preview = (source: Bound): string => {
    if (source.kind === 'not') return source.property.preview === 'true' ? '0' : '1';
    if (source.kind === 'scaled') {
      const [[low, high], [bottom, top]] = [source.from, source.to];
      return number(bottom + ((Number(source.property.preview) - low) / (high - low)) * (top - bottom));
    }
    return source.kind === 'boolean' ? (source.preview === 'true' ? '1' : '0') : source.preview;
  };

  const tracks: { readonly objectId: string; readonly propertyKey: number; readonly value: Moving }[] = [];
  const stepTracks: { readonly objectId: string; readonly propertyKey: number; readonly value: Stepped }[] = [];
  const named = new Set<string>();

  /** Registers the moves, the names they refer to and the scales; the text comes later, when every reference is known. */
  const collect = (element: Element) => {
    const elementName = element.attributes.name;
    for (const [attribute, value] of Object.entries(element.attributes)) {
      if (isBound(value) && value.kind === 'scaled') scale(value);
      if (!isMoving(value) && !isStepped(value)) continue;
      if (typeof elementName !== 'string') throw new Error(`A moving ${element.tag} needs a name`);
      const track = { objectId: ref(elementName), propertyKey: keyOf(element.tag, attribute) };
      const clash = (each: { objectId: string; propertyKey: number }) => each.objectId === track.objectId && each.propertyKey === track.propertyKey;
      if ([...tracks, ...stepTracks].some(clash)) throw new Error(`${elementName} ${attribute} is moved twice`);
      if (isStepped(value)) {
        if (!options.steps) throw new Error(`${elementName} ${attribute} is stepped, but the scene has no steps`);
        stepTracks.push({ ...track, value });
      } else tracks.push({ ...track, value });
    }
    element.children.forEach(collect);
  };

  const render = (element: Element, depth: number): string => {
    const { tag, attributes } = element;
    const written: string[] = [];
    const binds: Element[] = [];
    if (typeof attributes.name === 'string' && ids.has(attributes.name)) {
      if (named.has(attributes.name) || attributes.id !== undefined) throw new Error(`Two elements are named ${attributes.name}, which something refers to`);
      named.add(attributes.name);
      written.push(`id="${ids.get(attributes.name)}"`);
    }
    for (const [attribute, value] of Object.entries(attributes)) {
      if (value === undefined) continue;
      if (isBound(value)) binds.push(bind(value, tag, attribute));
      const text = isBound(value) ? preview(value) : isMoving(value) ? number(value.rest) : isStepped(value) ? number(value.shown[0]) : typeof value === 'number' ? number(value) : String(value);
      written.push(`${attribute}="${escape(text)}"`);
    }
    const open = `<${[tag, ...written].join(' ')}`;
    const children = [...binds, ...element.children];
    if (children.length === 0) return `${open}/>`;
    const parts = children.map((child) => render(child, depth + 1));
    const inline = `${open}>${parts.join('')}</${tag}>`;
    if (inline.length <= 200 && !inline.includes('\n')) return inline;
    const indent = '  '.repeat(depth);
    return `${open}>\n${parts.map((part) => `${indent}  ${part}`).join('\n')}\n${indent}</${tag}>`;
  };

  const keyframe = ({ frame, value, ease }: Key) => {
    const attributes = { frame, value, interpolationType: ease === 'linear' ? 'linear' : ease ? 'cubic' : 'hold' };
    if (!ease || ease === 'linear') return h('KeyFrameDouble', attributes);
    return h('KeyFrameDouble', attributes, h('CubicEaseInterpolator', { x1: ease[0], y1: ease[1], x2: ease[2], y2: ease[3] }));
  };

  const timeline = <V,>(
    timelineName: string,
    local: number,
    duration: number,
    loopValue: 'oneShot' | 'loop',
    keys: (value: V) => readonly Key[] | undefined,
    from: readonly { readonly objectId: string; readonly propertyKey: number; readonly value: V }[],
  ) =>
    h(
      'LinearAnimation',
      { name: timelineName, id: id(local), fps: 60, duration, loopValue },
      from.map(({ objectId, propertyKey, value }) => {
        const frames = keys(value);
        if (!frames) return null;
        if (frames[0]!.frame !== 0) throw new Error(`${timelineName}: ${objectId} property ${propertyKey} has no key at frame 0`);
        if (frames.some((key, index) => index > 0 && key.frame <= frames[index - 1]!.frame)) throw new Error(`${timelineName}: ${objectId} property ${propertyKey} has keys out of order`);
        if (frames.at(-1)!.frame > duration) throw new Error(`${timelineName}: ${objectId} property ${propertyKey} runs past frame ${duration}`);
        return h('KeyedObject', { objectId }, h('KeyedProperty', { propertyKey }, frames.map(keyframe)));
      }),
    );

  const whenPlaying = (opValue: 'equal' | 'notEqual') =>
    h(
      'TransitionViewModelCondition',
      { opValue },
      h('TransitionPropertyViewModelComparator', {}, h('BindablePropertyBoolean', {}, bind(isPlaying, 'BindablePropertyBoolean', 'propertyValue'))),
      h('TransitionValueBooleanComparator', { value: true }),
    );
  /** Step 1 shows the second team; any other value the first. */
  const showsSecond = (opValue: 'equal' | 'notEqual') =>
    h(
      'TransitionViewModelCondition',
      { opValue },
      h('TransitionPropertyViewModelComparator', {}, h('BindablePropertyNumber', {}, h('DataBindContext', { sourcePathIds: `${id(VIEW_MODEL)}-${step.id}`, propertyKey: 636 }))),
      h('TransitionValueNumberComparator', { value: 1 }),
    );
  // `exitTimeIsPercetange` is Rive's own spelling.
  const atEnd = { enableExitTime: true, exitTimeIsPercetange: true, exitTime: 100, duration: 0 };

  const stateMachine = h(
    'StateMachine',
    { name, id: id(7) },
    h(
      'StateMachineLayer',
      { name: 'Display' },
      h('AnyState', { x: 820, y: -120 }),
      h('ExitState', { x: 940, y: -120 }),
      h('EntryState', { x: 0, y: 0 }, h('StateTransition', { stateToId: id(43) })),
      h('AnimationState', { x: 180, y: 140, id: id(43), animationId: id(33) }, h('StateTransition', { stateToId: id(41), duration: 0 }, whenPlaying('equal'))),
      h(
        'AnimationState',
        { x: 180, y: 0, id: id(41), animationId: id(31), reset: true },
        h('StateTransition', { stateToId: id(40), ...atEnd }),
        h('StateTransition', { stateToId: id(42), duration: 0 }, whenPlaying('notEqual')),
      ),
      h('AnimationState', { x: 420, y: 0, id: id(40), animationId: id(30) }, h('StateTransition', { stateToId: id(42), duration: 0 }, whenPlaying('notEqual'))),
      h('AnimationState', { x: 660, y: 0, id: id(42), animationId: id(32), reset: true }, h('StateTransition', { stateToId: id(43), ...atEnd })),
    ),
    // On air a change of step plays the change; off air the other pose snaps in, so an Intro always builds the team the step shows.
    options.steps &&
      h(
        'StateMachineLayer',
        { name: 'Team' },
        h('AnyState', { x: 820, y: -120 }),
        h('ExitState', { x: 940, y: -120 }),
        h('EntryState', { x: 0, y: 0 }, h('StateTransition', { stateToId: id(44) })),
        h(
          'AnimationState',
          { x: 180, y: 0, id: id(44), animationId: id(34) },
          h('StateTransition', { stateToId: id(46), duration: 0 }, showsSecond('equal'), whenPlaying('equal')),
          h('StateTransition', { stateToId: id(45), duration: 0 }, showsSecond('equal'), whenPlaying('notEqual')),
        ),
        h(
          'AnimationState',
          { x: 420, y: -120, id: id(46), animationId: id(36), reset: true },
          h('StateTransition', { stateToId: id(45), ...atEnd }),
          h('StateTransition', { stateToId: id(47), duration: 0 }, showsSecond('notEqual')),
        ),
        h(
          'AnimationState',
          { x: 660, y: 0, id: id(45), animationId: id(35) },
          h('StateTransition', { stateToId: id(47), duration: 0 }, showsSecond('notEqual'), whenPlaying('equal')),
          h('StateTransition', { stateToId: id(44), duration: 0 }, showsSecond('notEqual'), whenPlaying('notEqual')),
        ),
        h(
          'AnimationState',
          { x: 420, y: 140, id: id(47), animationId: id(37), reset: true },
          h('StateTransition', { stateToId: id(44), ...atEnd }),
          h('StateTransition', { stateToId: id(46), duration: 0 }, showsSecond('equal')),
        ),
      ),
  );

  /** The whole file, with `root` as the artboard's contents. */
  const document = (root: Element) => {
    collect(root);
    const viewModelName = `Basketball${name.replace(/(?:^| )(.)/g, (_, first: string) => first.toUpperCase())}V2`;
    const all = [isPlaying, ...(options.steps ? [step] : []), ...properties];
    const ending = (name: string, keys: readonly Key[], at: number) => {
      if (keys.at(-1)!.value !== at) throw new Error(`${name} ends at ${keys.at(-1)!.value}, not the pose it changes to (${at})`);
      return keys;
    };
    const artboard = h(
      'Artboard',
      { name: `Basketball ${name} v2`, id: id(2), x: 0, y: options.artboardY, width: 1920, height: 1080, viewModelId: id(VIEW_MODEL), viewModelInstanceId: id(1001), defaultStateMachineId: id(7), styleId: id(5) },
      h('LayoutComponentStyle', { name: `${name} v2 Style`, id: id(5) }),
      h('Fill', {}, h('SolidColor', { colorValue: '00000000' })),
      root,
      timeline('Intro', 31, options.introFrames, 'oneShot', (value: Moving) => value.enter?.(value.rest) ?? [{ frame: 0, value: value.rest }], tracks),
      timeline('Hold', 30, 1, 'loop', (value: Moving) => [{ frame: 0, value: value.rest }], tracks),
      timeline('Outro', 32, options.outroFrames, 'oneShot', (value: Moving) => value.exit?.(value.rest) ?? [{ frame: 0, value: value.rest }], tracks),
      timeline('Hidden', 33, 1, 'oneShot', (value: Moving) => (value.hidden === undefined ? undefined : [{ frame: 0, value: value.hidden }]), tracks),
      options.steps && [
        timeline('First Shown', 34, 1, 'loop', (value: Stepped) => [{ frame: 0, value: value.shown[0] }], stepTracks),
        timeline('Second Shown', 35, 1, 'loop', (value: Stepped) => [{ frame: 0, value: value.shown[1] }], stepTracks),
        timeline('First To Second', 36, options.steps.changeFrames, 'oneShot', (value: Stepped) => ending('First To Second', value.forward, value.shown[1]), stepTracks),
        timeline('Second To First', 37, options.steps.changeFrames, 'oneShot', (value: Stepped) => ending('Second To First', value.back, value.shown[0]), stepTracks),
      ],
      stateMachine,
    );
    const viewModel = h(
      'ViewModel',
      { name: viewModelName, id: id(VIEW_MODEL), defaultInstanceId: id(1001) },
      all.map((each) => h(`ViewModelProperty${ELEMENT[each.kind]}`, { name: each.name, id: each.id, componentProps: 1 })),
      h(
        'ViewModelInstance',
        { name: 'Default', id: id(1001), exports: true },
        all.map((each) => h(`ViewModelInstance${ELEMENT[each.kind]}`, { viewModelPropertyId: each.id, propertyValue: each.preview })),
      ),
    );
    const file = [
      artboard,
      h('FontAsset', { name: `${name} v2 Zuume Bold`, id: id(FONTS), file: 'assets/fonts/Zuume-Bold.ttf' }),
      h('FontAsset', { name: `${name} v2 Zuume Regular`, id: id(FONTS + 1), file: 'assets/fonts/Zuume-Regular.ttf' }),
      ...[...images].map(([assetName, path], index) => h('ImageAsset', { name: `${name} v2 ${assetName}`, id: id(IMAGES + index), file: path })),
      ...(properties.some((each) => each.kind === 'boolean')
        ? [
            h('DataConverterToNumber', { name: 'To Number', id: toNumber }),
            h('DataConverterBooleanNegate', { name: 'Negate', id: negate }),
            h('DataConverterGroup', { name: 'To Opposite', id: toOpposite }, h('DataConverterGroupItem', { converterId: negate }), h('DataConverterGroupItem', { converterId: toNumber })),
          ]
        : []),
      ...scales.values(),
      viewModel,
    ].map((element) => render(element, 0));
    const missing = [...ids.keys()].filter((each) => !named.has(each));
    if (missing.length) throw new Error(`Nothing is named ${missing.join(', ')}`);
    return `<Rive version="1" kind="fragment">\n<!-- Generated by ${options.generator}; edit that file, not this one.\n     ${options.about.replaceAll('\n', '\n     ')} -->\n${file.join('\n')}\n</Rive>\n`;
  };

  return {
    ref,
    image,
    font: { bold: id(FONTS), regular: id(FONTS + 1) },
    string: (propertyName: string, value: string) => property('string', propertyName, value),
    number: (propertyName: string, value: number) => property('number', propertyName, String(value)),
    boolean: (propertyName: string, value: boolean) => property('boolean', propertyName, String(value)),
    /** `value` is `AARRGGBB`; binds send opaque colours. */
    color: (propertyName: string, value: string) => property('color', propertyName, value),
    /** An image property that previews the asset at `file`. */
    picture: (propertyName: string, assetName: string, file: string) => property('image', propertyName, image(assetName, file)),
    document,
  };
}
export type Scene = ReturnType<typeof createScene>;
