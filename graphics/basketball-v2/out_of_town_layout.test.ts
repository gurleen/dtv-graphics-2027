import { describe, expect, test } from 'bun:test';
import { boardPlaces, BOX, cardPlaces, featuredPlaces, MAX_GAMES, type Place, ROW } from './out_of_town_layout';

const COUNTS = Array.from({ length: MAX_GAMES }, (_, index) => index + 1);

interface Area {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
const area = ({ x, y, scale }: Place, width: number, height: number): Area => ({ left: x, top: y, right: x + width * scale, bottom: y + height * scale });
/** Half a unit forgives the rounding to three places. */
const apart = (a: Area, b: Area, gap: number) => a.right + gap <= b.left + 0.5 || b.right + gap <= a.left + 0.5 || a.bottom + gap <= b.top + 0.5 || b.bottom + gap <= a.top + 0.5;

describe.each(COUNTS)('%i games', (games) => {
  test.each([['even', boardPlaces], ['around a featured game', featuredPlaces]] as const)('the boxes, %s, stay in the frame under the header, 16 apart', (_, placesOf) => {
    const boxes = placesOf(games).map((each) => area(each, BOX.width, BOX.video + BOX.bar));
    expect(boxes).toHaveLength(games);
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(47.5);
      expect(box.right).toBeLessThanOrEqual(1872.5);
      expect(box.top).toBeGreaterThanOrEqual(103.5);
      expect(box.bottom).toBeLessThanOrEqual(1048.5);
    }
    boxes.forEach((box, index) => boxes.slice(index + 1).forEach((other) => expect(apart(box, other, 16)).toBe(true)));
  });

  test('the featured game has the largest box, by half again or more', () => {
    const [featured, ...others] = featuredPlaces(games);
    for (const other of others) expect(featured!.scale).toBeGreaterThan(other.scale * 1.5);
  });

  test('the card is centred, clears the scorebug and holds its rows', () => {
    const card = cardPlaces(games);
    expect(card.width).toBeLessThanOrEqual(1728);
    expect(card.y).toBeGreaterThanOrEqual(54);
    expect(card.y + card.height).toBeLessThanOrEqual(858);
    const rows = card.rows.map((each) => area(each, ROW.width, ROW.height));
    expect(rows).toHaveLength(games);
    for (const row of rows) {
      expect(row.left).toBeGreaterThanOrEqual(-card.width / 2 - 0.5);
      expect(row.right).toBeLessThanOrEqual(card.width / 2 + 0.5);
      expect(row.bottom).toBeLessThanOrEqual(card.height + 0.5);
    }
    rows.forEach((row, index) => rows.slice(index + 1).forEach((other) => expect(apart(row, other, 3.5)).toBe(true)));
  });
});

test('a day with no games, or more than fit, is refused', () => {
  for (const games of [0, MAX_GAMES + 1]) {
    expect(() => boardPlaces(games)).toThrow(/1 to 12 games/);
    expect(() => cardPlaces(games)).toThrow(/1 to 12 games/);
  }
});
