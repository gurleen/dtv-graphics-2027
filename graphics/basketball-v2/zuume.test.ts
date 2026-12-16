import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { ADVANCES, CHARACTERS, textWidth, type Weight } from './zuume';

const FONT: Record<Weight, string> = { bold: 'Zuume-Bold.ttf', regular: 'Zuume-Regular.ttf' };

/** A TTF's advance widths, in thousandths of the size, from its cmap (format 4) and hmtx tables. */
async function advancesOf(file: string): Promise<(character: string) => number> {
  const font = new DataView(await Bun.file(join(import.meta.dir, '../../assets/fonts', file)).arrayBuffer());
  const u16 = (at: number) => font.getUint16(at);
  const u32 = (at: number) => font.getUint32(at);
  const tables = new Map(Array.from({ length: u16(4) }, (_, index) => 12 + index * 16).map((at) => [String.fromCharCode(...[0, 1, 2, 3].map((byte) => font.getUint8(at + byte))), u32(at + 8)]));
  const [head, hhea, hmtx, cmap] = ['head', 'hhea', 'hmtx', 'cmap'].map((name) => tables.get(name)!) as [number, number, number, number];
  const map = Array.from({ length: u16(cmap + 2) }, (_, index) => cmap + u32(cmap + 8 + index * 8)).find((at) => u16(at) === 4)!;
  const segments = u16(map + 6);
  const glyphOf = (code: number) => {
    for (let at = 0; at < segments; at += 2) {
      const start = u16(map + 16 + segments + at);
      if (code > u16(map + 14 + at) || code < start) continue;
      const delta = u16(map + 16 + 2 * segments + at);
      const offsetAt = map + 16 + 3 * segments + at;
      const offset = u16(offsetAt);
      return offset === 0 ? (code + delta) & 0xffff : u16(offsetAt + offset + (code - start) * 2);
    }
    throw new Error(`${file} has no ${String.fromCodePoint(code)}`);
  };
  return (character) => (u16(hmtx + Math.min(glyphOf(character.codePointAt(0)!), u16(hhea + 34) - 1) * 4) / u16(head + 18)) * 1000;
}

test.each(Object.keys(FONT) as Weight[])('the %s widths are the font’s own', async (weight) => {
  const advance = await advancesOf(FONT[weight]);
  expect([...CHARACTERS].filter((character, index) => Math.round(advance(character)) !== ADVANCES[weight][index])).toEqual([]);
});

test('a line is measured as it airs: in capitals, accents as their plain letters', () => {
  expect(textWidth('Reed', 100)).toBeCloseTo(37.7 + 28.4 + 28.4 + 38.1 + 4 * 0.5);
  expect(textWidth('José Müller', 62)).toBe(textWidth('JOSE MULLER', 62));
});

test('a character the table lacks still takes room', () => {
  expect(textWidth('☃', 100)).toBeGreaterThan(textWidth('O', 100));
});
