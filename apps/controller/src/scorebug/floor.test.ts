import { expect, test } from 'bun:test';
import { PlayerId } from '@dtv/domain';
import { floorText, sameFive, toggled } from './floor';

const [a, b, c, d, e, f] = ['a', 'b', 'c', 'd', 'e', 'f'].map((slug) => PlayerId.parse(`drexel-mbb@2026-27/${slug}`)) as [PlayerId, PlayerId, PlayerId, PlayerId, PlayerId, PlayerId];

test('a substitution passes through four or six picks and reads what it still needs', () => {
  const five = [a, b, c, d, e];
  const four = toggled(five, c);
  expect([four, floorText(four.length)]).toEqual([[a, b, d, e], '4 picked, 1 to go']);
  expect(floorText(toggled(four, f).length)).toBe('5 on the floor');
  expect(floorText(toggled(five, f).length)).toBe('6 picked, 1 too many');
  expect(floorText(0)).toBe('Floor not set');
});

test('the same five in another order is the same five', () => {
  expect(sameFive([a, b, c, d, e], [e, d, c, b, a])).toBe(true);
  expect(sameFive([a, b, c, d, e], [a, b, c, d, f])).toBe(false);
  expect(sameFive([a, b, c, d], [a, b, c, d, e])).toBe(false);
});
