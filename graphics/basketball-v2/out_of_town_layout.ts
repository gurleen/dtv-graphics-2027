/**
 * Where the games of a day stand on the two Out of Town graphics, by how many there are. The binds send these numbers
 * and the generators preview them, so a scene draws one box or row at a fixed size and never counts games.
 */

/** What a box of the full screen moves by: its first opens at `start`, and each next one `stagger` frames later. */
export const BOARD_BOXES = { start: 20, stagger: 3 } as const;

/** ESPN had nine other CAA games on its busiest day of 2026-27; twelve leaves room. */
export const MAX_GAMES = 12;

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

const rounded = (value: number) => Math.round(value * 1000) / 1000;
const place = (x: number, y: number, scale: number): Place => ({ x: rounded(x), y: rounded(y), scale: rounded(scale) });
const checked = (games: number) => {
  if (!Number.isInteger(games) || games < 1 || games > MAX_GAMES) throw new Error(`The graphic holds 1 to ${MAX_GAMES} games, not ${games}`);
};

/** The full screen's Intro and Outro, in frames. The videos open as the boxes finish and close before they do. */
export const BOARD_INTRO = 98;
export const BOARD_OUTRO = 30;

// --- full screen -----------------------------------------------------------------------

/** A box as the scene draws it: 16:9 video over its score bar. */
export const BOX = { width: 800, video: 450, bar: 76 } as const;
const RATIO = (BOX.video + BOX.bar) / BOX.width;
/** The room under the header. */
const AREA = { x: 48, y: 104, width: 1824, height: 944 } as const;
const GAP = 16;

/** Rows of boxes, each centred, the whole block centred in the room. */
const rows = (counts: readonly number[], widths: readonly number[]): Place[] => {
  const height = widths.reduce((sum, width) => sum + width * RATIO, 0) + GAP * (counts.length - 1);
  let y = AREA.y + (AREA.height - height) / 2;
  return counts.flatMap((count, row) => {
    const width = widths[row]!;
    const left = AREA.x + (AREA.width - count * width - (count - 1) * GAP) / 2;
    const top = y;
    y += width * RATIO + GAP;
    return Array.from({ length: count }, (_, column) => place(left + column * (width + GAP), top, width / BOX.width));
  });
};
const even = (...counts: number[]) => {
  const across = (AREA.width - GAP * (Math.max(...counts) - 1)) / Math.max(...counts);
  const down = (AREA.height - GAP * (counts.length - 1)) / counts.length / RATIO;
  return rows(counts, counts.map(() => Math.min(across, down)));
};

/** One game as tall as two beside it. */
const feature = (): Place[] => {
  // big = 2 small + the gap between the two, in heights; big + gap + small fills the width.
  const small = (AREA.width - GAP - GAP / RATIO) / 3;
  const big = AREA.width - GAP - small;
  const y = AREA.y + (AREA.height - big * RATIO) / 2;
  const x = AREA.x + big + GAP;
  return [place(AREA.x, y, big / BOX.width), place(x, y, small / BOX.width), place(x, y + small * RATIO + GAP, small / BOX.width)];
};
/** Two over three, both rows as wide as each other. */
const twoOverThree = (): Place[] => {
  const width = ((AREA.height - GAP) / RATIO + GAP / 2 + (2 * GAP) / 3) / (1 / 2 + 1 / 3);
  return rows([2, 3], [(width - GAP) / 2, (width - 2 * GAP) / 3]);
};

const BOARDS: Readonly<Record<number, () => Place[]>> = {
  1: () => even(1),
  2: () => even(2),
  3: feature,
  4: () => even(2, 2),
  5: twoOverThree,
  6: () => even(3, 3),
  7: () => even(2, 3, 2),
  8: () => even(3, 2, 3),
  9: () => even(3, 3, 3),
  10: () => even(3, 4, 3),
  11: () => even(4, 3, 4),
  12: () => even(4, 4, 4),
};

/** Each box's top left corner and scale, in the order the games start. */
export function boardPlaces(games: number): readonly Place[] {
  checked(games);
  return BOARDS[games]!();
}

/**
 * The featured game large at the left and the others in columns beside it, as tall together as it is. `counts` is how
 * many stand in each column; a shorter one is centred.
 */
const beside = (...counts: number[]): Place[] => {
  const down = Math.max(...counts);
  // A small box is `small` wide, and the large one as tall as `down` of them with their gaps.
  const across = (AREA.width - GAP * counts.length - (GAP * (down - 1)) / RATIO) / (down + counts.length);
  const small = Math.min(across, (AREA.height - GAP * (down - 1)) / down / RATIO);
  const height = down * small * RATIO + GAP * (down - 1);
  const large = height / RATIO;
  const left = AREA.x + (AREA.width - large - counts.length * (small + GAP)) / 2;
  const top = AREA.y + (AREA.height - height) / 2;
  return [
    place(left, top, large / BOX.width),
    ...counts.flatMap((count, column) => {
      const y = top + (height - count * small * RATIO - GAP * (count - 1)) / 2;
      return Array.from({ length: count }, (_, row) => place(left + large + GAP + column * (small + GAP), y + row * (small * RATIO + GAP), small / BOX.width));
    }),
  ];
};
/** The featured game at the top left, the others down its right and along its foot, `side` boxes each way. */
const around = (side: number): Place[] => {
  const small = Math.min((AREA.width - GAP * (side - 1)) / side, (AREA.height - GAP * (side - 1)) / side / RATIO);
  const [stepX, stepY] = [small + GAP, small * RATIO + GAP];
  const left = AREA.x + (AREA.width - side * stepX + GAP) / 2;
  const top = AREA.y + (AREA.height - side * stepY + GAP) / 2;
  const cell = (column: number, row: number) => place(left + column * stepX, top + row * stepY, small / BOX.width);
  // As wide as the boxes under it. The gaps are square and the boxes are not, so it stands a few units clear of them.
  const large = (side - 1) * stepX - GAP;
  return [
    place(left, top, large / BOX.width),
    ...Array.from({ length: side - 1 }, (_, row) => cell(side - 1, row)),
    ...Array.from({ length: side }, (_, column) => cell(column, side - 1)),
  ];
};

const FEATURED: Readonly<Record<number, () => Place[]>> = {
  1: () => even(1),
  2: () => {
    const small = (AREA.width - GAP) / 3;
    const y = (width: number) => AREA.y + (AREA.height - width * RATIO) / 2;
    return [place(AREA.x, y(2 * small), (2 * small) / BOX.width), place(AREA.x + 2 * small + GAP, y(small), small / BOX.width)];
  },
  3: () => beside(2),
  4: () => beside(3),
  5: () => beside(4),
  6: () => around(3),
  7: () => beside(3, 3),
  8: () => around(4),
  9: () => beside(4, 4),
  10: () => beside(3, 3, 3),
  11: () => beside(3, 4, 3),
  12: () => beside(4, 3, 4),
};

/** The same for a day with a featured game, which has the first and largest box. */
export function featuredPlaces(games: number): readonly Place[] {
  checked(games);
  return FEATURED[games]!();
}

export const CARD_INTRO = 92;
export const CARD_OUTRO = 26;

// --- card ------------------------------------------------------------------------------

/** A row as the scene draws it, and the card's title panel. */
export const ROW = { width: 1200, height: 92 } as const;
export const TITLE_HEIGHT = 70;
export const SEAM = 4;
const ONE_COLUMN = 6;
/** Two columns take a smaller row, so the card stays inside the frame's action-safe width. */
const TWO_COLUMN_SCALE = 0.7;
const COLUMN_GAP = 24;
/** The scorebug's top edge is 890. The card stays 32 clear of it. */
const FOOT = 858;

export interface Card {
  readonly width: number;
  readonly height: number;
  /** The card's top edge. */
  readonly y: number;
  /** Each row's top left corner from the card's top centre. */
  readonly rows: readonly Place[];
}

/** One column of up to six games, else two. A last game alone in its row stands in the middle. */
export function cardPlaces(games: number): Card {
  checked(games);
  const columns = games <= ONE_COLUMN ? 1 : 2;
  const scale = columns === 1 ? 1 : TWO_COLUMN_SCALE;
  const [width, height] = [ROW.width * scale, ROW.height * scale];
  const down = Math.ceil(games / columns);
  const cardWidth = columns * width + (columns - 1) * COLUMN_GAP;
  const cardHeight = rounded(TITLE_HEIGHT + down * (SEAM + height));
  return {
    width: cardWidth,
    height: cardHeight,
    y: rounded(Math.min(540 - cardHeight / 2, FOOT - cardHeight)),
    rows: Array.from({ length: games }, (_, index) => {
      const row = Math.floor(index / columns);
      const alone = columns === 2 && index === games - 1 && games % 2 === 1;
      const x = alone ? -width / 2 : -cardWidth / 2 + (index % columns) * (width + COLUMN_GAP);
      return place(x, TITLE_HEIGHT + SEAM + row * (height + SEAM), scale);
    }),
  };
}
